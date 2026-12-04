export type VehicleClass = "car" | "motorcycle" | "bus" | "truck";
export type Detection = { id: number; class: VehicleClass; score: number; x: number; y: number; width: number; height: number };
export type FrameResult = { time: number; detections: Detection[] };
export const VEHICLE_CLASSES: VehicleClass[] = ["car", "motorcycle", "bus", "truck"];
const CLASS_MAP: Record<string, VehicleClass> = { car: "car", motorcycle: "motorcycle", bus: "bus", truck: "truck" };

export function isSupportedVideo(file: File): string | null {
  const allowed = ["video/mp4", "video/webm", "video/ogg", "video/quicktime"];
  if (!allowed.includes(file.type)) return "Unsupported video format. Use MP4, WebM, OGG, or MOV.";
  if (file.size > 200 * 1024 * 1024) return "Video exceeds the 200 MB browser-processing limit.";
  if (file.size === 0) return "The selected file is empty.";
  return null;
}

export function nearestTrackId(x: number, y: number, prior: Detection[], maxDistance = 90): number | null {
  let best: Detection | undefined;
  let bestD = maxDistance;
  for (const candidate of prior) {
    const d = Math.hypot(candidate.x - x, candidate.y - y);
    if (d < bestD) { best = candidate; bestD = d; }
  }
  return best?.id ?? null;
}

export async function loadVehicleModel(onStatus: (s: string) => void) {
  onStatus("Preparing browser inference engine…");
  const tf = await import("@tensorflow/tfjs");
  const cocoSsd = await import("@tensorflow-models/coco-ssd");
  await tf.ready();
  onStatus("Loading COCO-SSD vehicle detector…");
  return cocoSsd.load({ base: "lite_mobilenet_v2" });
}

export async function analyzeVideo(video: HTMLVideoElement, onFrame: (result: FrameResult) => void, onStatus: (s: string) => void, onProgress: (p: number) => void, signal: AbortSignal) {
  const model = await loadVehicleModel(onStatus);
  const total = video.duration;
  const frameInterval = Math.max(0.35, Math.min(1.25, total / 240));
  let previous: Detection[] = [];
  let nextId = 1;
  const seen = new Set<number>();
  let time = 0;
  video.pause();
  while (time < total && !signal.aborted) {
    video.currentTime = time;
    await new Promise<void>((resolve, reject) => {
      const done = () => { video.removeEventListener("seeked", done); resolve(); };
      const fail = () => { video.removeEventListener("error", fail); reject(new Error("Could not decode a video frame.")); };
      video.addEventListener("seeked", done, { once: true });
      video.addEventListener("error", fail, { once: true });
      if (Math.abs(video.currentTime - time) < 0.01 && video.readyState >= 2) done();
    });
    if (signal.aborted) break;
    const raw = await model.detect(video, 30, 0.42);
    const candidates: Omit<Detection, "id">[] = raw.flatMap((item) => {
      const klass = CLASS_MAP[item.class];
      if (!klass || item.score < 0.42) return [];
      return [{ class: klass, score: item.score, x: item.bbox[0] + item.bbox[2] / 2, y: item.bbox[1] + item.bbox[3] / 2, width: item.bbox[2], height: item.bbox[3] }];
    });
    const current: Detection[] = candidates.map((candidate) => {
      const id = nearestTrackId(candidate.x, candidate.y, previous.filter((p) => p.class === candidate.class)) ?? nextId++;
      seen.add(id);
      return { ...candidate, id };
    });
    onFrame({ time, detections: current });
    previous = current;
    onProgress(Math.min(100, Math.round((time / total) * 100)));
    time += frameInterval;
  }
  onProgress(100);
  if (!signal.aborted) onStatus(`Analysis complete · ${seen.size} unique tracks across ${Math.ceil(total / frameInterval)} sampled frames.`);
  return { totalFrames: Math.ceil(total / frameInterval), interval: frameInterval };
}

export function summarize(results: FrameResult[]) {
  const ids = new Map<number, VehicleClass>();
  const timeline = new Map<number, number>();
  for (const frame of results) {
    for (const d of frame.detections) ids.set(d.id, d.class);
    const bucket = Math.floor(frame.time / 10) * 10;
    timeline.set(bucket, (timeline.get(bucket) ?? 0) + frame.detections.length);
  }
  const counts = Object.fromEntries(VEHICLE_CLASSES.map((klass) => [klass, [...ids.values()].filter((v) => v === klass).length])) as Record<VehicleClass, number>;
  const peak = Math.max(0, ...[...timeline.values()]);
  const last = results.at(-1)?.detections.length ?? 0;
  const density = results.length ? Math.min(100, Math.round(last / 18 * 100)) : 0;
  const congestion = density >= 70 ? "High" : density >= 35 ? "Moderate" : "Low";
  return { total: ids.size, counts, timeline: [...timeline.entries()].map(([seconds, flow]) => ({ seconds, flow })), peak, density, congestion };
}

export function reportCsv(summary: ReturnType<typeof summarize>) {
  return ["Metric,Value", `Unique vehicles,${summary.total}`, `Cars,${summary.counts.car}`, `Motorcycles,${summary.counts.motorcycle}`, `Buses,${summary.counts.bus}`, `Trucks,${summary.counts.truck}`, `Estimated density (%),${summary.density}`, `Congestion,${summary.congestion}`, "", "Time (s),Sampled detections", ...summary.timeline.map((p) => `${p.seconds},${p.flow}`)].join("\n");
}
