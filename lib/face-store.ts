import fs from "fs";
import path from "path";
import crypto from "crypto";
import { isRequestAuthenticated } from "@/lib/auth";
import { invalidateSearchIndexCache } from "@/lib/search-cache";
import { clearSearchIndexMemoryCache } from "@/lib/search-index-loader";
import type { SearchIndexData } from "@/lib/search-types";
import type {
  BorderlineMatchReview,
  DetectedFaceRecord,
  FaceClusterSummary,
  FaceWorkspaceFile,
  FaceWorkspaceResponse,
  LegacyClusterItem,
  PersonRegistryEntry,
  PersonRegistryFile,
  PersonSummary,
} from "./face-types";
import {
  applyPersonAssignmentsToSearchIndex,
  clusterUnassignedFaces,
  DEFAULT_AUTO_TAG_THRESHOLD,
  DEFAULT_CLUSTER_THRESHOLD,
  DEFAULT_SUGGEST_THRESHOLD,
  distanceToConfidence,
  matchFaceToPersons,
  slugifyPersonId,
} from "./face-recognition-math";

const MAX_CROP_BYTES = 200 * 1024; // 200 KB max per cropped face thumbnail
const SAFE_CROP_FILENAME_RE = /^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/;
const DATA_URL_IMAGE_RE = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/;

export function getDataDirectory(): string {
  if (process.env.DATA_PATH && fs.existsSync(process.env.DATA_PATH)) {
    return path.resolve(process.env.DATA_PATH);
  }
  const cwdData = path.resolve(process.cwd(), "public", "data");
  if (!fs.existsSync(cwdData)) {
    fs.mkdirSync(cwdData, { recursive: true });
  }
  return cwdData;
}

export function getFaceCropsDirectory(): string {
  const dir = path.resolve(getDataDirectory(), "faces");
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

export function resolveSafeCropPath(filename: string): string | null {
  if (!SAFE_CROP_FILENAME_RE.test(filename)) return null;
  const baseDir = getFaceCropsDirectory();
  const resolved = path.resolve(baseDir, filename);
  if (!resolved.startsWith(baseDir + path.sep)) return null;
  return resolved;
}

/**
 * Defense-in-depth authentication and same-origin check for /api/faces/* routes.
 * Supports both HttpOnly session cookies and Authorization: Bearer tokens.
 */
export async function verifyFaceApiAuth(
  req: Request,
  isMutation = false
): Promise<{ ok: boolean; status: number; error?: string }> {
  const valid = await isRequestAuthenticated(req);
  if (!valid) {
    return {
      ok: false,
      status: 401,
      error: "Unauthorized. Please log in to manage people and faces.",
    };
  }

  // Only enforce same-origin check for browser cookie mutations (Bearer API clients are immune to CSRF)
  const hasBearer = Boolean(req.headers.get("authorization")?.match(/^Bearer\s+/i));
  if (isMutation && !hasBearer) {
    const origin = req.headers.get("origin");
    if (origin) {
      const forwardedHost = req.headers.get("x-forwarded-host") || req.headers.get("host");
      if (forwardedHost) {
        try {
          const originHost = new URL(origin).host.toLowerCase();
          const expectedHost = forwardedHost.split(",")[0].trim().toLowerCase();
          if (originHost !== expectedHost) {
            return {
              ok: false,
              status: 403,
              error: "Cross-origin mutation rejected.",
            };
          }
        } catch {
          return {
            ok: false,
            status: 403,
            error: "Invalid request origin.",
          };
        }
      }
    }
  }

  return { ok: true, status: 200 };
}

async function writeJsonAtomic(filePath: string, data: unknown): Promise<void> {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpPath = `${filePath}.tmp.${Date.now()}.${crypto.randomBytes(4).toString("hex")}`;
  await fs.promises.writeFile(tmpPath, JSON.stringify(data, null, 2), "utf-8");
  await fs.promises.rename(tmpPath, filePath);
}

export function loadPersonRegistryFile(): PersonRegistryFile {
  const registryPath = path.join(getDataDirectory(), "person-registry.json");
  if (fs.existsSync(registryPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(registryPath, "utf-8"));
      return {
        version: typeof parsed.version === "string" ? parsed.version : "2.0",
        updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : new Date().toISOString(),
        persons: Array.isArray(parsed.persons) ? parsed.persons : [],
        photoAssignments:
          parsed.photoAssignments && typeof parsed.photoAssignments === "object"
            ? parsed.photoAssignments
            : {},
      };
    } catch (err) {
      console.error("[face-store] Failed to parse person-registry.json:", err);
    }
  }
  return {
    version: "2.0",
    updatedAt: new Date().toISOString(),
    persons: [],
    photoAssignments: {},
  };
}

