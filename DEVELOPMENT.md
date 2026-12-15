# DotDrill: development notes

How DotDrill works and how to build, test and deploy it. For using the app, see the [README](README.md).

## Targets

All targets are original artwork. Coordinates are in millimetres from the top-left corner of the page.

The ring targets come from one data file, [src/targets/targets.json](src/targets/targets.json):

| Target | Paper | Rings | Marker IDs |
| --- | --- | --- | --- |
| Letter rings | US Letter 215.9 × 279.4 mm | r = 15/30/45/60/75 mm, scoring 10/9/8/7/6 | 0–3 |
| Letter precision | US Letter | r = 8/16/24/32/40/48 mm, scoring 10 to 5 | 4–7 |
| A4 rings | A4 210 × 297 mm | as Letter rings | 8–11 |
| A4 precision | A4 | as Letter precision | 12–15 |

The fun targets are built in code, in [src/targets/fun.ts](src/targets/fun.ts): nine dots, plate rack, shrinking dots, silhouette, hostage, darts, balloons, alien and ace of spades. Each one is printed on Letter and A4. Design *i* in `FUN_DESIGNS` (counting from 0) uses marker IDs 16 + 8*i* to 19 + 8*i* on Letter and the next four on A4. To keep printed pages working, only add new designs at the end of the list. A design is drawn inside ±94 mm of the page centre, which keeps it clear of the markers, the header and the check bar on both papers. Use pale fills: dark ink swallows the laser dot.

Every target scores through a list of *zones* (circle, ellipse, rectangle, polygon or dartboard wedge). A hit scores the first zone that contains it, and scores can be negative (a no-shoot). Targets with several aim points, such as the dots, measure group offset and spread from each hit's nearest aim point.

Each target has four 30 mm ArUco markers (dictionary `ARUCO_MIP_36h12`), placed 10 mm in from the page edges with a white quiet zone and listed clockwise from top-left. The aim point is the page centre, and a 100 mm check bar confirms the page printed at 100%. Every target uses different marker IDs, so the app recognises which one is in view. Ready-made files are in [public/targets/](public/targets/), and `npm run targets` rebuilds them.

## How detection works

