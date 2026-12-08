import { Hono } from "hono";
import fs from "fs";
import path from "path";
import crypto from "crypto";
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
  verifyFaceApiAuth,
} from "@/lib/face-store";
import {
  DEFAULT_AUTO_TAG_THRESHOLD,
  DEFAULT_SUGGEST_THRESHOLD,
  deduplicateReferenceDescriptors,
  matchFaceToPersons,
  normalizeDescriptor,
  runAutoTagMatching,
} from "@/lib/face-recognition-math";
import type { AutoTagResultSummary, DetectedFaceRecord } from "@/lib/face-types";

const facesRoutes = new Hono();

const ALLOWED_MODEL_FILES = new Set<string>([
  "ssd_mobilenetv1_model-weights_manifest.json",
  "ssd_mobilenetv1_model.bin",
  "face_landmark_68_model-weights_manifest.json",
  "face_landmark_68_model.bin",
  "face_landmark_68_tiny_model-weights_manifest.json",
  "face_landmark_68_tiny_model.bin",
  "face_recognition_model-weights_manifest.json",
  "face_recognition_model.bin",
]);

function sanitizeAliases(raw: unknown, name: string): string[] {
  const list: string[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === "string") {
        const clean = item.trim().slice(0, 60);
        if (clean) list.push(clean.toLowerCase());
      }
    }
  } else if (typeof raw === "string") {
    for (const part of raw.split(",")) {
      const clean = part.trim().slice(0, 60);
      if (clean) list.push(clean.toLowerCase());
    }
  }
  const lowerName = name.trim().toLowerCase();
  if (lowerName && !list.includes(lowerName)) {
    list.unshift(lowerName);
  }
  return Array.from(new Set(list)).slice(0, 20);
}

function parseDescriptors(raw: unknown): number[][] {
  if (!Array.isArray(raw)) return [];
  const out: number[][] = [];
  for (const vec of raw) {
    if (!Array.isArray(vec) || vec.length !== 128) continue;
    const nums = vec.map(Number);
    if (nums.every((n) => Number.isFinite(n))) {
      const norm = normalizeDescriptor(nums);
      if (norm.length === 128) out.push(norm);
    }
    if (out.length >= 24) break;
  }
  return out;
}

// GET /api/faces
facesRoutes.get("/", async (c) => {
  const auth = await verifyFaceApiAuth(c.req.raw, false);
  if (!auth.ok) {
    return c.json({ error: auth.error }, auth.status as any);
  }

  try {
    const thresholdParam = c.req.query("clusterThreshold");
    const parsedThreshold = thresholdParam ? Number(thresholdParam) : undefined;
    const safeThreshold =
      parsedThreshold &&
      Number.isFinite(parsedThreshold) &&
      parsedThreshold >= 0.3 &&
      parsedThreshold <= 0.7
        ? parsedThreshold
        : undefined;

    const workspace = buildFaceWorkspaceResponse(safeThreshold);
    return c.json(workspace, 200, {
      "Cache-Control": "no-store, max-age=0",
    });
  } catch (err) {
    console.error("[api/faces] GET failed:", err);
    return c.json({ error: "Failed to load people & faces workspace." }, 500);
  }
});

