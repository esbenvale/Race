# Redistributed visual assets

These files are served locally from `/Race/assets/`. No third-party asset CDN or tracking is used at runtime.

## Asphalt 02 — color, OpenGL normal and roughness (1024 px)

- Creator: Rob Tuytel / Poly Haven, copyright 2020.
- Original: https://polyhaven.com/a/asphalt_02
- License: CC0-1.0, https://creativecommons.org/publicdomain/zero/1.0/
- Distribution source: https://github.com/BabylonJS/Assets/tree/master/meshes/TrafficCone
- Source credits: https://github.com/BabylonJS/Assets/blob/master/meshes/TrafficCone/README.md
- Files renamed to `pbr/asphalt-color.jpg`, `pbr/asphalt-normal.jpg` and `pbr/asphalt-roughness.jpg`. Unmodified images. The matching OpenGL normal map is sourced through https://github.com/zuujis-cc0/polyhaven-textures-asphalt-and-bitumen/tree/main/asphalt_02/1k and replaces the earlier roughness-as-bump approximation.

## Grass, gravel and sand — complete 1K photographic PBR sets

Each set includes unmodified color, **OpenGL normal** and roughness images. These are textures on procedural geometry, not claimed to be scanned meshes.

| Local files                               | Original asset / creator                                                                 | Distribution source                                                                                            | License |
| ----------------------------------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ------- |
| `pbr/grass/{color,normal,roughness}.jpg`  | [Grass001](https://ambientcg.com/a/Grass001), ambientCG                                  | [CC0 mirror](https://github.com/zuujis-cc0/ambientcg-materials-grass/tree/main/Grass001/1K-JPG)                | CC0-1.0 |
| `pbr/gravel/{color,normal,roughness}.jpg` | [Bicolour Gravel](https://polyhaven.com/a/bicolour_gravel), Dimitrios Savva / Poly Haven | [CC0 mirror](https://github.com/zuujis-cc0/polyhaven-textures-ground-and-terrain/tree/main/bicolour_gravel/1k) | CC0-1.0 |
| `pbr/sand/{color,normal,roughness}.jpg`   | [Coast Sand 01](https://polyhaven.com/a/coast_sand_01), Rob Tuytel / Poly Haven          | [CC0 mirror](https://github.com/zuujis-cc0/polyhaven-textures-ground-and-terrain/tree/main/coast_sand_01/1k)   | CC0-1.0 |

Original license pages: https://docs.ambientcg.com/license/ and https://polyhaven.com/license . A copy of the CC0 text is included as `CC0-1.0.txt`.

[`TEXTURES.json`](TEXTURES.json) records the original pages, authors, pinned GitHub distribution revisions, file sizes and SHA-256 hashes of all twelve asphalt/grass/gravel/sand maps. All were checked against the mirrors' published manifests. Only color maps are sRGB; normal/roughness maps are linear data. Terrain maps use world-aligned four-metre repeats, not one image stretched over a whole mountain. Texture objects are shared per active world and disposed on exit. Only the biome-appropriate set is requested, plus nearby road/gravel materials.

## Previous Blouberg Sunrise 2 HDR panorama (1024 px; retained, no longer selected)

- Source collection: Poly Haven / formerly HDRI Haven.
- Original: https://polyhaven.com/a/blouberg_sunrise_2
- License: CC0-1.0, https://creativecommons.org/publicdomain/zero/1.0/
- Distribution source: https://github.com/mrdoob/three.js/blob/dev/examples/textures/equirectangular/blouberg_sunrise_2_1k.hdr
- Renamed `sky/blouberg-sunrise.hdr`. Unmodified radiance HDR image. Replaced in the renderer by the pure-sky HDR below, because its photographed buildings could still appear above terrain. Retained as an attributed source asset, not requested by the game.

## Bark and rock PBR textures

- Attribution: Babylon.js Assets contributors / Microsoft, Babylon.js Assets collection.
- Collection license: Creative Commons Attribution 4.0 International; original license text included as `CC-BY-4.0.txt`.
- Bark sources: https://github.com/BabylonJS/Assets/tree/master/meshes/Trees (`BroadleafBark.jpg`, `BroadleafBark_Normal.png`).
- Rock sources: https://github.com/BabylonJS/Assets/tree/master/meshes/Demos/UnderWaterScene/rocks/rockMat1 (`baseColor.jpg`, `normal.jpg`, `orm.jpg`).
- Renamed `nature/bark-*` and `nature/rock-*`. Unmodified texture files; applied to this game's original procedural geometries. Roughness uses the green channel of the rock ORM texture; rocks are dielectric rather than metallic.

## Imported nature geometry — v1.5.1

The nearby scenery now replaces its procedural loading fallback with actual imported models. [`models/nature/MANIFEST.json`](models/nature/MANIFEST.json) records pinned distribution revisions, exact output hashes/sizes, triangle counts, licenses and conversion changes.

- **Broadleaf:** BabylonJS Assets contributors, [Trees source](https://github.com/BabylonJS/Assets/tree/45ed004fdd76b7291b6ce89c511554ecd1ca1eb5/meshes/Trees), **CC-BY-4.0**. Converted `Tree1_LOD0` from `rawtrees.babylon`; mirrored handedness/winding and converted UV convention, normalized height/base, embedded the original leaf atlas, bark and normal maps. This is not claimed to be scanned geometry. Attribution license text is `CC-BY-4.0.txt`.
- **Pine/fir saplings and small pine groundcover:** Poly Haven, [Pine Forest collection](https://polyhaven.com/collections/pine_forest), **CC0-1.0**. Extracted the `pine_sapling_medium_b`, `fir_sapling_medium_c` and `pine_sapling_small_c` prototypes from the [pinned Babylon distribution](https://github.com/BabylonJS/Assets/tree/45ed004fdd76b7291b6ce89c511554ecd1ca1eb5/meshes/PineForest), whose folder explicitly overrides the repository license to CC0. Removed the rest of the forest scene and all world-instance transforms; preserved twig geometry/UVs and its original 512px KTX2 textures. Bark-only simplification does not collapse thin needles.
- **Boulder 01:** Poly Haven, [original](https://polyhaven.com/a/boulder_01), **CC0-1.0**, [pinned mirror](https://github.com/zuujis-cc0/polyhaven-models-nature/tree/5ee24cbc9ecffd4b83c6ef56191fc839acadd397/boulder_01/1k). Imported source geometry, normalized base/height, UV-aware simplification and original 1K color/OpenGL-normal/ARM textures. Not a distorted sphere.
- **Transcoding:** Basis Universal, Binomial LLC, Apache-2.0 (`models/nature/BASIS-LICENSE.txt`); Three.js integration MIT (`models/nature/THREE-LICENSE.txt`). Both worker JS and WASM are local. A GPU-compatible texture format is selected without changing the model.

`npm run assets:nature` reproduces the extraction using pinned GitHub sources. The downloaded source forest lives only in ignored `.artifacts/`, not in the shipped game. Model requests start inside resident tile factories, once per model per world. Original procedural detail remains during loading or a failed request. Late results never reattach evicted tiles; resources and transcoder workers are released on exit. Desktop and touch use identical geometry.

## Evening Road 01 pure-sky HDR (1024 px)

- Distribution attribution: BabylonJS Assets contributors / Microsoft, [pinned source](https://github.com/BabylonJS/Assets/blob/45ed004fdd76b7291b6ce89c511554ecd1ca1eb5/ibl/evening_road_01_puresky_1k.hdr).
- Redistributed under the collection's **CC-BY-4.0** license; text included as `CC-BY-4.0.txt`.
- Renamed `sky/evening-road-puresky.hdr`, unmodified. Pure-sky capture used both for sky rendering and PMREM lighting; no photographed foreground buildings. Night uses a dark procedural sky and a separate static city-light probe. Byte/hash provenance is in `sky/MANIFEST.json`.

## Provenance distinction

Trees and boulders above now use imported source geometry. Desert shrub/loading fallbacks, terrain, roads, urban structures, motorcycles and riders remain primarily original procedural geometry, except for the imported head/caliper components below. No proprietary racing-game assets, unlicensed photos, fake scan labels or AI-generated images are included. This asset update is not a claim of photorealism or commercial-game visual parity.

## Rider leather — photographic 1K PBR

- Original: [Leather001](https://ambientcg.com/a/Leather001), ambientCG, CC0-1.0.
- Distribution: https://github.com/zuujis-cc0/ambientcg-materials-leather/tree/424dd18a8f2ae7505f1059bb915ae13967f8cc3c/Leather001/1K-JPG
- Unmodified color, OpenGL normal and roughness files renamed `rider/leather-{color,normal,roughness}.jpg`. All three hashes checked against the mirror's manifest; revisions and hashes are in `TEXTURES.json`.
- Color is sampled as sRGB and its grain modulates the selected suit/glove/boot dye, preserving customization. Linear normal/roughness provide the surface detail. Roughness is remapped to a matte leather range rather than chrome.
- These maps are shared by reference across active riders, requested only when a rider is created, and released by the final vehicle owner. The same meshes and maps are used on PC/mobile.
- Motorcycle bodies and rider clothing are original procedural geometry, **not** purchased or scanned models; the separate imported head/caliper components are documented below. Tire grooves and carbon weave remain generated detail; paint uses HDR-lit physical clearcoat.

## Midnight District photographic surfaces — CC0

- **ambientCG Concrete023**: https://ambientcg.com/a/Concrete023 ; pinned mirror `zuujis-cc0/ambientcg-materials-concrete` at `d1ceaaa85373c38fa812616db114e285edd8365a`.
- **ambientCG PavingStones001**: https://ambientcg.com/a/PavingStones001 ; pinned mirror `zuujis-cc0/ambientcg-materials-paving-stones` at `da62ac0b2a4186f7498a96b3d510bdbad06cb685`.
- Six unmodified 1K JPG color/OpenGL-normal/roughness maps renamed under `urban/`. CC0 terms and per-file source paths, sizes and SHA-256 hashes: `urban/LICENSE.txt`, `urban/MANIFEST.json`. Reproduce with `npm run assets:city`.
- Only the concrete and paving are photographic assets. City architecture, shop signs and depth-cued room atlas are original procedural/generated art. The night reflection probe is a static rendered light arrangement, not a captured HDR photograph or live cubemap.

## Regional Roads photographic surfaces — CC0

- **ambientCG Rock004**: https://ambientcg.com/a/Rock004 ; pinned mirror `zuujis-cc0/ambientcg-materials-rock` at `0e7d720233d02bc13228acd2a88e401654b6899a`.
- **ambientCG Wood001**: https://ambientcg.com/a/Wood001 ; pinned mirror `zuujis-cc0/ambientcg-materials-wood` at `570ac46375400284215a535b863f34044aa6acde`.
- Six unmodified 1K JPG color, OpenGL-normal and roughness maps renamed under `regional/`. Source paths, SHA-256 hashes, file sizes and CC0 terms are in `regional/MANIFEST.json` and `regional/LICENSE.txt`. Reproduce with `npm run assets:regions`.
- Used as world-scaled surface treatments on original procedural regional buildings, walls, fences and layered rock geometry. They are photographic textures, not imported buildings or terrain scans. The existing concrete maps are reused on pale plaster/foundations. The existing daylight HDR is shared across the eleven art-directed daylight rigs.

## Sporting bike/rider components — licensed imported geometry

Pinned distribution: [PandhuWibowo/asia-3d-assets](https://github.com/PandhuWibowo/asia-3d-assets/tree/a29684a11f6a017744e3649552e932bbcfac76cf).

- **Rider head:** Microsoft Rocketbox / Asia 3D Assets contributors, MIT (copyright 2020 Microsoft). Extracted only `head_main` from `assets/characters/ojol_rider/ojol_rider_no_jacket.glb`, retaining photographic head textures. Replaced facial skinning with a rigid existing head-bone binding, fitted inside the game's existing full-face helmet. Source body, original helmet, clothing and animations are not distributed here. MIT terms included in `models/bike/ROCKETBOX-MIT.txt`.
- **Brake caliper:** Pandhu Wibowo / Asia 3D Assets contributors, CC BY 4.0. `assets/parts/motorcycle_brake_caliper/motorcycle_brake_caliper_lod1.glb` renamed unchanged; runtime fitting/material tint to match garage customization. Source: [pinned model](https://github.com/PandhuWibowo/asia-3d-assets/blob/a29684a11f6a017744e3649552e932bbcfac76cf/assets/parts/motorcycle_brake_caliper/motorcycle_brake_caliper_lod1.glb). License: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), also included as `models/bike/CC-BY-4.0.txt`. Changes do not imply source-author endorsement.
- Source paths, exact revision, modifications, byte sizes and SHA-256 hashes: `models/bike/MANIFEST.json`. Reproduce with `npm run assets:bikes` (GitHub CLI required).
- Sporting motorcycle bodies, helmet, rider suit, gloves, boots and crash-deformation system remain original procedural work. **No complete imported racing-bike model or full imported rider-body replacement is claimed.** Naked retains its existing geometry and does not load these components.


## VΛLΞZ∅R GT menu background

`ui/valezor-gt-backdrop.jpg` is AI-generated artwork created for this project: an empty wet pit lane at blue hour, without people or third-party game branding. It is **not a photograph, scanned circuit, HDRI or proprietary racing-game asset**. Used only as the menu background; live racing remains rendered Three.js geometry. No external runtime image service.