1. **Camera.** `getUserMedia` asks for the rear camera at 1280 × 720 and 60 fps, and accepts what the device gives. Manual controls (exposure, focus, white balance, torch, zoom) are feature-detected.
2. **Frames.** Every new frame (`requestVideoFrameCallback`, timed at capture where the browser reports it) is scaled to the processing width (default 640) and sent, in order, to a Web Worker.
3. **Markers.** About twice a second, a larger frame goes to [js-aruco2](https://github.com/damianofalcioni/js-aruco2). A least-squares homography is fitted from all visible marker corners (16 when all four are seen). Drift of more than 2 px moves the detection area to follow the target, which a hand-held phone does all the time. Only a jump of more than 4% of the frame width relearns the background and drops a flash in progress. If any marker stays hidden for more than 2 s, detection pauses and the screen says which one.
4. **Detection area.** Only the page area between the markers is examined, minus the markers themselves.
5. **Flash detection** ([src/vision/detector.ts](src/vision/detector.ts)). It compares each frame against a slowly updating background of the laser's colour channel and a chroma score. Hot pixels show a rise in brightness, plus either a rise in laser colour or saturation (white centre, coloured fringe). They are grouped into blobs, and a blob counts only if it:
   - is a plausible dot size and compact (not long and thin)
   - shows the laser colour, or is a small saturated core without the other colour's fringe
   - sits in quiet surroundings that didn't change since the previous frame (a moving hand does)
   - is brighter than its surroundings
6. **Position and shots.** Each kept blob gives an intensity-weighted centroid, which the homography maps into page millimetres. Detections in consecutive frames merge into one shot, timed at its first frame ([src/vision/shots.ts](src/vision/shots.ts)). There is a 150 ms lockout (adjustable), and a light that stays on longer than 1 s is not a shot (a laser pointer pressed by hand stays on 150-550 ms).

The detector is deterministic: its output depends only on the frames and the settings. The live app, the Replay screen and the Node replay harness all run the same `Pipeline` class.

## Architecture

| Module | Role |
| --- | --- |
| [src/camera.ts](src/camera.ts) | Camera access, capability detection, manual controls |
| [src/vision/markers.ts](src/vision/markers.ts), [homography.ts](src/vision/homography.ts) | Marker detection, homography fitting and mapping |
| [src/vision/detector.ts](src/vision/detector.ts), [shots.ts](src/vision/shots.ts) | Flash detection and shot merging |
| [src/vision/pipeline.ts](src/vision/pipeline.ts), [worker.ts](src/vision/worker.ts), [src/engine.ts](src/engine.ts) | Per-frame pipeline, Web Worker, frame pump |
| [src/scoring.ts](src/scoring.ts), [src/stats.ts](src/stats.ts) | Ring scores and group statistics (MPI, offset, extreme spread, mean radius) |
| [src/drills.ts](src/drills.ts) | Drill rules (free, five-shot, draw, par, zeroing), independent of the DOM |
| [src/storage.ts](src/storage.ts) | IndexedDB sessions, CSV/JSON export, JSON import |
| [src/targets/](src/targets/) | Target data and SVG artwork |
| [src/pages/](src/pages/), [src/ui/](src/ui/) | Screens and UI components (no framework) |

To add a ring target, add an entry to `targets.json` with four new marker IDs below 16. To add a fun target, add a design at the end of `FUN_DESIGNS`. Then run `npm run targets`.

## Build and run

Needs Node 22.

```sh
npm install
npm run dev          # http://localhost:5173 (the camera works on localhost)
HTTPS=1 npm run dev  # self-signed HTTPS, so a phone on the same Wi-Fi can use its camera
npm test             # unit tests, synthetic replay, clip replay (needs ffmpeg)
npm run build        # type-check and build to dist/
npm run targets      # rebuild public/targets/*.svg and *.pdf (PDF needs Inkscape)
npm run replay -- clip.webm --expected 50 [--laser green] [--sensitivity 60] [--markers]
```

## Tests

- **Unit tests:** homography, scoring, group statistics, shot merging, drills, detector and marker tracking. Marker tracking renders targets in perspective and checks that mapped positions are within 3 mm at known points.
- **Synthetic replay** ([tests/replay.synthetic.test.ts](tests/replay.synthetic.test.ts)): a 12-second session through the full pipeline, with 20 shots, a hand sweeping across the page, a laser held on for 800 ms and the room light dimming. Every shot must be found once, within 3 mm.
- **Clip replay harness** ([tests/replay.clips.test.ts](tests/replay.clips.test.ts)): decodes each clip in [test-data/clips/](test-data/clips/) with ffmpeg and compares the hit count with a sidecar JSON, such as `my-clip.json` containing `{"expectedHits": 50, "laser": "red"}`. Clips recorded on the Detection test screen can be dropped in here.
- **End-to-end** (optional, needs Chromium): `npx tsx scripts/e2e/make-fake-camera.ts`, then `npm run build && npx vite preview --port 4173`, then `node scripts/e2e/run.mjs`. It drives the built app with a synthetic fake webcam.

## Deploying to GitHub Pages

1. Create a public repository and push this project to its `main` branch. For example, with the GitHub CLI: `gh repo create DotDrill --public --source . --push`.
2. In the repository, go to **Settings › Pages** and set **Source** to **GitHub Actions**.
3. Each push to `main` runs [.github/workflows/deploy.yml](.github/workflows/deploy.yml), which tests, builds with the right base path (`/<repo>/`, or `/` for a `<user>.github.io` repository) and deploys. The site appears at `https://<user>.github.io/<repo>/`.

