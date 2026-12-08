import type {
  DetectedFaceRecord,
  PersonRegistryEntry,
} from "./face-types";
import type { SearchIndexData } from "./search-types";

/**
 * Calibrated Euclidean distance thresholds for L2-normalized (unit-length)
 * 128-D face-api.js / dlib ResNet-34 descriptors.
 *
 * Raw dlib ResNet-34 embeddings have L2 norm ~1.25–1.40, so the classic raw
 * decision boundary of 0.50–0.60 maps to ~0.37–0.45 on unit-normalized vectors:
 *   - <= 0.33 : Very high confidence same person (strict)
 *   - <= 0.38 : Same person across normal angles/lighting (balanced default)
 *   - 0.38–0.45: Borderline / aging / profile (review queue)
 *   - >  0.45 : Different person
 */
export const DEFAULT_AUTO_TAG_THRESHOLD = 0.38;
export const DEFAULT_SUGGEST_THRESHOLD = 0.45;
export const DEFAULT_CLUSTER_THRESHOLD = 0.38;
export const MAX_REFERENCE_DESCRIPTORS_PER_PERSON = 24;

/**
 * L2-normalizes a face embedding vector so distances are stable and well-scaled.
 */
export function normalizeDescriptor(vec: number[]): number[] {
  if (!Array.isArray(vec) || vec.length === 0) return [];
  let sumSq = 0;
  for (let i = 0; i < vec.length; i++) {
    const v = Number(vec[i]);
    if (!Number.isFinite(v)) return [];
    sumSq += v * v;
  }
  if (sumSq <= 1e-12) return vec.map(() => 0);
  const norm = Math.sqrt(sumSq);
  return vec.map((v) => v / norm);
}

/**
 * Computes Euclidean distance between two equal-length face descriptors.
 */
export function euclideanDistance(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return Number.POSITIVE_INFINITY;
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const diff = a[i] - b[i];
    sum += diff * diff;
  }
  return Math.sqrt(sum);
}

/**
 * Fast squared Euclidean distance with early exit when exceeding maxDistSq.
 */
function euclideanDistanceSqBounded(
  a: number[],
  b: number[],
  maxDistSq: number
): number {
  if (!a.length || a.length !== b.length) return Number.POSITIVE_INFINITY;
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const diff = a[i] - b[i];
    sum += diff * diff;
    if (sum > maxDistSq) return Number.POSITIVE_INFINITY;
  }
  return sum;
}

/**
 * Converts a unit-normalized face-api Euclidean distance into an intuitive 0..100 confidence score.
 */
export function distanceToConfidence(distance: number): number {
  if (!Number.isFinite(distance) || distance < 0) return 0;
  // 0.0 -> 100%, 0.25 -> ~91%, 0.38 -> ~78%, 0.45 -> ~67%, 0.68+ -> 0%
  const clamped = Math.min(1, Math.max(0, 1 - Math.pow(distance / 0.68, 2.0)));
  return Math.round(clamped * 100);
}

export interface PersonMatchCandidate {
  personId: string;
  distance: number;
  bestSingleDistance: number;
  confidence: number;
}

export interface FaceMatchDecision {
  status: "auto" | "suggested" | "unknown";
  bestMatch: PersonMatchCandidate | null;
  runnerUpDistance: number | null;
}

/**
 * Multi-reference face matching against all enrolled people.
 * Uses a blended score (best single reference + top-3 average when available)
 * so a person photographed across different ages, lighting, or angles matches
 * accurately while avoiding false positives when two family members look similar.
 */
