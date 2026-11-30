# Changelog

Live app: https://peckkie.github.io/climbpose-lab/ (deploys from `main`).
The plan behind each step is in [docs/ROADMAP.md](docs/ROADMAP.md).

## v1.0 (2026-11-30)

Phases 5 to 7. The app is now something you can hand to another climber: open a link, drop in a
clip, keep the results, and post them.

**Live**
- Deployed on GitHub Pages, and every push to `main` redeploys after typecheck, layer check, tests
  and build pass (#15)
- About & privacy box in the app: what is fetched from where, and that the video is never uploaded (#15)

**Coaching**
- Crux sequence: one 1080×1350 image of the 6 frames before coming off, with the cues underneath (#16)
- All crux cues and tips live in one rule table (`src/coaching.ts`), in English and Thai (#17)
- 👍 / 👎 on every cue and tip, saved in the browser with the measured values, plus an "x% agree"
  summary and a `climbpose-ratings.json` download for tuning the rules (#22)
- Ghost of the other attempt: the sent (or highest) attempt drawn faintly over this one, at the
  same height on the wall (#18)

**History**
- Saved sessions move to IndexedDB and keep the pose track, so a clip opened again loads in under a
  second instead of being re-analysed, and old sessions can be re-run with new code (#19)
- Export / import `.climbpose.json` to move sessions between devices (#19)
- Sends and the first sent attempt are recorded ("FLASH ✓", "sent on attempt 3 ✓") (#19)
- Progress charts: Flow, % weight on hands and crux gap over time, per route or per grade (#20)

**Export**
- Presets for Instagram Reels, TikTok, YouTube Shorts and the original frame, with the video
  length shown before you render (#23)
- A caption to paste: route, result, numbers, next thing to try, app link, hashtags (#23)

**Fixes**
- Switching language no longer clears the grade and tag you picked (#23)

**Still open:** the crux thresholds are a first guess until a coach labels some attempts, the
accuracy check covers only 3 hand-labelled clips, and the camera tracker loses the wall when the
climber fills the frame.

## v0.5 (2026-11-27)

Phases 2 to 4 (v0.4 was never tagged; its work is here).

**Accuracy**
- Labelling card: mark attempt start / end, sent, crux, last hold and left/right errors on a clip;
  `npm run eval` scores the app against those labels (#5)
- Re-grips of one hold count as one physical hold; holds and moves are counted separately (#6)
- Camera tracking handles pan, zoom and roll against keyframes, and the floor comes from the feet's
  lowest point at the wall (#7)
- Leg left/right swaps fixed with a body-side check when the hips overlap (#8)

**Speed**
- Pose estimation runs in a Web Worker and camera tracking in a second one, so the page stays
  usable and an analysis can be cancelled (#9, #10)

**Usability**
- Thai / English interface (#11)
- Warnings when a clip will be hard to analyse, each linked to the tip that fixes it (#12)
- Phone layout: video stays on top, cards move into a bottom sheet (#13)
- Filming guide in the app (#14)

## v0.3 (2026-11-26)

Phase 1: the single HTML file became a Vite + TypeScript project.

- Analysis core split into modules with no DOM access, checked by `npm run lint:layers` (#1, #4)
- Regression tests against accepted results on every pose fixture, and parity tests against v0.2 (#1)
- Attempt start found from the step-up off the low footholds (#2)
- Media, pose and camera split out; the app runs through the core pipeline (#3)

## v0.2 (2026-11-26)

The original single-file app (tagged when the repo was created).

- Body load: weight shared between hands and feet by 2D statics, kg at each support and torque
  at shoulders, elbows, hips and knees
- Session history in the browser, with the change in Flow on the same route
- Gym wall vs real rock, detected automatically or picked
- Sent / not sent for every attempt, with the high point and last hold
- Crux breakdown for each failed attempt, with up to three things to try
- Route info (gym with Google Maps link, grade system, grade, tag colour, name), route photo,
  hold tagging
- Overlay looks (Neon, Chalk, Thermal), route map end card, MP4 export at 30 fps with WebCodecs,
  per-frame CSV and summary JSON
