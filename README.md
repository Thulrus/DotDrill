# DotDrill

A laser dry-fire trainer that runs in the browser. Your phone's camera watches a printed target, detects each flash from a laser training cartridge, and logs, scores and draws every hit.

- **Private by design.** Video is processed on the device and never uploaded. There is no backend, no account and no analytics. Sessions are stored in the browser (IndexedDB).
- **Installable and offline.** It's a PWA: add it to the home screen, and after the first visit it works without a connection.
- **Free to host.** It's a static site deployed to GitHub Pages by a GitHub Actions workflow.

> **Safety.** For dry fire with a laser training cartridge only. Every session: unload and check the chamber and magazine, keep all live ammunition out of the room, and point at a safe backstop. Never use the app with live ammunition.

## What's in it

| Screen | What it does |
| --- | --- |
| Detection test | Phase 0 test page. Live preview with actual resolution and frame rate, camera controls, red/green laser choice, sensitivity and lockout sliders, a running flash count with reset, a shot log, and clip recording for test data. |
| Print a target | Three printable targets, as PDF or SVG, or printed straight from the browser. |
| Train | Drills: free practice, five-shot group, draw (random 2–5 s delay, then one shot) and par time (start and end beep). A safety checklist on every start screen. Live view of numbered hits with the last one highlighted, score and split. Hit sound can be muted, and the screen stays awake during a drill. |
| History | Saved sessions, a trend chart (score per shot, group size, draw time), CSV and JSON export, JSON import and delete. |
| Settings | Laser colour, sensitivity, lockout, processing resolution, target, timing offset, point-of-impact correction and a laser zeroing routine. |
| Replay a clip | Runs a recorded clip through the same detector with your current settings. |

### Targets

All targets are original artwork, generated from one data file, [src/targets/targets.json](src/targets/targets.json). Coordinates are in millimetres from the top-left corner of the page.

| Target | Paper | Rings | Marker IDs |
| --- | --- | --- | --- |
| Letter rings (the spec target) | US Letter 215.9 × 279.4 mm | r = 15/30/45/60/75 mm, scoring 10/9/8/7/6 | 0–3 |
| Letter precision | US Letter | r = 8/16/24/32/40/48 mm, scoring 10 to 5 | 4–7 |
| A4 rings | A4 210 × 297 mm | as Letter rings | 8–11 |

Each target has four 30 mm ArUco markers (dictionary `ARUCO_MIP_36h12`), placed 10 mm in from the page edges with a white quiet zone and listed clockwise from top-left. The aim point is the page centre, and a 100 mm check bar confirms the page printed at 100%. Every target uses different marker IDs, so the app recognises which one is in view. Ready-made files are in [public/targets/](public/targets/), and `npm run targets` rebuilds them.

## Using it

1. **Print** a target at 100% ("Actual size"; turn off "fit to page") on matte white paper. Measure the check bar: it must be 100 mm.
2. **Hang** it flat at aiming height, in front of a safe backstop.
3. **Place the phone** on a stand 40–100 cm from the target, off to one side or below your line of fire, so the page fills most of the picture with all four corner squares in view. An angled view is fine.
4. **Light:** normal room light is fine. Avoid glare, sunlight on the paper and flickering lights. The darker the paper looks on screen, the more the dot stands out. Use *Lock focus, white balance and lower exposure* in the camera controls, or dim the lights a little.
5. **Run the Detection test first** (below). Then train.

### Phase 0 detection test: pass criteria

Do this on your phone with your real laser cartridge, on the Detection test screen:

- [ ] At least 48 of 50 trigger pulls detected
- [ ] No false hits during 5 minutes of idle viewing in normal room light
- [ ] No pull counted twice

If any criterion fails, record a clip of it (Record clip) and note what the screen shows. The status lines report the paper brightness, frames the browser skipped, lights ignored for staying on longer than 1 s, merges inside the lockout, and why candidate dots were rejected (`small`, `large`, `colour`, `shape`, `motion`, `contrast`).

### Troubleshooting

| Symptom | Try |
| --- | --- |
| Missed shots | Raise sensitivity. Lower the exposure (the paper brightness should be well under 225). Move the phone closer. Set a higher processing resolution in Settings. |
| False hits | Lower sensitivity. Keep hands and shadows off the target. Remove moving red or shiny objects from view. |
| One pull counts twice | Raise the lockout. |
| "Looking for the target" | A corner square is cut off, blurred, too small or washed out by glare. Move closer or change the angle. |
| Camera won't start | The page needs HTTPS (GitHub Pages provides it) and camera permission for the site. |
| Draw times read slow | Camera and speaker delay. Set a timing offset in Settings. |
| Laser doesn't hit where the sights point | Settings › Zero the laser: aim at the centre, fire five shots, apply the correction. |