export function matchFaceToPersons(
  descriptor: number[],
  personDescriptors: Record<string, number[][]>,
  autoThreshold = DEFAULT_AUTO_TAG_THRESHOLD,
  suggestThreshold = DEFAULT_SUGGEST_THRESHOLD
): FaceMatchDecision {
  if (!descriptor || descriptor.length === 0) {
    return { status: "unknown", bestMatch: null, runnerUpDistance: null };
  }

  const queryVec = normalizeDescriptor(descriptor);
  const candidates: PersonMatchCandidate[] = [];

  for (const [personId, refs] of Object.entries(personDescriptors)) {
    if (!Array.isArray(refs) || refs.length === 0) continue;

    const distances: number[] = [];
    for (const ref of refs) {
      if (!Array.isArray(ref) || ref.length !== queryVec.length) continue;
      const d = euclideanDistance(queryVec, ref);
      if (Number.isFinite(d)) distances.push(d);
    }

    if (distances.length === 0) continue;
    distances.sort((x, y) => x - y);

    const bestSingle = distances[0];
    const topK = distances.slice(0, Math.min(3, distances.length));
    const topKAvg = topK.reduce((acc, v) => acc + v, 0) / topK.length;
    const effectiveDistance = bestSingle * 0.7 + topKAvg * 0.3;

    candidates.push({
      personId,
      distance: Number(effectiveDistance.toFixed(4)),
      bestSingleDistance: Number(bestSingle.toFixed(4)),
      confidence: distanceToConfidence(effectiveDistance),
    });
  }

  if (candidates.length === 0) {
    return { status: "unknown", bestMatch: null, runnerUpDistance: null };
  }

  candidates.sort((a, b) => a.distance - b.distance);
  const best = candidates[0];
  const runnerUp = candidates.length > 1 ? candidates[1] : null;

  // Margin guard: if two different family members are nearly tied (within 0.025),
  // downgrade an auto-tag to a "suggested" review item so the user can confirm.
  const isAmbiguousTie =
    runnerUp !== null && runnerUp.distance - best.distance < 0.025;

  if (best.distance <= autoThreshold && !isAmbiguousTie) {
    return {
      status: "auto",
      bestMatch: best,
      runnerUpDistance: runnerUp ? runnerUp.distance : null,
    };
  }

  if (best.distance <= suggestThreshold) {
    return {
      status: "suggested",
      bestMatch: best,
      runnerUpDistance: runnerUp ? runnerUp.distance : null,
    };
  }

  return {
    status: "unknown",
    bestMatch: best,
    runnerUpDistance: runnerUp ? runnerUp.distance : null,
  };
}

/**
 * Keeps a diverse set of up to `maxRefs` reference descriptors per person,
 * skipping near-duplicate embeddings so reference slots capture different ages,
 * lighting, and angles.
 */
export function deduplicateReferenceDescriptors(
  existing: number[][],
  incoming: number[][],
  maxRefs = MAX_REFERENCE_DESCRIPTORS_PER_PERSON,
  minDiversityDistance = 0.12
): number[][] {
  const result: number[][] = [];
  const all = [...(existing || []), ...(incoming || [])];

  for (const raw of all) {
    if (!Array.isArray(raw) || raw.length === 0) continue;
    const norm = normalizeDescriptor(raw);
    if (norm.length === 0) continue;
    const isNearDuplicate = result.some(
      (kept) => kept.length === norm.length && euclideanDistance(kept, norm) < minDiversityDistance
    );
    if (!isNearDuplicate) {
      result.push(norm);
    }
    if (result.length >= maxRefs) break;
  }

  return result;
}

export interface ClusterableFaceInput {
  faceId: string;
  descriptor: number[];
  photoFilename: string;
  score?: number;
}

export interface ComputedFaceCluster {
  clusterId: string;
  faceIds: string[];
  centroid: number[];
}

/**
 * High-purity Complete-Linkage Agglomerative Clustering for unassigned photo faces.
 *
 * Why complete-linkage instead of greedy centroid clustering:
 * - Prevents "centroid drift" / snowballing where a single noisy face pulls a cluster's
 *   average toward the "average human face" and swallows unrelated family members.
 * - Guarantees EVERY pair of faces inside a cluster is within `distanceThreshold`
 *   (no transitive A -> B -> C chaining across different people).
 * - Guarantees two distinct faces from the same photo are never merged into one person.
 * - L2-normalizes final centroids so downstream hint matching stays accurate.
 */
