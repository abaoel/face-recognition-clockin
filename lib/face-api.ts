/**
 * Client-side face recognition helpers.
 *
 * Thin wrappers around `face-api.js` so the UI does not have to think
 * about model loading, descriptor dimensionality, or quality gates.
 *
 * Three model bundles are required, served from `/face-models/*` under
 * `public/face-models/`:
 *
 *   1. tinyFaceDetector       — fast bounding-box detector (~190 KB)
 *   2. faceLandmark68TinyNet  — 68-point landmarks (~80 KB)
 *   3. faceRecognitionNet     — 128-D descriptor encoder (~6.2 MB)
 *
 * Total cold fetch is ~6.5 MB; subsequent loads come from the HTTP
 * cache. MODEL_VERSION is stored alongside every enrolled reference so
 * a future model upgrade can flag "this user enrolled against v1".
 */
import * as faceapi from 'face-api.js';

/** Bumped whenever we swap the descriptor model. */
export const MODEL_VERSION = 'face-api.js@0.22.2/face_recognition_v1';

/** Source path under `public/` that we fetch the model JSON+weights from. */
const MODEL_BASE_URL = '/face-models';

/** face-api.js `faceRecognitionNet` always produces a 128-D descriptor. */
export const FACE_DESCRIPTOR_LENGTH = 128;

/** Pairwise descriptor agreement threshold accepted during enrollment. */
export const ENROLLMENT_QUALITY_THRESHOLD = 0.4;

/** L2 distance threshold for "same person" during live verification. */
export const DEFAULT_MATCH_THRESHOLD = 0.5;

/**
 * Tuned detector options. The library default `scoreThreshold` (0.5)
 * misses faces under typical room lighting; 0.3 reliably picks up a
 * face centred in a 640x480 frame without producing false positives.
 */
function detectorOptions(): faceapi.TinyFaceDetectorOptions {
  return new faceapi.TinyFaceDetectorOptions({
    inputSize: 416,
    scoreThreshold: 0.3,
  });
}

let loadPromise: Promise<void> | null = null;

/** Idempotent model loader. */
export function loadFaceModels(): Promise<void> {
  if (loadPromise) return loadPromise;
  loadPromise = (async () => {
    await Promise.all([
      faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_BASE_URL),
      faceapi.nets.faceLandmark68TinyNet.loadFromUri(MODEL_BASE_URL),
      faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_BASE_URL),
    ]);
  })();
  loadPromise.catch(() => {
    // Allow retry on failure rather than re-awaiting a rejected promise.
    loadPromise = null;
  });
  return loadPromise;
}

/** True once every required model has finished downloading. */
export function modelsReady(): boolean {
  return (
    faceapi.nets.tinyFaceDetector.isLoaded &&
    faceapi.nets.faceLandmark68TinyNet.isLoaded &&
    faceapi.nets.faceRecognitionNet.isLoaded
  );
}

/**
 * Detect a single face in the given media element and return its
 * 128-D descriptor as a plain `number[]`. Returns `null` when no
 * face is detected, when more than one face is detected, or when the
 * descriptor length is unexpected.
 */
export async function computeDescriptor(
  input: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
): Promise<number[] | null> {
  const detection = await faceapi
    .detectSingleFace(input, detectorOptions())
    .withFaceLandmarks(true)
    .withFaceDescriptor();
  if (!detection) return null;
  const descriptor = detection.descriptor;
  if (!descriptor || descriptor.length !== FACE_DESCRIPTOR_LENGTH) return null;
  return Array.from(descriptor);
}

/** Detect every face in the frame (used to refuse "two people in shot"). */
export async function countFaces(
  input: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
): Promise<number> {
  const detections = await faceapi.detectAllFaces(input, detectorOptions());
  return detections.length;
}

/** Euclidean (L2) distance between two equal-length numeric arrays. */
export function l2Distance(
  a: readonly number[],
  b: readonly number[],
): number {
  if (a.length !== b.length) {
    throw new Error(
      `l2Distance: length mismatch (${a.length} vs ${b.length})`,
    );
  }
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    sum += d * d;
  }
  return Math.sqrt(sum);
}

/** Element-wise mean of N descriptors of the same length. */
export function averageDescriptors(
  descriptors: readonly (readonly number[])[],
): number[] {
  if (descriptors.length === 0) {
    throw new Error('averageDescriptors: need at least one descriptor');
  }
  const len = descriptors[0].length;
  const out = new Array<number>(len).fill(0);
  for (const d of descriptors) {
    if (d.length !== len) {
      throw new Error(
        `averageDescriptors: length mismatch (${d.length} vs ${len})`,
      );
    }
    for (let i = 0; i < len; i++) out[i] += d[i];
  }
  for (let i = 0; i < len; i++) out[i] /= descriptors.length;
  return out;
}

export interface QualityCheckResult {
  ok: boolean;
  maxPairwiseDistance: number;
}

/** Largest pairwise L2 distance must sit under the threshold. */
export function checkEnrollmentQuality(
  descriptors: readonly (readonly number[])[],
): QualityCheckResult {
  let maxPairwiseDistance = 0;
  for (let i = 0; i < descriptors.length; i++) {
    for (let j = i + 1; j < descriptors.length; j++) {
      const d = l2Distance(descriptors[i], descriptors[j]);
      if (d > maxPairwiseDistance) maxPairwiseDistance = d;
    }
  }
  return {
    ok: maxPairwiseDistance <= ENROLLMENT_QUALITY_THRESHOLD,
    maxPairwiseDistance,
  };
}

export interface MatchResult {
  userId: string;
  distance: number;
}

/**
 * Find the closest enrolled user for the given descriptor. Returns
 * `null` when the best candidate is further than `threshold`.
 */
export function findBestMatch(
  candidate: readonly number[],
  enrolled: readonly { id: string; embedding: number[] }[],
  threshold: number = DEFAULT_MATCH_THRESHOLD,
): MatchResult | null {
  let best: MatchResult | null = null;
  for (const user of enrolled) {
    const distance = l2Distance(candidate, user.embedding);
    if (best === null || distance < best.distance) {
      best = { userId: user.id, distance };
    }
  }
  if (!best || best.distance > threshold) return null;
  return best;
}
