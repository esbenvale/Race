import * as T from "three";

/** Analytic ripples and shore tint over real PBR environment lighting.
 * This is not fluid simulation or a reflection camera. */
export function scenicWater(kind: "ocean" | "lake") {
  const time = { value: 0 };
  const mat = new T.MeshPhysicalMaterial({
    name: kind === "ocean" ? "Atlantic rippled water" : "Fjord rippled water",
    color: kind === "ocean" ? 0x286575 : 0x244a58,
    metalness: 0,
    roughness: kind === "ocean" ? 0.23 : 0.17,
    clearcoat: 1,
    clearcoatRoughness: 0.15,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.scenicTime = time;
    shader.vertexShader = "varying vec3 waterWorld;\n" + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      "#include <worldpos_vertex>",
      "#include <worldpos_vertex>\nwaterWorld=(modelMatrix*vec4(transformed,1.)).xyz;",
    );
    shader.fragmentShader =
      "uniform float scenicTime; varying vec3 waterWorld;\n" +
      shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <normal_fragment_maps>",
      `#include <normal_fragment_maps>
      vec2 p=waterWorld.xz;
      vec2 ripple=vec2(cos(p.x*.39+p.y*.21+scenicTime*.8),sin(p.y*.47-p.x*.13-scenicTime*.67))*.095;
      ripple+=vec2(sin(p.x*1.7+p.y*.8+scenicTime*1.3),cos(p.y*1.3-scenicTime))*.028;
      normal=normalize(normal+mat3(viewMatrix)*vec3(ripple.x,0.,ripple.y));
    `,
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <color_fragment>",
      `#include <color_fragment>
      float swell=sin(waterWorld.x*.035+scenicTime*.18)*sin(waterWorld.z*.052-scenicTime*.2);
      diffuseColor.rgb*=.88+swell*.12;
    `,
    );
  };
  mat.customProgramCacheKey = () => `scenic-water-${kind}`;
  return {
    material: mat,
    update: (dt: number) => {
      time.value += Math.min(dt, 0.1);
    },
  };
}