export async function savePersonRegistryFile(registry: PersonRegistryFile): Promise<void> {
  const registryPath = path.join(getDataDirectory(), "person-registry.json");
  registry.updatedAt = new Date().toISOString();
  await writeJsonAtomic(registryPath, registry);
}

export function loadFaceWorkspaceFile(): FaceWorkspaceFile {
  const workspacePath = path.join(getDataDirectory(), "face-workspace.json");
  if (fs.existsSync(workspacePath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(workspacePath, "utf-8"));
      return {
        version: typeof parsed.version === "string" ? parsed.version : "1.0",
        updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : new Date().toISOString(),
        descriptorModel: "face-api-resnet34",
        scannedPhotoKeys: Array.isArray(parsed.scannedPhotoKeys) ? parsed.scannedPhotoKeys : [],
        personDescriptors:
          parsed.personDescriptors && typeof parsed.personDescriptors === "object"
            ? parsed.personDescriptors
            : {},
        personAvatars:
          parsed.personAvatars && typeof parsed.personAvatars === "object"
            ? parsed.personAvatars
            : {},
        faces: Array.isArray(parsed.faces) ? parsed.faces : [],
        legacyClusterResolutions:
          parsed.legacyClusterResolutions && typeof parsed.legacyClusterResolutions === "object"
            ? parsed.legacyClusterResolutions
            : {},
      };
    } catch (err) {
      console.error("[face-store] Failed to parse face-workspace.json:", err);
    }
  }
  return {
    version: "1.0",
    updatedAt: new Date().toISOString(),
    descriptorModel: "face-api-resnet34",
    scannedPhotoKeys: [],
    personDescriptors: {},
    personAvatars: {},
    faces: [],
    legacyClusterResolutions: {},
  };
}

export async function saveFaceWorkspaceFile(workspace: FaceWorkspaceFile): Promise<void> {
  const workspacePath = path.join(getDataDirectory(), "face-workspace.json");
  workspace.updatedAt = new Date().toISOString();
  await writeJsonAtomic(workspacePath, workspace);
}

