export type VehicleClass = "car" | "motorcycle" | "bus" | "truck";
export type Detection = {
  id: number;
  class: VehicleClass;
  score: number;
  x: number;
  y: number;
  width: number;
  height: number;
};
export type FrameResult = { time: number; detections: Detection[] };
export const VEHICLE_CLASSES: VehicleClass[] = [
  "car",
  "motorcycle",
  "bus",
  "truck",
];
const CLASS_MAP: Record<string, VehicleClass> = {
  car: "car",
  motorcycle: "motorcycle",
  bus: "bus",
  truck: "truck",
};

function abortError() {
  const error = new Error("Video analysis was cancelled.");
  error.name = "AbortError";
  return error;
}

const VIDEO_WAIT_TIMEOUT_MS = 15_000;
const MAX_SAMPLED_FRAMES = 600;

function timeoutError(message: string) {
  const error = new Error(message);
  error.name = "TimeoutError";
  return error;
}

export function isSupportedVideo(file: File): string | null {
  const allowed = ["video/mp4", "video/webm", "video/ogg", "video/quicktime"];
  const extensions = [".mp4", ".webm", ".ogg", ".mov"];
  const extension = file.name?.toLowerCase().slice(file.name.lastIndexOf("."));
  const hasAllowedMime = allowed.includes(file.type);
  const hasAllowedExtension = extensions.includes(extension);
  if (!hasAllowedMime && !(file.type === "" && hasAllowedExtension)) {
    return "Unsupported video format. Use MP4, WebM, OGG, or MOV.";
  }
  if (file.size > 200 * 1024 * 1024)
    return "Video exceeds the 200 MB browser-processing limit.";
  if (file.size === 0) return "The selected file is empty.";
  return null;
}

export function nearestTrackId(
  x: number,
  y: number,
  prior: Detection[],
  maxDistance = 90
): number | null {
  let best: Detection | undefined;
  let bestD = maxDistance;
  for (const candidate of prior) {
    const d = Math.hypot(candidate.x - x, candidate.y - y);
    if (d < bestD) {
      best = candidate;
      bestD = d;
    }
  }
  return best?.id ?? null;
}

/** Keep the displayed frame in sync only while inference is not controlling seeks. */
export function syncVideoToFrame(
  video: HTMLVideoElement,
  frameTime: number,
  isSample: boolean,
  isRunning: boolean
) {
  if (
    isSample ||
    isRunning ||
    !Number.isFinite(frameTime) ||
    video.readyState < 1 ||
    !video.paused
  )
    return;
  const target = Math.max(0, Math.min(frameTime, video.duration || frameTime));
  if (Math.abs(video.currentTime - target) > 0.05) video.currentTime = target;
}

/** Greedy one-to-one, same-class association; no previous detection or ID can be reused in a frame. */
export function assignTrackIds(
  candidates: Omit<Detection, "id">[],
  previous: Detection[],
  nextId: number,
  maxDistance = 90
): { detections: Detection[]; nextId: number } {
  const pairs: { candidate: number; previous: number; distance: number }[] = [];
  candidates.forEach((candidate, ci) =>
    previous.forEach((prior, pi) => {
      if (candidate.class !== prior.class) return;
      const distance = Math.hypot(candidate.x - prior.x, candidate.y - prior.y);
      if (distance < maxDistance)
        pairs.push({ candidate: ci, previous: pi, distance });
    })
  );
  pairs.sort(
    (a, b) =>
      a.distance - b.distance ||
      a.candidate - b.candidate ||
      a.previous - b.previous
  );
  const assigned = new Map<number, number>();
  const usedPrevious = new Set<number>();
  const usedIds = new Set<number>();
  for (const pair of pairs) {
    const id = previous[pair.previous].id;
    if (
      assigned.has(pair.candidate) ||
      usedPrevious.has(pair.previous) ||
      usedIds.has(id)
    )
      continue;
    assigned.set(pair.candidate, id);
    usedPrevious.add(pair.previous);
    usedIds.add(id);
  }
  const detections = candidates.map((candidate, index) => {
    const id = assigned.get(index) ?? nextId++;
    return { ...candidate, id };
  });
  return { detections, nextId };
}

