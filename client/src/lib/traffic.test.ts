import { describe, expect, it } from "vitest";
import { isSupportedVideo, nearestTrackId, reportCsv, summarize, type Detection } from "./traffic";

describe("traffic analysis helpers", () => {
  it("accepts a supported non-empty video within the size limit", () => {
    expect(isSupportedVideo({ type: "video/mp4", size: 1024 } as File)).toBeNull();
  });
  it("rejects unsupported, empty, and oversized uploads", () => {
    expect(isSupportedVideo({ type: "image/png", size: 100 } as File)).toMatch(/Unsupported/);
    expect(isSupportedVideo({ type: "video/mp4", size: 0 } as File)).toMatch(/empty/);
    expect(isSupportedVideo({ type: "video/mp4", size: 201 * 1024 * 1024 } as File)).toMatch(/200 MB/);
  });
  it("matches a nearby prior track and returns null when none is close", () => {
    const prior: Detection[] = [{ id: 8, class: "car", score: .9, x: 10, y: 10, width: 20, height: 10 }];
    expect(nearestTrackId(15, 12, prior)).toBe(8);
    expect(nearestTrackId(800, 900, prior)).toBeNull();
  });
  it("counts unique tracks by vehicle class and groups timeline buckets", () => {
    const result = summarize([
      { time: 0, detections: [{ id: 1, class: "car", score: .9, x: 10, y: 10, width: 10, height: 10 }, { id: 2, class: "bus", score: .8, x: 20, y: 20, width: 10, height: 10 }] },
      { time: 10, detections: [{ id: 1, class: "car", score: .9, x: 12, y: 11, width: 10, height: 10 }] },
    ]);
    expect(result.total).toBe(2);
    expect(result.counts.car).toBe(1);
    expect(result.counts.bus).toBe(1);
    expect(result.timeline).toEqual([{ seconds: 0, flow: 2 }, { seconds: 10, flow: 1 }]);
    expect(result.congestion).toBe("Low");
  });
  it("exports the key summary metrics in CSV form", () => {
    const csv = reportCsv(summarize([]));
    expect(csv).toContain("Unique vehicles,0");
    expect(csv).toContain("Estimated density (%),0");
  });
});