export function loadLegacyUnrecognizedClusters(): LegacyClusterItem[] {
  const legacyPath = path.join(getDataDirectory(), "unrecognized-face-clusters.json");
  if (!fs.existsSync(legacyPath)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(legacyPath, "utf-8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Validates and persists a cropped face JPEG/PNG/WebP data URL into public/data/faces/.
 * Returns the sanitized filename and serving API URL, or null if invalid.
 */
export async function saveFaceCropDataUrl(
  dataUrl: string,
  prefix = "crop"
): Promise<{ filename: string; url: string } | null> {
  if (typeof dataUrl !== "string") return null;
  const match = dataUrl.match(DATA_URL_IMAGE_RE);
  if (!match) return null;

  const rawExt = match[1] === "jpeg" ? "jpg" : match[1];
  const base64Body = match[2];
  const buf = Buffer.from(base64Body, "base64");
  if (buf.length === 0 || buf.length > MAX_CROP_BYTES) return null;

  const safePrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24) || "crop";
  const hash = crypto.createHash("sha256").update(buf).digest("hex").slice(0, 14);
  const filename = `${safePrefix}_${hash}.${rawExt}`;
  const resolved = resolveSafeCropPath(filename);
  if (!resolved) return null;

  await fs.promises.writeFile(resolved, buf);
  return {
    filename,
    url: `/api/faces/crops/${encodeURIComponent(filename)}`,
  };
}

/**
 * Recomputes photoAssignments in person-registry.json for photos that have detected faces,
 * preserving manual assignments on photos that haven't been face-scanned yet.
 */
export function mergeFaceAssignmentsIntoRegistry(
  registry: PersonRegistryFile,
  faces: DetectedFaceRecord[]
): void {
  const personNameById = new Map(registry.persons.map((p) => [p.id, p.name]));

  // Group confirmed (manual or auto) face assignments by photo filename
  const byPhoto = new Map<string, Set<string>>();
  for (const face of faces) {
    if (
      (face.assignmentSource === "manual" || face.assignmentSource === "auto") &&
      (face.personId || face.personName)
    ) {
      const canonicalName =
        (face.personId ? personNameById.get(face.personId) : null) || face.personName;
      if (!canonicalName) continue;
      if (!byPhoto.has(face.photoFilename)) {
        byPhoto.set(face.photoFilename, new Set());
      }
      byPhoto.get(face.photoFilename)!.add(canonicalName);
    }
  }

  for (const [filename, namesSet] of Array.from(byPhoto.entries())) {
    const existing = Array.isArray(registry.photoAssignments[filename])
      ? registry.photoAssignments[filename]
      : [];
    const merged = new Set<string>(existing);
    for (const name of Array.from(namesSet)) {
      merged.add(name);
    }
    registry.photoAssignments[filename] = Array.from(merged).sort((a, b) =>
      a.localeCompare(b)
    );
  }
}

/**
 * Applies the latest person-registry.json assignments into public/data/search-index.json
 * and invalidates the in-memory search index cache so name search updates immediately.
 */
export async function syncPersonRegistryToSearchIndex(
  registry: PersonRegistryFile
): Promise<boolean> {
  const indexPath = path.join(getDataDirectory(), "search-index.json");
  let synced = false;

  if (fs.existsSync(indexPath)) {
    try {
      const raw = await fs.promises.readFile(indexPath, "utf-8");
      const currentIndex: SearchIndexData = JSON.parse(raw);
      const updatedIndex = applyPersonAssignmentsToSearchIndex(
        currentIndex,
        registry.photoAssignments,
        registry.persons
      );
      await writeJsonAtomic(indexPath, updatedIndex);
      synced = true;
    } catch (err) {
      console.error("[face-store] Failed to sync search-index.json:", err);
    }
  }

  clearSearchIndexMemoryCache();
  invalidateSearchIndexCache();
  return synced;
}

/**
 * Ensures a unique person ID when creating a new person.
 */
export function createUniquePersonId(
  name: string,
  existingPersons: PersonRegistryEntry[]
): string {
  const existingIds = new Set(existingPersons.map((p) => p.id.toLowerCase()));
  const base = slugifyPersonId(name);
  if (!existingIds.has(base)) return base;
  let counter = 2;
  while (existingIds.has(`${base}-${counter}`)) {
    counter++;
  }
  return `${base}-${counter}`;
}

/**
 * Builds the complete hydrated workspace payload for GET /api/faces and mutation responses.
 */
export function buildFaceWorkspaceResponse(
  clusterThreshold?: number
): FaceWorkspaceResponse {
  const effectiveClusterThreshold =
    typeof clusterThreshold === "number" &&
    Number.isFinite(clusterThreshold) &&
    clusterThreshold >= 0.25 &&
    clusterThreshold <= 0.50
      ? clusterThreshold
      : DEFAULT_CLUSTER_THRESHOLD;

  const registry = loadPersonRegistryFile();
  const workspace = loadFaceWorkspaceFile();
  const legacyClusters = loadLegacyUnrecognizedClusters();

  // Also load search-index.json thumbnail lookup & photo counts for rich previews
  const thumbByFilename = new Map<string, { thumbSrc?: string; albumTitle?: string }>();
  const indexPhotoCountByPerson = new Map<string, Set<string>>();

  const indexPath = path.join(getDataDirectory(), "search-index.json");
  if (fs.existsSync(indexPath)) {
    try {
      const idx: SearchIndexData = JSON.parse(fs.readFileSync(indexPath, "utf-8"));
      for (const rec of idx.records || []) {
        if (rec.type === "photo") {
          thumbByFilename.set(rec.filename, {
            thumbSrc: rec.thumbSrc || rec.src,
            albumTitle: rec.eventTitle,
          });
          for (const personName of rec.persons || []) {
            const key = personName.toLowerCase();
            if (!indexPhotoCountByPerson.has(key)) {
              indexPhotoCountByPerson.set(key, new Set());
            }
            indexPhotoCountByPerson.get(key)!.add(rec.filename);
          }
        }
      }
    } catch {}
  }

  // Merge photoAssignments into per-person photo sets
  const photoSetByPerson = new Map<string, Set<string>>();
  for (const [key, set] of Array.from(indexPhotoCountByPerson.entries())) {
    photoSetByPerson.set(key, new Set(set));
  }
  for (const [photoKey, names] of Object.entries(registry.photoAssignments || {})) {
    if (!Array.isArray(names)) continue;
    for (const name of names) {
      const key = name.toLowerCase();
      if (!photoSetByPerson.has(key)) {
        photoSetByPerson.set(key, new Set());
      }
      photoSetByPerson.get(key)!.add(photoKey);
    }
  }

  // Gather per-person stats & sample face crops from detected faces
  const manualCountByPersonId = new Map<string, number>();
  const autoCountByPersonId = new Map<string, number>();
  const cropsByPersonId = new Map<string, string[]>();

  for (const face of workspace.faces) {
    if (!face.personId) continue;
    if (face.assignmentSource === "manual") {
      manualCountByPersonId.set(
        face.personId,
        (manualCountByPersonId.get(face.personId) || 0) + 1
      );
    } else if (face.assignmentSource === "auto") {
      autoCountByPersonId.set(
        face.personId,
        (autoCountByPersonId.get(face.personId) || 0) + 1
      );
    }
    if (face.cropUrl) {
      const list = cropsByPersonId.get(face.personId) || [];
      if (list.length < 6 && !list.includes(face.cropUrl)) {
        list.push(face.cropUrl);
        cropsByPersonId.set(face.personId, list);
      }
    }
  }

  const personNameById: Record<string, string> = {};
  const persons: PersonSummary[] = registry.persons.map((p) => {
    personNameById[p.id] = p.name;
    const descriptors = workspace.personDescriptors[p.id] || [];
    const sampleCrops = cropsByPersonId.get(p.id) || [];
    const avatarUrl =
      workspace.personAvatars[p.id] || p.avatarUrl || sampleCrops[0] || null;
    const photosSet = photoSetByPerson.get(p.name.toLowerCase());

    return {
      ...p,
      avatarUrl,
      photoCount: photosSet ? photosSet.size : 0,
      referenceCount: descriptors.length,
      autoTaggedCount: autoCountByPersonId.get(p.id) || 0,
      manualTaggedCount: manualCountByPersonId.get(p.id) || 0,
      sampleCropUrls: sampleCrops,
    };
  });

  persons.sort((a, b) => b.photoCount - a.photoCount || a.name.localeCompare(b.name));

  // Build live clusters from unassigned faces
  const unassignedFaces = workspace.faces.filter(
    (f) => f.assignmentSource === "unassigned" || f.assignmentSource === "suggested"
  );

  const computedClusters = clusterUnassignedFaces(
    unassignedFaces.map((f) => ({
      faceId: f.faceId,
      descriptor: f.descriptor,
      photoFilename: f.photoFilename,
      score: f.score,
    })),
    effectiveClusterThreshold
  );

  const faceById = new Map(workspace.faces.map((f) => [f.faceId, f]));

  const liveClusterSummaries: FaceClusterSummary[] = computedClusters.map((c) => {
    const memberFaces = c.faceIds
      .map((id) => faceById.get(id))
      .filter((f): f is DetectedFaceRecord => Boolean(f));

    const uniquePhotos = Array.from(new Set(memberFaces.map((f) => f.photoFilename)));
    const uniqueAlbums = Array.from(
      new Set(memberFaces.map((f) => f.albumTitle).filter(Boolean))
    );
    const sampleCrops = memberFaces
      .map((f) => f.cropUrl)
      .filter((u): u is string => Boolean(u))
      .slice(0, 6);

    const facesPreview = memberFaces.map((f) => ({
      faceId: f.faceId,
      cropUrl: f.cropUrl || null,
      photoFilename: f.photoFilename,
      albumTitle: f.albumTitle,
      score: f.score,
    }));

    const samplePhotos = uniquePhotos.slice(0, 4).map((fname) => {
      const f = memberFaces.find((mf) => mf.photoFilename === fname);
      return {
        filename: fname,
        albumTitle: f?.albumTitle,
        thumbSrc: f?.photoThumbSrc || f?.photoSrc,
      };
    });

    // Check if the cluster centroid is close to an already-enrolled person as a helpful hint
    let suggestedPersonId: string | null = null;
    let suggestedPersonName: string | null = null;
    let suggestedConfidence: number | null = null;

    if (Object.keys(workspace.personDescriptors).length > 0 && c.centroid.length > 0) {
      const hint = matchFaceToPersons(
        c.centroid,
        workspace.personDescriptors,
        DEFAULT_AUTO_TAG_THRESHOLD,
        DEFAULT_SUGGEST_THRESHOLD
      );
      if (hint.bestMatch && hint.bestMatch.distance <= DEFAULT_SUGGEST_THRESHOLD) {
        suggestedPersonId = hint.bestMatch.personId;
        suggestedPersonName = personNameById[hint.bestMatch.personId] || hint.bestMatch.personId;
        suggestedConfidence = hint.bestMatch.confidence;
      }
    }

    return {
      clusterId: c.clusterId,
      source: "live-scan",
      faceCount: memberFaces.length,
      photoCount: uniquePhotos.length,
      faceIds: c.faceIds,
      faces: facesPreview,
      photoFilenames: uniquePhotos,
      sampleCropUrls: sampleCrops,
      samplePhotos,
      albums: uniqueAlbums,
      suggestedPersonId,
      suggestedPersonName,
      suggestedConfidence,
      status: "pending",
    };
  });

  // Include unresolved legacy clusters from unrecognized-face-clusters.json
  // when no live scan has replaced them yet, so existing archive clusters can also be labeled in Phase 1
  const legacyClusterSummaries: FaceClusterSummary[] = [];
  for (const legacy of legacyClusters) {
    const legacyId = `legacy-${legacy.cluster_id}`;
    const resolution = workspace.legacyClusterResolutions[legacyId];
    if (resolution && (resolution.status === "assigned" || resolution.status === "ignored")) {
      continue;
    }

    const samplePhotos = (legacy.sample_photos || []).map((fname) => {
      const meta = thumbByFilename.get(fname);
      return {
        filename: fname,
        albumTitle: meta?.albumTitle || legacy.albums?.[0],
        thumbSrc: meta?.thumbSrc,
      };
    });

    legacyClusterSummaries.push({
      clusterId: legacyId,
      source: "legacy-import",
      faceCount: legacy.count || legacy.photos_count || samplePhotos.length,
      photoCount: legacy.photos_count || samplePhotos.length,
      faceIds: [],
      faces: [],
      photoFilenames: legacy.sample_photos || [],
      sampleCropUrls: [],
      samplePhotos,
      albums: legacy.albums || [],
      suggestedPersonId: null,
      suggestedPersonName: null,
      suggestedConfidence: null,
      status: "pending",
    });
  }

  const clusters = [...liveClusterSummaries, ...legacyClusterSummaries];

  // Build Phase 2 borderline review queue
  const borderlineReviews: BorderlineMatchReview[] = workspace.faces
    .filter(
      (f) =>
        f.assignmentSource === "suggested" &&
        f.suggestedPersonId &&
        typeof f.suggestedDistance === "number"
    )
    .map((f) => ({
      faceId: f.faceId,
      photoId: f.photoId,
      photoFilename: f.photoFilename,
      photoThumbSrc: f.photoThumbSrc || f.photoSrc,
      albumTitle: f.albumTitle,
      cropUrl: f.cropUrl || null,
      suggestedPersonId: f.suggestedPersonId!,
      suggestedPersonName:
        personNameById[f.suggestedPersonId!] || f.suggestedPersonName || f.suggestedPersonId!,
      distance: f.suggestedDistance!,
      confidence: distanceToConfidence(f.suggestedDistance!),
    }))
    .sort((a, b) => b.confidence - a.confidence);

  const taggedPhotoSet = new Set<string>();
  for (const [fname, names] of Object.entries(registry.photoAssignments || {})) {
    if (Array.isArray(names) && names.length > 0) taggedPhotoSet.add(fname);
  }
  for (const set of Array.from(indexPhotoCountByPerson.values())) {
    for (const fname of Array.from(set)) taggedPhotoSet.add(fname);
  }

  const identifiedFacesCount = workspace.faces.filter(
    (f) => f.assignmentSource === "manual" || f.assignmentSource === "auto"
  ).length;
  const ignoredFacesCount = workspace.faces.filter(
    (f) => f.assignmentSource === "ignored"
  ).length;

  const enrolledPersonsCount = persons.filter((p) => p.referenceCount > 0).length;

  return {
    persons,
    clusters,
    borderlineReviews,
    photoAssignments: registry.photoAssignments,
    scannedPhotoKeys: workspace.scannedPhotoKeys,
    stats: {
      totalRegisteredPersons: persons.length,
      enrolledPersonsCount,
      totalTaggedPhotos: taggedPhotoSet.size,
      scannedPhotosCount: workspace.scannedPhotoKeys.length,
      detectedFacesCount: workspace.faces.length,
      identifiedFacesCount,
      pendingClustersCount: clusters.length,
      borderlineSuggestionsCount: borderlineReviews.length,
      ignoredFacesCount,
    },
    updatedAt: workspace.updatedAt || registry.updatedAt,
  };
}