// POST /api/faces/persons
facesRoutes.post("/persons", async (c) => {
  const auth = await verifyFaceApiAuth(c.req.raw, true);
  if (!auth.ok) {
    return c.json({ error: auth.error }, auth.status as any);
  }

  try {
    const body = await c.req.json();
    const name = typeof body?.name === "string" ? body.name.trim().slice(0, 80) : "";
    if (!name) {
      return c.json({ error: "Person name is required." }, 400);
    }

    const relation =
      typeof body?.relation === "string" ? body.relation.trim().slice(0, 80) : "";
    const birthDate =
      typeof body?.birthDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.birthDate.trim())
        ? body.birthDate.trim()
        : null;
    const aliases = sanitizeAliases(body?.aliases, name);
    const incomingDescriptors = parseDescriptors(body?.descriptors);

    const registry = loadPersonRegistryFile();
    const workspace = loadFaceWorkspaceFile();

    const existingByName = registry.persons.find(
      (p) => p.name.toLowerCase() === name.toLowerCase()
    );
    if (existingByName) {
      return c.json(
        { error: `A person named "${existingByName.name}" already exists.` },
        409
      );
    }

    const personId = createUniquePersonId(name, registry.persons);

    let avatarUrl: string | null = null;
    if (typeof body?.avatarDataUrl === "string" && body.avatarDataUrl.startsWith("data:image/")) {
      const saved = await saveFaceCropDataUrl(body.avatarDataUrl, `avatar_${personId}`);
      if (saved) {
        avatarUrl = saved.url;
        workspace.personAvatars[personId] = saved.url;
      }
    }

    registry.persons.push({
      id: personId,
      name,
      aliases,
      birthDate,
      isPrimary: false,
      relation: relation || undefined,
      avatarUrl,
    });

    if (incomingDescriptors.length > 0) {
      workspace.personDescriptors[personId] = deduplicateReferenceDescriptors(
        workspace.personDescriptors[personId] || [],
        incomingDescriptors
      );
    }

    await savePersonRegistryFile(registry);
    await saveFaceWorkspaceFile(workspace);
    await syncPersonRegistryToSearchIndex(registry);

    return c.json({
      personId,
      workspace: buildFaceWorkspaceResponse(),
    });
  } catch (err) {
    console.error("[api/faces/persons] POST failed:", err);
    return c.json({ error: "Failed to create person." }, 500);
  }
});

// PATCH /api/faces/persons
facesRoutes.patch("/persons", async (c) => {
  const auth = await verifyFaceApiAuth(c.req.raw, true);
  if (!auth.ok) {
    return c.json({ error: auth.error }, auth.status as any);
  }

  try {
    const body = await c.req.json();
    const id = typeof body?.id === "string" ? body.id.trim() : "";
    if (!id) {
      return c.json({ error: "Person id is required." }, 400);
    }

    const registry = loadPersonRegistryFile();
    const workspace = loadFaceWorkspaceFile();

    const person = registry.persons.find((p) => p.id === id);
    if (!person) {
      return c.json({ error: "Person not found." }, 404);
    }

    const previousName = person.name;

    if (typeof body?.name === "string" && body.name.trim()) {
      const nextName = body.name.trim().slice(0, 80);
      const conflict = registry.persons.find(
        (p) => p.id !== id && p.name.toLowerCase() === nextName.toLowerCase()
      );
      if (conflict) {
        return c.json(
          { error: `Another person named "${conflict.name}" already exists.` },
          409
        );
      }
      person.name = nextName;
    }

    if (body?.relation !== undefined) {
      person.relation =
        typeof body.relation === "string" && body.relation.trim()
          ? body.relation.trim().slice(0, 80)
          : undefined;
    }

    if (body?.birthDate !== undefined) {
      person.birthDate =
        typeof body.birthDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.birthDate.trim())
          ? body.birthDate.trim()
          : null;
    }

    if (body?.aliases !== undefined) {
      person.aliases = sanitizeAliases(body.aliases, person.name);
    }

    const incomingDescriptors = parseDescriptors(body?.addDescriptors);
    if (incomingDescriptors.length > 0) {
      workspace.personDescriptors[id] = deduplicateReferenceDescriptors(
        workspace.personDescriptors[id] || [],
        incomingDescriptors
      );
    }

    if (typeof body?.avatarDataUrl === "string" && body.avatarDataUrl.startsWith("data:image/")) {
      const saved = await saveFaceCropDataUrl(body.avatarDataUrl, `avatar_${id}`);
      if (saved) {
        person.avatarUrl = saved.url;
        workspace.personAvatars[id] = saved.url;
      }
    }

    if (previousName !== person.name) {
      for (const [photoKey, names] of Object.entries(registry.photoAssignments)) {
        if (!Array.isArray(names)) continue;
        if (names.includes(previousName)) {
          registry.photoAssignments[photoKey] = Array.from(
            new Set(names.map((n) => (n === previousName ? person.name : n)))
          ).sort((a, b) => a.localeCompare(b));
        }
      }
      for (const face of workspace.faces) {
        if (face.personId === id || face.personName === previousName) {
          face.personName = person.name;
        }
        if (face.suggestedPersonId === id || face.suggestedPersonName === previousName) {
          face.suggestedPersonName = person.name;
        }
      }
    }

    await savePersonRegistryFile(registry);
    await saveFaceWorkspaceFile(workspace);
    await syncPersonRegistryToSearchIndex(registry);

    return c.json({
      person,
      workspace: buildFaceWorkspaceResponse(),
    });
  } catch (err) {
    console.error("[api/faces/persons] PATCH failed:", err);
    return c.json({ error: "Failed to update person." }, 500);
  }
});