export function waitForVideoMetadata(
  video: HTMLVideoElement,
  signal: AbortSignal,
  timeoutMs = VIDEO_WAIT_TIMEOUT_MS
): Promise<number> {
  if (signal.aborted) return Promise.reject(abortError());
  if (video.readyState >= 1) {
    if (Number.isFinite(video.duration) && video.duration > 0)
      return Promise.resolve(video.duration);
    return Promise.reject(
      new Error("The selected video has no finite, positive duration.")
    );
  }
  return new Promise((resolve, reject) => {
    const timeout = globalThis.setTimeout(
      () => finish(timeoutError("Timed out while reading video metadata.")),
      timeoutMs
    );
    const cleanup = () => {
      globalThis.clearTimeout(timeout);
      video.removeEventListener("loadedmetadata", onMetadata);
      video.removeEventListener("error", onError);
      signal.removeEventListener("abort", onAbort);
    };
    const finish = (error?: Error) => {
      cleanup();
      if (error) reject(error);
      else resolve(video.duration);
    };
    const onMetadata = () => {
      if (Number.isFinite(video.duration) && video.duration > 0) finish();
      else
        finish(
          new Error("The selected video has no finite, positive duration.")
        );
    };
    const onError = () =>
      finish(
        new Error(
          "The browser could not read video metadata. Try an MP4 or WebM file."
        )
      );
    const onAbort = () => finish(abortError());
    video.addEventListener("loadedmetadata", onMetadata, { once: true });
    video.addEventListener("error", onError, { once: true });
    signal.addEventListener("abort", onAbort, { once: true });
    if (signal.aborted) onAbort();
    else if (video.readyState >= 1) onMetadata();
  });
}

/** Seek and release all handlers on success, decoding failure, or cancellation. */
export function seekVideoTo(
  video: HTMLVideoElement,
  time: number,
  signal: AbortSignal,
  timeoutMs = VIDEO_WAIT_TIMEOUT_MS
): Promise<void> {
  if (signal.aborted) return Promise.reject(abortError());
  if (!Number.isFinite(time) || time < 0)
    return Promise.reject(new Error("Invalid video timestamp."));
  if (video.readyState >= 2 && Math.abs(video.currentTime - time) < 0.01)
    return Promise.resolve();
  return new Promise((resolve, reject) => {
    let settled = false;
    const timeout = globalThis.setTimeout(
      () => finish(timeoutError("Timed out while seeking to a video frame.")),
      timeoutMs
    );
    const cleanup = () => {
      globalThis.clearTimeout(timeout);
      video.removeEventListener("seeked", onReady);
      video.removeEventListener("loadeddata", onReady);
      video.removeEventListener("error", onError);
      signal.removeEventListener("abort", onAbort);
    };
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (error) reject(error);
      else resolve();
    };
    const onReady = () => {
      if (video.readyState >= 2 && Math.abs(video.currentTime - time) < 0.05)
        finish();
    };
    const onError = () => finish(new Error("Could not decode a video frame."));
    const onAbort = () => finish(abortError());
    video.addEventListener("seeked", onReady);
    video.addEventListener("loadeddata", onReady);
    video.addEventListener("error", onError, { once: true });
    signal.addEventListener("abort", onAbort, { once: true });
    try {
      video.currentTime = time;
      onReady();
      if (signal.aborted) onAbort();
    } catch (error) {
      finish(
        error instanceof Error
          ? error
          : new Error("Could not seek to the requested video frame.")
      );
    }
  });
}

export async function loadVehicleModel(onStatus: (s: string) => void) {
  onStatus("Preparing browser inference engine…");
  const tf = await import("@tensorflow/tfjs");
  const cocoSsd = await import("@tensorflow-models/coco-ssd");
  await tf.ready();
  onStatus("Loading COCO-SSD vehicle detector…");
  return cocoSsd.load({ base: "lite_mobilenet_v2" });
}

