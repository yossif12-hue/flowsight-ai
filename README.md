# FlowSight AI — Intelligent Traffic Monitoring

**A computer-vision traffic dashboard by Yossif Alkfas**

FlowSight AI analyzes a selected road-traffic video in the browser. It detects and classifies cars, motorcycles, buses, and trucks, associates detections across sampled frames with lightweight centroid tracking, displays per-session metrics, estimates a coarse congestion signal, and exports CSV/JSON summaries. Video frames stay on the user's device and are not sent to this app's server.

> **Important:** FlowSight is a learning/demo tool, not a certified traffic-engineering or public-safety system. COCO-SSD is a general-purpose object detector, not a traffic-specialized detector. Sampling, occlusion, camera angle, lighting, weather and dense scenes affect accuracy. The centroid tracker is not a production multi-object tracking algorithm; an ID may switch when objects cross or occlude one another. Density is an estimate from sampled detections; speed and lane counts are not calibrated.

## Quick start

Requirements: Node.js 20 or newer and pnpm 10.18.0. From the repository root:

```bash
pnpm install
pnpm dev
```

Open the local URL printed by Vite (the managed project uses port 3000). Type checking, unit tests and production compilation:

```bash
pnpm check
pnpm test
pnpm build
```

For OS-specific requirements, pinned pnpm installation and production startup, see [INSTALL_AND_RUN.md](./INSTALL_AND_RUN.md). For a detailed Arabic computer setup/run guide and verified test record, see [docs/RUNBOOK_AR.md](./docs/RUNBOOK_AR.md). For feature tests and browser inference checks, see [DEMO_TESTING_GUIDE.md](./DEMO_TESTING_GUIDE.md).

The web app is a React/Vite frontend with a prepared Express/tRPC backend. Video inference runs in the browser; the backend serves health and starter platform routes and does not receive video files or persist analysis sessions. TensorFlow.js and COCO-SSD model assets are downloaded from their public host on first inference.

## Screenshots

These screenshots show the local demo dashboard (not a live camera or a completed inference result):

![FlowSight dashboard screenshot](./docs/screenshots/flowsight-desktop.png)

The Arabic runbook includes the verified test record, installation commands, video workflow, privacy notes and troubleshooting steps.

## How to use

1. Open the dashboard and inspect the built-in sample visualization. Sample data is clearly marked as demo data.
2. Select **Analyze a video** or drag a supported video onto the video panel. Supported browser formats are MP4, WebM, OGG, and MOV (browser codec support varies); maximum size is 200 MB.
3. Select **Run vehicle analysis**. The first run downloads/initializes TensorFlow.js and the COCO-SSD Lite model in the browser. Keep the tab open during processing.
4. Review sampled detections, track totals, vehicle category counts, the flow chart, and the approximate congestion label. Move the frame slider to inspect frame snapshots.
5. Select **Export** for JSON details or **Download CSV** for a compact statistics report.

## What is measured

A supported class is counted once per assigned track ID rather than once in every frame. Flow-chart values represent raw detections in sampled frames grouped into 10-second intervals. The congestion percent is a heuristic based on the count in the final sampled frame; it is not calibrated vehicle density, queue length, or a measured volume-to-capacity ratio. A directional diagram in the demo is illustrative and does not claim to infer real directions from an uploaded video.

## Privacy

Inference runs locally in the browser. The selected clip is represented by a browser object URL and is never uploaded to the application backend. The browser downloads the model assets from TensorFlow Hub/model hosting on first use, so network access is needed for initial model load. Exported reports are generated locally. No video is persisted to the managed database. Do not upload footage unless you have the right and consent to process it.

## Limitations and roadmap

Current scope: one local video at a time, sampled-frame object detection, approximate centroid-based tracking, basic classes and counts, heuristic traffic indicators, local exports, demo session visualization. Not included: live camera ingestion, server-side batch processing, calibrated real-world speed, road/lane geometry setup, robust re-identification, incident detection, multi-user accounts, database-backed session history or certified operational alerts. For production deployment, validate a traffic-specific model on representative local footage, add camera calibration and lane geometry, conduct privacy/security review, and measure performance and error rates before operational use.

## Troubleshooting

- **Model does not load:** check network connectivity and reload; initial model and TensorFlow assets are fetched by your browser.
- **Video does not play:** re-export with H.264 MP4 or WebM and confirm the browser can decode the chosen codec.
- **Slow analysis:** inference is local and depends on device/browser GPU or CPU. Long clips are sampled; keep the browser tab active and try a shorter clip.
- **Unexpected counts or IDs:** the general-purpose model may miss distant, occluded, nighttime or unusual vehicles, and centroid association can switch IDs in dense traffic.
- **Unsupported file or size:** choose MP4, WebM, OGG, or MOV under 200 MB.

## Project structure

- `client/src/pages/Home.tsx` — dashboard, video upload/analysis workflow, visualizations, and report downloads.
- `client/src/lib/traffic.ts` — detector/model lifecycle, tracking, metric calculations, validation, and CSV serialization.
- `client/src/index.css` — Urban Observatory responsive design system.
- `server/` — initialized Express/tRPC platform server; no video endpoint is implemented.
- `public/manus-routes.json` — route manifest.
- `TODO.md` and `plan.md` — delivery state and product/design plan.

## Tests

`pnpm check` checks project TypeScript. `pnpm test` runs the existing Vitest suite and feature tests. `pnpm build` compiles the frontend and backend. The detector itself requires a browser runtime and downloaded model assets; results vary by hardware and input, so no accuracy guarantee is implied.

## Attribution


## License

All rights reserved. See [`LICENSE`](./LICENSE) for the terms.

## Attribution

This project was made by **Yossif Alkfas**. Phone number: **01270903132**.
