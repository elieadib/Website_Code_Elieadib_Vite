import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeDescriptor,
  euclideanDistance,
  distanceToConfidence,
  matchFaceToPersons,
  deduplicateReferenceDescriptors,
  clusterUnassignedFaces,
  runAutoTagMatching,
  applyPersonAssignmentsToSearchIndex,
  slugifyPersonId,
} from "./face-recognition-math";
import type { DetectedFaceRecord, PersonRegistryEntry } from "./face-types";
import type { SearchIndexData } from "./search-types";

function makeVec(seed: number, offset = 0): number[] {
  const vec = new Array<number>(128).fill(0);
  vec[seed % 128] = 1;
  if (offset !== 0) {
    vec[(seed + 1) % 128] = offset;
  }
  return normalizeDescriptor(vec);
}

test("normalizeDescriptor produces unit length vector and euclideanDistance measures accurately", () => {
  const a = normalizeDescriptor([3, 4, 0]);
  assert.ok(Math.abs(a[0] - 0.6) < 1e-6);
  assert.ok(Math.abs(a[1] - 0.8) < 1e-6);
  assert.ok(Math.abs(euclideanDistance(a, a)) < 1e-9);

  const b = normalizeDescriptor([0, 0, 1]);
  assert.ok(Math.abs(euclideanDistance(a, b) - Math.SQRT2) < 1e-6);
  assert.ok(distanceToConfidence(0.2) > distanceToConfidence(0.5));
  assert.ok(distanceToConfidence(0.5) > distanceToConfidence(0.8));
});

test("matchFaceToPersons matches multi-reference profiles and flags ambiguous ties as suggested", () => {
  const elieYoung = makeVec(1, 0);
  const elieOlder = makeVec(10, 0);
  const nicoleRef = makeVec(20, 0);

  const descriptors: Record<string, number[][]> = {
    elie: [elieYoung, elieOlder],
    nicole: [nicoleRef],
  };

  // Close to Elie's older reference (different from young reference — multi-reference advantage!)
  const queryElie = makeVec(10, 0.12);
  const res = matchFaceToPersons(queryElie, descriptors, 0.50, 0.58);
  assert.equal(res.status, "auto");
  assert.equal(res.bestMatch?.personId, "elie");

  // Far from everyone -> unknown
  const stranger = makeVec(77, 0);
  const unknownRes = matchFaceToPersons(stranger, descriptors, 0.50, 0.58);
  assert.equal(unknownRes.status, "unknown");

  // Ambiguous tie between two very similar people -> downgraded to suggested
  const tieA = makeVec(30, 0.05);
  const tieB = makeVec(30, -0.05);
  const tieQuery = makeVec(30, 0.0);
  const tieRes = matchFaceToPersons(tieQuery, { a: [tieA], b: [tieB] }, 0.50, 0.58);
  assert.equal(tieRes.status, "suggested");
});

test("deduplicateReferenceDescriptors keeps diverse references and drops near-duplicates", () => {
  const v1 = makeVec(5, 0);
  const v1AlmostSame = makeVec(5, 0.02);
  const v2DifferentAngle = makeVec(6, 0);

  const kept = deduplicateReferenceDescriptors([v1], [v1AlmostSame, v2DifferentAngle], 10, 0.15);
  assert.equal(kept.length, 2);
});

test("clusterUnassignedFaces groups same person across photos and never merges two faces in the same photo", () => {
  const personA1 = makeVec(2, 0.0);
  const personA2 = makeVec(2, 0.04);
  const personA3SamePhotoAsA1 = makeVec(2, 0.14);
  const personB1 = makeVec(40, 0.0);

  const clusters = clusterUnassignedFaces(
    [
      { faceId: "f1", descriptor: personA1, photoFilename: "p1.jpg", score: 0.99 },
      { faceId: "f2", descriptor: personA2, photoFilename: "p2.jpg", score: 0.95 },
      { faceId: "f3", descriptor: personA3SamePhotoAsA1, photoFilename: "p1.jpg", score: 0.90 },
      { faceId: "f4", descriptor: personB1, photoFilename: "p3.jpg", score: 0.98 },
    ],
    0.38
  );

  // f1 and f2 are closest and cluster together; f3 (also in p1.jpg) cannot merge into f1's cluster; f4 is separate
  assert.equal(clusters.length, 3);
  const largest = clusters[0];
  assert.deepEqual(largest.faceIds.sort(), ["f1", "f2"]);
  assert.ok(!clusters.some((cl) => cl.faceIds.includes("f1") && cl.faceIds.includes("f3")));
});

test("clusterUnassignedFaces prevents transitive chaining (A-B-C bridge) from merging distinct people", () => {
  // Construct 3 vectors along an arc: dist(A,B) ~= 0.30, dist(B,C) ~= 0.30, but dist(A,C) ~= 0.59 > 0.38
  const makeAngleVec = (theta: number): number[] => {
    const v = new Array<number>(128).fill(0);
    v[0] = Math.cos(theta);
    v[1] = Math.sin(theta);
    return normalizeDescriptor(v);
  };

  const a = makeAngleVec(0.0);
  const b = makeAngleVec(0.30);
  const c = makeAngleVec(0.60);

  assert.ok(euclideanDistance(a, b) < 0.38);
  assert.ok(euclideanDistance(b, c) < 0.38);
  assert.ok(euclideanDistance(a, c) > 0.38);

  const clusters = clusterUnassignedFaces(
    [
      { faceId: "fa", descriptor: a, photoFilename: "p1.jpg", score: 0.99 },
      { faceId: "fb", descriptor: b, photoFilename: "p2.jpg", score: 0.95 },
      { faceId: "fc", descriptor: c, photoFilename: "p3.jpg", score: 0.92 },
    ],
    0.38
  );

  // Complete-linkage must NOT collapse A, B, and C into a single cluster
  assert.equal(clusters.length, 2);
  const allMembers = clusters.map((cl) => cl.faceIds);
  assert.ok(!allMembers.some((m) => m.includes("fa") && m.includes("fc")));
});

