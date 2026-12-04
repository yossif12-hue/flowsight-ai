# FlowSight AI — Installation and Run Guide

## Requirements

- Node.js 20 LTS or newer, with npm/Corepack.
- pnpm 10.18.0 (the repository pins this version in `package.json`).
- A current Chromium, Firefox, or Safari browser with local video decoding support.
- Internet access on the first model run so TensorFlow.js and COCO-SSD Lite assets can be loaded.
- 4 GB of available memory recommended; an available GPU/WebGL-capable browser can improve inference speed. CPU-only analysis may be slow.

## Install

Clone the public repository and enter its directory:

```bash
git clone https://github.com/yossif12-hue/flowsight-ai.git
cd flowsight-ai
```

Enable Corepack and install the pinned pnpm release:

```bash
corepack enable
corepack prepare pnpm@10.18.0 --activate
pnpm --version
```

The version command should report `10.18.0`. Install locked dependencies:

```bash
pnpm install --frozen-lockfile
```

If Corepack is unavailable, install Node.js 20+, then install the pinned package manager with `npm install --global pnpm@10.18.0`.

## Run the application

```bash
pnpm dev
```

The Vite/Express development app uses port 3000 by default. Open the local URL shown in the terminal (normally `http://localhost:3000`). Stop it with Ctrl+C.

Production bundle smoke test:

```bash
pnpm build
pnpm start
```

The production process uses port 3000 unless `PORT` is set. The browser-facing detector executes client-side. The managed MySQL scaffolding is not required to analyze videos and is not used for video persistence.

## Supported input

Use a browser-decodable MP4 (H.264 recommended), WebM, OGG, or MOV file under 200 MB. Some browsers do not support every container/codec combination. Video is decoded and sampled locally; it is not uploaded to the application backend. Model assets download from their public hosting source on first use.

## Run automated checks

```bash
pnpm check
pnpm test
pnpm build
```

Detailed manual smoke-test steps and expected outcomes are in [DEMO_TESTING_GUIDE.md](./DEMO_TESTING_GUIDE.md).

## Troubleshooting

- If `pnpm` is unavailable, enable Corepack or install pinned `pnpm@10.18.0`.
- If dependency installation fails, use Node.js 20+ and rerun `pnpm install --frozen-lockfile`.
- If COCO-SSD never loads, allow network requests to its public model hosting domain and refresh the page.
- If the clip is rejected, check file size/type and re-encode to H.264 MP4.
- If analysis is slow, try a short clip, close memory-heavy tabs, and allow the browser to use hardware acceleration.
- The project's CSV/JSON exports contain inferred estimates; they are not calibrated engineering data.