export async function analyzeVideo(
  video: HTMLVideoElement,
  onFrame: (result: FrameResult) => void,
  onStatus: (s: string) => void,
  onProgress: (p: number) => void,
  signal: AbortSignal
) {
  const total = await waitForVideoMetadata(video, signal);
  if (signal.aborted) {
    onStatus("Analysis cancelled.");
    return { totalFrames: 0, interval: 0 };
  }
  const model = await loadVehicleModel(onStatus);
  if (signal.aborted) {
    model.dispose();
    onStatus("Analysis cancelled.");
    return { totalFrames: 0, interval: 0 };
  }
  // Keep memory bounded for long clips while retaining the existing cadence
  // for ordinary short clips.
  const frameInterval = Math.max(
    0.35,
    Math.min(1.25, total / 240),
    total / MAX_SAMPLED_FRAMES
  );
  let previous: Detection[] = [];
  let nextId = 1;
  const seen = new Set<number>();
  let sampledFrames = 0;
  let time = 0;
  video.pause();
  try {
    while (time < total && !signal.aborted) {
      await seekVideoTo(video, time, signal);
      if (signal.aborted) break;
      const raw = await model.detect(video, 30, 0.42);
      const candidates: Omit<Detection, "id">[] = raw.flatMap(item => {
        const klass = CLASS_MAP[item.class];
        if (!klass || item.score < 0.42) return [];
        return [
          {
            class: klass,
            score: item.score,
            x: item.bbox[0] + item.bbox[2] / 2,
            y: item.bbox[1] + item.bbox[3] / 2,
            width: item.bbox[2],
            height: item.bbox[3],
          },
        ];
      });
      const assignment = assignTrackIds(candidates, previous, nextId);
      nextId = assignment.nextId;
      const current = assignment.detections;
      current.forEach(detection => seen.add(detection.id));
      onFrame({ time, detections: current });
      previous = current;
      sampledFrames += 1;
      onProgress(Math.min(99, Math.floor((time / total) * 100)));
      time += frameInterval;
    }
    if (signal.aborted) onStatus("Analysis cancelled.");
    else {
      onProgress(100);
      onStatus(
        `Analysis complete · ${seen.size} unique tracks across ${sampledFrames} sampled frames.`
      );
    }
    return { totalFrames: sampledFrames, interval: frameInterval };
  } finally {
    model.dispose();
  }
}

export function summarize(results: FrameResult[]) {
  const ids = new Map<number, VehicleClass>();
  const timeline = new Map<number, number>();
  for (const frame of results) {
    for (const d of frame.detections) ids.set(d.id, d.class);
    const bucket = Math.floor(frame.time / 10) * 10;
    timeline.set(bucket, (timeline.get(bucket) ?? 0) + frame.detections.length);
  }
  const counts = Object.fromEntries(
    VEHICLE_CLASSES.map(klass => [
      klass,
      [...ids.values()].filter(v => v === klass).length,
    ])
  ) as Record<VehicleClass, number>;
  const peak = Math.max(0, ...[...timeline.values()]);
  const last = results.at(-1)?.detections.length ?? 0;
  const density = results.length
    ? Math.min(100, Math.round((last / 18) * 100))
    : 0;
  const congestion =
    density >= 70 ? "High" : density >= 35 ? "Moderate" : "Low";
  return {
    total: ids.size,
    counts,
    timeline: [...timeline.entries()].map(([seconds, flow]) => ({
      seconds,
      flow,
    })),
    peak,
    density,
    congestion,
  };
}

export function reportCsv(summary: ReturnType<typeof summarize>) {
  return [
    "Metric,Value",
    `Unique vehicles,${summary.total}`,
    `Cars,${summary.counts.car}`,
    `Motorcycles,${summary.counts.motorcycle}`,
    `Buses,${summary.counts.bus}`,
    `Trucks,${summary.counts.truck}`,
    `Estimated density (%),${summary.density}`,
    `Congestion,${summary.congestion}`,
    "",
    "Time (s),Sampled detections",
    ...summary.timeline.map(p => `${p.seconds},${p.flow}`),
  ].join("\n");
}
