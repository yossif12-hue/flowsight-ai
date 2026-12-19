import { describe, expect, it } from "vitest";
import {
  assignTrackIds,
  isSupportedVideo,
  nearestTrackId,
  reportCsv,
  seekVideoTo,
  summarize,
  syncVideoToFrame,
  waitForVideoMetadata,
  type Detection,
} from "./traffic";

class FakeVideo extends EventTarget {
  duration = Number.NaN;
  currentTime = 0;
  readyState = 0;
  private activeListeners = new Map<
    string,
    Set<EventListenerOrEventListenerObject>
  >();

  override addEventListener(
    type: string,
    callback: EventListenerOrEventListenerObject | null,
    options?: boolean | AddEventListenerOptions
  ) {
    if (callback) {
      const listeners = this.activeListeners.get(type) ?? new Set();
      listeners.add(callback);
      this.activeListeners.set(type, listeners);
    }
    super.addEventListener(type, callback, options);
  }

  override removeEventListener(
    type: string,
    callback: EventListenerOrEventListenerObject | null,
    options?: boolean | EventListenerOptions
  ) {
    if (callback) this.activeListeners.get(type)?.delete(callback);
    super.removeEventListener(type, callback, options);
  }

  activeCount(type: string) {
    return this.activeListeners.get(type)?.size ?? 0;
  }
}

