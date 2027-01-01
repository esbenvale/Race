# RACE — Find your limit.

A playable single-player WebGL motorcycle racing game, built in the repository root with **Three.js, TypeScript, Rapier 3D, and Vite**. Original procedural motorcycles, skeletal riders, circuits, textures, garage, and synthesized audio are included as source; no paid assets, accounts, API keys, or external asset services are needed.

## Rider / motorcycle realism update

- Continuous two-bone-weighted sleeves and trouser legs deform at elbows/knees without separating into ball joints. IK still pins gloved hands to steering bars; fingers wrap the grips. Added boot protectors/flex panels, a full-face helmet with a real visor opening, inset face/lining, hinge pivots, vents and shaped spoiler.
- ambientCG Leather001 photographic color/OpenGL-normal/roughness maps give suits, gloves and boots fine grain. Dye customization remains intact; materials stay dielectric and matte instead of chrome. Maps are shared by active riders and released by the final owner. Pinned provenance/hashes are in `public/assets/TEXTURES.json`.
- Revised class-specific fairings have beveled edges and open cooling ducts. Wheels use profiled front/rear carcasses, rim barrels/lips, split spokes and genuinely through-drilled floating rotors. Road/Sport use recessed normal-map tread; Slick omits those grooves.
- Added a toothed rear sprocket, individual chain links/rollers, continuous helical shock spring, cast engine covers/bolts, radiator fins, coolant hose, curved headers, radial calipers, fork seals, rearsets and steering-mounted hand levers/switchgear.
- First-person masking preserves forearms/gloves and instruments. PC/mobile use identical geometry and maps; world streaming is unchanged. These remain original procedural meshes, not scanned people/motorcycles or a photorealism claim. Physical-device performance remains unverified.

## v1.4.1 — speed feedback, rider-eye cockpit and photographic PBR rendering

- **Speed sensation:** progressive 56–79° chase / 70–90° rider-eye field of view, closer/lower chase framing at speed, gentle acceleration/braking load movement, millimetre-scale high-speed vibration, camera-velocity blur, and stronger velocity-dependent wind audio. The central road stays readable; the Speed sensation slider removes extra velocity/load movement at zero. Physics speed and steering are not faked to create the effect.
- **First person:** an eye position behind the bars instead of on the windscreen, visible forearms/gloves, tank, steering bars and a correctly facing live instrument display. Speed, unit, gear and RPM update on the actual 3D dashboard. Only obstructing head/torso/upper-arm geometry is hidden in rider view; other views restore the complete rider. Gentle partial horizon roll follows the lean without rolling the camera as far as the motorcycle.
- **Distinct models:** Superbike has wide aero bodywork, large winglets and twin blade LEDs; Supersport has a narrow fairing/tank, raised pointed tail and single projector; Naked has an exposed tubular frame, round headlamp, wider raised bars and short screen. These are different procedural meshes, not paint-only or uniform-scale variants. The same designs are used on PC/mobile.
- **Units:** settings offer **km/h, mph, m/s and knots**. Preferences persist and both the HUD and 3D instruments use the selected unit; simulation/replays remain in SI units.
- **Photo PBR:** local 1K Poly Haven Asphalt 02 color/normal/roughness maps, photographic bark color/normal maps and rock color/normal/roughness maps. Maps are requested when the corresponding nearby scenery is needed and pooled by the existing streamer. Attribution/provenance is in [`public/assets/CREDITS.md`](public/assets/CREDITS.md) and linked in Settings.
- **Real HDRI:** Blouberg Sunrise 2 radiance HDR drives daylight sky and PMREM image-based lighting. The rendered horizon blends into scene fog so photographed foreground buildings do not float behind the mountains. Night retains its dark sky with dimmed HDR illumination. The procedural sky remains a network-failure fallback.
- **Grounding / finish:** soft PCF shadow filtering and the existing contact-shadow layer, physical clear-coat paint with distinct matte/gloss/metallic/pearl finishes, and a wet dielectric coat on asphalt.
- **Wet road reflections:** Three.js screen-space ray-marched reflections are restricted to resident road surfaces. Rays use the current speed-FOV projection every frame. Screen-space hits can reflect the visible bike and scene; off-screen/occluded objects cannot be reflected by SSR and use environment lighting instead. Wet surface and SSR toggles are independent.
- **Spray / atmosphere / grade:** bounded particles from front/rear tire contact points when the road is wet; depth-aware ray-marched height fog (available in Auto/High rather than High only); selectable Natural/Cinema/Neutral linear-light color grading before the output transform. Wet surface/spray are visual effects, not calibrated wet-tire or rainfall physics.

