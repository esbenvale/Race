# VΛLΞZ∅R GT

**Presented by Vale Corporations**

A playable single-player WebGL motorcycle racing game, built in the repository root with **Three.js, TypeScript, Rapier 3D, and Vite**. Includes original procedural motorcycles and skeletal riders with licensed imported head/caliper components, twelve fictional circuits, a working 3D garage, local photographic PBR assets, HDR lighting, and synthesized audio. No paid assets, player accounts, API keys, or runtime third-party asset services are required.

**[Play VΛLΞZ∅R GT in your browser](https://esbenvale.github.io/Race/)** · Keyboard, gamepad, and landscape touch controls

The package version is **2.0.1 — VΛLΞZ∅R GT**. The in-game badge also shows the build's Git revision; use that revision to distinguish subsequent updates with the same version number. Merging to `main` starts the tested GitHub Pages deployment workflow, rather than updating the live site instantly.

## At a glance

| Area        | Included                                                                                                                                 |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Racing      | Career, Quick Race, Championship, Time Trial, Practice and Free Ride; AI rivals, validated laps, results and session replays                     |
| Motorcycles | Superbike, Supersport and Naked with distinct geometry, specifications, cockpits and compatible parts                                    |
| Rider       | IK-driven riding posture, deforming leather garments, grip-wrapped gloves, detailed boots and full-face helmets                          |
| Garage      | Actual mesh/material customization, measurable performance upgrades, twelve named saved builds and local personal bests                  |
| Rendering   | Photographic asphalt/grass/gravel/sand/leather maps, HDR sky lighting, clearcoat, wet-road SSR, spray, depth-aware fog and color grading |
| Platforms   | Same PC/mobile models; keyboard, gamepad and independent multi-touch controls; optional manual gears                                     |
| World       | Twelve closed routes, including 6.2–8.9 km endurance roads; bounded near-player generation and resource cleanup                           |

**Jump to:** [Latest model improvements](#latest-rider-and-motorcycle-improvements) · [Rendering](#rendering-and-speed-feedback) · [Run locally](#run) · [Controls and modes](#play) · [Garage](#garage-and-customization) · [Verification](#verification)

## Weaker-device optimization — v2.0.1

If a device struggles, choose **Settings → Graphics quality → Performance**. Auto now starts conservatively on touch/low-memory/low-core devices and reacts to sustained slow **wall-clock** frames, not the simulation's clamped time step. Low and Performance can also reduce resolution further under load; High remains a manual quality override.

- Total render-pixel ceilings: Auto desktop 1.4M, Low/Auto weak-device 720k, Performance 360k, minimum adaptive budget 180k. These are ceilings, not forced upscaling; high-DPI screens cannot silently multiply them. Resolution can recover gradually after sustained headroom. The HTML UI remains at native sharpness.
- Low/Performance bypass post-processing and shrink unused composer/effect targets to 1×1; no native-resolution unused SSR/AO/DOF/bloom buffers. Hardware MSAA is disabled; the post-processing path retains FXAA. Low trades edge sharpness for performance.
- Opaque rigid bike hardware is batched only within the same animated parent. Named/custom-shader/damage parts, rider skinning, glass, steering, suspension and wheels stay independent. Bike/track geometry, simulation, AI and touch controls are unchanged. Low uses two nearby city lights instead of eight, retaining all visible fixtures and emissive materials.
- Exact nearest-road searches use a shared spatial index instead of full-route scans. Streaming filters out distant metadata before sorting, preserving its existing priorities, geometry and residency rules. Static menus/pause do not continuously redraw the 3D canvas; garage/racing stay live.

**Measured workload, not a device-FPS claim:** the same 1920×1080 Low city scene went from **894 to 720 draw calls**, and from **2,073,600 to 719,316 render pixels** (about 19% fewer calls / 65% fewer pixels), with **475,278 triangles in both captures**. Its unused composer went from 1920×1080 to 1×1. Performance uses at most 360,000 pixels. Actual FPS still depends on hardware, drivers, browser and thermals; the originally reported 2–5 FPS device has not been profiled.

`npm run test:performance` checks actual saved-preset UI/reload, Low buffer budgets, hardware batches, active fixed-step execution, synthetic 4-FPS fallback, High restoration, idle redraw suppression, WebGL errors and a 3×-DPR touch viewport. Writes ignored reports/captures under `.artifacts/`. Synthetic slow-frame input and emulated touch are not physical Android profiling. Unit tests additionally compare accelerated nearest-road results against the old algorithm on every route.

## Credits

The **Credits** navigation tab acknowledges contributors, including **Vaelric — Game Testing and Suggestions**. Add future contributors to `src/ui/Credits.ts`; the screen renders the list automatically. Third-party asset and license acknowledgements remain linked separately. `npm run test:credits` verifies navigation and responsive layouts.

## This combined single-player update

The active requirements and honest remaining gaps are tracked in [ROADMAP.md](ROADMAP.md). The v2.0.0 update combines the setup/grip foundation with the new branding, app UI, local career, conditions, controls and content. **No multiplayer, sharing, clip export/import, accounts, online leaderboards or social teams.** Crowds/pit crews are excluded; local computer-controlled rivals remain.

- **App-style UI:** exact new name and attribution, empty blue-hour pit-lane background, raised rounded buttons with delegated press depth/release spring, keyboard focus, spring-off and reduced-motion support. Desktop, portrait and landscape layouts; independent multi-touch riding pedals are retained.
- **Private career:** six connected chapters, Naked starter, 2,000 CR, once-only finish rewards, improved podium stars, 3/8-star class licenses and purchased engine/ECU/exhaust/brake stages. Career stages cannot be bypassed with free garage sliders. Quick Race/garage stay unrestricted. Everything persists on this device; storage failure remains visible.
- **Conditions:** Static (legacy visual wet toggle), Dry, Rain and Changeable. Fixed-step water accumulates in 512 route bins × three lateral strips; traffic displaces it. The same water data drives tire-dependent grip and asphalt roughness/darkness. Rain streaks, spray, fog visibility, daylight lighting and surface audio follow conditions. Time Trial is fixed dry. Replays retain sampled weather/light/water rather than advancing the live weather simulation on seek. These are deliberately simplified water/tire effects, not calibrated meteorology/hydrodynamics.
- **Twelve layouts:** Cedar Reservoir, Basalt Ridge, Solstice Valley and Cypress Estate join the original eight; each has a distinct spline, measured distance, sectors/landmark, lighting and streamed regional scenery. New routes reuse regional art kits with original layouts; automated AI laps are not human visual-quality acceptance.
- **Five machine configurations:** the original three classes plus two endurance sport variants, with a different nose/tank/tail/twin-projector silhouette, +8 kg / +4% base torque / −6% base power / +6% drag. Naked geometry/specification is unchanged. These are original procedural variants, not five separate imported bikes.
- **Riding styles:** Classic, Hang-off and Attack change the actual body/inside-knee/elbow IK/tuck pose; pitch shifts upper-body balance. Not motion capture or a complete wheelie skill mechanic.
- **Replay/audio:** key-moment markers play bounded 0.25× highlight windows; actual-camera relative rival stereo/distance, manual tach warning with hysteresis and checkpoint cues. Existing synthesized class/wind/surface/shift audio remains; no studio-quality claim.
- **Controls/loading/effects:** persisted unique keyboard/controller remapping, conflict/reset UX and safety shortcuts; real optional-asset request counts/fallback status; independent bloom/AO toggles and subtle procedural brightness-gated lens glare/dirt. Low disables lens treatment; High-only AO yields to SSR.

**The entire PDF is not complete.** The principal remaining implementation is force-driven Rapier multibody frame/front/rear-wheel dynamics; current chassis collision pose synchronization is not that solver. Full simulation/animation/audio/visual parity is not claimed, and real Android thermal/frame-time/memory profiling remains unavailable. These gaps are not waived or represented as finished.

### Included setup/grip foundation

- **17 saved setup fields**: independent front/rear preload, front/rear compression and rebound damping, front/rear cold pressures, all six gear ratios, TC, ABS and a simplified frame-compliance setting. Balanced/Compliant/Firm presets change setup only; existing parts/colors/build slots survive migration. Gear ranges remain descending and invalid/nonfinite values are rejected or clamped.
- **Steady-state combined brush contact model**: combined longitudinal/lateral shear saturates within each patch's `mu × Fz`; camber thrust and sublinear load sensitivity are explicit. Pressure error, tire wear, abrupt suspension travel and bottoming reduce grip. Slip values are inferred from requested force equilibrium, **not independent wheel-slip dynamics**. This is not a measured Pacejka fit or the required multi-body replacement.
- **Suspension/load feedback**: preload changes sag rather than spring rate; compression/rebound coefficients are separate. Front/rear support loads respond to acceleration/braking and remain bounded. Travel velocity/bottoming feeds the tire coefficient; chassis compliance is a bounded steering/yaw-lag approximation, not a deformable structural model. Rivals plan against their current grip estimate.
- **Four assist tiers**: Arcade (shallower bank/full electronics), Assisted (full cornering reserve), Sport (partial electronics), Simulation (garage TC/ABS, factory off). They only reduce demand; no tier invents grip or steers onto a racing line. “Simulation” is a difficulty label, not a claim of a full simulator.
- **Consumables and heat**: front/rear wear accumulates from distance and estimated tire slip work, lowers grip, and independently fades each tire's tread normal detail/changes rubber roughness. Brake temperature follows brake work and airflow cooling; exhaust temperature follows RPM/load with slower cooling. Disc/header materials glow locally when hot. One lumped average brake temperature is used; no tire-pressure gas law, brake fade or mechanical failure is claimed.
- **Persistence/replay**: setup saves per build. Recovery preserves tire wear and heat; a fresh grid resets them. Session replays record and restore wear, heat, compliance and axle loads, including backwards scrubbing. The live HUD shows tire condition, brake temperature and electronic intervention.
- `npm run test:setup` covers the real garage/settings UI, reload migration, landscape layout, wear/heat materials and live Game/Rapier braking. Unit tests cover force bounds, camber, pressure/load/wear effects, suspension transient changes, gear response, assists, recovery and replay. Material inspection screenshots explicitly set temperatures; they are not represented as natural heat-up or Android performance evidence.

## Racing Mechanics — v1.8.0

- **Naked styling preserved.** Superbike has a broad aero nose, lateral aerofoils, split-tail vents, lower/wider clip-ons, seven-pair forged spokes and a wider rear tire. Supersport has a narrower twin-intake nose, exposed subframe rails, side louvers, taller/narrower clip-ons, six-pair forged spokes and a slimmer rear tire. Existing rim/paint/exhaust/other garage choices remain functional.
- **Coordinated steering:** sporting front wheels/forks/bars turn about a raked steering-head axis; grip IK uses that same transform. Fork sliders move the wheel, mudguard and calipers without lifting the clip-ons. Wheel rolling remains consistent with forward travel.
- **First person:** camera anchor/heading/bank/pitch now read the displayed, interpolated bike pose. Removed artificial high-speed cockpit vibration and limited speed FOV expansion to nine degrees. Chase/cinematic views remain available.
- **Handling:** speed-dependent bank authority gives small low-speed banks and deeper racing-speed lean, with an assisted tire-grip limit. Low-speed yaw direction corrected; rivals use the same updated bank authority. This remains a simplified motorcycle solver, not a full racing-simulator chassis model.
- **Contacts/crashes:** streamed imported-tree placements now also create bounded trunk cylinders, evicted with the rendered tiles. Bike collision shape includes chassis, wheels and an attached rider capsule. Released rider limbs use terrain/PBD plus trunk constraints, **not** a full Rapier ragdoll. Tree crowns remain non-solid; cylinders are not triangle-mesh tree colliders.
- **Visible cosmetic damage:** bounded fairing/nose dents and paint/leather abrasions accumulate from impacts. Recovery retains them, a fresh race clears them, and replay scrubbing restores their recorded state. No gore, detached parts or mechanical damage simulation.
- **Licensed internet components:** a photographic-textured Rocketbox head fitted inside the existing helmet and an imported brake caliper on the sporting bikes. These are **not complete imported racing motorcycles or full imported rider replacements**. Two small templates are fetched once per session, with owner-local geometry/materials and shared reference-counted textures. Same components on desktop/mobile; fallback details remain usable if loading fails. See [model manifest](public/assets/models/bike/MANIFEST.json) and [attributions](public/assets/CREDITS.md).
- Reproduce with `npm run assets:bikes`. `npm run test:bikes` checks actual GLB loading, steering/grip alignment, first-person interpolation and shader compilation, and writes inspection captures into ignored `.artifacts/`. Automated headless checks are not a physical Android FPS benchmark or a claim of commercial-game visual parity.

## Regional Roads — all seven daylight maps

The city pass now has a location-specific counterpart on every other route:

| Route | New roadside treatment | Daylight direction |
| --- | --- | --- |
| Valle Veloce | Shuttered Tuscan farmhouses, tiled roofs, vineyard trellises, pergolas and stone terraces | Warm late afternoon |
| Col de l’Aigle | Timber chalets, balconies, avalanche fences and masonry foundations | Clear, cool alpine morning |
| Costa del Sol | Pale villas, blue shutters, terrace balustrades, tables and parasols | Atlantic afternoon |
| Sierra Kartódromo | Paddock garages, shutter slats, striped shade canopies, tyre stacks and flags | Andalusian golden hour |
| Blackwood Endurance | Cottages, dry-stone enclosures, timber fencing and log stacks | Soft Border daylight |
| Red Mesa Run | Irregular layered rock masses, ribbed cacti and occasional service canopies | Warm canyon evening |
| Fjordline Tourist | Timber lodges, red trim, balconies, viewing decks and trail shelters | Cool Nordic daylight |

Each daylight profile sets sun/fill colors and intensities, direction, exposure, environment strength, fog and mist. The existing pure-sky HDR is shared; these are art-directed lighting rigs, **not eleven newly captured HDRIs**. The city keeps its separate night rig. Rider improvements from 1.6.0 apply everywhere.

Regional kits are instanced inside local factories, use the same geometry on PC/mobile, reject road-overlapping or excessively sloped footprints, and keep the existing **160-chunk** residency cap. Six additional pinned CC0 photographic Rock004/Wood001 maps provide world-scaled stone/timber detail. Buildings and cacti remain original procedural meshes, not scanned assets. Existing imported nature models are retained.

Mountain rails/curbs now span their real banked road-edge endpoints instead of stepping through horizontal segments. Terrain uses denser distance LODs and blends nearby road elevations outside the immediate shoulder to reduce cliffs between tight hairpins. The fjord lake now has an excavated basin below its water plane; ocean/lake materials add analytic moving ripples, not fluid simulation or live planar reflections.

`npm run test:regions` renders every daylight route in Low landscape-touch and High desktop-size views, checks regional kit parity, loaded maps and rendering errors, and saves chase/roadside captures under ignored `.artifacts/`. It freezes gameplay for repeatable inspection; it is **not a device-FPS or handling benchmark**. `npm run assets:regions` reproduces the six source images; hashes/licenses are in [`regional/MANIFEST.json`](public/assets/regional/MANIFEST.json). These remain incremental visual improvements, not commercial-game parity; physical Android performance is unverified.

## Midnight District city update

- Four-sided building facades with recessed, individually lit room windows, original shop signs, arcades, fire escapes and roof equipment. Layered skyline blocks and street kits are generated by near-player factories rather than loading an entire city at once.
- Photographic ambientCG Concrete023 and PavingStones001 color, OpenGL-normal and roughness maps, with metre-scaled surface detail. These are **surface textures**, not imported city models; architecture, room artwork, signs, motorcycles and riders remain original procedural work.
- Eight reused local point lights illuminate nearby road, bike and rider; a player-following projected headlamp respects the lights setting. Night-specific exposure, fog and bloom replace the former day-like lighting. A small static PMREM city-light probe supplies glossy ambient highlights; optional SSR reflects visible scene objects, not offscreen geometry.
- Repeated facade and street-kit parts are instanced. The existing 160-chunk residency cap and same PC/mobile geometry remain. Low disables expensive effects, not city models. Physical Android performance is not verified.
- Rider compression folds, reflective inserts, a customized back number and restrained leather sheen preserve the existing skeletal deformation and dye controls.
- `npm run test:city` checks actual Low/High city rendering and writes chase, corner and cockpit captures into ignored `.artifacts/`. It freezes the simulation for reproducible screenshots; it is **not** an FPS or handling benchmark. This is a city-focused improvement, **not a claim of Asphalt-level parity**.
- Reproduce the six pinned CC0 maps with `npm run assets:city`; provenance and hashes are in [`urban/MANIFEST.json`](public/assets/urban/MANIFEST.json).

## Latest scenery improvements

- Imported broadleaf trees (BabylonJS Assets, CC-BY-4.0), pine/fir saplings and groundcover (Poly Haven, CC0), and a sourced boulder mesh with photographic PBR maps. The procedural scenery remains a loading/failure fallback, not the advertised imported model.
- Local GLB/KTX2 assets load only when nearby scattering tiles are built. Tile eviction frees instance buffers; prototypes are pooled for the active world, and late downloads cannot revive an old race. PC and touch use identical meshes. No runtime asset CDN.
- Folded W-beam guardrails replace rectangular slabs, with fasteners and amber reflectors. Terrain uses macro-scale color variation and slope-weighted triplanar rock albedo. A pure-sky photographic HDR replaces the previous panorama's photographed-building artifact; daylight haze/fill/exposure are reduced for separation.
- Pinned provenance, licenses, conversion steps and output hashes: [`nature manifest`](public/assets/models/nature/MANIFEST.json), [`asset credits`](public/assets/CREDITS.md). `npm run assets:nature` reproduces extraction. `npm run test:nature` checks actual loading, desktop/touch parity, eviction and disposal, and writes rendered captures under ignored `.artifacts/`.
- **Limit:** these are scenery improvements, not Asphalt-level visual parity. Bikes/riders remain procedural. Physical Android frame rate, device memory and visual quality need on-device validation. Nitro, ramps/tricks and an Arcade career are still future work; existing Roadcraft remains playable.

## Roadcraft, Line Lab, rigs and sound

- **Articulated suspension:** chassis-fixed upper forks/bars, raked front sliders, a correctly placed rear swingarm pivot, and a rear shock whose endpoints, coil and piston follow travel. Axle springs retain compression velocity and respond to load transfer and small spatial surface inputs; this remains an approximate suspension model, not a calibrated tire/chassis solver.
- **Crash rig:** a bounded 15-node world-space articulated rider releases from the bike, with gravity, distance/bracing constraints, terrain contact and ground friction. The chassis settles into a separate sliding pose. Rider view temporarily switches to chase for the crash and returns on recovery. This is a position-based crash rig, not a full Rapier ragdoll or per-limb collision with barriers/other riders.
- **Impact particles:** edge-triggered sparks, dust and paint-colored chips still burst when a collision has stopped the motorcycle. Chips/sparks bounce against a local ground plane; sliding sparks, tire smoke, wheel spray and skid marks remain pooled. Nearby rival impacts share the same bounded pool. The existing Particles setting disables and clears the effects.
- **Sound coverage:** engine ignition/idle/load/coasting, shifts/limiter, speed-dependent wind, road/off-road/water rolling, tire slip, brake squeal, suspension knocks, impacts/crash scraping, nearby rival engines, recovery, countdown/GO, laps/personal bests/results, camera/pause/resume, menus, garage tools and save confirmations. Sounds are synthesized locally, not real-engine recordings or a music soundtrack.
- **Mute everything:** press **M**, use the sound button in menus/races/pause, or toggle **Mute all sounds** in Settings. Mute persists separately from master volume and covers continuous audio plus every event/menu cue. Pausing fades riding loops while UI cues remain available; hidden tabs silence the master. Audio unlocks on interaction and unavailable/denied audio never blocks a session. Transient voices are capped and disconnected after playback.
- **Line Lab replay:** pause/play, scrub, ±5 seconds, 0.25×/0.5×/1×/2×, select any rider, Orbit/Chase/Rider camera and adjustable orbit distance. Recorded throttle/brake, speed, RPM, gear, lean and slip help explain a run; lap/impact markers jump back before the event. Pose interpolation wraps heading correctly, and seeking does not change race clocks/results. Crash rigs are reconstructed from earlier recorded poses on seek, not stored motion capture.
- **Roadcraft work zones:** optional, deterministic partial closures with original striped barriers and breakaway cones, 160/80 m approach signs and a HUD warning. Solid barriers use Rapier CCD; cone contact uses a swept test, tips the cone and applies modest drag once. A broad central corridor remains open, and AI plans for the closure. Always disabled in Time Trial. No surprise oil slicks, animals, copied commercial assets or stunt-jump physics.
- **Rival racecraft:** Attacker, Opportunist and Patient personalities use different passing thresholds and decision intervals. Passing considers both adjacent corridors and nearby traffic, commits to a side, yields when blocked, and maintains longitudinal spacing while moving laterally. No extra grip, teleport passing or hidden power boost.

## Latest rider and motorcycle improvements

- Continuous two-bone-weighted sleeves and trouser legs deform at elbows/knees without separating into ball joints. IK still pins gloved hands to steering bars; fingers wrap the grips. Added boot protectors/flex panels, a full-face helmet with a real visor opening, inset face/lining, hinge pivots, vents and shaped spoiler.
- ambientCG Leather001 photographic color/OpenGL-normal/roughness maps give suits, gloves and boots fine grain. Dye customization remains intact; materials stay dielectric and matte instead of chrome. Maps are shared by active riders and released by the final owner. Pinned provenance/hashes are in `public/assets/TEXTURES.json`.
- Revised class-specific fairings have beveled edges and open cooling ducts. Wheels use profiled front/rear carcasses, rim barrels/lips, split spokes and genuinely through-drilled floating rotors. Road/Sport use recessed normal-map tread; Slick omits those grooves.
- Added a toothed rear sprocket, individual chain links/rollers, continuous helical shock spring, cast engine covers/bolts, radiator fins, coolant hose, curved headers, radial calipers, fork seals, rearsets and steering-mounted hand levers/switchgear.
- First-person masking preserves forearms/gloves and instruments. PC/mobile use identical geometry and maps; world streaming is unchanged. These remain original procedural meshes, not scanned people/motorcycles or a photorealism claim. Physical-device performance remains unverified.

## Rendering and speed feedback

- **Speed sensation:** progressive 56–79° chase / 70–90° rider-eye field of view, closer/lower chase framing at speed, gentle acceleration/braking load movement, millimetre-scale high-speed vibration, camera-velocity blur, and stronger velocity-dependent wind audio. The central road stays readable; the Speed sensation slider removes extra velocity/load movement at zero. Physics speed and steering are not faked to create the effect.
- **First person:** an eye position behind the bars instead of on the windscreen, visible forearms/gloves, tank, steering bars and a correctly facing live instrument display. Speed, unit, gear and RPM update on the actual 3D dashboard. Only obstructing head/torso/upper-arm geometry is hidden in rider view; other views restore the complete rider. Gentle partial horizon roll follows the lean without rolling the camera as far as the motorcycle.
- **Distinct models:** Superbike has wide aero bodywork, large winglets and twin blade LEDs; Supersport has a narrow fairing/tank, raised pointed tail and single projector; Naked has an exposed tubular frame, round headlamp, wider raised bars and short screen. These are different procedural meshes, not paint-only or uniform-scale variants. The same designs are used on PC/mobile.
- **Units:** settings offer **km/h, mph, m/s and knots**. Preferences persist and both the HUD and 3D instruments use the selected unit; simulation/replays remain in SI units.
- **Photo PBR:** complete local 1K color/OpenGL-normal/roughness sets for Asphalt 02, Grass001, Bicolour Gravel, Coast Sand 01 and Leather001. Bark has color/normal maps; rock has color/normal/roughness data. Scenery maps are loaded for nearby content and pooled per active world; leather maps are shared by active riders. Attribution/provenance is in [`public/assets/CREDITS.md`](public/assets/CREDITS.md) and linked in Settings.
- **Real HDRI:** Blouberg Sunrise 2 radiance HDR drives daylight sky and PMREM image-based lighting. The rendered horizon blends into scene fog so photographed foreground buildings do not float behind the mountains. Night retains its dark sky with dimmed HDR illumination. The procedural sky remains a network-failure fallback.
- **Grounding / finish:** soft PCF shadow filtering and the existing contact-shadow layer, physical clear-coat paint with distinct matte/gloss/metallic/pearl finishes, and a wet dielectric coat on asphalt.
- **Wet road reflections:** Three.js screen-space ray-marched reflections are restricted to resident road surfaces. Rays use the current speed-FOV projection every frame. Screen-space hits can reflect the visible bike and scene; off-screen/occluded objects cannot be reflected by SSR and use environment lighting instead. Wet surface and SSR toggles are independent.
- **Spray / atmosphere / grade:** bounded particles from front/rear tire contact points when the road is wet; depth-aware ray-marched height fog (available in Auto/High rather than High only); selectable Natural/Cinema/Neutral linear-light color grading before the output transform. Static wet surface/spray remain visual-only; Rain/Changeable now add simplified grip and visibility effects. Neither is calibrated wet-tire or rainfall physics.

**Asset provenance:** terrain and roadside shoulders use matching photographic PBR sets at consistent world scale. [`public/assets/TEXTURES.json`](public/assets/TEXTURES.json) records pinned sources, CC0 licenses, file sizes and verified SHA-256 hashes for **15 asphalt/ground/leather maps**. Bark, rock and HDR credits are documented separately in [`CREDITS.md`](public/assets/CREDITS.md). Color maps use sRGB; normal/roughness maps are linear data. Nearby trees and boulders now use imported geometry with a separate [manifest](public/assets/models/nature/MANIFEST.json); motorcycles/riders remain primarily procedural, with the imported head/caliper components described above. See the license/provenance distinctions in the credits.

Near-player factories, speed look-ahead, residency limits and disposal remain in place. Low quality retains the same mesh/texture assets but bypasses SSR, volumetric postprocessing, grading and dynamic shadows. Heavy effects are optional; no physical-device performance or photorealism claim is made.

## Near-player streaming and road contact

World generation follows the active rider rather than building an entire environment up front. Quality changes rendering cost and generation budgets, not the identity of the models.

- **Near-player generation:** road sections, terrain tiles, vegetation, urban buildings, lamps, route signs, pits, grandstands and landmarks are deferred factories, not an entire prebuilt map hidden with visibility flags. A small spawn-area warm-up yields between frames. Generation follows the player (including replay/reset), looks ahead with speed and evicts distant chunk buffers/resources with hysteresis. There is a hard cap of **160 resident chunks**, with a **460 m** loading radius plus chunk bounds and up to **140 m** of look-ahead. Shared templates/textures stay pooled until the map is disposed; returning to the garage releases the streamed world.
- **Same PC/mobile models:** identical seeds, mesh templates, instance placement, grass and terrain LOD rules on both. Low quality limits generation to one chunk per frame with a 1.5 ms soft factory budget; normal quality allows two / 3 ms. A single factory may exceed that soft budget. Pixel ratio, shadows and postprocessing can be reduced, without swapping in different mobile models. Texture assets are shared across device classes. Continuous track/height/physics data and a few small start-area objects remain resident for safe gameplay; this is not a fully out-of-core physics engine.
- One rider-relative steering contract across input, physics and AI: negative means left, positive means right. Existing replay samples store world poses, not input signs.
- A single anchored riding-camera rig replaces independently lagging eye/look-at positions, which could make the motorcycle sweep toward the opposite edge during a correct physical turn. The cockpit lean offset now uses the rider-right vector at every heading.
- Assisted cornering injects **no artificial lateral drift**. Simulation-only oversteer is bounded and points outward when the rear grip budget is exceeded; countersteer remains a brief handlebar transient. Roll release/reversal is quicker, with front/rear load transfer exposed for regression tests.
- Hill heightfields now supply real off-road wheel support and a Rapier terrain collider. The game no longer overwrites hill height with nearest-road height. Steep uphill steps are blocked, chassis CCD is enabled, the terrain boundary is constrained and the camera stays above the ground. Height interpolation follows the rendered triangles. This remains a dedicated wheel-support model, not a full general-purpose rigid-body motorcycle solver.
- Nearby broadleaf trees, pine/fir saplings and boulders use attributed imported geometry; procedural frond/leaf geometry remains only the loading fallback. The city has modular facades, setbacks, ledges, lit shop fronts and street lamps; building volumes receive solid colliders.

**Handling validation:** browser regression checks now execute `Game.fixedStep`, Rapier, actual model transforms and the live following camera in all three riding views. They also move the real game bike off-road onto a hill and check bike/camera support. Frozen-camera sign checks alone were insufficient.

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
npm run test:valezor # App UI, local career/conditions/remapping/variants
npm run test:pages  # Built dist/ at /Race/, no Vite server; run build first
npm run test:graphics # Self-contained High/Low rendering browser checks
npm run test:visuals  # Models, leather PBR, cockpit, mobile parity and wet SSR
npm run test:rigs     # Articulated rigs, impact particles, actual audio and mute
npm run test:audio    # Native offline spectra and browser audio/mix regressions
npm run test:nature   # Imported PBR scenery, touch parity, eviction and late-load cleanup
npm run test:roadcraft # Work zones, upgrade clarity, replay UI and touch seeking
```

`test:e2e` uses a Chromium binary distributed through npm, including its Linux runtime libraries. `CHROMIUM_PATH` overrides the browser, `GAME_URL` overrides the dev URL, and `SCREENSHOTS=1` captures screenshots under ignored `.artifacts/`. This suite uses a development-only telemetry hook; it is deliberately absent from production builds. Software WebGL in CI is substantially slower than native GPU rendering.

### GitHub Pages deployment

The public game URL is **https://esbenvale.github.io/Race/**. The Vite base path is `/Race/`, so compiled JavaScript, CSS, and the favicon resolve beneath this project URL.

In **Settings → Pages → Build and deployment**, the source must be **GitHub Actions**, not “Deploy from a branch.” `.github/workflows/pages.yml` builds and tests the game, verifies the production artifact under `/Race/`, uploads **only `dist/`**, and deploys it after a push/merge to `main`. Pull requests run the same build and Pages smoke checks but cannot deploy. The workflow can also be run manually on `main`.

**Do not publish the repository root through the legacy Jekyll/branch publisher.** Its `index.html` references source TypeScript that the browser cannot run, and it has no compiled stylesheet; that produces an unstyled white page stuck at “Preparing your machine.” `npm run build` and publishing `dist/` are required.

The HTML includes minimal loading/error styling and an independent startup guard. A failed module request produces a reload/error panel even if the main bundle never executes; stalled startup times out after 45 seconds. The game reports its physics and motorcycle initialization stages instead of silently waiting forever.

For another static host, publish `dist/` using HTTPS and adjust Vite’s `base` for that host’s path (`/` at a domain root). There is no backend. A production host should serve JS/WASM with compression and long-lived immutable asset caching. The largest vendor chunk contains Rapier’s embedded WASM (approximately 830 KB gzipped); Vite reports a size advisory, not a build failure.

## Play

| Action                   | Keyboard      | Gamepad                    |
| ------------------------ | ------------- | -------------------------- |
| Throttle                 | W / ↑         | Right trigger / A          |
| Brake                    | S / ↓ / Space | Left trigger               |
| Steer / lean             | A / D / ← / → | Left stick                 |
| Aerodynamic tuck         | Left Shift    | Automatic rider speed tuck |
| Camera                   | C             | Y                          |
| Pause / resume           | Escape / P    | Start                      |
| Mute / unmute all sounds | M             | On-screen sound button     |
| Shift down / up          | Q / E         | Left / right bumper        |
| Recover motorcycle       | R             | On-screen recovery button  |

**Assisted handling is the default.** Tap for a small correction, hold to bank deeper, and release to straighten up. Steering sensitivity is adjustable in Settings. Assisted mode reserves cornering grip by reducing throttle/brake demand (TC/ABS); it does not follow a racing line or add grip. Simulation mode removes these longitudinal assists. Steering release and reversal are faster than turn-in, and analog sticks use a deadzone with a progressive response. Throttle/brake input is ramped rather than instant. Braking takes priority over a held throttle, including on touch controls. Gamepad buttons have independent rising edges, and blocked gamepad permissions cannot interrupt keyboard/touch riding.

Automatic transmission is the default. Enable manual in Settings. Three riding cameras are available: chase, close chase, and rider/cockpit. Mouse or touch-drag rotates the garage preview; scroll or pinch zooms.

Settings also offer **km/h, mph, m/s or knots**, speed-sensation strength, motion blur, wet road, reflections, volumetrics, shadows, particles, and Natural/Cinema/Neutral color grading. Speed units persist and update both the HUD and live 3D instruments. Low quality preserves the same model/texture assets while bypassing expensive rendering effects.

**Android / touch:** landscape-oriented HUD, independent steering buttons, separate throttle and brake pedals, camera/recovery buttons, optional shift buttons, multi-touch and pointer-cancel handling. Auto graphics starts at low quality on coarse-pointer devices. Fullscreen and orientation lock are requested only where the browser supports them; neither is required to play. HTTPS is recommended. Real Android hardware performance varies and has not been hardware-certified.

### Modes

- **Quick Race** — three laps against four opponents.
- **Championship** — five rounds, rotating through five consecutive circuits from your selected starting map; 25/20/16/13/11 points per round, cumulative standings.
- **Time Trial** — three solo timed laps, local personal bests.
- **Practice** — unlimited laps; end the session from Pause.
- **Free Ride** — unlimited riding with clocks and competitive overlays hidden; end from Pause.

All sessions support pause/restart, automatic crash recovery, results, and the interactive Line Lab replay. Sessions end when the player finishes; unfinished rivals are classified by progress and labeled ON TRACK rather than assigned invented finish times. Replays are session-local and bounded to twenty minutes. Championships are session-local, not resumable after closing the browser.

### Circuits

Eight original, closed, spline-based routes. The original five are: **Valle Veloce** (Italian circuit), **Col de l’Aigle** (mountain pass), **Costa del Sol** (coastal road), **Midnight District** (urban circuit), and **Sierra Kartódromo** (technical hairpins). They have individual widths, elevation, banking, grip boundaries, scenery, curbs, solid barriers, grid markings and a finish gantry. These are fictional courses, not licensed reproductions.

| New endurance circuit                  | Measured lap length | Details                                                     |
| -------------------------------------- | ------------------- | ----------------------------------------------------------- |
| Blackwood Endurance · Scottish Borders | 6.2 km              | Forest sweepers, stone cottages, distance markers           |
| Red Mesa Run · Arizona                 | 7.6 km              | Sandstone outcrops, desert scrub, long straights            |
| Fjordline Tourist · Vestland           | 8.9 km              | Highland elevation, pine forests, timber chalets and a lake |

Each circuit now has three named sectors and an original signature landmark (aqueduct/gateway, observatory/watchtower, lighthouse/beacon or windmill), plus physical sector-name boards. Landmarks and work-zone models use the same near-player factories on PC/mobile.

Lengths shown in the selector are measured from the actual closed 3D spline, not hand-entered labels. New roads preserve ~1.5 m sampling; their length is not an oversized visual backdrop. They work with every existing mode, checkpoints, AI, barriers, replay and per-track local bests.

Sixteen sequential, forward-direction checkpoints validate a lap. Cutting across the terrain, missing a checkpoint, or recovering invalidates the current lap. A valid lap is required to finish a race. Best valid laps persist per circuit on this device. The HUD identifies the next gate and explains track-limit/recovery invalidation; crossing the finish with missed gates explicitly rejects that lap and starts fresh validation. These are local personal bests, not a standardized online leaderboard across different builds/settings.

## Garage and customization

The 3D workshop renders the actual model factory used in races. Changes update geometry/materials, not a separate thumbnail.

- Three classes: Superbike, Supersport, Naked; different power, torque, mass, redline, aerodynamics and grip.
- Paint picker; gloss, matte, metallic and iridescent pearl materials; factory/stripe/stealth liveries; numbers on the motorcycle.
- Aero body kit, five-/ten-spoke wheels, rim/caliper colors, titanium/carbon/short silencers, screen variants, mirrors, working emissive lighting, seat variants.
- Three rider fits, race/street helmet, gold/smoke/clear visor, one-/two-piece leathers, suit designs, suit/helmet/accent/glove/boot colors.
- Engine, ECU and exhaust performance stages, final-drive gearing, spring/damper tuning, brake stages, road/sport/slick tires and aero efficiency.
- Live power, torque, grip and theoretical straight-line stopping figures; stock/custom comparison.
- Twelve named complete builds, load/delete/overwrite by name, and factory reset.

Performance configuration is passed directly to the vehicle simulation. Upgrades measurably alter acceleration, braking, gear changes, traction, suspension travel, and/or drag. The stopping figure is a reference calculation, not a promise under all cornering/surface conditions. Components are generated for each class, so incompatible meshes cannot be selected. The selected race number is applied to the motorcycle's number decals where the livery exposes them; there is no arbitrary uploaded decal editor.

Builds, preferences, active customization and per-circuit bests use validated, versioned `localStorage` (`race-garage-v1`). Corrupt data falls back to defaults. Blocked/full storage produces an in-game notice. No data is sent to a server.

## Simulation and architecture

```
src/
  core/          specifications, configuration validation, storage, math
  physics/       dedicated motorcycle solver + Rapier collision world
  vehicle/       bike/rider geometry, blended skinning, IK, shared PBR assets
  world/         route sampling, road mesh, banking, procedural environments
  systems/       AI, race rules, input, cameras/rendering, audio, effects, replays
  ui/            menus, workshop, HUD, results and minimap
  main.ts        lifecycle and system coordination
```

- Fixed **120 Hz** integration, frame-time cap and bounded catch-up, interpolated vehicle transforms.
- Roll dynamics with countersteering and a speed-dependent gyroscopic-stability approximation; contact-force-driven yaw. Visual steering alone does not turn the vehicle.
- Combined longitudinal/lateral friction budget, lateral slip relaxation, asphalt/grass traction, load transfer, front/rear spring travel and damping, pitch, approximated axle unloading, engine torque curve, primary/final reduction, six-speed transmission, shift interruption, engine braking and aerodynamic drag.
- Rapier dynamic chassis-to-chassis and chassis-to-guardrail contacts, friction, restitution and impact-triggered crashes. The dedicated ground/suspension model supplies vertical contact; this is **not** a general two-wheeled rigid-body solver.
- Connected hip/spine/arm/leg/head `SkinnedMesh` / `Skeleton` hierarchy with model-space targets converted to parent-local bone transforms, dt-based pose blending, continuous two-bone-weighted garments with closed elbow/knee seams, neck counter-rotation, two-bone IK to actual rotating/suspending grips and pegs, knee-out posture and a blended toe-shift pose. Crashes release a world-space constrained articulated rig with terrain contact; recovery resets it and eases the motorcycle upright. This is not a full collision-aware Rapier ragdoll or motion capture.
- Curvature-preview braking, pursuit navigation, bounded adaptive skill, throttle/brake traction budgeting, committed corridor-scored overtaking, traffic headway, rival personalities and closure avoidance. AI uses the same vehicle solver and colliders as the player. There is no AI teleporting or privileged grip.
- Class-specific bodywork combines smooth capped cubic-section tanks/tails/nose cowls with beveled side panels and open cooling ducts. `BikeGeometry.ts`, `MechanicalDetails.ts` and `RiderGeometry.ts` separate tire/rotor/fairing, hardware and garment/helmet construction. This is model generation, **not an in-game sculpting editor**.
- PBR / physical paint, PMREM image-based lighting, ACES display transform, HDR sky with a fog-blended horizon, photographic asphalt normal/roughness detail, 1024/2048 dynamic shadow maps with correctly updated projection, optional SSAO, bloom, FXAA and replay depth of field.
- **Volumetric single-scattering approximation on Auto/High when not in Low fallback:** sixteen world-space ray samples, preserved scene depth, height-varying density, a sun phase function and directional shadow-map visibility. This is not just a translucent light cone or a bloom effect.
- **Camera-velocity motion blur:** current depth and previous/current view-projection matrices reproject samples with depth rejection. It replaces the old uniform radial smear. Camera cuts reset history, the DOM HUD is never blurred, and strength is adjustable to zero. There are no independent per-object motion vectors.
- Shadows, volumetrics, particles and motion blur have persistent controls. Low bypasses postprocessing and dynamic shadows and lowers pixel ratio, but keeps the same mesh assets, vegetation placement and terrain LOD distances. Devices without the required floating-point color-target support fall back to Low; Auto also falls back on coarse-pointer devices or sustained low frame rate. Soft contact decals preserve grounding on Low.
- Damped, look-ahead cameras with dynamic FOV and subtle lean inclination.
- Local Web Audio with separate harmonic/low-body profiles: a broad Superbike, lighter/brighter Supersport and warmer Naked. Player and two proximity-panned rivals share fixed, cached periodic-wave engine graphs, load-dependent intake/filtering and one 55–85 ms pitch-smoothing stage. These are fictional class identities, **not sampled engines or cylinder-accurate simulations**.
- Mechanical limiter cuts gate the engine itself with slightly unequal timing; releasing throttle, dropping RPM, shifting, crashing or pausing cancels cuts. Meaningful moving tire slip ducks wind/road/ambient beds smoothly by up to 6 dB, without suppressing the engine, tire cue or event sounds. Asphalt, wet road and gravel have distinct smoothly changing spectral/level targets. Wind is high-passed, and routine braking uses restrained filtered noise rather than a loud constant tone.
- Suspension knocks use intensity, independent axle rearm/cooldowns and a short merge window instead of repeating while compression velocity stays high. Routine UI is quiet/mechanical, save has a separate double-click, and short musical motifs are reserved for race milestones. A gain-staged 3:1 master compressor and persistent all-channel mute cover every bus. Event voices are bounded to 24 and disconnect when finished.
- **Heightmaps / tessellation:** deterministic CPU heightfields with road-safe shoulders, circuit-specific relief, slope/altitude vertex coloring, surface detail and 64 terrain LOD tiles. Geometry uses 24/8/4 subdivisions according to distance, scaled to the heightfield resolution (up to 2× on the larger maps), with a matching fine terrain collider. This is adaptive pre-subdivided geometry, not hardware tessellation (which WebGL does not expose).
- **Instancing / scattering:** seeded vegetation, rocks and wind-animated grass positioned on the heightfield, with slope, water and road exclusion; spatially tiled batches allow frustum culling instead of drawing an entire forest as one giant batch.
- **Particles:** reusable pools for soft dust, tire smoke and impact sparks, plus 256 fading instanced skid marks. Physics slip/surface/crash/braking state drives emission. Particles are not spawned as disposable meshes.
- GPU instancing for rails, curbs, trees and spectators; frustum culling; terrain LOD; bounded particle and replay pools; explicit geometry/material/texture disposal; async WASM startup; frame-rate profiling and automatic quality reduction.

### Scope and fidelity

The intended differentiator is **readable motorcycle roadcraft plus a useful review loop**: build a bike, read named sectors and marked closures, race rivals with different passing patience, then inspect inputs in Line Lab. This is a product direction, not a claim of parity with a commercial AAA racing game.

This is a complete local race loop and garage, but **not a photorealistic commercial racing simulator**. Geometry is original procedural art. Motorcycle dynamics are deliberately tractable approximations, not an experimentally calibrated tire/chassis model. Rider animation is procedural rather than a production character pipeline. There is no multiplayer or sharing, full structural damage simulation, full Rapier ragdoll, physically calibrated wet-weather simulation, multiple-scattering volumetric light transport, per-object velocity-buffer motion blur, compressed KTX asset pipeline, sampled audio library, or persistent ghost racing. Local attributed photographic PBR textures and a 1K HDR are included; number/label/contact and micro-surface textures are generated at runtime. Environmental sound is represented by synthesized wind; there is no geographically recorded ambience. No online service or separate project is referenced or modified.

## Verification

**244 automated tests across 22 test files** cover:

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
- Blended garment weights and closed elbow/knee seams through tuck/steer/lean/crash poses, an open helmet visor aperture, wider rear tire carcasses, ray-tested through-drilled rotors, finite mirrored fairing geometry, and reference-counted photographic rider textures.
- SI-to-display unit conversions, old/new save sanitization, monotonic speed-camera feedback, stable zero-sensation mode, cockpit instrument framing and bounded front/rear wheel spray.
- Articulated suspension anchors/travel, spring settling/load response, crash transitions and retained impact speed, constrained crash limbs/terrain contact at 30/60/120 Hz, stopped-impact particle bursts, replayed rig state, old-save mute migration and safe no-audio startup.
- Engine-profile separation, bounded uneven limiter timing, monotonic slip ducking/low-speed suppression, surface spectra, and suspension intensity/rearm/axle merging/cooldown/top-out behavior.
- High-speed Rapier guardrail impact containment.
- Five-bike Rapier AI grids with work zones off/on completing a valid race (all five finished without crashes in both deterministic tests).
- Stable passing commitments, blocked-lane following, personality thresholds, reproducible/open work zones on all eight circuits, swept cone hits, solid barrier collisions, ordinary-solver clearance of all closures, bounded replay transport/highlights, interpolation/angle wrapping/input restoration and explicit missed-gate rejection.

The Chromium browser suite checks WebGL startup, High rendering, real customization, performance tuning, saved builds, race movement/opponents, pause/settings, results/replays, persistence after reload, landscape touch press/cancel/release and browser error capture. It is desktop/touch-emulated verification, not a replacement for physical Android device testing or human handling evaluation.

`npm run test:graphics` starts and closes its own Vite test server, renders the complete High pipeline, reads back the captured scene-depth buffer, and checks the live skeleton, only nearby LOD tiles, local instances and particle emission. It then tests Low fallback without geometry substitutions, bounded streaming, movement to a distant map section, eviction/regeneration, garage cleanup, and individual effects disabled, the homepage version badge, actual keyboard/touch travel, full-game moving-camera cornering, real off-road bike/camera support, and startup/rendering of the city and all three endurance circuits, capturing browser/WebGL errors. Set `SCREENSHOTS=1` to capture `.artifacts/graphics-high.png`. The Pages workflow runs it before deployment.

`npm run test:visuals` checks all three bike designs and their mechanical parts, eight deforming garment sections, loaded photographic leather color/normal/roughness maps, and identical desktop/touch-emulated model vertex counts. It also checks persisted mph, actual instrument-plane framing, visible gloves/forearms, HDR lighting, SSR pixel readback (not just an enabled flag), wet/dry coat/SSR transitions, spray, fog and grading. `SCREENSHOTS=1 npm run test:visuals` saves garage/model, chase, cockpit, landscape-viewport cockpit and wet-road images in ignored `.artifacts/`. The Pages workflow also runs this check before deployment.

`npm run test:rigs` tests actual Web Audio signal energy for menu and riding sounds, master silence while muted/hidden, M/button/checkbox persistence, transient voice cleanup, slider/bar/hand alignment, a separated crash rider with ground contact, crash camera/recovery, pooled sparks/debris after a stopped impact, and touch-emulated startup with Web Audio disabled. `SCREENSHOTS=1` adds `.artifacts/rigs-crash.png`. It runs before Pages deployment as well.

`npm run test:audio` uses native `OfflineAudioContext` waveforms to compare class spectra at matched firing pitch, then real browser audio to check ambient-only slip ducking, engine-cut limiter/release (including shifts/pause), suspension one-shot integration, surface transitions, subdued UI/save levels, both output-channel sampled peaks with the player/two close rivals/road/brakes/slip and overlapping events at full volume, voice bounds and mute/hidden/zero-volume silence. It stresses loaded, limiter and crash states for every class and writes measurements to ignored `.artifacts/audio-design.json`. The Pages workflow runs it before deployment. These are automated signal checks, not a true-peak guarantee for every possible mix, a human listening assessment, or physical Android speaker/headphone verification.

`npm run test:roadcraft` checks same-class stock upgrade deltas, Time Trial work-zone exclusion, actual streamed obstacle geometry, reversible cone states, visible rival personalities, replay seeking/rates/pause/camera/rider/zoom controls, repeated crash-seek reconstruction, telemetry and unchanged race clocks/results. It also checks landscape panel bounds/44px controls and actual emulated touch seeking. To avoid software-GPU saturation, it exercises the real frame/model/UI loop but renders selected captures rather than every frame; the other rendering suites still test continuous rendering. `SCREENSHOTS=1` saves work-zone and desktop/landscape Line Lab captures in `.artifacts/`. The Pages workflow runs it before deployment. Physical Android and competitive racecraft/comfort remain human playtest work.

GitHub Actions runs type checking, production compilation, simulation tests and dependency audit. The Pages workflow additionally tests the exact built files on a strict static server under `/Race/`, checks for missing JS/CSS, starts a race, pauses it, and exercises missing-module and startup-timeout error paths before deploying. The in-game Rider’s Guide includes the controls and basic cornering advice.
