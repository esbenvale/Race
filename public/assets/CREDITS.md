# Redistributed visual assets

These files are served locally from `/Race/assets/`. No third-party asset CDN or tracking is used at runtime.

## Asphalt 02 — color and roughness (1024 px)

- Creator: Rob Tuytel / Poly Haven, copyright 2020.
- Original: https://polyhaven.com/a/asphalt_02
- License: CC0-1.0, https://creativecommons.org/publicdomain/zero/1.0/
- Distribution source: https://github.com/BabylonJS/Assets/tree/master/meshes/TrafficCone
- Source credits: https://github.com/BabylonJS/Assets/blob/master/meshes/TrafficCone/README.md
- Files renamed to `pbr/asphalt-color.jpg` and `pbr/asphalt-roughness.jpg`. Unmodified images. The roughness map also supplies a subtle bump approximation; this is not a measured displacement map.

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
