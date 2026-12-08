export interface NormalizedFaceBox {
  /** Normalized coordinates relative to original image dimensions (0..1) */
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PersonRegistryEntry {
  id: string;
  name: string;
  aliases: string[];
  birthDate: string | null;
  isPrimary?: boolean;
  relation?: string;
  avatarUrl?: string | null;
}

export interface PersonRegistryFile {
  version: string;
  updatedAt: string;
  persons: PersonRegistryEntry[];
  photoAssignments: Record<string, string[]>;
}

export interface PersonSummary extends PersonRegistryEntry {
  photoCount: number;
  referenceCount: number;
  autoTaggedCount: number;
  manualTaggedCount: number;
  sampleCropUrls: string[];
}

export type FaceAssignmentSource =
  | "manual"
  | "auto"
  | "suggested"
  | "ignored"
  | "unassigned";

export interface DetectedFaceRecord {
  faceId: string;
  photoId: string;
  photoFilename: string;
  photoSrc: string;
  photoThumbSrc?: string;
  albumTitle: string;
  categorySlug: string;
  box: NormalizedFaceBox;
  score: number;
  /** 128-dimensional L2-normalized ResNet-34 face descriptor */
  descriptor: number[];
  cropFilename?: string | null;
  cropUrl?: string | null;
  clusterId?: string | null;
  personId?: string | null;
  personName?: string | null;
  assignmentSource: FaceAssignmentSource;
  matchDistance?: number | null;
  suggestedPersonId?: string | null;
  suggestedPersonName?: string | null;
  suggestedDistance?: number | null;
  scannedAt: string;
}

export interface FaceClusterMemberPreview {
  faceId: string;
  cropUrl?: string | null;
  photoFilename: string;
  albumTitle?: string;
  score: number;
}

export interface FaceClusterSummary {
  clusterId: string;
  source: "live-scan" | "legacy-import";
  faceCount: number;
  photoCount: number;
  faceIds: string[];
  faces: FaceClusterMemberPreview[];
  photoFilenames: string[];
  sampleCropUrls: string[];
  samplePhotos: {
    filename: string;
    albumTitle?: string;
    thumbSrc?: string;
  }[];
  albums: string[];
  suggestedPersonId?: string | null;
  suggestedPersonName?: string | null;
  suggestedConfidence?: number | null;
  status: "pending" | "assigned" | "ignored";
}

export interface BorderlineMatchReview {
  faceId: string;
  photoId: string;
  photoFilename: string;
  photoThumbSrc?: string;
  albumTitle: string;
  cropUrl?: string | null;
  suggestedPersonId: string;
  suggestedPersonName: string;
  distance: number;
  confidence: number;
}

export interface LegacyClusterItem {
  cluster_id: number;
  count: number;
  photos_count: number;
  sample_photos: string[];
  albums: string[];
  crop_path?: string;
}

export interface FaceWorkspaceFile {
  version: string;
  updatedAt: string;
  descriptorModel: "face-api-resnet34";
  /** Photo keys (photoId or photoFilename) that have already been scanned */
  scannedPhotoKeys: string[];
  /** Multi-reference 128-D normalized embeddings per personId */
  personDescriptors: Record<string, number[][]>;
  /** Saved avatar crop URL per personId */
  personAvatars: Record<string, string>;
  /** All detected faces across scanned photos */
  faces: DetectedFaceRecord[];
  /** Resolution status for legacy unrecognized-face-clusters.json entries */
  legacyClusterResolutions: Record<
    string,
    {
      status: "assigned" | "ignored";
      personId?: string;
      personName?: string;
      updatedAt: string;
    }
  >;
}

export interface FaceWorkspaceStats {
  totalRegisteredPersons: number;
  enrolledPersonsCount: number;
  totalTaggedPhotos: number;
  scannedPhotosCount: number;
  detectedFacesCount: number;
  identifiedFacesCount: number;
  pendingClustersCount: number;
  borderlineSuggestionsCount: number;
  ignoredFacesCount: number;
}

export interface FaceWorkspaceResponse {
  persons: PersonSummary[];
  clusters: FaceClusterSummary[];
  borderlineReviews: BorderlineMatchReview[];
  photoAssignments: Record<string, string[]>;
  scannedPhotoKeys: string[];
  stats: FaceWorkspaceStats;
  updatedAt: string;
}

export interface AutoTagResultSummary {
  autoTaggedFaces: number;
  autoTaggedPhotos: number;
  borderlineSuggestions: number;
  remainingUnknownFaces: number;
  thresholdUsed: number;
}