**Asset method:** the rock/tree meshes are procedural geometry with photographic PBR textures, not photoscanned meshes. The follow-up texture update adds complete CC0 grass, gravel and sand sets from ambientCG / Poly Haven; photographic surfaces are used instead of waiting for scanned geometry. The terrain and roadside shoulders now have matching color/OpenGL-normal/roughness maps. Texture scale is consistent across streamed terrain chunks, maps are pooled per active world, and `public/assets/TEXTURES.json` records pinned sources and verified hashes for all twelve asphalt/ground maps.

Near-player factories, speed look-ahead, residency limits and disposal remain in place. Low quality retains the same mesh/texture assets but bypasses SSR, volumetric postprocessing, grading and dynamic shadows. Heavy effects are optional; no physical-device performance or photorealism claim is made.

## v1.3.0 — near-player streaming, steering/camera and terrain correction

This correction prioritizes the reported playability failures rather than adding more postprocessing. The homepage badge identifies **v1.3.0** after it is built and deployed.

- **Near-player generation:** road sections, terrain tiles, vegetation, urban buildings, lamps, route signs, pits, grandstands and landmarks are deferred factories, not an entire prebuilt map hidden with visibility flags. A small spawn-area warm-up yields between frames. Generation follows the player (including replay/reset), looks ahead with speed and evicts distant chunk buffers/resources with hysteresis. There is a hard cap of **160 resident chunks**, with a **460 m** loading radius plus chunk bounds and up to **140 m** of look-ahead. Shared templates/textures stay pooled until the map is disposed; returning to the garage releases the streamed world.
- **Same PC/mobile models:** identical seeds, mesh templates, instance placement, grass and terrain LOD rules on both. Low quality limits generation to one chunk per frame with a 1.5 ms soft factory budget; normal quality allows two / 3 ms. A single factory may exceed that soft budget. Pixel ratio, shadows and postprocessing can be reduced, without swapping in different mobile models. These are small procedural textures, shared across devices. Continuous track/height/physics data and a few small start-area objects remain resident for safe gameplay; this is not a fully out-of-core physics engine.
- One rider-relative steering contract across input, physics and AI: negative means left, positive means right. Existing replay samples store world poses, not input signs.
- A single anchored riding-camera rig replaces independently lagging eye/look-at positions, which could make the motorcycle sweep toward the opposite edge during a correct physical turn. The cockpit lean offset now uses the rider-right vector at every heading.
- Assisted cornering injects **no artificial lateral drift**. Simulation-only oversteer is bounded and points outward when the rear grip budget is exceeded; countersteer remains a brief handlebar transient. Roll release/reversal is quicker, with front/rear load transfer exposed for regression tests.
- Hill heightfields now supply real off-road wheel support and a Rapier terrain collider. The game no longer overwrites hill height with nearest-road height. Steep uphill steps are blocked, chassis CCD is enabled, the terrain boundary is constrained and the camera stays above the ground. Height interpolation follows the rendered triangles. This remains a dedicated wheel-support model, not a full general-purpose rigid-body motorcycle solver.
- Opaque pine-cone tiers are replaced by branched needle/frond geometry; broadleaf templates have small three-dimensional leaf clusters. The city has modular facades, setbacks, ledges, lit shop fronts and street lamps; building volumes receive solid colliders.

**Validation change:** browser regression checks now execute `Game.fixedStep`, Rapier, actual model transforms and the live following camera in all three riding views. They also move the real game bike off-road onto a hill and check bike/camera support. Frozen-camera sign checks alone were insufficient.

