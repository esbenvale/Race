# RACE — Find your limit.

A playable single-player WebGL motorcycle racing game, built in the repository root with **Three.js, TypeScript, Rapier 3D, and Vite**. Original procedural motorcycles, skeletal riders, circuits, textures, garage, and synthesized audio are included as source; no paid assets, accounts, API keys, or external asset services are needed.

## Run

Requires **Node.js 22.12+** and a browser with WebGL 2 / WebAssembly.

```sh
npm ci
npm run dev
```

Open the address Vite prints. The server binds to `0.0.0.0` and accepts the Arena preview host. Press **LET’S RIDE**, select a mode and circuit, then **TO THE GRID**. The audio starts after your first interaction.

```sh
npm run build       # TypeScript check + optimized production bundle → dist/
npm run preview     # Serve the production build on port 4173
npm test            # Headless simulation, collision, AI and race tests
npm run test:e2e    # Browser tests, with the dev server already running
npm run test:production # Production smoke + touch-release check; both servers running
npm run test:pages  # Built dist/ at /Race/, no Vite server; run build first
```

`test:e2e` uses a Chromium binary distributed through npm, including its Linux runtime libraries. `CHROMIUM_PATH` overrides the browser, `GAME_URL` overrides the dev URL, and `SCREENSHOTS=1` captures screenshots under ignored `.artifacts/`. This suite uses a development-only telemetry hook; it is deliberately absent from production builds. Software WebGL in CI is substantially slower than native GPU rendering.

### GitHub Pages deployment

The public game URL is **https://esbenvale.github.io/Race/**. The Vite base path is `/Race/`, so compiled JavaScript, CSS, and the favicon resolve beneath this project URL.

In **Settings → Pages → Build and deployment**, the source must be **GitHub Actions**, not “Deploy from a branch.” `.github/workflows/pages.yml` builds and tests the game, verifies the production artifact under `/Race/`, uploads **only `dist/`**, and deploys it after a push/merge to `main`. Pull requests run the same build and Pages smoke checks but cannot deploy. The workflow can also be run manually on `main`.

**Do not publish the repository root through the legacy Jekyll/branch publisher.** Its `index.html` references source TypeScript that the browser cannot run, and it has no compiled stylesheet; that produces an unstyled white page stuck at “Preparing your machine.” `npm run build` and publishing `dist/` are required.

The HTML includes minimal loading/error styling and an independent startup guard. A failed module request produces a reload/error panel even if the main bundle never executes; stalled startup times out after 45 seconds. The game reports its physics and motorcycle initialization stages instead of silently waiting forever.

For another static host, publish `dist/` using HTTPS and adjust Vite’s `base` for that host’s path (`/` at a domain root). There is no backend. A production host should serve JS/WASM with compression and long-lived immutable asset caching. The largest vendor chunk contains Rapier’s embedded WASM (approximately 830 KB gzipped); Vite reports a size advisory, not a build failure.

## Play

| Action             | Keyboard      | Gamepad                    |
| ------------------ | ------------- | -------------------------- |
| Throttle           | W / ↑         | Right trigger / A          |
| Brake              | S / ↓ / Space | Left trigger               |
| Steer / lean       | A / D / ← / → | Left stick                 |
| Aerodynamic tuck   | Left Shift    | Automatic rider speed tuck |
| Camera             | C             | Y                          |
| Pause / resume     | Escape / P    | Start                      |
| Shift down / up    | Q / E         | Left / right bumper        |
| Recover motorcycle | R             | On-screen recovery button  |

Automatic transmission is the default. Enable manual in Settings. Three riding cameras are available: chase, close chase, and rider/cockpit. Mouse or touch-drag rotates the garage preview; scroll or pinch zooms.

**Android / touch:** landscape-oriented HUD, independent steering buttons, separate throttle and brake pedals, camera/recovery buttons, optional shift buttons, multi-touch and pointer-cancel handling. Auto graphics starts at low quality on coarse-pointer devices. Fullscreen and orientation lock are requested only where the browser supports them; neither is required to play. HTTPS is recommended. Real Android hardware performance varies and has not been hardware-certified.

### Modes

- **Quick Race** — three laps against four opponents.
- **Championship** — five rounds, rotating through all circuits; 25/20/16/13/11 points per round, cumulative standings.
- **Time Trial** — three solo timed laps, local personal bests.
- **Practice** — unlimited laps; end the session from Pause.
- **Free Ride** — unlimited riding with clocks and competitive overlays hidden; end from Pause.

All sessions support pause/restart, automatic crash recovery, results, and a cinematic telemetry replay. Sessions end when the player finishes; unfinished rivals are classified by progress and labeled ON TRACK rather than assigned invented finish times. Replays are session-local and bounded to twenty minutes. Championships are session-local, not resumable after closing the browser.

### Circuits

Five original, closed, spline-based routes: **Valle Veloce** (Italian circuit), **Col de l’Aigle** (mountain pass), **Costa del Sol** (coastal road), **Midnight District** (urban circuit), and **Sierra Kartódromo** (technical hairpins). They have individual widths, elevation, banking, grip boundaries, scenery, curbs, solid barriers, grid markings and a finish gantry. These are fictional courses, not licensed reproductions.

Sixteen sequential, forward-direction checkpoints validate a lap. Cutting across the terrain, missing a checkpoint, or recovering invalidates the current lap. A valid lap is required to finish a race. Best valid laps persist per circuit on this device.

## Garage and customization

The 3D workshop renders the actual model factory used in races. Changes update geometry/materials, not a separate thumbnail.

