# FlowSight AI Implementation Plan

## Product approach
FlowSight AI is an English-language traffic video analysis dashboard for a single uploaded video at a time. Video analysis runs in the browser to avoid uploading sensitive footage to the application server. A browser-side object detector identifies supported vehicle categories on sampled frames; a lightweight centroid tracker associates detections between adjacent sampled frames and generates unique IDs. A virtual line counts directional crossings. Aggregated results feed the dashboard, congestion estimate, and downloadable CSV/JSON reports. The interface must label the analysis as a sampled-frame estimate, make detection limitations visible, and offer a sample dashboard so users can inspect the product before selecting a clip.

The first deliverable prioritizes reliable, understandable browser-based analysis and a working UI over camera streaming, fleet account management, real-world speed calibration, or cloud video storage. It must never imply that real speed or exact road density can be inferred without camera calibration. Project data stays in browser memory/local export; the configured managed database remains unused by the initial product.

## Structure
- `client/src/pages/Home.tsx`: dashboard, upload/validation, analysis lifecycle, video preview, metrics, charts and exports.
- `client/src/lib/`: analysis engine, tracker, metric calculations, report serialization and validation helpers.
- `client/src/index.css`: Urban Observatory visual system, responsive dashboard and accessible contrast.
- `server/`: existing scaffold and `/api/health` endpoint; no video data is sent to the server.
- `public/manus-routes.json`: route manifest for the dashboard.
- `README.md`, `docs/`, `LICENSE`, `CONTRIBUTING.md`, `SECURITY.md`, `TODO.md`: English documentation, setup, attribution and test guidance.

## Design: Urban Observatory
Design movement: modern civic mobility observatory, combining an airy control-room dashboard with map-like data marks. Core principles: immediate legibility, trustworthy metrics, quiet hierarchy and clear privacy affordances. Color philosophy: cool off-white surfaces and slate text create a reliable analytical canvas; indigo is reserved for primary actions and series, while lime means active movement and orange/red are reserved for congestion. Layout paradigm: a compact persistent navigation rail beside a broad operational canvas, with video evidence anchoring the left and decision metrics to the right. Signature elements: a thin roadway-line motif, signal-like status pips and small coordinate labels around analytic surfaces. Interaction philosophy: direct manipulation, obvious upload feedback, visible progress, and explanations adjacent to derived metrics. Animation: brief, restrained transitions for status changes and chart entry; respect reduced-motion preferences and avoid looping decoration. Typography: IBM Plex Sans with tabular numerals for metrics; clear display, section and annotation levels. Brand essence: dependable traffic-video intelligence for students, operators and mobility teams; precise, transparent, approachable. Voice: concise and evidence-led. Example headlines: “See the movement behind the numbers.” and “Every count, tied to a frame.” Wordmark concept: FLOW / SIGHT as a compact wordmark with a two-lane line passing through a focus frame. Signature brand color: observatory indigo `#5267D8`.

## Runtime and dependencies
Use the initialized React/Express/tRPC/Drizzle project on port 3000. Declare its development process using the managed runtime configuration, provide `/manus-routes.json`, and preserve the existing app health endpoint. Use TypeScript checks, unit tests for tracker/metrics/upload validation, production compilation, and an HTTP readiness request. Heavy models and video files must not be stored in the database or sent to the server. No external API keys are required for local browser analysis.