**Deferred deliberately:** new wet reflections and rain scattering are not implemented in this correction. Existing clear-coat materials and adjustable camera-motion blur remain available; they are not new additions in this release. Physical Android handling and subjective feel are still unverified.

## v1.2.0 — direction fix, longer roads and visual refinement

The homepage header now shows **v1.2.0** and the build’s Git revision; hover for its UTC build time. The stamp comes from the running JavaScript bundle, so an old cached build cannot claim the new release number. After the release is merged/deployed, refresh the public page and check that badge.

- Fixed reversed keyboard, touch and gamepad steering: human screen directions are converted once into the +Z-forward world convention. AI/replay physics are unchanged. Browser tests now verify real travel toward the requested screen edge.
- Reshaped the rider’s waist/ribcage/shoulders, leather panels, seams, back protector, neck, helmet chin/visor, knuckles and articulated boot/toe geometry. Added deterministic leather/rubber/carbon micro-bump surfaces and smoother wheels.
- Replaced overlapping flat fairing panels with continuous curved bodywork; added a curved mudguard, radiator, fuel cap, fasteners and brake lines. Tightened garage shadow coverage and reduced fog/bloom washout.
- Added three endurance maps (6.2 / 7.6 / 8.9 km), higher long-route road sampling, terrain detail scaled to map extent, cutout leaf clusters, biome-specific scenery, pit/control buildings, distance/sector posts, braking boards, reflectors and roadside landmarks.

These are improvements to the procedural art pipeline, not scanned bikes/people or a claim of photorealism. Physical Android hardware and subjective handling evaluation still need real-device/user testing.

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
npm run test:graphics # Self-contained High/Low rendering browser checks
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

**Assisted handling is the default.** Tap for a small correction, hold to bank deeper, and release to straighten up. Steering sensitivity is adjustable in Settings. Assisted mode reserves cornering grip by reducing throttle/brake demand (TC/ABS); it does not follow a racing line or add grip. Simulation mode removes these longitudinal assists. Steering release and reversal are faster than turn-in, and analog sticks use a deadzone with a progressive response. Throttle/brake input is ramped rather than instant. Braking takes priority over a held throttle, including on touch controls. Gamepad buttons have independent rising edges, and blocked gamepad permissions cannot interrupt keyboard/touch riding.

Automatic transmission is the default. Enable manual in Settings. Three riding cameras are available: chase, close chase, and rider/cockpit. Mouse or touch-drag rotates the garage preview; scroll or pinch zooms.

**Android / touch:** landscape-oriented HUD, independent steering buttons, separate throttle and brake pedals, camera/recovery buttons, optional shift buttons, multi-touch and pointer-cancel handling. Auto graphics starts at low quality on coarse-pointer devices. Fullscreen and orientation lock are requested only where the browser supports them; neither is required to play. HTTPS is recommended. Real Android hardware performance varies and has not been hardware-certified.

### Modes

- **Quick Race** — three laps against four opponents.
- **Championship** — five rounds, rotating through five consecutive circuits from your selected starting map; 25/20/16/13/11 points per round, cumulative standings.
- **Time Trial** — three solo timed laps, local personal bests.
- **Practice** — unlimited laps; end the session from Pause.
- **Free Ride** — unlimited riding with clocks and competitive overlays hidden; end from Pause.

All sessions support pause/restart, automatic crash recovery, results, and a cinematic telemetry replay. Sessions end when the player finishes; unfinished rivals are classified by progress and labeled ON TRACK rather than assigned invented finish times. Replays are session-local and bounded to twenty minutes. Championships are session-local, not resumable after closing the browser.

### Circuits

Eight original, closed, spline-based routes. The original five are: **Valle Veloce** (Italian circuit), **Col de l’Aigle** (mountain pass), **Costa del Sol** (coastal road), **Midnight District** (urban circuit), and **Sierra Kartódromo** (technical hairpins). They have individual widths, elevation, banking, grip boundaries, scenery, curbs, solid barriers, grid markings and a finish gantry. These are fictional courses, not licensed reproductions.