export function clusterUnassignedFaces(
  faces: ClusterableFaceInput[],
  distanceThreshold = DEFAULT_CLUSTER_THRESHOLD
): ComputedFaceCluster[] {
  const validFaces = faces
    .filter((f) => Array.isArray(f.descriptor) && f.descriptor.length > 0)
    .map((f) => ({
      ...f,
      descriptor: normalizeDescriptor(f.descriptor),
    }))
    .filter((f) => f.descriptor.length > 0)
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || a.faceId.localeCompare(b.faceId));

  const n = validFaces.length;
  if (n === 0) return [];

  const thresholdSq = distanceThreshold * distanceThreshold;

  // Step 1: Collect only candidate edges within thresholdSq between different photos
  interface CandidateEdge {
    i: number;
    j: number;
    distSq: number;
  }
  const edges: CandidateEdge[] = [];

  for (let i = 0; i < n; i++) {
    const fi = validFaces[i];
    for (let j = i + 1; j < n; j++) {
      const fj = validFaces[j];
      if (fi.photoFilename === fj.photoFilename) continue;
      const dSq = euclideanDistanceSqBounded(fi.descriptor, fj.descriptor, thresholdSq);
      if (dSq <= thresholdSq) {
        edges.push({ i, j, distSq: dSq });
      }
    }
  }

  // Sort candidate edges closest-first (deterministic tie-break by indices)
  edges.sort((a, b) => a.distSq - b.distSq || a.i - b.i || a.j - b.j);

  // Step 2: Bottom-up agglomerative merge with strict complete-linkage & photo-disjointness
  const parent = new Int32Array(n);
  const members: number[][] = new Array(n);
  const photoSets: Set<string>[] = new Array(n);

  for (let i = 0; i < n; i++) {
    parent[i] = i;
    members[i] = [i];
    photoSets[i] = new Set([validFaces[i].photoFilename]);
  }

  const findRoot = (x: number): number => {
    let r = x;
    while (parent[r] !== r) r = parent[r];
    let curr = x;
    while (parent[curr] !== r) {
      const next = parent[curr];
      parent[curr] = r;
      curr = next;
    }
    return r;
  };

  for (const edge of edges) {
    const rootA = findRoot(edge.i);
    const rootB = findRoot(edge.j);
    if (rootA === rootB) continue;

    // Ensure smaller cluster is iterated over for faster checks
    const [big, small] =
      members[rootA].length >= members[rootB].length
        ? [rootA, rootB]
        : [rootB, rootA];

    // Constraint 1: No shared photos between clusters (same-photo faces are different people)
    let sharesPhoto = false;
    for (const photo of Array.from(photoSets[small])) {
      if (photoSets[big].has(photo)) {
        sharesPhoto = true;
        break;
      }
    }
    if (sharesPhoto) continue;

    // Constraint 2: Strict complete-linkage — EVERY pair across both clusters must be within threshold
    let violatesCompleteLinkage = false;
    const bigMembers = members[big];
    const smallMembers = members[small];

    for (let a = 0; a < smallMembers.length && !violatesCompleteLinkage; a++) {
      const descA = validFaces[smallMembers[a]].descriptor;
      for (let b = 0; b < bigMembers.length; b++) {
        const descB = validFaces[bigMembers[b]].descriptor;
        if (euclideanDistanceSqBounded(descA, descB, thresholdSq) > thresholdSq) {
          violatesCompleteLinkage = true;
          break;
        }
      }
    }

    if (violatesCompleteLinkage) continue;

    // Merge small into big
    parent[small] = big;
    for (const idx of smallMembers) bigMembers.push(idx);
    for (const photo of Array.from(photoSets[small])) photoSets[big].add(photo);
    members[small] = [];
    photoSets[small].clear();
  }

  // Step 3: Build final clusters with L2-normalized centroids
  const rawClusters: { faceIds: string[]; centroid: number[] }[] = [];

  for (let i = 0; i < n; i++) {
    if (parent[i] !== i || members[i].length === 0) continue;
    const idxs = members[i];
    const dim = validFaces[idxs[0]].descriptor.length;
    const sumVec = new Array<number>(dim).fill(0);
    const faceIds: string[] = [];

    for (const idx of idxs) {
      faceIds.push(validFaces[idx].faceId);
      const desc = validFaces[idx].descriptor;
      for (let d = 0; d < dim; d++) sumVec[d] += desc[d];
    }

    rawClusters.push({
      faceIds,
      centroid: normalizeDescriptor(sumVec),
    });
  }

  // Sort largest clusters first so most prominent family members appear at top of Phase 1
  rawClusters.sort(
    (a, b) =>
      b.faceIds.length - a.faceIds.length ||
      a.faceIds[0].localeCompare(b.faceIds[0])
  );

  return rawClusters.map((c, idx) => ({
    clusterId: `cluster-${idx + 1}`,
    faceIds: c.faceIds,
    centroid: c.centroid,
  }));
}