- Three classes: Superbike, Supersport, Naked; different power, torque, mass, redline, aerodynamics and grip.
- Paint picker; gloss, matte, metallic and iridescent pearl materials; factory/stripe/stealth liveries; numbers on the motorcycle.
- Aero body kit, five-/ten-spoke wheels, rim/caliper colors, titanium/carbon/short silencers, screen variants, mirrors, working emissive lighting, seat variants.
- Three rider fits, race/street helmet, gold/smoke/clear visor, one-/two-piece leathers, suit designs, suit/helmet/accent/glove/boot colors.
- Engine, ECU and exhaust performance stages, final-drive gearing, spring/damper tuning, brake stages, road/sport/slick tires and aero efficiency.
- Live power, torque, grip and theoretical straight-line stopping figures; stock/custom comparison.
- Twelve named complete builds, load/delete/overwrite by name, and factory reset.

Performance configuration is passed directly to the vehicle simulation. Upgrades measurably alter acceleration, braking, gear changes, traction, suspension travel, and/or drag. The stopping figure is a reference calculation, not a promise under all cornering/surface conditions. Components are generated for each class, so incompatible meshes cannot be selected. Bike and rider share a race number; there is no arbitrary uploaded decal editor.

Builds, preferences, active customization and per-circuit bests use validated, versioned `localStorage` (`race-garage-v1`). Corrupt data falls back to defaults. Blocked/full storage produces an in-game notice. No data is sent to a server.

## Simulation and architecture

```
src/
  core/          specifications, configuration validation, storage, math
  physics/       dedicated motorcycle solver + Rapier collision world
  vehicle/       motorcycle model factory, skeletal rider, two-bone IK
  world/         route sampling, road mesh, banking, procedural environments
  systems/       AI, race rules, input, cameras/rendering, audio, effects, replays
  ui/            menus, workshop, HUD, results and minimap
  main.ts        lifecycle and system coordination
```

- Fixed **120 Hz** integration, frame-time cap and bounded catch-up, interpolated vehicle transforms.
- Roll dynamics with countersteering and a speed-dependent gyroscopic-stability approximation; contact-force-driven yaw. Visual steering alone does not turn the vehicle.
- Combined longitudinal/lateral friction budget, lateral slip relaxation, asphalt/grass traction, load transfer, front/rear spring travel and damping, pitch, approximated axle unloading, engine torque curve, primary/final reduction, six-speed transmission, shift interruption, engine braking and aerodynamic drag.
- Rapier dynamic chassis-to-chassis and chassis-to-guardrail contacts, friction, restitution and impact-triggered crashes. The dedicated ground/suspension model supplies vertical contact; this is **not** a general two-wheeled rigid-body solver.
- Genuine `SkinnedMesh` / `Skeleton` rider parts, procedural torso/head/armor poses, two-bone arm/leg IK to grips/pegs, knee-out posture, braking and shifting poses. Crashes use procedural slide poses and eased upright recovery, not ragdolls or motion capture.
- Curvature-preview braking, pursuit navigation, bounded adaptive skill, throttle/brake traction budgeting, traffic offsets and collision avoidance. AI uses the same vehicle solver and colliders as the player. There is no AI teleporting or privileged grip.
- PBR / physical paint, PMREM image-based lighting from a generated room, ACES display transform, atmospheric gradient and distance fog, dynamic shadows, optional SSAO on High, subtle bloom, FXAA, speed-radial blur approximation and replay depth of field. Auto/Low bypass expensive postprocessing, cap resolution and disable shadow maps. Soft contact decals preserve grounding on Low.
- Damped, look-ahead cameras with dynamic FOV and subtle lean inclination.
- Web Audio engine harmonics, class-dependent firing cadence, RPM/load filtering, shift ticks, exhaust-like low harmonics, wind and friction noise. Audio is synthesized, not sampled from real engines.
- GPU instancing for rails, curbs, trees and spectators; frustum culling; mountain LOD; bounded particle and replay pools; explicit geometry/material/texture disposal; async WASM startup; frame-rate profiling and automatic quality reduction.

### Scope and fidelity

This is a complete local race loop and garage, but **not a photorealistic commercial racing simulator**. Geometry is original procedural art. Motorcycle dynamics are deliberately tractable approximations, not an experimentally calibrated tire/chassis model. Rider animation is procedural rather than a production character pipeline. There is no multiplayer, damage deformation, full ragdoll, wet-weather simulation, SSR, true volumetric light transport, temporal velocity-buffer motion blur, compressed KTX asset pipeline, sampled audio library, or persistent ghost racing. Large external textures are unnecessary here; small road/number/label/contact textures are generated at runtime. Environmental sound is represented by synthesized wind; there is no geographically recorded ambience. No online service or separate project is referenced or modified.

## Verification

**27 automated tests** cover:

- Engine/gear behavior, deterministic stepping, countersteering, force-driven cornering.
- Measurable upgrade acceleration and stopping changes, off-road grip and load transfer.
- All track closures, elevations, banking and nearest-point sampling.
- Configuration sanitization, sequential checkpoints, invalid/reverse/shortcut laps, timing, ranking and replay restoration.
- Two valid AI laps on **every** circuit with no solo crashes.
- High-speed Rapier guardrail impact containment.
- A five-bike Rapier AI grid completing a valid race (all five finished without crashes in the deterministic test).

The Chromium browser suite checks WebGL startup, High rendering, real customization, performance tuning, saved builds, race movement/opponents, pause/settings, results/replays, persistence after reload, landscape touch press/cancel/release and browser error capture. It is desktop/touch-emulated verification, not a replacement for physical Android device testing or human handling evaluation.

GitHub Actions runs type checking, production compilation, simulation tests and dependency audit. The Pages workflow additionally tests the exact built files on a strict static server under `/Race/`, checks for missing JS/CSS, starts a race, pauses it, and exercises missing-module and startup-timeout error paths before deploying. The in-game Rider’s Guide includes the controls and basic cornering advice.
