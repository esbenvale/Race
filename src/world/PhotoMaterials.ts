import * as T from "three";
import type { WorldStream } from "./WorldStream";

const texturePools = new WeakMap<WorldStream, Map<string, T.Texture>>();

/** Local, attributed photo-based PBR maps. No third-party runtime requests. */
export function photoTexture(
  path: string,
  stream: WorldStream,
  color = false,
  repeat = 1,
) {
  if (typeof document === "undefined" || stream.disposed) return null;
  let pool = texturePools.get(stream);
  if (!pool) {
    pool = new Map();
    texturePools.set(stream, pool);
  }
  const key = `${path}:${color}:${repeat}`;
  if (pool.has(key)) return pool.get(key)!;
  const texture = new T.TextureLoader().load(
    `${import.meta.env.BASE_URL}assets/${path}`,
  );
  texture.colorSpace = color ? T.SRGBColorSpace : T.NoColorSpace;
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.repeat.set(repeat, repeat);
  texture.anisotropy = 8;
  pool.set(key, texture);
  return stream.retain(texture);
}
export function asphaltMaterial(
  stream: WorldStream,
  city = false,
  length = 1000,
  width = 14,
) {
  const wetness = { value: 1 };
  const waterBytes = new Uint8Array(512 * 3);
  const waterTexture = stream.retain(
    new T.DataTexture(waterBytes, 512, 3, T.RedFormat),
  );
  waterTexture.wrapS = T.RepeatWrapping;
  waterTexture.needsUpdate = true;
  const localWater = { value: false };
  const roughness = photoTexture("pbr/asphalt-roughness.jpg", stream);
  const mat = stream.retain(
    new T.MeshPhysicalMaterial({
      map: photoTexture("pbr/asphalt-color.jpg", stream, true),
      roughnessMap: roughness,
      normalMap: photoTexture("pbr/asphalt-normal.jpg", stream),
      normalScale: new T.Vector2(0.65, 0.65),
      color: 0xbcbcbc,
      roughness: 1,
      metalness: 0,
      clearcoat: 1,
      clearcoatRoughness: city ? 0.24 : 0.12,
    }),
  );
  mat.name = "Photo-based asphalt / wet dielectric coat";
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.roadWetness = wetness;
    shader.uniforms.roadWater = { value: waterTexture };
    shader.uniforms.localWater = localWater;
    shader.fragmentShader =
      "uniform float roadWetness;uniform sampler2D roadWater;uniform bool localWater;\n" +
      shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
      float roadX=vMapUv.x*3.;
      float water=localWater?texture2D(roadWater,vec2(fract(vMapUv.y*3./${length.toFixed(4)}),clamp(roadX/${width.toFixed(4)}+.5,0.,1.))).r:roadWetness;
      float laneWear=exp(-pow((abs(roadX)-1.25)/.8,2.));
      diffuseColor.rgb *= (1.-laneWear*.09) * mix(1.,.51,water);
    `,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
      float puddle=smoothstep(-.25,.55,sin(vMapUv.x*4.7+sin(vMapUv.y*.29))*sin(vMapUv.y*.63));
      roughnessFactor=mix(max(.72,roughnessFactor),mix(.3,${city ? ".14" : ".075"},puddle),water);
    `,
      );
  };
  mat.customProgramCacheKey = () =>
    `photo-asphalt-${city ? "city" : "circuit"}`;
  return {
    material: mat,
    setWater(data: Float32Array | null) {
      localWater.value = !!data;
      if (data) {
        for (let i = 0; i < waterBytes.length; i++)
          waterBytes[i] = Math.round(data[i] * 255);
        waterTexture.needsUpdate = true;
        if (mat.clearcoat !== 1) {
          mat.clearcoat = 1;
          mat.needsUpdate = true;
        }
      }
    },
    setWet(wet: boolean) {
      wetness.value = wet ? 1 : 0;
      const coat = localWater.value || wet ? 1 : 0;
      if (mat.clearcoat !== coat) {
        mat.clearcoat = coat;
        mat.needsUpdate = true;
      }
    },
  };
}