describe("traffic analysis helpers", () => {
  it("accepts a supported non-empty video by MIME or known extension", () => {
    expect(
      isSupportedVideo({
        name: "road.mp4",
        type: "video/mp4",
        size: 1024,
      } as File)
    ).toBeNull();
    expect(
      isSupportedVideo({ name: "road.MOV", type: "", size: 1024 } as File)
    ).toBeNull();
    expect(
      isSupportedVideo({ name: "notes.txt", type: "", size: 1024 } as File)
    ).toMatch(/Unsupported/);
  });

  it("rejects unsupported, empty, and oversized uploads", () => {
    expect(
      isSupportedVideo({
        name: "image.png",
        type: "image/png",
        size: 100,
      } as File)
    ).toMatch(/Unsupported/);
    expect(
      isSupportedVideo({
        name: "empty.mp4",
        type: "video/mp4",
        size: 0,
      } as File)
    ).toMatch(/empty/);
    expect(
      isSupportedVideo({
        name: "large.mp4",
        type: "video/mp4",
        size: 201 * 1024 * 1024,
      } as File)
    ).toMatch(/200 MB/);
  });

  it("requires a valid video MIME or extension and accepts the exact size limit", () => {
    expect(
      isSupportedVideo({
        name: "spoof.mp4",
        type: "image/png",
        size: 1024,
      } as File)
    ).toMatch(/Unsupported/);
    expect(
      isSupportedVideo({
        name: "boundary.webm",
        type: "video/webm",
        size: 200 * 1024 * 1024,
      } as File)
    ).toBeNull();
    expect(
      isSupportedVideo({
        name: "UPPER.OGG",
        type: "",
        size: 1,
      } as File)
    ).toBeNull();
  });

  it("matches a nearby prior track and returns null when none is close", () => {
    const prior: Detection[] = [
      { id: 8, class: "car", score: 0.9, x: 10, y: 10, width: 20, height: 10 },
    ];
    expect(nearestTrackId(15, 12, prior)).toBe(8);
    expect(nearestTrackId(800, 900, prior)).toBeNull();
  });

  it("assigns previous IDs at most once within a frame", () => {
    const previous: Detection[] = [
      { id: 8, class: "car", score: 0.9, x: 10, y: 10, width: 20, height: 10 },
    ];
    const candidates = [
      {
        class: "car" as const,
        score: 0.9,
        x: 11,
        y: 10,
        width: 20,
        height: 10,
      },
      {
        class: "car" as const,
        score: 0.9,
        x: 12,
        y: 10,
        width: 20,
        height: 10,
      },
    ];
    const result = assignTrackIds(candidates, previous, 9);
    expect(result.detections.map(d => d.id)).toEqual([8, 9]);
    expect(new Set(result.detections.map(d => d.id)).size).toBe(2);
    expect(result.nextId).toBe(10);
  });

  it("does not associate different classes or equal-distance candidates incorrectly", () => {
    const previous: Detection[] = [
      { id: 3, class: "car", score: 0.9, x: 0, y: 0, width: 10, height: 10 },
      { id: 4, class: "bus", score: 0.9, x: 10, y: 0, width: 10, height: 10 },
    ];
    const result = assignTrackIds(
      [
        { class: "bus", score: 0.9, x: 0, y: 0, width: 10, height: 10 },
        { class: "car", score: 0.9, x: 5, y: 0, width: 10, height: 10 },
      ],
      previous,
      5
    );
    expect(result.detections.map(d => d.id)).toEqual([4, 3]);
    expect(result.nextId).toBe(5);
  });

  it("waits for metadata and rejects invalid durations", async () => {
    const video = new FakeVideo();
    const pending = waitForVideoMetadata(
      video as unknown as HTMLVideoElement,
      new AbortController().signal
    );
    video.duration = 12;
    video.readyState = 1;
    video.dispatchEvent(new Event("loadedmetadata"));
    await expect(pending).resolves.toBe(12);
    expect(video.activeCount("loadedmetadata")).toBe(0);
    expect(video.activeCount("error")).toBe(0);

    const invalid = new FakeVideo();
    invalid.readyState = 1;
    invalid.duration = Number.POSITIVE_INFINITY;
    await expect(
      waitForVideoMetadata(
        invalid as unknown as HTMLVideoElement,
        new AbortController().signal
      )
    ).rejects.toThrow(/finite, positive duration/);
  });

  it("cancels metadata wait and removes listeners", async () => {
    const video = new FakeVideo();
    const controller = new AbortController();
    const pending = waitForVideoMetadata(
      video as unknown as HTMLVideoElement,
      controller.signal
    );
    controller.abort();
    await expect(pending).rejects.toHaveProperty("name", "AbortError");
    expect(video.activeCount("loadedmetadata")).toBe(0);
    expect(video.activeCount("error")).toBe(0);
  });

  it("times out metadata wait and removes listeners", async () => {
    const video = new FakeVideo();
    await expect(
      waitForVideoMetadata(
        video as unknown as HTMLVideoElement,
        new AbortController().signal,
        5
      )
    ).rejects.toHaveProperty("name", "TimeoutError");
    expect(video.activeCount("loadedmetadata")).toBe(0);
    expect(video.activeCount("error")).toBe(0);
  });

  it("cleans all seek listeners after a successful frame seek", async () => {
    const video = new FakeVideo();
    video.readyState = 1;
    let current = 0;
    Object.defineProperty(video, "currentTime", {
      get: () => current,
      set: (value: number) => {
        current = value;
        queueMicrotask(() => {
          video.readyState = 2;
          video.dispatchEvent(new Event("seeked"));
        });
      },
    });
    await seekVideoTo(
      video as unknown as HTMLVideoElement,
      1,
      new AbortController().signal
    );
    expect(video.activeCount("seeked")).toBe(0);
    expect(video.activeCount("loadeddata")).toBe(0);
    expect(video.activeCount("error")).toBe(0);
  });

  it("cancels a pending seek and removes all handlers", async () => {
    const video = new FakeVideo();
    video.readyState = 1;
    const controller = new AbortController();
    const pending = seekVideoTo(
      video as unknown as HTMLVideoElement,
      1,
      controller.signal
    );
    controller.abort();
    await expect(pending).rejects.toHaveProperty("name", "AbortError");
    expect(video.activeCount("seeked")).toBe(0);
    expect(video.activeCount("loadeddata")).toBe(0);
    expect(video.activeCount("error")).toBe(0);
  });

  it("does not rewind an inference seek to a stale displayed frame", () => {
    const video = new FakeVideo();
    video.readyState = 2;
    video.currentTime = 0.35;
    Object.defineProperty(video, "paused", { value: true });

    syncVideoToFrame(
      video as unknown as HTMLVideoElement,
      0,
      false,
      true
    );
    expect(video.currentTime).toBe(0.35);

    syncVideoToFrame(
      video as unknown as HTMLVideoElement,
      0,
      false,
      false
    );
    expect(video.currentTime).toBe(0);
  });

  it("times out a seek that never emits a completion event", async () => {
    const video = new FakeVideo();
    video.readyState = 1;
    await expect(
      seekVideoTo(
        video as unknown as HTMLVideoElement,
        1,
        new AbortController().signal,
        5
      )
    ).rejects.toHaveProperty("name", "TimeoutError");
    expect(video.activeCount("seeked")).toBe(0);
    expect(video.activeCount("loadeddata")).toBe(0);
    expect(video.activeCount("error")).toBe(0);
  });

  it("counts unique tracks by vehicle class and groups timeline buckets", () => {
    const result = summarize([
      {
        time: 0,
        detections: [
          {
            id: 1,
            class: "car",
            score: 0.9,
            x: 10,
            y: 10,
            width: 10,
            height: 10,
          },
          {
            id: 2,
            class: "bus",
            score: 0.8,
            x: 20,
            y: 20,
            width: 10,
            height: 10,
          },
        ],
      },
      {
        time: 10,
        detections: [
          {
            id: 1,
            class: "car",
            score: 0.9,
            x: 12,
            y: 11,
            width: 10,
            height: 10,
          },
        ],
      },
    ]);
    expect(result.total).toBe(2);
    expect(result.counts.car).toBe(1);
    expect(result.counts.bus).toBe(1);
    expect(result.timeline).toEqual([
      { seconds: 0, flow: 2 },
      { seconds: 10, flow: 1 },
    ]);
    expect(result.congestion).toBe("Low");
  });

  it("summarizes a large sampled session without changing track uniqueness", () => {
    const results = Array.from({ length: 600 }, (_, index) => ({
      time: index * 1.25,
      detections: Array.from({ length: 30 }, (_, id) => ({
        id: id + 1,
        class: (["car", "motorcycle", "bus", "truck"] as const)[id % 4],
        score: 0.42,
        x: id * 4,
        y: id * 3,
        width: 20,
        height: 10,
      })),
    }));
    const summary = summarize(results);
    expect(summary.total).toBe(30);
    expect(summary.timeline.length).toBeGreaterThan(50);
    expect(summary.peak).toBe(240);
    expect(summary.density).toBe(100);
    expect(summary.counts).toEqual({ car: 8, motorcycle: 8, bus: 7, truck: 7 });
  });

  it("exports the key summary metrics in CSV form", () => {
    const csv = reportCsv(summarize([]));
    expect(csv).toContain("Unique vehicles,0");
    expect(csv).toContain("Estimated density (%),0");
  });
});