| New endurance circuit                  | Measured lap length | Details                                                     |
| -------------------------------------- | ------------------- | ----------------------------------------------------------- |
| Blackwood Endurance · Scottish Borders | 6.2 km              | Forest sweepers, stone cottages, distance markers           |
| Red Mesa Run · Arizona                 | 7.6 km              | Sandstone outcrops, desert scrub, long straights            |
| Fjordline Tourist · Vestland           | 8.9 km              | Highland elevation, pine forests, timber chalets and a lake |

Lengths shown in the selector are measured from the actual closed 3D spline, not hand-entered labels. New roads preserve ~1.5 m sampling; their length is not an oversized visual backdrop. They work with every existing mode, checkpoints, AI, barriers, replay and per-track local bests.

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
- Connected hip/spine/arm/leg/head `SkinnedMesh` / `Skeleton` hierarchy with model-space targets converted to parent-local bone transforms, dt-based pose blending, tapered limb geometry, neck counter-rotation, two-bone IK to actual rotating/suspending grips and pegs, knee-out posture and a blended toe-shift pose. Crashes use procedural slide poses and eased upright recovery, not ragdolls or motion capture.
- Curvature-preview braking, pursuit navigation, bounded adaptive skill, throttle/brake traction budgeting, traffic offsets and collision avoidance. AI uses the same vehicle solver and colliders as the player. There is no AI teleporting or privileged grip.
- Smooth sculpted fairings from densely subdivided cubic cross-sections, capped ends and recalculated normals, instead of coarse straight loft segments. This is model generation, **not an in-game sculpting editor**.
- PBR / physical paint, PMREM image-based lighting, ACES display transform, sun/horizon atmospheric scattering approximation, asphalt bump detail, 1024/2048 dynamic shadow maps with correctly updated projection, optional SSAO, bloom, FXAA and replay depth of field.
- **Volumetric single-scattering approximation on High:** sixteen world-space ray samples, preserved scene depth, height-varying density, a sun phase function and directional shadow-map visibility. This is not just a translucent light cone or a bloom effect.
- **Camera-velocity motion blur:** current depth and previous/current view-projection matrices reproject samples with depth rejection. It replaces the old uniform radial smear. Camera cuts reset history, the DOM HUD is never blurred, and strength is adjustable to zero. There are no independent per-object motion vectors.
- Shadows, volumetrics, particles and motion blur have persistent controls. Low skips postprocessing/dynamic shadows/grass and reduces terrain detail earlier; devices without floating-point color targets also fall back to Low; Auto can fall back to Low. Soft contact decals preserve grounding on Low.
- Damped, look-ahead cameras with dynamic FOV and subtle lean inclination.
- Web Audio engine harmonics, class-dependent firing cadence, RPM/load filtering, shift ticks, exhaust-like low harmonics, wind and friction noise. Audio is synthesized, not sampled from real engines.
- **Heightmaps / tessellation:** deterministic CPU heightfields with road-safe shoulders, circuit-specific relief, slope/altitude vertex coloring, surface detail and 64 terrain LOD tiles. Geometry uses 24/8/4 subdivisions according to distance, scaled to the heightfield resolution (up to 2× on the larger maps), with a matching fine terrain collider. This is adaptive pre-subdivided geometry, not hardware tessellation (which WebGL does not expose).
- **Instancing / scattering:** seeded vegetation, rocks and wind-animated grass positioned on the heightfield, with slope, water and road exclusion; spatially tiled batches allow frustum culling instead of drawing an entire forest as one giant batch.
- **Particles:** reusable pools for soft dust, tire smoke and impact sparks, plus 256 fading instanced skid marks. Physics slip/surface/crash/braking state drives emission. Particles are not spawned as disposable meshes.
- GPU instancing for rails, curbs, trees and spectators; frustum culling; terrain LOD; bounded particle and replay pools; explicit geometry/material/texture disposal; async WASM startup; frame-rate profiling and automatic quality reduction.

### Scope and fidelity

