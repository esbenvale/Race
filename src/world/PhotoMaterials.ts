import * as T from "three";
import type { WorldStream } from "./WorldStream";

/** Local, attributed photo-based PBR maps. No third-party runtime requests. */
export function photoTexture(
  path: string,
  stream: WorldStream,
  color = false,
  repeat = 1,
) {
  if (typeof document === "undefined") return null;
  const texture = new T.TextureLoader().load(
    `${import.meta.env.BASE_URL}assets/${path}`,
  );
  texture.colorSpace = color ? T.SRGBColorSpace : T.NoColorSpace;
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.repeat.set(repeat, repeat);
  texture.anisotropy = 8;
  return stream.retain(texture);
}
export function asphaltMaterial(stream: WorldStream) {
  const wetness = { value: 1 };
  const roughness = photoTexture("pbr/asphalt-roughness.jpg", stream);
  const mat = stream.retain(
    new T.MeshPhysicalMaterial({
      map: photoTexture("pbr/asphalt-color.jpg", stream, true),
      roughnessMap: roughness,
      bumpMap: roughness,
      bumpScale: 0.004,
      color: 0xbcbcbc,
      roughness: 1,
      metalness: 0,
      clearcoat: 1,
      clearcoatRoughness: 0.12,
    }),
  );
  mat.name = "Photo-based asphalt / wet dielectric coat";
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.roadWetness = wetness;
    shader.fragmentShader =
      "uniform float roadWetness;\n" + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
      float roadX=vMapUv.x*3.;
      float laneWear=exp(-pow((abs(roadX)-1.25)/.8,2.));
      diffuseColor.rgb *= (1.-laneWear*.09) * mix(1.,.51,roadWetness);
    `,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
      float puddle=smoothstep(-.25,.55,sin(vMapUv.x*4.7+sin(vMapUv.y*.29))*sin(vMapUv.y*.63));
      roughnessFactor=mix(max(.72,roughnessFactor),mix(.3,.075,puddle),roadWetness);
    `,
      );
  };
  return {
    material: mat,
    setWet(wet: boolean) {
      wetness.value = wet ? 1 : 0;
      const coat = wet ? 1 : 0;
      if (mat.clearcoat !== coat) {
        mat.clearcoat = coat;
        mat.needsUpdate = true;
      }
    },
  };
}
