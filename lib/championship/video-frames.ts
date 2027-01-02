/**
 * "Ergebnis einlesen" from a video: the result screens are found in the
 * recording right in the browser (nothing is uploaded), and each one becomes a
 * still picture that is read like a screenshot.
 *
 * A result screen stands still for a few seconds while the game shows it; the
 * race footage around it keeps moving. So the video is sampled, neighbouring
 * samples are compared, and every stretch that stays (nearly) unchanged long
 * enough is one candidate screen.
 */

/** Small grey thumbnail of one sample, compared with its neighbours. */
export type FrameSignature = { time: number; pixels: Uint8Array };

export type StillSegment = { start: number; end: number; pick: number };

export const VIDEO_MEDIA_TYPES = ["video/mp4", "video/webm", "video/quicktime", "video/x-matroska"] as const;
export const SIGNATURE_WIDTH = 64;
export const SIGNATURE_HEIGHT = 36;
/** At most this many samples per video, however long it is. */
export const MAX_SAMPLES = 480;

export function isVideoFile(file: { type: string; name: string }): boolean {
  return file.type.startsWith("video/") || /\.(mp4|m4v|mov|webm|mkv)$/i.test(file.name);
}

/** Seconds between two samples: one per second, fewer for long recordings. */
export function sampleStep(duration: number): number {
  if (!Number.isFinite(duration) || duration <= 0) return 1;
  return Math.max(1, Math.ceil((duration / MAX_SAMPLES) * 10) / 10);
}

/** Average difference of two thumbnails, 0 (same) … 255 (opposite). */
export function frameDifference(left: Uint8Array, right: Uint8Array): number {
  const length = Math.min(left.length, right.length);
  if (!length) return 255;
  let sum = 0;
  for (let index = 0; index < length; index += 1) sum += Math.abs(left[index] - right[index]);
  return sum / length;
}

/** Spread of the brightness: a plain black or white fade has nothing to read. */
export function frameDetail(pixels: Uint8Array): number {
  if (!pixels.length) return 0;
  let sum = 0;
  for (const value of pixels) sum += value;
  const mean = sum / pixels.length;
  let spread = 0;
  for (const value of pixels) spread += Math.abs(value - mean);
  return spread / pixels.length;
}

/**
 * Stretches where the picture stands still, best first trimmed to `limit`,
 * returned in video order. One stretch per distinct screen: a screen that is
 * shown twice (e.g. after scrolling back) is kept only once.
 */
export function findStillSegments(
  samples: FrameSignature[],
  options: { limit: number; minSeconds?: number; stillThreshold?: number; sameThreshold?: number; minDetail?: number },
): StillSegment[] {
  const minSeconds = options.minSeconds ?? 1.5;
  const stillThreshold = options.stillThreshold ?? 4;
  const sameThreshold = options.sameThreshold ?? 6;
  const minDetail = options.minDetail ?? 12;
  if (options.limit <= 0 || samples.length < 2) return [];

  const runs: { from: number; to: number }[] = [];
  let from = 0;
  for (let index = 1; index <= samples.length; index += 1) {
    const still = index < samples.length && frameDifference(samples[index - 1].pixels, samples[index].pixels) <= stillThreshold;
    if (still) continue;
    if (index - 1 > from) runs.push({ from, to: index - 1 });
    from = index;
  }

  const candidates = runs
    .map(({ from: first, to: last }) => {
      const middle = Math.floor((first + last) / 2);
      return { start: samples[first].time, end: samples[last].time, pick: samples[middle].time, pixels: samples[middle].pixels };
    })
    .filter((segment) => segment.end - segment.start >= minSeconds && frameDetail(segment.pixels) >= minDetail)
    .sort((a, b) => b.end - b.start - (a.end - a.start));

  const kept: typeof candidates = [];
  for (const candidate of candidates) {
    if (kept.length >= options.limit) break;
    if (kept.some((segment) => frameDifference(segment.pixels, candidate.pixels) <= sameThreshold)) continue;
    kept.push(candidate);
  }
  return kept.sort((a, b) => a.start - b.start).map(({ start, end, pick }) => ({ start, end, pick }));
}