// DELETE /api/faces/persons
facesRoutes.delete("/persons", async (c) => {
  const auth = await verifyFaceApiAuth(c.req.raw, true);
  if (!auth.ok) {
    return c.json({ error: auth.error }, auth.status as any);
  }

  try {
    const id = (c.req.query("id") || "").trim();
    if (!id) {
      return c.json({ error: "Person id is required." }, 400);
    }

    const registry = loadPersonRegistryFile();
    const workspace = loadFaceWorkspaceFile();

    const target = registry.persons.find((p) => p.id === id);
    if (!target) {
      return c.json({ error: "Person not found." }, 404);
    }

    registry.persons = registry.persons.filter((p) => p.id !== id);
    delete workspace.personDescriptors[id];
    delete workspace.personAvatars[id];

    for (const [photoKey, names] of Object.entries(registry.photoAssignments)) {
      if (!Array.isArray(names)) continue;
      const filtered = names.filter((n) => n.toLowerCase() !== target.name.toLowerCase());
      if (filtered.length !== names.length) {
        registry.photoAssignments[photoKey] = filtered;
      }
    }

    for (const face of workspace.faces) {
      if (face.personId === id) {
        face.personId = null;
        face.personName = null;
        face.assignmentSource = "unassigned";
        face.matchDistance = null;
      }
      if (face.suggestedPersonId === id) {
        face.suggestedPersonId = null;
        face.suggestedPersonName = null;
        face.suggestedDistance = null;
        if (face.assignmentSource === "suggested") {
          face.assignmentSource = "unassigned";
        }
      }
    }

    await savePersonRegistryFile(registry);
    await saveFaceWorkspaceFile(workspace);
    await syncPersonRegistryToSearchIndex(registry);

    return c.json({
      deletedId: id,
      workspace: buildFaceWorkspaceResponse(),
    });
  } catch (err) {
    console.error("[api/faces/persons] DELETE failed:", err);
    return c.json({ error: "Failed to delete person." }, 500);
  }
});

// POST /api/faces/detections
interface IncomingFacePayload {
  box: { x: number; y: number; width: number; height: number };
  score: number;
  descriptor: number[];
  cropDataUrl?: string;
}

interface IncomingPhotoDetectionBatch {
  photoId: string;
  photoFilename: string;
  photoSrc: string;
  photoThumbSrc?: string;
  albumTitle?: string;
  categorySlug?: string;
  faces: IncomingFacePayload[];
}

