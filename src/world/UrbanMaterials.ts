import * as T from "three";
import { photoTexture } from "./PhotoMaterials";
import { WorldStream } from "./WorldStream";

/** Metre-scaled photographic materials, created only by resident city factories. */
export function urbanSurface(stream: WorldStream, kind: "concrete" | "paving") {
  return worldSurface(stream, kind);
}
export function worldSurface(
  stream: WorldStream,
  kind: "concrete" | "paving" | "stone" | "wood",
) {
  const folder = kind === "stone" || kind === "wood" ? "regional" : "urban";
  const mat = new T.MeshStandardMaterial({
    name: `ambientCG ${kind} / photographic PBR`,
    map: photoTexture(`${folder}/${kind}/color.jpg`, stream, true),
    normalMap: photoTexture(`${folder}/${kind}/normal.jpg`, stream),
    roughnessMap: photoTexture(`${folder}/${kind}/roughness.jpg`, stream),
    roughness: kind === "paving" ? 0.88 : 0.96,
    normalScale: new T.Vector2(0.45, 0.45),
    color: kind === "paving" ? 0xa8aeb4 : 0xc3bcb2,
  });
  // Triplanar albedo and consistent world-scale detail prevent a single photo
  // stretching across a forty-metre building or an entire sidewalk section.
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      "varying vec3 cityWorld; varying vec3 cityNormal;\n" +
      shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      "#include <beginnormal_vertex>",
      `#include <beginnormal_vertex>
      vec3 cityObjectNormal=objectNormal;
      #ifdef USE_INSTANCING
        cityObjectNormal=mat3(instanceMatrix)*cityObjectNormal;
      #endif
      cityNormal=normalize(mat3(modelMatrix)*cityObjectNormal);`,
    );
    shader.vertexShader = shader.vertexShader.replace(
      "#include <uv_vertex>",
      `#include <uv_vertex>
      vec4 cityLocal=vec4(position,1.);
      #ifdef USE_INSTANCING
        cityLocal=instanceMatrix*cityLocal;
      #endif
      cityWorld=(modelMatrix*cityLocal).xyz;
      vec3 n=abs(cityNormal);
      vec2 surfaceUv=n.y>n.x && n.y>n.z ? cityWorld.xz : (n.x>n.z ? cityWorld.zy : cityWorld.xy);
      vMapUv=surfaceUv*.45;
      vNormalMapUv=surfaceUv*.45;
      vRoughnessMapUv=surfaceUv*.45;
    `,
    );
    shader.fragmentShader =
      "varying vec3 cityWorld; varying vec3 cityNormal;\n" +
      shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>",
      `
      vec3 blend=pow(abs(normalize(cityNormal)),vec3(4.));
      blend/=max(dot(blend,vec3(1.)),.001);
      vec3 mapped=texture2D(map,cityWorld.yz*.45).rgb*blend.x
        +texture2D(map,cityWorld.xz*.45).rgb*blend.y
        +texture2D(map,cityWorld.xy*.45).rgb*blend.z;
      diffuseColor.rgb*=mapped;
    `,
    );
  };
  mat.customProgramCacheKey = () => `city-world-${kind}`;
  return stream.retain(mat);
}