export interface AutoTagRunOptions {
  autoThreshold?: number;
  suggestThreshold?: number;
  reEvaluateAutoTags?: boolean;
}

export interface AutoTagRunOutput {
  updatedFaces: DetectedFaceRecord[];
  autoTaggedFaces: number;
  autoTaggedPhotoKeys: string[];
  borderlineSuggestions: number;
  remainingUnknownFaces: number;
}

/**
 * Pure Phase 2 auto-tagging pass.
 * Never overwrites manual user assignments or explicitly ignored faces.
 */
export function runAutoTagMatching(
  faces: DetectedFaceRecord[],
  personDescriptors: Record<string, number[][]>,
  personNameById: Record<string, string>,
  options: AutoTagRunOptions = {}
): AutoTagRunOutput {
  const autoThreshold = options.autoThreshold ?? DEFAULT_AUTO_TAG_THRESHOLD;
  const suggestThreshold = Math.max(
    autoThreshold + 0.05,
    options.suggestThreshold ?? DEFAULT_SUGGEST_THRESHOLD
  );
  const reEvaluateAutoTags = options.reEvaluateAutoTags ?? false;

  let autoTaggedFaces = 0;
  let borderlineSuggestions = 0;
  let remainingUnknownFaces = 0;
  const autoTaggedPhotoSet = new Set<string>();

  const updatedFaces = faces.map((face) => {
    // Respect manual identifications and ignored faces unconditionally
    if (face.assignmentSource === "manual" || face.assignmentSource === "ignored") {
      return face;
    }

    // Keep existing auto-tags unless re-evaluation was explicitly requested
    if (face.assignmentSource === "auto" && !reEvaluateAutoTags) {
      return face;
    }

    const decision = matchFaceToPersons(
      face.descriptor,
      personDescriptors,
      autoThreshold,
      suggestThreshold
    );

    if (decision.status === "auto" && decision.bestMatch) {
      const pId = decision.bestMatch.personId;
      const pName = personNameById[pId] || pId;
      autoTaggedFaces++;
      autoTaggedPhotoSet.add(face.photoFilename);
      return {
        ...face,
        personId: pId,
        personName: pName,
        assignmentSource: "auto" as const,
        matchDistance: decision.bestMatch.distance,
        suggestedPersonId: null,
        suggestedPersonName: null,
        suggestedDistance: null,
        clusterId: null,
      };
    }

    if (decision.status === "suggested" && decision.bestMatch) {
      const pId = decision.bestMatch.personId;
      const pName = personNameById[pId] || pId;
      borderlineSuggestions++;
      return {
        ...face,
        personId: null,
        personName: null,
        assignmentSource: "suggested" as const,
        matchDistance: null,
        suggestedPersonId: pId,
        suggestedPersonName: pName,
        suggestedDistance: decision.bestMatch.distance,
      };
    }

    remainingUnknownFaces++;
    return {
      ...face,
      personId: null,
      personName: null,
      assignmentSource: "unassigned" as const,
      matchDistance: null,
      suggestedPersonId: null,
      suggestedPersonName: null,
      suggestedDistance: null,
    };
  });

  return {
    updatedFaces,
    autoTaggedFaces,
    autoTaggedPhotoKeys: Array.from(autoTaggedPhotoSet),
    borderlineSuggestions,
    remainingUnknownFaces,
  };
}