test("runAutoTagMatching auto-tags unassigned faces while respecting manual and ignored faces", () => {
  const nicoleVec = makeVec(15, 0);
  const baseFace = (overrides: Partial<DetectedFaceRecord>): DetectedFaceRecord => ({
    faceId: "f1",
    photoId: "photo-1",
    photoFilename: "img1.jpg",
    photoSrc: "/assets/img1.jpg",
    albumTitle: "Crete",
    categorySlug: "vacation-photos",
    box: { x: 0.1, y: 0.1, width: 0.2, height: 0.2 },
    score: 0.95,
    descriptor: nicoleVec,
    assignmentSource: "unassigned",
    scannedAt: "2026-11-23T00:00:00Z",
    ...overrides,
  });

  const faces: DetectedFaceRecord[] = [
    baseFace({ faceId: "f-unassigned", photoFilename: "a.jpg", descriptor: makeVec(15, 0.05) }),
    baseFace({
      faceId: "f-manual",
      photoFilename: "b.jpg",
      descriptor: makeVec(15, 0.05),
      personId: "melissa",
      personName: "Melissa",
      assignmentSource: "manual",
    }),
    baseFace({
      faceId: "f-ignored",
      photoFilename: "c.jpg",
      descriptor: makeVec(15, 0.05),
      assignmentSource: "ignored",
    }),
    baseFace({
      faceId: "f-unknown",
      photoFilename: "d.jpg",
      descriptor: makeVec(99, 0),
    }),
  ];

  const output = runAutoTagMatching(
    faces,
    { nicole: [nicoleVec] },
    { nicole: "Nicole", melissa: "Melissa" },
    { autoThreshold: 0.50, suggestThreshold: 0.58 }
  );

  assert.equal(output.autoTaggedFaces, 1);
  assert.equal(output.remainingUnknownFaces, 1);
  assert.deepEqual(output.autoTaggedPhotoKeys, ["a.jpg"]);
  assert.equal(output.updatedFaces[0].personName, "Nicole");
  assert.equal(output.updatedFaces[0].assignmentSource, "auto");
  assert.equal(output.updatedFaces[1].personName, "Melissa");
  assert.equal(output.updatedFaces[1].assignmentSource, "manual");
  assert.equal(output.updatedFaces[2].assignmentSource, "ignored");
  assert.equal(output.updatedFaces[3].assignmentSource, "unassigned");
});

test("applyPersonAssignmentsToSearchIndex updates photo records and rebuilds facets without altering videos", () => {
  const persons: PersonRegistryEntry[] = [
    { id: "ruben", name: "Ruben", aliases: ["bibi", "grandson"], birthDate: "2024-03-01" },
    { id: "elie", name: "Elie", aliases: ["papy"], birthDate: null },
  ];

  const mockIndex: SearchIndexData = {
    version: "1.0",
    generatedAt: "2026-01-01T00:00:00Z",
    totalRecords: 2,
    facets: {
      persons: [],
      locations: [],
      seasons: [],
      years: [],
      ages: [],
      activities: [],
      objects: [],
    },
    records: [
      {
        id: "photo-1",
        filename: "beach.jpg",
        title: "Beach",
        src: "/assets/beach.jpg",
        type: "photo",
        categorySlug: "vacation-photos",
        categoryName: "Vacation",
        eventId: "ev1",
        eventTitle: "Crete",
        persons: ["Elie"],
        personCount: 1,
        activities: ["swimming"],
        objects: ["beach"],
        location: { country: "Greece" },
        season: "Summer",
        date: { year: 2026, month: 8, formatted: "August 2026", rawDate: "2026-08-01" },
        ages: [],
        searchTokens: ["photo", "elie", "papy", "beach"],
      },
      {
        id: "video-1",
        filename: "clip.mp4",
        title: "Clip",
        src: "/assets/clip.mp4",
        type: "video",
        categorySlug: "kids-videos",
        categoryName: "Kids Videos",
        eventId: "ev2",
        eventTitle: "Play",
        persons: ["Ruben"],
        personCount: 1,
        activities: [],
        objects: [],
        location: { country: "France" },
        season: "Spring",
        date: { year: 2025, month: 4, formatted: "April 2025", rawDate: "2025-04-01" },
        ages: [],
        searchTokens: ["video", "ruben"],
      },
    ],
  };

  // Reassign beach.jpg from Elie to Ruben
  const updated = applyPersonAssignmentsToSearchIndex(
    mockIndex,
    { "beach.jpg": ["Ruben"] },
    persons
  );

  const photo = updated.records[0];
  assert.deepEqual(photo.persons, ["Ruben"]);
  assert.equal(photo.personCount, 1);
  assert.ok(photo.searchTokens.includes("ruben"));
  assert.ok(photo.searchTokens.includes("bibi"));
  assert.ok(!photo.searchTokens.includes("elie"));
  assert.ok(!photo.searchTokens.includes("papy"));

  // Video untouched
  assert.deepEqual(updated.records[1].persons, ["Ruben"]);

  // Facets updated (Ruben appears in both photo and video -> count 2)
  assert.deepEqual(updated.facets.persons, [{ name: "Ruben", count: 2 }]);
  assert.equal(slugifyPersonId("Hélène Dib"), "helene-dib");
});
