import * as T from "three";
import { Pass, FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
const vertexShader =
  "varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}";

/** Copy the scene depth before color-only post passes reuse the composer's buffers. */
export class DepthCapturePass extends Pass {
  target = new T.WebGLRenderTarget(1, 1, {
    minFilter: T.NearestFilter,
    magFilter: T.NearestFilter,
    depthBuffer: false,
  });
  material = new T.ShaderMaterial({
    uniforms: { sceneDepth: { value: null } },
    vertexShader,
    fragmentShader:
      "#include <packing>\nuniform sampler2D sceneDepth; varying vec2 vUv; void main(){gl_FragColor=packDepthToRGBA(texture2D(sceneDepth,vUv).x);}",
    depthTest: false,
    depthWrite: false,
  });
  quad = new FullScreenQuad(this.material);
  constructor() {
    super();
    this.needsSwap = false;
    this.target.texture.name = "Preserved scene depth";
  }
  setSize(w: number, h: number) {
    this.target.setSize(
      Math.max(1, Math.floor(w / 2)),
      Math.max(1, Math.floor(h / 2)),
    );
  }
  render(
    renderer: T.WebGLRenderer,
    _write: T.WebGLRenderTarget,
    read: T.WebGLRenderTarget,
  ) {
    this.material.uniforms.sceneDepth.value = read.depthTexture;
    renderer.setRenderTarget(this.target);
    this.quad.render(renderer);
  }
  dispose() {
    this.target.dispose();
    this.material.dispose();
    this.quad.dispose();
  }
}

/** Single-scattering approximation: height density, world noise, anisotropic sun
 * phase, and actual directional shadow-map visibility integrated along the ray. */
export class VolumetricPass extends ShaderPass {
  constructor(depth: T.Texture) {
    super({
      uniforms: {
        tDiffuse: { value: null },
        sceneDepth: { value: null },
        inverseProjection: { value: new T.Matrix4() },
        cameraWorld: { value: new T.Matrix4() },
        sunMatrix: { value: new T.Matrix4() },
        shadowMap: { value: null },
        hasShadow: { value: false },
        sunDirection: { value: new T.Vector3(-0.4, 0.8, 0.3) },
        sunColor: { value: new T.Color(0xffe6bf) },
        groundHeight: { value: 0 },
        density: { value: 0.0028 },
        time: { value: 0 },
      },
      vertexShader,
      fragmentShader: `
      #include <packing>
      varying vec2 vUv; uniform sampler2D tDiffuse, sceneDepth, shadowMap;
      uniform mat4 inverseProjection, cameraWorld, sunMatrix;
      uniform vec3 sunDirection, sunColor; uniform float groundHeight, density, time; uniform bool hasShadow;
      float noise(vec3 p) { return sin(p.x*.19+sin(p.z*.12))*sin(p.y*.24-p.z*.11)*.5+.5; }
      void main(){
        vec4 view = inverseProjection * vec4(vUv*2.-1., unpackRGBAToDepth(texture2D(sceneDepth,vUv))*2.-1., 1.); view /= view.w;
        vec3 origin = cameraWorld[3].xyz; vec3 direction = normalize((cameraWorld*vec4(view.xyz,1.)).xyz-origin);
        float distance = min(length(view.xyz),140.), stepLength=distance/16., transmittance=1.; vec3 light=vec3(0.);
        float mu=dot(direction,sunDirection), g=.62; float phase=(1.-g*g)/pow(1.+g*g-2.*g*mu,1.5)*.16;
        float jitter=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);
        for(int i=0;i<16;i++){
          vec3 p=origin+direction*(float(i)+jitter)*stepLength;
          float fog=density*exp(-max(p.y-groundHeight,0.)*.055)*(.6+.4*noise(p+vec3(time*.3,0.,0.)));
          float visibility=1.;
          if(hasShadow){ vec4 s=sunMatrix*vec4(p,1.); vec3 q=s.xyz/s.w;
            if(q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.&&q.z>0.&&q.z<1.) visibility=q.z-.001>unpackRGBAToDepth(texture2D(shadowMap,q.xy))?.12:1.; }
          float extinction=1.-exp(-fog*stepLength);
          light+=transmittance*extinction*(vec3(.38,.48,.56)+sunColor*(.25+phase)*visibility);
          transmittance*=1.-extinction;
        }
        vec4 color=texture2D(tDiffuse,vUv); gl_FragColor=vec4(color.rgb*transmittance+light,color.a);
      }`,
    });
    // ShaderPass clones texture uniforms; render-target textures must retain
    // their original GPU attachment rather than point at an empty clone.
    this.uniforms.sceneDepth.value = depth;
  }
  update(
    camera: T.PerspectiveCamera,
    sun: T.DirectionalLight,
    ground: number,
    time: number,
    shadows: boolean,
  ) {
    this.uniforms.inverseProjection.value.copy(camera.projectionMatrixInverse);
    this.uniforms.cameraWorld.value.copy(camera.matrixWorld);
    this.uniforms.sunDirection.value
      .copy(sun.position)
      .sub(sun.target.position)
      .normalize();
    this.uniforms.groundHeight.value = ground;
    this.uniforms.time.value = time;
    this.uniforms.hasShadow.value = shadows && !!sun.shadow.map;
    if (sun.shadow.map) {
      this.uniforms.shadowMap.value = sun.shadow.map.texture;
      this.uniforms.sunMatrix.value = sun.shadow.matrix;
    }
  }
}

/** Camera-velocity reprojection with depth rejection, not a uniform radial smear. */
export class VelocityBlurPass extends ShaderPass {
  previous = new T.Matrix4();
  current = new T.Matrix4();
  initialized = false;
  constructor(depth: T.Texture) {
    super({
      uniforms: {
        tDiffuse: { value: null },
        sceneDepth: { value: null },
        inverseViewProjection: { value: new T.Matrix4() },
        previousViewProjection: { value: new T.Matrix4() },
        strength: { value: 0 },
      },
      vertexShader,
      fragmentShader: `
      #include <packing>
      varying vec2 vUv; uniform sampler2D tDiffuse,sceneDepth; uniform mat4 inverseViewProjection,previousViewProjection; uniform float strength;
      void main(){
        float depth=unpackRGBAToDepth(texture2D(sceneDepth,vUv)); vec4 world=inverseViewProjection*vec4(vUv*2.-1.,depth*2.-1.,1.); world/=world.w;
        vec4 previous=previousViewProjection*world; vec2 oldUV=previous.xy/max(previous.w,.001)*.5+.5;
        vec2 velocity=(vUv-oldUV)*strength; velocity=clamp(velocity,vec2(-.022),vec2(.022));
        vec4 sum=texture2D(tDiffuse,vUv); float weight=1.;
        for(int i=1;i<8;i++){
          vec2 uv=clamp(vUv-velocity*(float(i)/7.),vec2(.001),vec2(.999));
          float d=unpackRGBAToDepth(texture2D(sceneDepth,uv));
          float accept=1.-smoothstep(.00008,.0018,abs(d-depth));
          sum+=texture2D(tDiffuse,uv)*accept;weight+=accept;
        }
        gl_FragColor=sum/weight;
      }`,
    });
    this.uniforms.sceneDepth.value = depth;
  }
  reset() {
    this.initialized = false;
  }
  update(camera: T.PerspectiveCamera, dt: number, amount: number, cut = false) {
    camera.updateMatrixWorld();
    this.current.multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    );
    if (!this.initialized || cut) this.previous.copy(this.current);
    this.uniforms.previousViewProjection.value.copy(this.previous);
    this.uniforms.inverseViewProjection.value.copy(this.current).invert();
    this.uniforms.strength.value =
      amount * Math.min(1, 1 / 60 / Math.max(dt, 0.001));
    this.previous.copy(this.current);
    this.initialized = true;
  }
}