iPhone and iPad: Safari exposes few manual camera controls, so lighting matters more there. Chrome on Android exposes the most.

## How detection works

1. **Camera.** `getUserMedia` asks for the rear camera at 1280 × 720 and 60 fps, and accepts what the device gives. Manual controls (exposure, focus, white balance, torch, zoom) are feature-detected.
2. **Frames.** Every new frame (`requestVideoFrameCallback`, timed at capture where the browser reports it) is scaled to the processing width (default 640) and sent, in order, to a Web Worker.
3. **Markers.** About twice a second, a larger frame goes to [js-aruco2](https://github.com/damianofalcioni/js-aruco2). A least-squares homography is fitted from all visible marker corners (16 when all four are seen). If the markers move more than 2 px, the background model resets. If any marker stays hidden for more than 2 s, detection pauses and the screen says which one.
4. **Detection area.** Only the page area between the markers is examined, minus the markers themselves.
5. **Flash detection** ([src/vision/detector.ts](src/vision/detector.ts)). It compares each frame against a slowly updating background of the laser's colour channel and a chroma score. Hot pixels show a rise in brightness, plus either a rise in laser colour or saturation (white centre, coloured fringe). They are grouped into blobs, and a blob counts only if it:
   - is a plausible dot size and compact (not long and thin)
   - shows the laser colour, or is a small saturated core without the other colour's fringe
   - sits in quiet surroundings that didn't change since the previous frame (a moving hand does)
   - is brighter than its surroundings
6. **Position and shots.** Each kept blob gives an intensity-weighted centroid, which the homography maps into page millimetres. Detections in consecutive frames merge into one shot, timed at its first frame ([src/vision/shots.ts](src/vision/shots.ts)). There is a 150 ms lockout (adjustable), and a light that stays on longer than 1 s is not a shot (a laser pointer pressed by hand stays on 150-550 ms).

The detector is deterministic: its output depends only on the frames and the settings. The live app, the Replay screen and the Node replay harness all run the same `Pipeline` class.

### Architecture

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

To add a target, add an entry to `targets.json` with four new marker IDs, then run `npm run targets`.

## Development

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

### Tests

- **Unit tests:** homography, scoring, group statistics, shot merging, drills, detector and marker tracking. Marker tracking renders targets in perspective and checks that mapped positions are within 3 mm at known points.
- **Synthetic replay** ([tests/replay.synthetic.test.ts](tests/replay.synthetic.test.ts)): a 12-second session through the full pipeline, with 20 shots, a hand sweeping across the page, a laser held on for 800 ms and the room light dimming. Every shot must be found once, within 3 mm.
- **Clip replay harness** ([tests/replay.clips.test.ts](tests/replay.clips.test.ts)): decodes each clip in [test-data/clips/](test-data/clips/) with ffmpeg and compares the hit count with a sidecar JSON, such as `my-clip.json` containing `{"expectedHits": 50, "laser": "red"}`. Clips recorded on the Detection test screen can be dropped in here.
- **End-to-end** (optional, needs Chromium): `npx tsx scripts/e2e/make-fake-camera.ts`, then `npm run build && npx vite preview --port 4173`, then `node scripts/e2e/run.mjs`. It drives the built app with a synthetic fake webcam.

## Deploying to GitHub Pages

1. Create a public repository and push this project to its `main` branch. For example, with the GitHub CLI: `gh repo create DotDrill --public --source . --push`.
2. In the repository, go to **Settings › Pages** and set **Source** to **GitHub Actions**.
3. Each push to `main` runs [.github/workflows/deploy.yml](.github/workflows/deploy.yml), which tests, builds with the right base path (`/<repo>/`, or `/` for a `<user>.github.io` repository) and deploys. The site appears at `https://<user>.github.io/<repo>/`.

## Licences

The app is under the MIT licence ([LICENSE](LICENSE)). ArUco detection uses js-aruco2 (MIT), vendored in [src/vendor/aruco.js](src/vendor/aruco.js) after it was evaluated against the spec; see [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).
