# FlowSight AI — Demo and Testing Guide

This guide verifies the dashboard and browser-local vehicle-analysis flow. No real-world accuracy, identity tracking, or road-engineering validation is implied.

## A. Automated checks

From the repository root, with dependencies installed:

```bash
pnpm check
pnpm test
pnpm build
```

Expected: TypeScript exits successfully; Vitest reports all test files and cases passed (currently 13 tests across server checks and traffic helper tests); Vite and the Express bundle finish. Bundle-size and platform-script notices may appear as warnings and are not test failures. Investigate nonzero exit codes before merging.

## B. Dashboard demo smoke test

1. Start `pnpm dev`, open `http://localhost:3000`, and confirm the FlowSight AI title, overview metrics, video panel, chart, vehicle categories and `DEMO DATA` status appear.
2. Confirm the sample traffic scene has annotated sample labels and sample totals; this is illustrative content, not a live camera.
3. Move the frame slider. The current sample frame indicator and demo timeline should respond.
4. Select **Export** and check that `flowsight-report.json` downloads and contains a summary, timeline and the estimate disclaimer. Select **Download CSV** and verify the report contains vehicle totals, categories, density/congestion estimate and time buckets.
5. Resize the window to a narrow/mobile width. Confirm the sidebar collapses and the metrics, chart, controls and category cards stay visible without horizontal page overflow.

## C. Upload validation checks

1. Choose **Analyze a video** and select a short browser-decodable `.mp4`, `.webm`, `.ogg`, or `.mov` clip below 200 MB. The file name, size and local-file state should appear.
2. Choose an image or unsupported file type, if available. The page should show an explanatory error and not start analysis.
3. Choose an empty file or a video over the documented 200 MB limit only if a safe test fixture is available. Confirm a validation message appears before model inference.
4. Confirm the browser preview plays locally and that uploaded file data is not sent to an application API. Initial model assets may be fetched from public model hosting.

## D. Real browser inference smoke test

Use a short, clear, lawfully obtained test clip showing ordinary daytime road traffic. Do not commit or upload real traffic footage to GitHub. Select **Run vehicle analysis**. Expected: progress/status text advances; sampled-frame boxes show recognized vehicle classes and generated IDs; the analysis finishes with a nonzero/appropriate summary if recognizable traffic is present; charts and category metrics update; and local CSV/JSON exports can be downloaded.

Detection counts can be zero or incomplete on small, distant, blurry, occluded, nighttime or unsupported footage. The project uses a general-purpose COCO-SSD model and simple centroid association. Validate behavior qualitatively, not against a precise expected count. Do not treat its output as evidence in safety-critical decisions.

## E. Troubleshooting

- Model download/loading failure: inspect browser console and network access, then refresh and retry.
- Unsupported codec: convert a copy to H.264 MP4 or a browser-supported WebM.
- No or unstable boxes/IDs: use a clear, short clip with visible vehicles; occlusion and close crossings can cause missed detections or identity changes.
- Build succeeds with a large-chunk warning: confirm exit code is 0; the detector libraries are dynamically loaded for the analysis flow.