facesRoutes.post("/detections", async (c) => {
  const auth = await verifyFaceApiAuth(c.req.raw, true);
  if (!auth.ok) {
    return c.json({ error: auth.error }, auth.status as any);
  }

  try {
    const body = await c.req.json();
    const items: IncomingPhotoDetectionBatch[] = Array.isArray(body?.items)
      ? body.items.slice(0, 40)
      : [];

    if (items.length === 0) {
      return c.json({ error: "No scanned photo detections provided." }, 400);
    }

    const registry = loadPersonRegistryFile();
    const workspace = loadFaceWorkspaceFile();
    const personNameById: Record<string, string> = {};
    for (const p of registry.persons) {
      personNameById[p.id] = p.name;
    }

    const scannedSet = new Set(workspace.scannedPhotoKeys);
    let addedFacesCount = 0;
    let autoMatchedCount = 0;
    const nowIso = new Date().toISOString();

    for (const item of items) {
      const photoFilename =
        typeof item?.photoFilename === "string" ? item.photoFilename.trim().slice(0, 260) : "";
      const photoId =
        typeof item?.photoId === "string" && item.photoId.trim()
          ? item.photoId.trim().slice(0, 260)
          : photoFilename;
      const photoSrc =
        typeof item?.photoSrc === "string" ? item.photoSrc.trim().slice(0, 500) : "";

      if (!photoFilename || !photoSrc) continue;

      workspace.faces = workspace.faces.filter(
        (f) =>
          !(
            (f.photoFilename === photoFilename || f.photoId === photoId) &&
            f.assignmentSource !== "manual"
          )
      );

      const rawFaces = Array.isArray(item.faces) ? item.faces.slice(0, 20) : [];

      for (let idx = 0; idx < rawFaces.length; idx++) {
        const rf = rawFaces[idx];
        if (!Array.isArray(rf?.descriptor) || rf.descriptor.length !== 128) continue;
        const nums = rf.descriptor.map(Number);
        if (!nums.every((n) => Number.isFinite(n))) continue;

        const normDesc = normalizeDescriptor(nums);
        if (normDesc.length !== 128) continue;

        const box = rf.box || { x: 0, y: 0, width: 0.2, height: 0.2 };
        const clampedBox = {
          x: Math.min(1, Math.max(0, Number(box.x) || 0)),
          y: Math.min(1, Math.max(0, Number(box.y) || 0)),
          width: Math.min(1, Math.max(0.01, Number(box.width) || 0.1)),
          height: Math.min(1, Math.max(0.01, Number(box.height) || 0.1)),
        };

        const faceHash = crypto
          .createHash("sha256")
          .update(`${photoFilename}:${idx}:${clampedBox.x.toFixed(3)}:${clampedBox.y.toFixed(3)}`)
          .digest("hex")
          .slice(0, 12);
        const faceId = `face_${faceHash}`;

        let cropFilename: string | null = null;
        let cropUrl: string | null = null;
        if (typeof rf.cropDataUrl === "string" && rf.cropDataUrl.startsWith("data:image/")) {
          const savedCrop = await saveFaceCropDataUrl(rf.cropDataUrl, `f_${faceHash}`);
          if (savedCrop) {
            cropFilename = savedCrop.filename;
            cropUrl = savedCrop.url;
          }
        }

        const matchDecision =
          Object.keys(workspace.personDescriptors).length > 0
            ? matchFaceToPersons(
                normDesc,
                workspace.personDescriptors,
                DEFAULT_AUTO_TAG_THRESHOLD,
                DEFAULT_SUGGEST_THRESHOLD
              )
            : { status: "unknown" as const, bestMatch: null, runnerUpDistance: null };

        const record: DetectedFaceRecord = {
          faceId,
          photoId,
          photoFilename,
          photoSrc,
          photoThumbSrc:
            typeof item.photoThumbSrc === "string" ? item.photoThumbSrc.slice(0, 500) : undefined,
          albumTitle: typeof item.albumTitle === "string" ? item.albumTitle.slice(0, 160) : "",
          categorySlug:
            typeof item.categorySlug === "string" ? item.categorySlug.slice(0, 80) : "",
          box: clampedBox,
          score: Math.min(1, Math.max(0, Number(rf.score) || 0.7)),
          descriptor: normDesc,
          cropFilename,
          cropUrl,
          clusterId: null,
          personId: null,
          personName: null,
          assignmentSource: "unassigned",
          matchDistance: null,
          suggestedPersonId: null,
          suggestedPersonName: null,
          suggestedDistance: null,
          scannedAt: nowIso,
        };

        if (matchDecision.status === "auto" && matchDecision.bestMatch) {
          record.personId = matchDecision.bestMatch.personId;
          record.personName =
            personNameById[matchDecision.bestMatch.personId] || matchDecision.bestMatch.personId;
          record.assignmentSource = "auto";
          record.matchDistance = matchDecision.bestMatch.distance;
          autoMatchedCount++;
        } else if (matchDecision.status === "suggested" && matchDecision.bestMatch) {
          record.assignmentSource = "suggested";
          record.suggestedPersonId = matchDecision.bestMatch.personId;
          record.suggestedPersonName =
            personNameById[matchDecision.bestMatch.personId] || matchDecision.bestMatch.personId;
          record.suggestedDistance = matchDecision.bestMatch.distance;
        }

        workspace.faces.push(record);
        addedFacesCount++;
      }

      scannedSet.add(photoFilename);
      scannedSet.add(photoId);
    }

    workspace.scannedPhotoKeys = Array.from(scannedSet);

    if (autoMatchedCount > 0) {
      mergeFaceAssignmentsIntoRegistry(registry, workspace.faces);
      await savePersonRegistryFile(registry);
      await syncPersonRegistryToSearchIndex(registry);
    }

    await saveFaceWorkspaceFile(workspace);

    return c.json({
      processedPhotos: items.length,
      addedFacesCount,
      autoMatchedCount,
      workspace: buildFaceWorkspaceResponse(),
    });
  } catch (err) {
    console.error("[api/faces/detections] POST failed:", err);
    return c.json({ error: "Failed to save face detections." }, 500);
  }
});

