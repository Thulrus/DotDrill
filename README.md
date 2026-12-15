# DotDrill

DotDrill turns a phone and a printed target into a laser dry-fire trainer. Point the phone's camera at the target. Each time your laser training cartridge or laser pointer flashes, DotDrill finds the hit, scores it and adds it to the session.

**▶ Open DotDrill: <https://thulrus.github.io/DotDrill/>**

It runs in the browser, so there is nothing to install from an app store. Add it to your home screen and it works offline after the first visit.

> **Safety first.** DotDrill is for dry fire with a laser training cartridge only. Before every session, unload and check the chamber and magazine, keep all live ammunition out of the room, and point at a safe backstop. Never use it with live ammunition.

## What you need

- A phone or tablet with a rear camera. Chrome on Android gives the most camera control. Safari on iPhone and iPad works, but lighting matters more there.
- A red or green laser: a laser training cartridge, or a laser pointer for testing.
- A printer, white paper and some tape.
- A stand or tripod for the phone. It can be held by hand, but a steady phone gives the most reliable detection.

## What it does

- **Drills:** free practice, a five-shot group, a draw drill (a beep after a random 2–5 s delay, then one shot) and par time (start and end beeps).
- **Targets:** classic scoring rings, plus fun targets: nine dots, a plate rack, shrinking dots, a silhouette, a hostage target with a no-shoot, a dartboard, balloons, an alien and an ace of spades. Each one prints on US Letter or A4, and the app recognises which one is in view.
- **Live view:** a drawing of the target with numbered hits, the last one highlighted, plus the score and split time.
- **Session summary:** total score, mean point of impact and its offset from centre, extreme spread and mean radius.
- **History:** every session is saved on the device, with a trend chart and CSV or JSON export.
- **Calibration:** a laser zeroing routine for a laser that doesn't hit where the sights point, and a timing offset for camera and speaker delay.
- **Private:** the camera video stays on your device and is never uploaded. There is no account, no server and no tracking.

## Getting started

1. **Print a target.** Open *Print a target* in the app, or download one from [public/targets/](public/targets/). Print at 100% ("Actual size", with "fit to page" turned off) on matte white paper. Measure the check bar: it must be 100 mm.
2. **Hang it** flat at aiming height, in front of a safe backstop.
3. **Place the phone** 40–100 cm from the target, off to one side or below your line of fire. The page should fill most of the picture, with all four black corner squares in view. An angled view is fine: the app corrects for it.
4. **Check the light.** Normal room light is fine. Avoid glare, sunlight on the paper and flickering lights. The darker the paper looks on screen, the more the dot stands out. DotDrill starts the camera slightly darker where the browser allows it, and you can adjust that with *Exposure compensation* in the camera controls.
5. **Run the Detection test.** Fire about 20 times and check that the count matches. Then leave it watching for a few minutes without firing: the count should stay at 0.
6. **Zero your laser** (optional): *Settings › Zero the laser*. Aim at the centre and fire five shots.
7. **Train.** Pick a drill and go.

The *Setup guide* in the app covers the same steps.

## Troubleshooting

| Symptom | Try |
| --- | --- |
| Missed shots | Raise *Sensitivity*. Lower the exposure. Move the phone closer. Set a higher processing resolution in Settings. |
| Hits that you didn't fire | Lower *Sensitivity*. Keep hands and shadows off the target. Remove moving red or shiny objects from view. |
| One shot counts twice | Raise the lockout. |
| "Looking for the target" | A corner square is cut off, blurred, too small or washed out by glare. Move closer or change the angle. |
| Camera won't start | Allow camera permission for the site in your browser settings. |
| Draw times read slow | The camera and speaker add a small delay. Set a timing offset in Settings. |
| Hits land off from where the sights point | Zero the laser: *Settings › Zero the laser*. |

If detection still misbehaves, record a clip on the Detection test screen with *Record clip* and [open an issue](https://github.com/Thulrus/DotDrill/issues) describing what happened. Clips can be replayed through the detector to find the problem.

## For developers

DotDrill is a static TypeScript and Vite app with no backend. [DEVELOPMENT.md](DEVELOPMENT.md) covers how detection works, the code layout, tests, the replay harness, adding targets and deploying to GitHub Pages.

## Licence

MIT ([LICENSE](LICENSE)). Third-party code is listed in [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md). All targets are original artwork.
