import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
/** Linear-light grading before the single ACES/output transform. */
export class ColorGradePass extends ShaderPass {
  constructor() {
    super({
      uniforms: {
        tDiffuse: { value: null },
        grade: { value: 1 },
        pace: { value: 0 },
      },
      vertexShader:
        "varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader: `varying vec2 vUv;uniform sampler2D tDiffuse;uniform float grade,pace;
      void main(){vec4 src=texture2D(tDiffuse,vUv);vec3 c=src.rgb;
        if(grade>.5){float l=dot(c,vec3(.2126,.7152,.0722));
          c=mix(vec3(l),c,grade>1.5?1.08:1.035);
          vec3 shadows=vec3(.97,1.005,1.035),highlights=vec3(1.04,1.01,.98);
          c*=mix(shadows,highlights,smoothstep(.08,.8,l))*(grade>1.5?1.035:1.);
        }
        float edge=smoothstep(.19,.73,length((vUv-.5)*vec2(1.,.8)));
        c*=1.-edge*pace*.16;
        gl_FragColor=vec4(max(c,vec3(0.)),src.a);
      }`,
    });
  }
}