// DELETE /api/faces/detections
facesRoutes.delete("/detections", async (c) => {
  const auth = await verifyFaceApiAuth(c.req.raw, true);
  if (!auth.ok) {
    return c.json({ error: auth.error }, auth.status as any);
  }

  try {
    const workspace = loadFaceWorkspaceFile();
    workspace.scannedPhotoKeys = [];
    workspace.faces = workspace.faces.filter((f) => f.assignmentSource === "manual");
    await saveFaceWorkspaceFile(workspace);
    return c.json({
      reset: true,
      workspace: buildFaceWorkspaceResponse(),
    });
  } catch (err) {
    console.error("[api/faces/detections] DELETE failed:", err);
    return c.json({ error: "Failed to reset photo scan history." }, 500);
  }
});

// POST /api/faces/assign
facesRoutes.post("/assign", async (c) => {
  const auth = await verifyFaceApiAuth(c.req.raw, true);
  if (!auth.ok) {
    return c.json({ error: auth.error }, auth.status as any);
  }

  try {
    const body = await c.req.json();
    const action = typeof body?.action === "string" ? body.action : "";
    const clusterThreshold =
      typeof body?.clusterThreshold === "number" ? body.clusterThreshold : undefined;

    const registry = loadPersonRegistryFile();
    const workspace = loadFaceWorkspaceFile();

    const resolveOrCreatePerson = (): { id: string; name: string } | null => {
      if (typeof body?.personId === "string" && body.personId.trim()) {
        const found = registry.persons.find((p) => p.id === body.personId.trim());
        if (found) return { id: found.id, name: found.name };
      }
      if (typeof body?.newPersonName === "string" && body.newPersonName.trim()) {
        const cleanName = body.newPersonName.trim().slice(0, 80);
        const existing = registry.persons.find(
          (p) => p.name.toLowerCase() === cleanName.toLowerCase()
        );
        if (existing) return { id: existing.id, name: existing.name };

        const newId = createUniquePersonId(cleanName, registry.persons);
        const relation =
          typeof body?.newPersonRelation === "string"
            ? body.newPersonRelation.trim().slice(0, 80)
            : undefined;
        const aliases = [cleanName.toLowerCase()];
        if (typeof body?.newPersonAliases === "string") {
          for (const part of body.newPersonAliases.split(",")) {
            const a = part.trim().toLowerCase().slice(0, 60);
            if (a && !aliases.includes(a)) aliases.push(a);
          }
        }
        registry.persons.push({
          id: newId,
          name: cleanName,
          aliases,
          birthDate: null,
          isPrimary: false,
          relation,
          avatarUrl: null,
        });
        return { id: newId, name: cleanName };
      }
      return null;
    };

    if (action === "assign_cluster") {
      const target = resolveOrCreatePerson();
      if (!target) {
        return c.json(
          { error: "Select an existing person or enter a new person name." },
          400
        );
      }

      const faceIds: string[] = Array.isArray(body?.faceIds)
        ? body.faceIds.filter((x: unknown): x is string => typeof x === "string")
        : [];
      const legacyClusterId =
        typeof body?.legacyClusterId === "string" ? body.legacyClusterId.trim() : "";
      const photoFilenames: string[] = Array.isArray(body?.photoFilenames)
        ? body.photoFilenames.filter((x: unknown): x is string => typeof x === "string")
        : [];

      const enrolledDescriptors: number[][] = [];
      let firstCropUrl: string | null = null;

      if (faceIds.length > 0) {
        const idSet = new Set(faceIds);
        for (const face of workspace.faces) {
          if (idSet.has(face.faceId)) {
            face.personId = target.id;
            face.personName = target.name;
            face.assignmentSource = "manual";
            face.matchDistance = 0;
            face.suggestedPersonId = null;
            face.suggestedPersonName = null;
            face.suggestedDistance = null;
            face.clusterId = null;

            if (Array.isArray(face.descriptor) && face.descriptor.length === 128) {
              enrolledDescriptors.push(face.descriptor);
            }
            if (!firstCropUrl && face.cropUrl) {
              firstCropUrl = face.cropUrl;
            }
          }
        }
      }

      if (enrolledDescriptors.length > 0) {
        workspace.personDescriptors[target.id] = deduplicateReferenceDescriptors(
          workspace.personDescriptors[target.id] || [],
          enrolledDescriptors
        );
      }

      if (firstCropUrl && !workspace.personAvatars[target.id]) {
        workspace.personAvatars[target.id] = firstCropUrl;
      }

      if (legacyClusterId.startsWith("legacy-")) {
        workspace.legacyClusterResolutions[legacyClusterId] = {
          status: "assigned",
          personId: target.id,
          personName: target.name,
          updatedAt: new Date().toISOString(),
        };
      }

      for (const fname of photoFilenames) {
        const clean = fname.trim();
        if (!clean) continue;
        const current = Array.isArray(registry.photoAssignments[clean])
          ? registry.photoAssignments[clean]
          : [];
        if (!current.includes(target.name)) {
          registry.photoAssignments[clean] = [...current, target.name].sort((a, b) =>
            a.localeCompare(b)
          );
        }
      }

      mergeFaceAssignmentsIntoRegistry(registry, workspace.faces);
      await savePersonRegistryFile(registry);
      await saveFaceWorkspaceFile(workspace);
      await syncPersonRegistryToSearchIndex(registry);

      return c.json({
        assignedPerson: target,
        enrolledReferencesCount: (workspace.personDescriptors[target.id] || []).length,
        workspace: buildFaceWorkspaceResponse(clusterThreshold),
      });
    }

    if (action === "ignore_cluster") {
      const faceIds: string[] = Array.isArray(body?.faceIds)
        ? body.faceIds.filter((x: unknown): x is string => typeof x === "string")
        : [];
      const legacyClusterId =
        typeof body?.legacyClusterId === "string" ? body.legacyClusterId.trim() : "";

      if (faceIds.length > 0) {
        const idSet = new Set(faceIds);
        for (const face of workspace.faces) {
          if (idSet.has(face.faceId)) {
            face.personId = null;
            face.personName = null;
            face.assignmentSource = "ignored";
            face.suggestedPersonId = null;
            face.suggestedPersonName = null;
            face.suggestedDistance = null;
            face.clusterId = null;
          }
        }
      }

      if (legacyClusterId.startsWith("legacy-")) {
        workspace.legacyClusterResolutions[legacyClusterId] = {
          status: "ignored",
          updatedAt: new Date().toISOString(),
        };
      }

      await saveFaceWorkspaceFile(workspace);
      return c.json({
        ignored: true,
        workspace: buildFaceWorkspaceResponse(clusterThreshold),
      });
    }

    if (action === "assign_face") {
      const faceId = typeof body?.faceId === "string" ? body.faceId.trim() : "";
      const ignore = body?.ignore === true;
      const rejectSuggestion = body?.rejectSuggestion === true;

      const face = workspace.faces.find((f) => f.faceId === faceId);
      if (!face) {
        return c.json({ error: "Detected face not found." }, 404);
      }

      if (ignore) {
        face.personId = null;
        face.personName = null;
        face.assignmentSource = "ignored";
        face.suggestedPersonId = null;
        face.suggestedPersonName = null;
        face.suggestedDistance = null;
      } else if (rejectSuggestion) {
        face.personId = null;
        face.personName = null;
        face.assignmentSource = "unassigned";
        face.suggestedPersonId = null;
        face.suggestedPersonName = null;
        face.suggestedDistance = null;
      } else {
        const target = resolveOrCreatePerson();
        if (!target) {
          return c.json({ error: "Select a person or enter a new name." }, 400);
        }
        face.personId = target.id;
        face.personName = target.name;
        face.assignmentSource = "manual";
        face.matchDistance = 0;
        face.suggestedPersonId = null;
        face.suggestedPersonName = null;
        face.suggestedDistance = null;

        if (Array.isArray(face.descriptor) && face.descriptor.length === 128) {
          workspace.personDescriptors[target.id] = deduplicateReferenceDescriptors(
            workspace.personDescriptors[target.id] || [],
            [face.descriptor]
          );
        }
        if (face.cropUrl && !workspace.personAvatars[target.id]) {
          workspace.personAvatars[target.id] = face.cropUrl;
        }
      }

      mergeFaceAssignmentsIntoRegistry(registry, workspace.faces);
      await savePersonRegistryFile(registry);
      await saveFaceWorkspaceFile(workspace);
      await syncPersonRegistryToSearchIndex(registry);

      return c.json({
        workspace: buildFaceWorkspaceResponse(clusterThreshold),
      });
    }

    if (action === "set_photo_persons") {
      const photoFilename =
        typeof body?.photoFilename === "string" ? body.photoFilename.trim().slice(0, 260) : "";
      if (!photoFilename) {
        return c.json({ error: "photoFilename is required." }, 400);
      }

      const rawNames: string[] = Array.isArray(body?.personNames)
        ? body.personNames
            .filter((x: unknown): x is string => typeof x === "string")
            .map((s: string) => s.trim().slice(0, 80))
            .filter(Boolean)
        : [];

      const uniqueNames = Array.from(new Set(rawNames)).sort((a, b) => a.localeCompare(b));

      for (const pName of uniqueNames) {
        const exists = registry.persons.some(
          (p) => p.name.toLowerCase() === pName.toLowerCase()
        );
        if (!exists) {
          registry.persons.push({
            id: createUniquePersonId(pName, registry.persons),
            name: pName,
            aliases: [pName.toLowerCase()],
            birthDate: null,
            isPrimary: false,
          });
        }
      }

      registry.photoAssignments[photoFilename] = uniqueNames;

      await savePersonRegistryFile(registry);
      await syncPersonRegistryToSearchIndex(registry);

      return c.json({
        photoFilename,
        personNames: uniqueNames,
        workspace: buildFaceWorkspaceResponse(),
      });
    }

    return c.json({ error: "Unsupported assignment action." }, 400);
  } catch (err) {
    console.error("[api/faces/assign] POST failed:", err);
    return c.json({ error: "Failed to save face identification." }, 500);
  }
});