export type GroundSurface = "grass" | "gravel" | "sand";
export function groundSurface(id: string, biome?: string): GroundSurface {
  return biome === "desert" || id === "coastal"
    ? "sand"
    : id === "metro"
      ? "gravel"
      : "grass";
}

/** Complete photographic albedo/GL-normal/roughness sets, tiled in metres.
 * A shared world projection keeps neighbouring terrain chunks from restarting
 * their texture coordinates or stretching an image across a whole mountain.
 */
export function groundMaterial(
  stream: WorldStream,
  surface: GroundSurface,
  worldAligned = false,
  snow = false,
) {
  const mat = stream.retain(
    new T.MeshStandardMaterial({
      name: `Photographic ${surface} PBR`,
      map: photoTexture(`pbr/${surface}/color.jpg`, stream, true),
      normalMap: photoTexture(`pbr/${surface}/normal.jpg`, stream),
      roughnessMap: photoTexture(`pbr/${surface}/roughness.jpg`, stream),
      normalScale: new T.Vector2(
        surface === "gravel" ? 0.8 : 0.55,
        surface === "gravel" ? 0.8 : 0.55,
      ),
      roughness: 1,
      metalness: 0,
      vertexColors: worldAligned,
    }),
  );
  mat.userData.photoSurface = surface;
  if (worldAligned) {
    const rockColor = photoTexture("pbr/gravel/color.jpg", stream, true);
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.terrainRockColor = { value: rockColor };
      shader.vertexShader =
        "varying vec3 terrainWorld; varying vec3 terrainSurfaceNormal;\n" +
        shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        "#include <beginnormal_vertex>",
        "#include <beginnormal_vertex>\nterrainSurfaceNormal=normalize(mat3(modelMatrix)*objectNormal);",
      );
      shader.fragmentShader =
        "varying vec3 terrainWorld; varying vec3 terrainSurfaceNormal; uniform sampler2D terrainRockColor;\n" +
        shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        vec3 terrainWeights=pow(abs(normalize(terrainSurfaceNormal)),vec3(4.));
        terrainWeights/=max(dot(terrainWeights,vec3(1.)),.001);
        vec3 rockAlbedo=texture2D(terrainRockColor,terrainWorld.yz*.18).rgb*terrainWeights.x
          +texture2D(terrainRockColor,terrainWorld.xz*.18).rgb*terrainWeights.y
          +texture2D(terrainRockColor,terrainWorld.xy*.18).rgb*terrainWeights.z;
        float macroPatch=sin(terrainWorld.x*.031+sin(terrainWorld.z*.023)*2.)*sin(terrainWorld.z*.047);
        diffuseColor.rgb*=mix(vec3(.64,.72,.59),vec3(1.08,1.01,.84),macroPatch*.5+.5);
        float rockSlope=smoothstep(.18,.58,1.-abs(normalize(terrainSurfaceNormal).y));
        diffuseColor.rgb=mix(diffuseColor.rgb,rockAlbedo*.66,rockSlope*.9);
      `,
      );
      shader.vertexShader = shader.vertexShader.replace(
        "#include <uv_vertex>",
        `#include <uv_vertex>
        terrainWorld=(modelMatrix*vec4(position,1.)).xyz;
        #ifdef USE_MAP
          vMapUv=terrainWorld.xz*.25;
        #endif
        #ifdef USE_NORMALMAP
          vNormalMapUv=terrainWorld.xz*.25;
        #endif
        #ifdef USE_ROUGHNESSMAP
          vRoughnessMapUv=terrainWorld.xz*.25;
        #endif
      `,
      );
      if (snow) {
        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <color_fragment>",
          `#include <color_fragment>
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.8,.84,.88),smoothstep(160.,245.,terrainWorld.y)*.95);
        `,
        );
      }
    };
    mat.customProgramCacheKey = () => `photo-ground-world-${surface}-${snow}`;
  }
  return mat;
}
