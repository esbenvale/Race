import * as T from "three";
import { clamp } from "../core/math";
/** Bounded cosmetic deformation + non-graphic paint/leather abrasion. Deterministic
 * from replayed damage state; no random chunks and no mechanical failure claim. */
export class CrashDamage {
  private amount = { value: 0 };
  private side = { value: 1 };
  private meshes: {
    mesh: T.Mesh;
    original: Float32Array;
    matrix: T.Matrix4;
    inverse: T.Matrix4;
  }[] = [];
  private last = -1;
  private lastSide = 0;
  private point = new T.Vector3();
  constructor(root: T.Group, paint: T.Material, riderParts: T.SkinnedMesh[]) {
    root.traverse((o) => {
      if (!(o instanceof T.Mesh)) return;
      if (
        !/fairing|sculpted fuel tank|nose cowl|tail profile|wind deflector/.test(
          o.name,
        )
      )
        return;
      o.updateMatrix();
      this.meshes.push({
        mesh: o,
        original: new Float32Array(o.geometry.attributes.position.array),
        matrix: o.matrix.clone(),
        inverse: o.matrix.clone().invert(),
      });
    });
    this.surface(paint, false);
    const materials = new Set<T.Material>();
    for (const p of riderParts)
      if (/leather|trouser/.test(p.name))
        for (const m of Array.isArray(p.material) ? p.material : [p.material])
          materials.add(m);
    materials.forEach((m) => this.surface(m, true));
  }
  private surface(material: T.Material, cloth: boolean) {
    const compile = material.onBeforeCompile,
      key = material.customProgramCacheKey();
    material.onBeforeCompile = (shader, renderer) => {
      compile.call(material, shader, renderer);
      shader.uniforms.crashDamage = this.amount;
      shader.uniforms.crashSide = this.side;
      shader.vertexShader = "varying vec3 damageLocal;\n" + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\ndamageLocal=position;",
      );
      shader.fragmentShader =
        "varying vec3 damageLocal; uniform float crashDamage,crashSide;\n" +
        shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
        float exposed=smoothstep(.02,.17,damageLocal.x*crashSide);
        float abrasionPatch=sin(damageLocal.z*25.+sin(damageLocal.y*37.))*cos(damageLocal.y*26.-damageLocal.z*21.)*.5+.5;
        vec2 grainCell=floor(vec2(damageLocal.z*145.,damageLocal.y*270.));
        float abrasionGrain=fract(sin(dot(grainCell,vec2(12.9898,78.233)))*43758.5453);
        float scratch=step(.77,abrasionGrain)*(1.-smoothstep(.25,.5,abs(fract(damageLocal.y*270.)-.5)));
        float scuff=exposed*crashDamage*smoothstep(.6,.9,abrasionPatch)*(.12+.88*scratch);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(${cloth ? ".24,.25,.25" : ".34,.36,.37"}),scuff*.9);
      `,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,${cloth ? ".96" : ".72"},scuff);`,
        );
    };
    material.customProgramCacheKey = () =>
      `${key}-bounded-crash-abrasion-${cloth}`;
  }
  update(damage: number, side: number) {
    damage = clamp(damage, 0, 1);
    side = side < 0 ? -1 : 1;
    if (Math.abs(this.last - damage) < 0.0001 && side === this.lastSide) return;
    this.last = damage;
    this.lastSide = side;
    this.amount.value = damage;
    this.side.value = side;
    for (const { mesh, original, matrix, inverse } of this.meshes) {
      const positions = mesh.geometry.attributes.position;
      for (let i = 0; i < positions.count; i++) {
        this.point.fromArray(original, i * 3).applyMatrix4(matrix);
        const exposed = clamp((this.point.x * side - 0.015) / 0.17, 0, 1);
        this.point.x -=
          side *
          damage *
          exposed *
          (0.025 + 0.012 * Math.sin(this.point.y * 42 + this.point.z * 19));
        this.point.y -= damage * exposed * 0.012 * Math.sin(this.point.z * 35);
        if (this.point.z > 0.56)
          this.point.z -= damage * (this.point.z - 0.56) * 0.16;
        this.point.applyMatrix4(inverse);
        positions.setXYZ(i, this.point.x, this.point.y, this.point.z);
      }
      positions.needsUpdate = true;
      mesh.geometry.computeVertexNormals();
      mesh.geometry.computeBoundingSphere();
    }
  }
}