// POST /api/faces/auto-tag
facesRoutes.post("/auto-tag", async (c) => {
  const auth = await verifyFaceApiAuth(c.req.raw, true);
  if (!auth.ok) {
    return c.json({ error: auth.error }, auth.status as any);
  }

  try {
    const body = await c.req.json().catch(() => ({}));
    const rawThreshold = Number(body?.autoThreshold);
    const autoThreshold =
      Number.isFinite(rawThreshold) && rawThreshold >= 0.25 && rawThreshold <= 0.5
        ? rawThreshold
        : DEFAULT_AUTO_TAG_THRESHOLD;

    const suggestThreshold = Math.min(
      0.52,
      Math.max(autoThreshold + 0.06, DEFAULT_SUGGEST_THRESHOLD)
    );
    const reEvaluateAutoTags = body?.reEvaluateAutoTags === true;

    const registry = loadPersonRegistryFile();
    const workspace = loadFaceWorkspaceFile();

    const personNameById: Record<string, string> = {};
    for (const p of registry.persons) {
      personNameById[p.id] = p.name;
    }

    const result = runAutoTagMatching(
      workspace.faces,
      workspace.personDescriptors,
      personNameById,
      {
        autoThreshold,
        suggestThreshold,
        reEvaluateAutoTags,
      }
    );

    workspace.faces = result.updatedFaces;

    mergeFaceAssignmentsIntoRegistry(registry, workspace.faces);
    await savePersonRegistryFile(registry);
    await saveFaceWorkspaceFile(workspace);
    await syncPersonRegistryToSearchIndex(registry);

    const summary: AutoTagResultSummary = {
      autoTaggedFaces: result.autoTaggedFaces,
      autoTaggedPhotos: result.autoTaggedPhotoKeys.length,
      borderlineSuggestions: result.borderlineSuggestions,
      remainingUnknownFaces: result.remainingUnknownFaces,
      thresholdUsed: autoThreshold,
    };

    return c.json({
      summary,
      workspace: buildFaceWorkspaceResponse(),
    });
  } catch (err) {
    console.error("[api/faces/auto-tag] POST failed:", err);
    return c.json({ error: "Failed to run automatic face tagging." }, 500);
  }
});