/**
 * Pure search index synchronization helper.
 * Applies the latest photoAssignments (from person-registry.json) to every photo
 * record in SearchIndexData and rebuilds facets.persons & searchTokens so searching
 * by person name or alias works immediately. Video records remain untouched.
 */
export function applyPersonAssignmentsToSearchIndex(
  index: SearchIndexData,
  photoAssignments: Record<string, string[]>,
  persons: PersonRegistryEntry[]
): SearchIndexData {
  const aliasMap = new Map<string, string[]>();
  for (const p of persons) {
    aliasMap.set(
      p.name.toLowerCase(),
      (p.aliases || []).map((a) => a.toLowerCase().trim()).filter(Boolean)
    );
  }

  const personCounts: Record<string, number> = {};

  const updatedRecords = (index.records || []).map((record) => {
    // Phase 1 & 2 face recognition targets photos only; preserve video metadata as-is
    if (record.type === "video") {
      for (const p of record.persons || []) {
        personCounts[p] = (personCounts[p] || 0) + 1;
      }
      return record;
    }

    const assignedById = photoAssignments[record.id];
    const assignedByFilename = photoAssignments[record.filename];
    const hasExplicitAssignment =
      assignedById !== undefined || assignedByFilename !== undefined;

    let nextPersons: string[];
    if (hasExplicitAssignment) {
      const merged = new Set<string>();
      for (const name of [...(assignedById || []), ...(assignedByFilename || [])]) {
        const clean = name.trim();
        if (clean) merged.add(clean);
      }
      nextPersons = Array.from(merged).sort((a, b) => a.localeCompare(b));
    } else {
      nextPersons = Array.isArray(record.persons) ? [...record.persons] : [];
    }

    for (const p of nextPersons) {
      personCounts[p] = (personCounts[p] || 0) + 1;
    }

    // Rebuild searchTokens cleanly so removed person names don't linger in tokens
    const oldPersonTokens = new Set<string>();
    for (const oldP of record.persons || []) {
      oldPersonTokens.add(oldP.toLowerCase());
      for (const al of aliasMap.get(oldP.toLowerCase()) || []) {
        oldPersonTokens.add(al);
      }
    }

    const tokenSet = new Set<string>(
      (record.searchTokens || []).filter((t) => !oldPersonTokens.has(t.toLowerCase()))
    );

    for (const p of nextPersons) {
      tokenSet.add(p.toLowerCase());
      for (const al of aliasMap.get(p.toLowerCase()) || []) {
        tokenSet.add(al);
      }
    }

    return {
      ...record,
      persons: nextPersons,
      personCount: nextPersons.length,
      searchTokens: Array.from(tokenSet),
    };
  });

  const nextPersonFacets = Object.entries(personCounts)
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  return {
    ...index,
    generatedAt: new Date().toISOString(),
    facets: {
      ...index.facets,
      persons: nextPersonFacets,
    },
    records: updatedRecords,
  };
}

/**
 * Generates a URL-safe slug ID from a person's display name.
 */
export function slugifyPersonId(name: string): string {
  const base = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base || `person-${Date.now()}`;
}
