import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import {
  buildFaceWorkspaceResponse,
  createUniquePersonId,
  loadFaceWorkspaceFile,
  loadPersonRegistryFile,
  mergeFaceAssignmentsIntoRegistry,
  resolveSafeCropPath,
  saveFaceCropDataUrl,
  saveFaceWorkspaceFile,
  savePersonRegistryFile,
  syncPersonRegistryToSearchIndex,
} from "./face-store";
import {
  deduplicateReferenceDescriptors,
  normalizeDescriptor,
  runAutoTagMatching,
} from "./face-recognition-math";

function makeUnitVec(idx: number, delta = 0): number[] {
  const v = new Array<number>(128).fill(0);
  v[idx % 128] = 1;
  if (delta) v[(idx + 1) % 128] = delta;
  return normalizeDescriptor(v);
}

test("resolveSafeCropPath confines paths and saveFaceCropDataUrl validates payloads", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "face-store-test-"));
  const prevDataPath = process.env.DATA_PATH;
  process.env.DATA_PATH = tmpDir;

  try {
    assert.equal(resolveSafeCropPath("../etc/passwd"), null);
    assert.equal(resolveSafeCropPath("nested/crop.jpg"), null);
    assert.equal(resolveSafeCropPath("evil.svg"), null);
    const okPath = resolveSafeCropPath("crop_abc123.jpg");
    assert.ok(okPath && okPath.startsWith(path.join(tmpDir, "faces") + path.sep));

    // Reject non-image data URLs
    assert.equal(await saveFaceCropDataUrl("javascript:alert(1)"), null);
    assert.equal(await saveFaceCropDataUrl("data:image/svg+xml;base64,PHN2Zz4="), null);

    // Accept small valid PNG data URL (1x1 pixel)
    const tinyPng =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const saved = await saveFaceCropDataUrl(tinyPng, "sample");
    assert.ok(saved !== null);
    assert.ok(saved!.url.startsWith("/api/faces/crops/sample_"));
    assert.ok(fs.existsSync(path.join(tmpDir, "faces", saved!.filename)));
  } finally {
    if (prevDataPath === undefined) delete process.env.DATA_PATH;
    else process.env.DATA_PATH = prevDataPath;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("end-to-end Phase 1 enroll -> Phase 2 auto-tag -> search index sync", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "face-e2e-test-"));
  const prevDataPath = process.env.DATA_PATH;
  process.env.DATA_PATH = tmpDir;

  try {
    // Seed minimal search-index.json with two photos
    const initialIndex = {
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
          id: "p1",
          filename: "photo-1.jpg",
          title: "Photo 1",
          src: "/assets/photo-1.jpg",
          type: "photo",
          categorySlug: "vacation-photos",
          categoryName: "Vacation",
          eventId: "e1",
          eventTitle: "Crete",
          persons: [],
          personCount: 0,
          activities: [],
          objects: [],
          location: { country: "Greece" },
          season: "Summer",
          date: { year: 2026, month: 8, formatted: "August 2026", rawDate: "2026-08-10" },
          ages: [],
          searchTokens: ["photo", "crete"],
        },
        {
          id: "p2",
          filename: "photo-2.jpg",
          title: "Photo 2",
          src: "/assets/photo-2.jpg",
          type: "photo",
          categorySlug: "vacation-photos",
          categoryName: "Vacation",
          eventId: "e1",
          eventTitle: "Crete",
          persons: [],
          personCount: 0,
          activities: [],
          objects: [],
          location: { country: "Greece" },
          season: "Summer",
          date: { year: 2026, month: 8, formatted: "August 2026", rawDate: "2026-08-12" },
          ages: [],
          searchTokens: ["photo", "crete"],
        },
      ],
    };
    fs.writeFileSync(
      path.join(tmpDir, "search-index.json"),
      JSON.stringify(initialIndex, null, 2),
      "utf-8"
    );

    const registry = loadPersonRegistryFile();
    const workspace = loadFaceWorkspaceFile();

    // Phase 1: Register person + enroll reference embedding from photo-1.jpg
    const id = createUniquePersonId("Nicole", registry.persons);
    registry.persons.push({
      id,
      name: "Nicole",
      aliases: ["nicole", "mamie"],
      birthDate: null,
      relation: "Wife",
    });

    const nicoleRef = makeUnitVec(12, 0);
    workspace.personDescriptors[id] = deduplicateReferenceDescriptors([], [nicoleRef]);
    workspace.scannedPhotoKeys = ["photo-1.jpg", "photo-2.jpg"];
    workspace.faces = [
      {
        faceId: "f1",
        photoId: "p1",
        photoFilename: "photo-1.jpg",
        photoSrc: "/assets/photo-1.jpg",
        albumTitle: "Crete",
        categorySlug: "vacation-photos",
        box: { x: 0.2, y: 0.2, width: 0.2, height: 0.2 },
        score: 0.98,
        descriptor: nicoleRef,
        personId: id,
        personName: "Nicole",
        assignmentSource: "manual",
        matchDistance: 0,
        scannedAt: "2026-11-24T00:00:00Z",
      },
      {
        faceId: "f2",
        photoId: "p2",
        photoFilename: "photo-2.jpg",
        photoSrc: "/assets/photo-2.jpg",
        albumTitle: "Crete",
        categorySlug: "vacation-photos",
        box: { x: 0.3, y: 0.2, width: 0.2, height: 0.2 },
        score: 0.96,
        descriptor: makeUnitVec(12, 0.08),
        assignmentSource: "unassigned",
        scannedAt: "2026-11-24T00:00:00Z",
      },
    ];

    // Phase 2: Auto-tag photo-2.jpg
    const autoOut = runAutoTagMatching(
      workspace.faces,
      workspace.personDescriptors,
      { [id]: "Nicole" },
      { autoThreshold: 0.38 }
    );
    assert.equal(autoOut.autoTaggedFaces, 1);
    workspace.faces = autoOut.updatedFaces;

    mergeFaceAssignmentsIntoRegistry(registry, workspace.faces);
    await savePersonRegistryFile(registry);
    await saveFaceWorkspaceFile(workspace);
    const synced = await syncPersonRegistryToSearchIndex(registry);
    assert.equal(synced, true);

    // Verify search-index.json now indexes Nicole + alias "mamie" on BOTH photos
    const savedIndex = JSON.parse(
      fs.readFileSync(path.join(tmpDir, "search-index.json"), "utf-8")
    );
    assert.deepEqual(savedIndex.records[0].persons, ["Nicole"]);
    assert.deepEqual(savedIndex.records[1].persons, ["Nicole"]);
    assert.ok(savedIndex.records[1].searchTokens.includes("nicole"));
    assert.ok(savedIndex.records[1].searchTokens.includes("mamie"));
    assert.deepEqual(savedIndex.facets.persons, [{ name: "Nicole", count: 2 }]);

    // Verify hydrated workspace API payload
    const hydrated = buildFaceWorkspaceResponse();
    assert.equal(hydrated.persons.length, 1);
    assert.equal(hydrated.persons[0].photoCount, 2);
    assert.equal(hydrated.persons[0].referenceCount, 1);
    assert.equal(hydrated.stats.identifiedFacesCount, 2);
  } finally {
    if (prevDataPath === undefined) delete process.env.DATA_PATH;
    else process.env.DATA_PATH = prevDataPath;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
