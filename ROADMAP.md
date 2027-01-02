# Required improvement roadmap

Source: the user-provided **RACE Improvement Roadmap: Competing with Dominant Racing Games** (four-page PDF). Every feature below remains required. Existing approximations do not count as commercial-game parity. Single-player only remains the scope; no multiplayer or proprietary game assets.

## Delivery rules

- Ship tested, playable increments; do not replace the entire solver and content library with unvalidated placeholders.
- Preserve Naked styling, garage compatibility/persistence, replay, AI racecraft, touch controls, near-player streaming and identical PC/mobile geometry.
- A feature is complete only when it has runtime integration, controls where needed, regression evidence, and clearly stated limits.
- Physical Android profiling requires actual device measurements. Headless browser captures are not a device-performance benchmark.

## Requirements and acceptance

| ID | Required feature | Acceptance / evidence needed | Status at start of roadmap work |
|---|---|---|---|
| P1 | Combined-slip tire model: slip angle, slip ratio, camber thrust, load sensitivity | Finite forces, friction bounds, braking/cornering trade-off, class/setup effects and repeatable handling tests | Partial: v1.8 uses a friction-circle acceleration solver |
| P2 | Front/rear suspension compression and rebound feed grip | Independent preload/damping, suspension state changes contact response, measured transient tests | Partial: springs/load/pitch exist, limited grip feedback |
| P3 | Longitudinal and cornering load effects / trail braking | Axle loads remain bounded/conserve support load; brake release/cornering scenarios. A single-track motorcycle has no car-style left/right axle load transfer | Partial: longitudinal transfer only |
| P4 | Chassis flex | Bounded elastic response under tire load, demonstrable steering effect, no injected energy | Not implemented |
| P5 | Rapier multi-body frame/front-wheel/rear-wheel solver with tire forces | Articulated bodies/joints, wheel support, force-driven translation/yaw/roll, compare handling and Android cost; remove kinematic position overrides for this solver | Not implemented; compound colliders are NOT multi-body physics |
| C1 | Career, starter machine/team, earnings, purchases/upgrades, class progression | Persistent economy and unlocks, validated results award once, playable progression, recovery/corruption tests | Not implemented; Championship is not career |
| C2 | Dynamic rain and time of day; wet lines and visibility | Weather evolves during a race, grip follows local water, wet/dry line evolution, lighting/visibility/audio/replay consistency | Not implemented; current wet toggle is visual only |
| C3 | Setup: preload, compression/rebound damping, per-gear ratios, pressures, TC and ABS | Garage controls saved per build, input validation/migration, measured effects in physics | Not implemented beyond coarse existing tuning |
| C4 | Expand to 12–15 quality tracks and more bikes | At least 12 independently ride-tested routes with distinct sectors/scenery; additional distinct motorcycles and compatibility tests | Eight routes / three classes; expansion required |
| C5 | Cinematic replay, key-moment slow motion, shareable clips | Focus/camera/transport retained; key-moment playback and usable export/import or video share workflow with resource limits | Partial: orbit/chase/rider, markers and 0.25×/0.5× exist; no sharing |
| V1 | Bloom, motion blur, SSAO, lens dirt/flare | Actual rendered effects with toggles, Low fallback, shader/depth and visual tests | Partial: inspect existing bloom/blur/AO; lens treatment missing |
| V2 | Personality riding styles, elbow-out, knee slide, wheelie-control animation | Visible styles in real cornering/acceleration, connected IK and replay consistency | Partial: articulated rider/IK, no complete style set |
| V3 | Crowds, marshals, animated pit crews, grid ceremony | Local/instanced actors, bounded budgets, a functioning race-start sequence rather than scenery labels | Not implemented |
| V4 | Visible tire wear affects grip | Wear develops from distance/slip work, changes grip and rendered tires, resets/replays correctly | Not implemented |
| V5 | Exhaust and brake-disc heat/glow | Separate thermal state driven by RPM/load/braking, gradual cooling, localized materials and replay | Not implemented |
| A1 | Class-specific detailed RPM sound layers | Distinct intake/exhaust/mechanical layers or licensed recorded banks, smooth load/RPM transitions, audible checks | Partial: synthesized class audio exists; full sound-quality pass required |
| A2 | Speed wind, surface tires, gravel/curb sound | Listen/test each road/surface and speed, no clipping or persistent node leaks | Partial: procedural wind/road layers exist; audit gravel/curbs |
| A3 | Camera-relative Web Audio panners | Sound perspective changes with actual camera, opponent spatialization, headset checks | Partial: audio implementation must be audited against camera positions |
| A4 | Shifts, tach warning, countdowns, checkpoints | Every cue fires once at correct event and respects mute/volume | Partial: shifts/countdowns exist; tach/checkpoint audit required |
| X1 | Mobile profiling and distant LOD | Device/frame-time/memory evidence; distant LOD plus same-model parity and bounded resident work | Partial: streaming/LOD exist; physical Android profile missing |
| X2 | Progressive loading | Start with usable fallbacks before optional assets finish, show real progress/failures, stalled-network tests | Partial: asynchronous model loading/fallbacks exist; progress UX requires work |
| X3 | Controller/keyboard remapping | Persisted, validated bindings, conflict/reset UX, no stuck controls, gamepad/touch regression | Not implemented |
| X4 | Assist tiers, arcade through simulation | Selectable persisted levels, different intervention with unchanged tire limits, no automatic steering | Partial: only Assisted/Simulation in v1.8; Simulation remains simplified physics |

## Implementation sequence

1. **Setup and grip foundation:** safe save migration; granular setup; combined brush contact response; suspension/grip coupling; configurable electronics/assist tiers; tire wear/heat state and replay/visual feedback. This is not the multi-body replacement.
2. **Articulated solver:** isolate and validate the Rapier multi-body model against braking, low-speed balance, countersteering, bumps, crashes and AI before replacing the legacy solver. Preserve a casual assist profile.
3. **Career and conditions:** persistent single-player progression, event economy, dynamic weather/daylight/local wet lines; replay the environmental state.
4. **Content and race presentation:** quality route expansion to 12–15, more distinct machines, rider styles, crowds/marshals/crews/grid ceremony.
5. **Audio, replay and accessibility:** full listening pass, camera-relative sound, remaining feedback cues, clip sharing/key moments, remapping, loading UX and physical mobile performance profiling.

No incomplete row is waived by this ordering. Current delivery evidence is recorded below as increments land.

## Increment 1 — Setup & Grip (v1.9.0)

Implemented: C3 granular setup (17 validated per-build fields and three presets), X4 four assist tiers, V4 independent tire wear/grip/tread-normal feedback, V5 bounded brake/exhaust thermal state and localized material glow. These are simplified gameplay models; no measured tire-data fit, thermodynamic pressure, brake fade or structural damage is claimed.

Advanced but **still partial**: P1 now uses a combined brush law and inferred steady-state slip rather than independent wheel dynamics; P2 couples independent damping/preload and suspension transients into contact grip, but road excitation remains the existing approximation; P3 supports bounded axle transfer and combined cornering/braking, not a full contact/chassis dynamics model; P4 is an elastic steering/yaw-lag approximation. P5 multi-body replacement remains **not implemented**. Every other open row above remains required and unimplemented/partial as stated.

Validation is added to the unit suite and `npm run test:setup`; regression results are recorded in the pull request. Do not interpret this increment as completion of the entire PDF.
