# VΛLΞZ∅R GT — required single-player roadmap

Presented by Vale Corporations.

Source: the user-provided *RACE Improvement Roadmap: Competing with Dominant Racing Games*. The latest scope instruction supersedes its social/presentation recommendations: **no multiplayer, sharing, clip export/import, accounts, online leaderboards, social teams, crowds or pit-crew features**. Local computer-controlled rivals remain gameplay, not other connected players. Vaelric’s existing contributor acknowledgement is retained.

## Delivery contract

- This is one combined single-player update in PR #15, not a series of separately claimed completed roadmap releases. The setup/grip foundation is included in that PR.
- Preserve Naked styling, existing save compatibility, garage/customization, touch pedals, remapped keyboard/gamepad controls, replay and bounded near-player generation. Desktop and mobile use the same geometry.
- A scaffold, analytic approximation or passing screenshot is not proof of full simulator physics or commercial-game visual parity.
- **The entire PDF is not yet complete.** In particular, a force-driven Rapier multibody motorcycle has not been implemented, and physical Android measurements cannot be obtained in this sandbox. These are explicit remaining requirements, not waived work.

## Current acceptance ledger

| ID | Requirement | Implemented / remaining limits |
|---|---|---|
| P1 | Combined-slip brush tire response, camber and load sensitivity | Integrated and tested combined brush law with load/pressure/wear/road-water sensitivity. Slip is inferred quasi-static equilibrium, not independently integrated spinning-wheel contact dynamics. Partial. |
| P2 | Independent suspension compression and rebound feed grip | Per-axle spring/damper state, preload, independent directional damping and transient contact response. Road excitation and vertical support remain approximations. Partial. |
| P3 | Load transfer and trail braking | Bounded axle support, load-aware front/rear brake distribution and combined cornering/braking. No full chassis/contact model. Partial. |
| P4 | Chassis compliance | Bounded load-driven steering/yaw lag. Analytical, not structural flex. Partial. |
| P5 | Separate Rapier frame / front wheel / rear wheel with joints and force-driven motion | **Not implemented.** Existing compound collision shapes and pose synchronization are not a multibody solver. Needs replacement and braking/balance/bumps/AI/crash/device validation, not additional decorative colliders. |
| C1 | Private career, starter, credits, upgrades, class progression | Six connected local events; Naked starter, 2,000 CR, owned engine/ECU/exhaust/brake stages; 3/8-star class licenses; finish validation, once-only credits, improved podium stars, persisted progression, corruption/economy tests. Solo garage, no social team. |
| C2 | Dynamic weather, time of day, local wet/dry lines and visibility | Static / Dry / Rain / Changeable, evolving daylight, three lateral water strips × 512 route bins; tire-dependent wet grip, traffic displacement, water-map road shader, local rain streaks, spray/sound, lighting/fog; atmosphere and compact water snapshots replay. Simplified water/grip, not calibrated hydrodynamics, full meteorology or animated cloud volumes. |
| C3 | Granular suspension, per-gear ratios, pressures, TC/ABS | 17 validated per-build setup fields, three presets, independent damping and gear-order preservation. Cold pressures, no gas thermodynamics. |
| C4 | 12–15 routes and more bikes | 12 distinct layouts with sector identities, measured lengths, scenery/terrain streaming and art-directed lighting. Four additions: Cedar Reservoir, Basalt Ridge, Solstice Valley, Cypress Estate. Two selectable endurance variants add nose/tank/tail/projector geometry and distinct mass/power/torque/drag; five configurations across the existing three classes. Variants are not five wholly unrelated imported chassis. Automated AI laps are not human quality sign-off. |
| C5 | Cinematic replay / key-moment slow motion | Orbit / Chase / Rider, focus/zoom/scrub/transport; impact/lap markers start a bounded 0.25× highlight window; environmental state restores on seek. **Sharing and export/import excluded.** |
| V1 | Bloom, motion blur, SSAO, lens treatment | Existing bloom/velocity blur/SSAO retained; independent bloom/AO toggles and source-brightness-gated procedural lens glare/dirt. Lens disabled on Low; High AO yields to SSR. This is screen-space lens treatment, not physical optics. |
| V2 | Riding styles, elbow/knee/wheelie-control animation | Classic / Hang-off / Attack persisted per build; corner-dependent inside knee, elbow pole and body/tuck differences with existing hand IK; pitch-driven upper-body balance. Procedural, not motion capture or a full wheelie-control skill system. Partial. |
| V3 | Crowds / marshals / pit crews / human grid ceremony | **Excluded by latest scope.** Existing scenery structures and three-second start lights/countdown remain. |
| V4 | Visible wear affects grip | Independent tire wear from distance and inferred slip work, tread-normal feedback, grip and replay state. Simplified wear model. |
| V5 | Separate brake/exhaust thermal glow | Bounded heat/cooling and localized material response, recovery/restart/replay behavior. No brake fade or structural thermal damage. |
| A1 | Detailed class-specific RPM sound layers | Existing locally synthesized class harmonic/intake/mechanical sound design retained. No sampled licensed bank or studio/headset quality sign-off. Partial quality acceptance. |
| A2 | Wind / tire / gravel / curb / suspension sound | Existing speed/surface layers and suspension transients retained, rain/wet surface follows session conditions. Calibrated listening/device checks remain. |
| A3 | Actual-camera relative rival panning | Listener pose now comes from the rendering camera, including replay orbit; camera-relative pan and distance attenuation, bounded nearest-rival voices. Planar stereo, not HRTF/occlusion. |
| A4 | Shifts / tach / countdown / checkpoints | Existing shift/countdown/lap cues plus manual high-RPM warning with hysteresis and validated-checkpoint cues; master mute/volume retained. |
| X1 | Android profiling and distant LOD | Shared-model LOD/streaming/resident budgets retained. v2.0.1 adds adaptive total-pixel budgets, Performance preset, unused post-target shrinking, rigid-hardware batching, two-light Low city budget, exact nearest-road index and distant-before-sort streaming filtering. Fixed-scene Low workload: 894→720 calls, 2,073,600→719,316 render pixels, unchanged 475,278 triangles. **Physical Android frame-time, thermal and memory profiles remain unverified.** Software browser tests are not physical-device benchmarks. |
| X2 | Progressive loading with fallback/progress/failures | Playable procedural fallbacks remain while optional detail loads; real Three.js loader request counts and unavailable/fallback status displayed. Physics/bootstrap errors remain explicit. Does not estimate bytes or fake a progress percentage. |
| X3 | Keyboard / controller remapping | Persisted unique bindings, conflict rejection and reset; remapped analog axis/pedals and rising-edge actions, fixed arrows/Space/Escape/M safety shortcuts; touch controls unchanged. |
| X4 | Arcade through Simulation assists | Four persisted tiers and configurable TC/ABS. Assist intervention never increases tire friction; Simulation still uses simplified dynamics. |
| UI | Exact branding and app-like behavior | VΛLΞZ∅R GT / Presented by Vale Corporations across menus, loading, title, HUD and replay. Original generated empty-pitlane backdrop, raised rounded controls, press depth, release spring, focus state, reduced-motion and spring-off settings, portrait/landscape layouts. |

## Verification

- `npm test`: simulation/AI/checkpoint/collision/terrain/streaming/material/save tests, including local economy, wet grip/replay, remapping, camera pan, tach hysteresis, variants and riding styles.
- `npm run test:performance`: saved Performance preset/reload, Low/rescue pixel ceilings, hardware batching, active physics timing guard, idle redraw suppression, High restoration, high-DPI touch and WebGL checks. Synthetic slow frames are not a device-FPS benchmark.
- `npm run build`: TypeScript and production `/Race/` build.
- `npm run test:valezor`: real browser UI at desktop/landscape/portrait; feedback, reduced-motion, career purchase/reward integration, remapped input, Rain grip and recorded weather, variant geometry and Naked compatibility. Reward integration injects a finished tracker: it is not a claimed human career playthrough. Rain capture is a deterministic inspection, not a naturally played screenshot.
- `npm run test:regions`: includes all eleven daylight routes in Low touch-size and High desktop-size views. Map/asset/geometry parity and no rendering errors, not device-FPS proof.
- Existing Pages, setup, bike, audio, rig, roadcraft, city/nature and graphics/browser regressions remain applicable. Exact executed results belong in the PR; merely listing a command here is not a claim that it passed.

No release claim should erase the partial/not-implemented rows above.