// GET /api/faces/crops/:file
facesRoutes.get("/crops/:file", async (c) => {
  const auth = await verifyFaceApiAuth(c.req.raw, false);
  if (!auth.ok) {
    return c.json({ error: auth.error }, auth.status as any);
  }

  const filename = c.req.param("file") || "";
  const resolved = resolveSafeCropPath(filename);
  if (!resolved || !fs.existsSync(resolved)) {
    return c.json({ error: "Face crop not found." }, 404);
  }

  try {
    const buffer = await fs.promises.readFile(resolved);
    const ext = filename.split(".").pop()?.toLowerCase();
    const contentType =
      ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";

    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "private, max-age=86400",
      },
    });
  } catch {
    return c.json({ error: "Failed to read face crop." }, 500);
  }
});

// GET /api/faces/models/:file
facesRoutes.get("/models/:file", async (c) => {
  const auth = await verifyFaceApiAuth(c.req.raw, false);
  if (!auth.ok) {
    return c.json({ error: auth.error }, auth.status as any);
  }

  const filename = c.req.param("file") || "";
  if (!ALLOWED_MODEL_FILES.has(filename)) {
    return c.json({ error: "Model file not found." }, 404);
  }

  const candidateDirs = [
    path.resolve(process.cwd(), "public", "models", "face-api"),
    path.resolve(process.cwd(), "node_modules", "@vladmandic", "face-api", "model"),
  ];

  for (const baseDir of candidateDirs) {
    const resolved = path.resolve(baseDir, filename);
    if (!resolved.startsWith(baseDir + path.sep)) continue;
    if (fs.existsSync(resolved)) {
      try {
        const buffer = await fs.promises.readFile(resolved);
        const contentType = filename.endsWith(".json")
          ? "application/json; charset=utf-8"
          : "application/octet-stream";
        return new Response(new Uint8Array(buffer), {
          status: 200,
          headers: {
            "Content-Type": contentType,
            "Cache-Control": "private, max-age=31536000, immutable",
          },
        });
      } catch (err) {
        console.error("[api/faces/models] Failed reading model file:", err);
      }
    }
  }

  return c.json({ error: "Model weights unavailable." }, 404);
});

export default facesRoutes;