export function formatVideoTime(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = String(whole % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
}

export class VideoFrameError extends Error {}

/**
 * Browser only: finds the result screens in a video and returns them as JPEG
 * files (full size), in video order.
 */
export async function extractResultFrames(
  file: File,
  options: { limit: number; onProgress?: (share: number) => void; signal?: AbortSignal },
): Promise<{ file: File; time: number }[]> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = url;
  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => resolve();
      video.onerror = () => reject(new VideoFrameError("Das Video kann dieser Browser nicht öffnen. Bitte als MP4 (H.264) speichern oder Screenshots nutzen."));
    });
    let duration = video.duration;
    // Recordings without a length in the header (WebM from screen recorders, OBS …): jump to
    // the end once, then the browser knows how long the video is.
    if (duration === Number.POSITIVE_INFINITY || Number.isNaN(duration)) {
      duration = await new Promise<number>((resolve) => {
        const timer = window.setTimeout(() => resolve(video.duration), 15_000);
        video.ondurationchange = () => {
          if (!Number.isFinite(video.duration)) return;
          window.clearTimeout(timer);
          resolve(video.duration);
        };
        video.currentTime = 1e7;
      });
      video.ondurationchange = null;
    }
    if (!Number.isFinite(duration) || duration <= 0 || !video.videoWidth) {
      throw new VideoFrameError("Das Video ist leer oder beschädigt.");
    }

    const seek = (time: number) =>
      new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(() => reject(new VideoFrameError("Das Video lässt sich nicht durchspulen.")), 15_000);
        video.onseeked = () => {
          window.clearTimeout(timer);
          resolve();
        };
        video.currentTime = Math.min(time, Math.max(0, duration - 0.05));
      });

    const small = document.createElement("canvas");
    small.width = SIGNATURE_WIDTH;
    small.height = SIGNATURE_HEIGHT;
    const smallContext = small.getContext("2d", { willReadFrequently: true });
    if (!smallContext) throw new VideoFrameError("Der Browser kann das Video nicht auswerten.");

    const step = sampleStep(duration);
    const samples: FrameSignature[] = [];
    for (let time = 0; time < duration; time += step) {
      if (options.signal?.aborted) throw new VideoFrameError("Abgebrochen.");
      await seek(time);
      smallContext.drawImage(video, 0, 0, SIGNATURE_WIDTH, SIGNATURE_HEIGHT);
      const rgba = smallContext.getImageData(0, 0, SIGNATURE_WIDTH, SIGNATURE_HEIGHT).data;
      const pixels = new Uint8Array(SIGNATURE_WIDTH * SIGNATURE_HEIGHT);
      for (let index = 0; index < pixels.length; index += 1) {
        pixels[index] = Math.round(rgba[index * 4] * 0.3 + rgba[index * 4 + 1] * 0.59 + rgba[index * 4 + 2] * 0.11);
      }
      samples.push({ time, pixels });
      options.onProgress?.(Math.min(0.95, time / duration));
    }

    const segments = findStillSegments(samples, { limit: options.limit, minSeconds: Math.max(1.5, step * 1.5) });
    const full = document.createElement("canvas");
    full.width = video.videoWidth;
    full.height = video.videoHeight;
    const fullContext = full.getContext("2d");
    if (!fullContext) throw new VideoFrameError("Der Browser kann das Video nicht auswerten.");
    const base = file.name.replace(/\.[^.]+$/, "") || "Video";
    const frames: { file: File; time: number }[] = [];
    for (const segment of segments) {
      await seek(segment.pick);
      fullContext.drawImage(video, 0, 0, full.width, full.height);
      const blob = await new Promise<Blob | null>((resolve) => full.toBlob(resolve, "image/jpeg", 0.92));
      if (!blob) continue;
      const label = formatVideoTime(segment.pick).replace(/:/g, "-");
      frames.push({ file: new File([blob], `${base} ${label}.jpg`, { type: "image/jpeg" }), time: segment.pick });
    }
    options.onProgress?.(1);
    return frames;
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}
