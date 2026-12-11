import type * as nsfwjsType from "nsfwjs";

export interface NsfwScanResult {
  safe: boolean;
  reason?: string;
}

export const MAX_VAULT_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_VAULT_VIDEO_BYTES = 25 * 1024 * 1024; // 25 MB

let cachedModelPromise: Promise<nsfwjsType.NSFWJS> | null = null;

async function getNsfwModel(): Promise<nsfwjsType.NSFWJS> {
  if (typeof window === "undefined") {
    throw new Error("NSFW scanning is only supported in the browser.");
  }

  if (!cachedModelPromise) {
    cachedModelPromise = (async () => {
      const tf = await import("@tensorflow/tfjs");
      await tf.ready();
      const nsfwjs = await import("nsfwjs");
      return nsfwjs.load();
    })().catch((err) => {
      cachedModelPromise = null;
      throw err;
    });
  }

  return cachedModelPromise;
}

function loadImageElementFromFile(file: File): Promise<{
  element: HTMLImageElement;
  cleanup: () => void;
}> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.crossOrigin = "anonymous";

    img.onload = () => {
      resolve({
        element: img,
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Could not decode the selected image for safety review."));
    };

    img.src = objectUrl;
  });
}

function evaluatePredictions(
  predictions: Array<{ className: string; probability: number }>
): NsfwScanResult {
  const scores = new Map<string, number>();
  for (const item of predictions) {
    scores.set(item.className, item.probability);
  }

  const porn = scores.get("Porn") ?? 0;
  const hentai = scores.get("Hentai") ?? 0;
  const combinedExplicit = porn + hentai;

  if (porn > 0.6 || hentai > 0.6 || combinedExplicit > 0.7) {
    return {
      safe: false,
      reason:
        "Blocked by non-sensitive media policy: explicit or adult imagery is not allowed in Friend Vault.",
    };
  }

  return { safe: true };
}

/**
 * Scans an image File, HTMLCanvasElement, or HTMLImageElement locally in the
 * browser using NSFW.js. Model weights are loaded once per session and cached.
 */
export async function scanImageForExplicitContent(
  fileOrElement: File | HTMLCanvasElement | HTMLImageElement
): Promise<NsfwScanResult> {
  const model = await getNsfwModel();

  if (fileOrElement instanceof File) {
    const { element, cleanup } = await loadImageElementFromFile(fileOrElement);
    try {
      const predictions = await model.classify(element);
      return evaluatePredictions(predictions);
    } finally {
      cleanup();
    }
  }

  const predictions = await model.classify(fileOrElement);
  return evaluatePredictions(predictions);
}

/**
 * Extracts up to 3 frames (start, middle, end) from a short video file and
 * runs `scanImageForExplicitContent` on each sampled frame before upload.
 */
async function scanVideoFramesForExplicitContent(
  videoFile: File
): Promise<NsfwScanResult> {
  const objectUrl = URL.createObjectURL(videoFile);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = objectUrl;

  try {
    await new Promise<void>((resolve, reject) => {
      const onLoaded = () => {
        cleanupListeners();
        resolve();
      };
      const onError = () => {
        cleanupListeners();
        reject(new Error("Could not load video metadata for safety scanning."));
      };
      const cleanupListeners = () => {
        video.removeEventListener("loadeddata", onLoaded);
        video.removeEventListener("error", onError);
      };
      video.addEventListener("loadeddata", onLoaded);
      video.addEventListener("error", onError);
    });

    const duration =
      Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;

    const sampleTimestamps =
      duration <= 0.4
        ? [0]
        : Array.from(
            new Set([
              Math.min(0.15, duration * 0.1),
              duration * 0.5,
              Math.max(0, duration - 0.25),
            ])
          );

    const width = Math.max(1, Math.min(video.videoWidth || 320, 480));
    const height = Math.max(
      1,
      Math.round(
        width * ((video.videoHeight || 240) / Math.max(1, video.videoWidth || 320))
      )
    );

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");

    if (!ctx) {
      return {
        safe: false,
        reason: "Could not initialize canvas for client-side video safety check.",
      };
    }

    for (const timestamp of sampleTimestamps) {
      await new Promise<void>((resolve, reject) => {
        const onSeeked = () => {
          cleanupSeek();
          resolve();
        };
        const onError = () => {
          cleanupSeek();
          reject(new Error("Failed while sampling video frames."));
        };
        const cleanupSeek = () => {
          video.removeEventListener("seeked", onSeeked);
          video.removeEventListener("error", onError);
        };
        video.addEventListener("seeked", onSeeked);
        video.addEventListener("error", onError);
        video.currentTime = timestamp;
      });

      ctx.drawImage(video, 0, 0, width, height);
      const frameResult = await scanImageForExplicitContent(canvas);
      if (!frameResult.safe) {
        return frameResult;
      }
    }

    return { safe: true };
  } finally {
    video.pause();
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Validates file type/size and runs zero-cost client-side NSFW.js moderation
 * on images or sampled frames of short videos prior to Supabase upload.
 */
export async function scanMediaFileForExplicitContent(
  file: File
): Promise<NsfwScanResult> {
  if (file.type.startsWith("image/")) {
    if (file.size > MAX_VAULT_IMAGE_BYTES) {
      return {
        safe: false,
        reason: "Image exceeds the 10 MB Friend Vault limit.",
      };
    }
    return scanImageForExplicitContent(file);
  }

  if (file.type.startsWith("video/")) {
    if (file.size > MAX_VAULT_VIDEO_BYTES) {
      return {
        safe: false,
        reason: "Video exceeds the 25 MB Friend Vault limit.",
      };
    }
    return scanVideoFramesForExplicitContent(file);
  }

  return {
    safe: false,
    reason: "Unsupported file format. Please choose an image or short video.",
  };
}