This is a complete local race loop and garage, but **not a photorealistic commercial racing simulator**. Geometry is original procedural art. Motorcycle dynamics are deliberately tractable approximations, not an experimentally calibrated tire/chassis model. Rider animation is procedural rather than a production character pipeline. There is no multiplayer, damage deformation, full ragdoll, physically calibrated wet-weather simulation, multiple-scattering volumetric light transport, per-object velocity-buffer motion blur, compressed KTX asset pipeline, sampled audio library, or persistent ghost racing. Local attributed photographic PBR textures and a 1K HDR are included; number/label/contact and micro-surface textures are generated at runtime. Environmental sound is represented by synthesized wind; there is no geographically recorded ambience. No online service or separate project is referenced or modified.

## Verification

**121 automated tests** cover:

- Engine/gear behavior, deterministic stepping, countersteering, force-driven cornering.
- Screen-space left/right travel for keyboard, touch and gamepad at three headings, including the original reversed-steering regression.
- Steering release/reversal, render-rate-independent input smoothing, sensitivity, analog deadzones, assisted corner braking, sparse gamepad slots, independent button edges, blocked gamepad APIs and multi-touch ownership after cancellation/focus loss.
- Heightfield reproducibility/relief, real tessellation density, terrain road clearance, tile-instanced scatter exclusion, smooth fairing geometry, rider hierarchy/grip positions, crash-pose reach, shared postprocessing depth and bounded particle/skid pools.
- Measurable upgrade acceleration and stopping changes, off-road grip and load transfer.
- All track closures, elevations, banking and nearest-point sampling.
- Configuration sanitization, sequential checkpoints, invalid/reverse/shortcut laps, timing, ranking and replay restoration.
- Two valid AI laps on **every** circuit with no solo crashes.
- Lazy generation, per-frame limits, speed look-ahead, bounded residency, shared resource lifetime, return-trip determinism and identical low/high foliage data.
- Source texture integrity/license manifest, complete PBR sets, texture pooling/color spaces, biome selection and photographic terrain materials.
- SI-to-display unit conversions, old/new save sanitization, monotonic speed-camera feedback, stable zero-sensation mode, cockpit instrument framing and bounded front/rear wheel spray.
- High-speed Rapier guardrail impact containment.
- A five-bike Rapier AI grid completing a valid race (all five finished without crashes in the deterministic test).

The Chromium browser suite checks WebGL startup, High rendering, real customization, performance tuning, saved builds, race movement/opponents, pause/settings, results/replays, persistence after reload, landscape touch press/cancel/release and browser error capture. It is desktop/touch-emulated verification, not a replacement for physical Android device testing or human handling evaluation.

`npm run test:graphics` starts and closes its own Vite test server, renders the complete High pipeline, reads back the captured scene-depth buffer, and checks the live skeleton, only nearby LOD tiles, local instances and particle emission. It then tests Low fallback without geometry substitutions, bounded streaming, movement to a distant map section, eviction/regeneration, garage cleanup, and individual effects disabled, the homepage version badge, actual keyboard/touch travel, full-game moving-camera cornering, real off-road bike/camera support, and startup/rendering of the city and all three endurance circuits, capturing browser/WebGL errors. Set `SCREENSHOTS=1` to capture `.artifacts/graphics-high.png`. The Pages workflow runs it before deployment.

`npm run test:visuals` runs the v1.4 browser regression: all three model geometries, persisted mph, actual instrument-plane framing, visible gloves/forearms, loaded photo maps/HDR lighting, SSR pixel readback (not just an enabled flag), wet/dry coat/SSR transitions, spray, fog and grading. `SCREENSHOTS=1 npm run test:visuals` saves model, cockpit and wet-road images in ignored `.artifacts/`. The Pages workflow also runs this check before deployment.

GitHub Actions runs type checking, production compilation, simulation tests and dependency audit. The Pages workflow additionally tests the exact built files on a strict static server under `/Race/`, checks for missing JS/CSS, starts a race, pauses it, and exercises missing-module and startup-timeout error paths before deploying. The in-game Rider’s Guide includes the controls and basic cornering advice.
