import { Vector2 } from "three";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
/** Linear-light grading before the single ACES/output transform. */
export class ColorGradePass extends ShaderPass {
  constructor() {
    super({
      uniforms: {
        tDiffuse: { value: null },
        grade: { value: 1 },
        pace: { value: 0 },
        lens: { value: 0 },
        sunUV: { value: new Vector2(-2, -2) },
      },
      vertexShader:
        "varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader: `varying vec2 vUv;uniform sampler2D tDiffuse;uniform float grade,pace,lens;uniform vec2 sunUV;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      void main(){vec4 src=texture2D(tDiffuse,vUv);vec3 c=src.rgb;
        if(grade>.5){float l=dot(c,vec3(.2126,.7152,.0722));
          c=mix(vec3(l),c,grade>1.5?1.08:1.035);
          vec3 shadows=vec3(.97,1.005,1.035),highlights=vec3(1.04,1.01,.98);
          c*=mix(shadows,highlights,smoothstep(.08,.8,l))*(grade>1.5?1.035:1.);
        }
        if(lens>.001){
          vec3 light=texture2D(tDiffuse,clamp(sunUV,vec2(.002),vec2(.998))).rgb;
          float visibility=smoothstep(1.05,2.8,dot(light,vec3(.2126,.7152,.0722)))*lens;
          vec2 axis=sunUV-vec2(.5);float glow=exp(-length(vUv-sunUV)*18.);
          float ghost=exp(-pow(length(vUv-(vec2(.5)-axis*.65))*24.,2.));
          float ring=exp(-pow((length(vUv-(vec2(.5)-axis*.28))-.085)*140.,2.));
          vec2 cell=floor(vUv*vec2(83.,47.));float dust=step(.94,hash(cell))*exp(-length(fract(vUv*vec2(83.,47.))-.5)*7.);
          c+=visibility*(vec3(1.,.78,.47)*glow*.18+vec3(.25,.65,.7)*ghost*.035+vec3(.8,.55,.28)*ring*.012+vec3(1.,.88,.6)*dust*.035);
        }
        float edge=smoothstep(.19,.73,length((vUv-.5)*vec2(1.,.8)));
        c*=1.-edge*pace*.16;
        gl_FragColor=vec4(max(c,vec3(0.)),src.a);
      }`,
    });
  }
}
