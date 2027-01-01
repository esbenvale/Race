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

## Blouberg Sunrise 2 HDR panorama (1024 px)

- Source collection: Poly Haven / formerly HDRI Haven.
- Original: https://polyhaven.com/a/blouberg_sunrise_2
- License: CC0-1.0, https://creativecommons.org/publicdomain/zero/1.0/
- Distribution source: https://github.com/mrdoob/three.js/blob/dev/examples/textures/equirectangular/blouberg_sunrise_2_1k.hdr
- Renamed `sky/blouberg-sunrise.hdr`. Unmodified radiance HDR image. Used as the daylight sky above a fog-blended horizon (photographed foreground buildings are excluded) and as PMREM-filtered image-based lighting; night uses the existing dark sky with dimmed HDR illumination.

## Bark and rock PBR textures

- Attribution: Babylon.js Assets contributors / Microsoft, Babylon.js Assets collection.
- Collection license: Creative Commons Attribution 4.0 International; original license text included as `CC-BY-4.0.txt`.
- Bark sources: https://github.com/BabylonJS/Assets/tree/master/meshes/Trees (`BroadleafBark.jpg`, `BroadleafBark_Normal.png`).
- Rock sources: https://github.com/BabylonJS/Assets/tree/master/meshes/Demos/UnderWaterScene/rocks/rockMat1 (`baseColor.jpg`, `normal.jpg`, `orm.jpg`).
- Renamed `nature/bark-*` and `nature/rock-*`. Unmodified texture files; applied to this game's original procedural geometries. Roughness uses the green channel of the rock ORM texture; rocks are dielectric rather than metallic.

## Important provenance distinction

The trees and rocks in this release have **procedural meshes with photographic/PBR textures**. They are **not claimed to be photoscanned meshes**. No unlicensed web photos, fake scan labels, or AI-generated images are included. Genuine photogrammetry tree/rock models remain outside this release until appropriately licensed source meshes are selected.

## Rider leather — photographic 1K PBR

- Original: [Leather001](https://ambientcg.com/a/Leather001), ambientCG, CC0-1.0.
- Distribution: https://github.com/zuujis-cc0/ambientcg-materials-leather/tree/424dd18a8f2ae7505f1059bb915ae13967f8cc3c/Leather001/1K-JPG
- Unmodified color, OpenGL normal and roughness files renamed `rider/leather-{color,normal,roughness}.jpg`. All three hashes checked against the mirror's manifest; revisions and hashes are in `TEXTURES.json`.
- Color is sampled as sRGB and its grain modulates the selected suit/glove/boot dye, preserving customization. Linear normal/roughness provide the surface detail. Roughness is remapped to a matte leather range rather than chrome.
- These maps are shared by reference across active riders, requested only when a rider is created, and released by the final vehicle owner. The same meshes and maps are used on PC/mobile.
- Motorcycle and rider meshes are original procedural geometry, **not** purchased, scanned or photographic models. Tire grooves and carbon weave remain generated detail; paint uses HDR-lit physical clearcoat.
