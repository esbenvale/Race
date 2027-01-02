import { PerformanceBudget, type QualityMode } from "./PerformanceBudget";
import * as T from "three";
import { ROUTE_LOOKS, type RouteLook } from "../world/RouteLook";
import { cityEnvironment } from "./CityEnvironment";
import { configureNatureModels } from "../world/NatureModels";
import { ColorGradePass } from "./ColorGrade";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { SSRPass } from "three/addons/postprocessing/SSRPass.js";
import { ridingCameraPose, speedCamera } from "./RidingCamera";
import type { Heightfield } from "../world/Heightfield";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { FXAAShader } from "three/addons/shaders/FXAAShader.js";
import { SSAOPass } from "three/addons/postprocessing/SSAOPass.js";
import { BokehPass } from "three/addons/postprocessing/BokehPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { damp, clamp } from "../core/math";
import {
  DepthCapturePass,
  VolumetricPass,
  VelocityBlurPass,
} from "./DepthEffects";
import { wrapAngle } from "../core/math";
import type { SavedData } from "../core/config";
import type { Motorcycle } from "../physics/Motorcycle";
export class Graphics {
  renderer: T.WebGLRenderer;
  scene = new T.Scene();
  camera = new T.PerspectiveCamera(42, 1, 0.07, 4000);
  composer: EffectComposer;
  ao: SSAOPass;
  dof: BokehPass;
  blur: VelocityBlurPass;
  depthCapture: DepthCapturePass;
  volume: VolumetricPass;
  options = {
    motionBlur: 0.35,
    volumetrics: true,
    shadows: true,
    speedSense: 1,
    wetRoad: true,
    reflections: true,
    colorGrade: "Natural",
    lensEffects: true,
    bloom: true,
    ambientOcclusion: true,
  };
  grade = new ColorGradePass();
  private projectedSun = new T.Vector3();
  ssr: SSRPass;
  hdrSky?: T.DataTexture;
  hdrEnvironment?: T.WebGLRenderTarget;
  cityProbe?: T.WebGLRenderTarget;
  headlamp = new T.SpotLight(0xe3efff, 400, 48, 0.36, 0.65, 2);
  bloom: UnrealBloomPass;
  night = false;
  routeLook?: RouteLook;
  sunOffset = new T.Vector3(-60, 110, 50);
  racing = false;
  groundHeight = 0;
  terrain?: Heightfield;
  previousCameraMode = -1;
  cameraHeading = 0;
  cameraHeadingReady = false;
  fxaa: ShaderPass;
  sun = new T.DirectionalLight(0xfff1d6, 3.4);
  fill = new T.HemisphereLight(0xd8ede7, 0x3c463b, 2.1);
  garageLights: T.Light[] = [];
  sky: T.Mesh;
  env: T.Texture;
  quality = "Auto";
  budget!: PerformanceBudget;
  private needsRender = true;
  invalidate() {
    this.needsRender = true;
  }
  pixelRatio = 1;
  fps = 60;
  cameraMode = 0;
  replayZoom = 1;
  garageYaw = -1.05;
  garagePitch = 0.14;
  garageZoom = 4.8;
  target = new T.Vector3();
  camPos = new T.Vector3();
  fpsWindow = 0;
  fpsFrames = 0;
  low = false;
  postSupported = true;
  cinemaTime = 0;
  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new T.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: "high-performance",
    });
    configureNatureModels(this.renderer);
    this.postSupported = this.renderer.extensions.has("EXT_color_buffer_float");
    this.budget = new PerformanceBudget("Auto", {
      coarse: matchMedia("(pointer:coarse)").matches,
      cores: navigator.hardwareConcurrency,
      memory: (navigator as Navigator & { deviceMemory?: number }).deviceMemory,
      floatTargets: this.postSupported,
    });
    this.low = this.budget.low;
    this.renderer.setClearColor(0x17211c);
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.outputColorSpace = T.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = T.PCFSoftShadowMap;
    const pmrem = new T.PMREMGenerator(this.renderer),
      room = new RoomEnvironment();
    this.env = pmrem.fromScene(room, 0.04).texture;
    this.scene.environment = this.env;
    room.dispose();
    pmrem.dispose();
    this.sun.position.set(-60, 110, 50);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, {
      left: -45,
      right: 45,
      top: 45,
      bottom: -45,
      near: 0.5,
      far: 300,
    });
    this.sun.shadow.camera.updateProjectionMatrix();
    this.sun.shadow.bias = -0.00015;
    this.sun.shadow.normalBias = 0.018;
    this.sun.shadow.radius = 3;
    this.sun.shadow.blurSamples = 12;
    this.scene.add(this.sun, this.sun.target, this.fill);
    this.headlamp.name = "Player projected headlamp";
    this.headlamp.visible = false;
    this.headlamp.shadow.mapSize.set(1024, 1024);
    this.headlamp.shadow.bias = -0.0002;
    this.headlamp.shadow.normalBias = 0.025;
    this.scene.add(this.headlamp, this.headlamp.target);
    for (const [x, y, z, color, intensity] of [
      [-3, 4, 1, 0xe5ffcc, 22],
      [3, 3, -2, 0xb4d0ed, 18],
      [0, 5, 2, 0xffffff, 16],
    ]) {
      const l = new T.PointLight(color, intensity, 14, 2);
      l.position.set(x, y, z);
      this.scene.add(l);
      this.garageLights.push(l);
    }
    this.sky = new T.Mesh(
      new T.SphereGeometry(1800, 24, 16),
      new T.ShaderMaterial({
        side: T.BackSide,
        depthWrite: false,
        uniforms: {
          hdrMap: { value: null },
          hasHDR: { value: false },
          night: { value: 0 },
          illumination: { value: 1 },
          top: { value: new T.Color(0x789dba) },
          bottom: { value: new T.Color(0xdbe4d7) },
          sun: { value: new T.Vector3(-0.43, 0.79, 0.43).normalize() },
        },
        vertexShader:
          "varying vec3 vPos; void main(){vPos=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
        fragmentShader: `uniform vec3 top,bottom,sun;uniform sampler2D hdrMap;uniform bool hasHDR;uniform float night,illumination;varying vec3 vPos;
          void main(){vec3 dir=normalize(vPos);float h=dir.y;float mu=max(dot(dir,sun),0.);
          vec3 color=mix(bottom,top,pow(max(h,0.),.48));
          color+=mix(vec3(1.,.77,.43)*pow(mu,28.)*.22+vec3(2.7,2.2,1.4)*pow(mu,1400.),vec3(.38,.5,.75)*pow(mu,6000.),night);
          if(hasHDR){
            // Use a pure-sky photographic HDR: no photographed buildings can
            // float above the procedurally generated mountains.
            vec3 sampleDir=normalize(vec3(dir.x,max(dir.y,.035),dir.z));
            vec2 uv=vec2(atan(sampleDir.z,sampleDir.x)*.159154943+.5,asin(clamp(sampleDir.y,-1.,1.))*.318309886+.5);
            color=mix(bottom,texture2D(hdrMap,uv).rgb*.72,smoothstep(-.025,.25,h));
          }
          gl_FragColor=vec4(color*(.18+.82*illumination),1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          }`,
      }),
    );
    this.scene.add(this.sky);
    const target = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType });
    target.depthTexture = new T.DepthTexture(1, 1, T.UnsignedIntType);
    this.composer = new EffectComposer(this.renderer, target);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.depthCapture = new DepthCapturePass();
    this.composer.addPass(this.depthCapture);
    this.ao = new SSAOPass(this.scene, this.camera, 1, 1, 12);
    this.ao.kernelRadius = 0.34;
    this.ao.minDistance = 0.001;
    this.ao.maxDistance = 0.12;
    this.ao.enabled = false;
    this.composer.addPass(this.ao);
    this.ssr = new SSRPass({
      renderer: this.renderer,
      scene: this.scene,
      camera: this.camera,
      width: 1,
      height: 1,
      selects: [],
      groundReflector: null,
    });
    this.ssr.resolutionScale = 0.5;
    this.ssr.maxDistance = 35;
    this.ssr.thickness = 0.2;
    this.ssr.opacity = 0.45;
    this.ssr.blur = true;
    this.ssr.fresnel = true;
    this.ssr.enabled = false;
    this.composer.addPass(this.ssr);
    this.dof = new BokehPass(this.scene, this.camera, {
      focus: 8,
      aperture: 0.000035,
      maxblur: 0.003,
    });
    this.dof.enabled = false;
    this.volume = new VolumetricPass(this.depthCapture.target.texture);
    this.volume.enabled = false;
    this.composer.addPass(this.volume);
    this.composer.addPass(this.dof);
    this.blur = new VelocityBlurPass(this.depthCapture.target.texture);
    this.composer.addPass(this.blur);
    this.bloom = new UnrealBloomPass(new T.Vector2(800, 600), 0.09, 0.45, 1.7);
    this.composer.addPass(this.bloom);
    this.fxaa = new ShaderPass(FXAAShader);
    this.composer.addPass(this.fxaa);
    this.composer.addPass(this.grade);
    this.composer.addPass(new OutputPass());
    new HDRLoader().load(
      `${import.meta.env.BASE_URL}assets/sky/evening-road-puresky.hdr`,
      (texture) => {
        texture.mapping = T.EquirectangularReflectionMapping;
        this.hdrSky = texture;
        const generator = new T.PMREMGenerator(this.renderer);
        this.hdrEnvironment = generator.fromEquirectangular(texture);
        generator.dispose();
        this.applyOutdoorLight();
      },
      undefined,
      () => {
        console.warn("HDR sky unavailable; using the procedural sky fallback.");
      },
    );
    this.resize();
    window.addEventListener("resize", () => this.resize());
  }
  setQuality(q: string) {
    this.quality = ["Auto", "High", "Low", "Performance"].includes(q)
      ? q
      : "Auto";
    this.budget.reset(this.quality as QualityMode);
    this.applyBudget();
  }
  private applyBudget() {
    this.low = this.budget.low;
    this.renderer.shadowMap.enabled = !this.low && this.options.shadows;
    this.pixelRatio = this.budget.ratio(
      innerWidth,
      innerHeight,
      devicePixelRatio,
    );
    const shadowSize = this.quality === "High" ? 2048 : 1024;
    if (this.sun.shadow.mapSize.x !== shadowSize) {
      this.sun.shadow.mapSize.set(shadowSize, shadowSize);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.applySceneQuality(this.scene);
    this.resize();
  }
  applySceneQuality(root: T.Object3D) {
    root.traverse((object) => {
      if (object instanceof T.LOD && object.userData.terrainLOD) {
        object.levels.forEach((level, i) => {
          level.distance = [0, 310, 700][i];
        });
      }
    });
  }
  configure(
    options: Pick<SavedData, "motionBlur" | "volumetrics" | "shadows"> &
      Partial<
        Pick<
          SavedData,
          | "speedSense"
          | "wetRoad"
          | "reflections"
          | "colorGrade"
          | "lensEffects"
          | "bloom"
          | "ambientOcclusion"
        >
      >,
  ) {
    this.options = {
      motionBlur: options.motionBlur,
      volumetrics: options.volumetrics,
      shadows: options.shadows,
      speedSense: options.speedSense ?? this.options.speedSense,
      wetRoad: options.wetRoad ?? this.options.wetRoad,
      reflections: options.reflections ?? this.options.reflections,
      colorGrade: options.colorGrade ?? this.options.colorGrade,
      lensEffects: options.lensEffects ?? this.options.lensEffects,
      bloom: options.bloom ?? this.options.bloom,
      ambientOcclusion:
        options.ambientOcclusion ?? this.options.ambientOcclusion,
    };
    this.renderer.shadowMap.enabled = !this.low && this.options.shadows;
    this.blur.reset();
  }
  resize() {
    const w = innerWidth,
      h = innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.pixelRatio = this.budget.ratio(w, h, devicePixelRatio);
    this.needsRender = true;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(w, h);
    // Low does not run these passes: do not reserve full-screen HDR, depth,
    // SSR, AO, bokeh and bloom targets for a renderer that bypasses them.
    this.composer.setPixelRatio(this.low ? 1 : this.pixelRatio);
    this.composer.setSize(this.low ? 1 : w, this.low ? 1 : h);
    this.ao?.setSize(
      this.low ? 1 : Math.max(1, Math.floor((w * this.pixelRatio) / 2)),
      this.low ? 1 : Math.max(1, Math.floor((h * this.pixelRatio) / 2)),
    );
    this.fxaa.uniforms.resolution.value.set(
      1 / (w * this.pixelRatio),
      1 / (h * this.pixelRatio),
    );
  }
  garage() {
    this.racing = false;
    this.headlamp.visible = false;
    this.bloom.strength = 0.09;
    this.bloom.threshold = 1.7;
    this.sun.color.setHex(0xfff1d6);
    this.fill.color.setHex(0xd8ede7);
    this.fill.groundColor.setHex(0x3c463b);
    this.scene.environment = this.env;
    this.ssr.enabled = false;
    this.ssr.selects = [];
    this.grade.uniforms.pace.value = 0;
    Object.assign(this.sun.shadow.camera, {
      left: -5,
      right: 5,
      top: 5,
      bottom: -5,
      far: 40,
    });
    this.sun.position.set(-6, 11, 5);
    this.sun.target.position.set(0, 0.8, 0);
    this.sun.shadow.camera.updateProjectionMatrix();
    this.sun.shadow.normalBias = 0.006;
    this.volume.enabled = false;
    this.blur.enabled = false;
    this.blur.reset();
    this.cameraHeadingReady = false;
    this.dof.enabled = false;
    this.blur.uniforms.strength.value = 0;
    this.sky.visible = false;
    this.scene.background = new T.Color(0x111a16);
    this.scene.fog = new T.FogExp2(0x111a16, 0.042);
    this.garageLights.forEach((x) => (x.visible = true));
    this.scene.environmentIntensity = 0.3;
    this.sun.intensity = 0.45;
    this.fill.intensity = 0.25;
    this.renderer.toneMappingExposure = 0.95;
  }
  race(sky: number, night = false, routeId = "") {
    this.routeLook = night ? undefined : ROUTE_LOOKS[routeId];
    (this.sky.material as T.ShaderMaterial).uniforms.illumination.value = 1;
    this.sunOffset.fromArray(this.routeLook?.direction ?? [-60, 110, 50]);
    this.racing = true;
    this.night = night;
    this.sun.color.setHex(night ? 0xa9bfdf : 0xfff1d6);
    this.fill.color.setHex(night ? 0x9cb8da : 0xd8ede7);
    this.fill.groundColor.setHex(night ? 0x19212d : 0x3c463b);
    this.bloom.strength = night ? 0.18 : 0.09;
    this.bloom.threshold = night ? 1.35 : 1.7;
    (this.sky.material as T.ShaderMaterial).uniforms.night.value = night
      ? 1
      : 0;
    if (night) {
      this.cityProbe ??= cityEnvironment(this.renderer);
      this.scene.environment = this.cityProbe.texture;
    }
    (this.sky.material as T.ShaderMaterial).uniforms.hasHDR.value = false;
    Object.assign(this.sun.shadow.camera, {
      left: -32,
      right: 32,
      top: 32,
      bottom: -32,
      far: 300,
    });
    this.sun.shadow.camera.updateProjectionMatrix();
    this.sun.shadow.normalBias = 0.02;
    this.blur.reset();
    this.cameraHeadingReady = false;
    this.sky.visible = true;
    this.scene.environmentIntensity = 0.5;
    this.scene.background = null;
    const color = new T.Color(sky);
    (this.sky.material as T.ShaderMaterial).uniforms.bottom.value.copy(color);
    (this.sky.material as T.ShaderMaterial).uniforms.top.value.set(
      night ? 0x162337 : 0x527ea0,
    );
    this.volume.uniforms.density.value = night ? 0.00055 : 0.00065;
    this.scene.fog = new T.FogExp2(sky, night ? 0.0038 : 0.0026);
    this.garageLights.forEach((x) => (x.visible = false));
    this.sun.intensity = night ? 0.38 : 2.6;
    this.fill.intensity = night ? 0.45 : 0.65;
    this.renderer.toneMappingExposure = night ? 1.05 : 0.9;
    const look = this.routeLook;
    if (look) {
      this.sun.color.setHex(look.sun);
      this.fill.color.setHex(look.fill);
      this.fill.groundColor.setHex(look.ground);
      this.sun.intensity = look.sunPower;
      this.fill.intensity = look.fillPower;
      this.renderer.toneMappingExposure = look.exposure;
      this.volume.uniforms.density.value = look.mist;
      (this.scene.fog as T.FogExp2).density = look.haze;
    }
    (this.sky.material as T.ShaderMaterial).uniforms.sun.value
      .copy(this.sunOffset)
      .normalize();
    this.volume.uniforms.sunColor.value
      .copy(this.sun.color)
      .multiplyScalar(this.sun.intensity * 0.65);
    this.applyOutdoorLight();
  }
  applyOutdoorLight() {
    if (!this.racing) return;
    if (this.night && this.cityProbe) {
      this.scene.environment = this.cityProbe.texture;
      this.scene.environmentIntensity = 0.65;
      return;
    }
    if (!this.hdrEnvironment || !this.hdrSky) return;
    this.scene.environment = this.hdrEnvironment.texture;
    this.scene.environmentIntensity = this.routeLook?.environment ?? 0.48;
    if (!this.night) {
      this.scene.background = null;
      this.sky.visible = true;
      const uniforms = (this.sky.material as T.ShaderMaterial).uniforms;
      uniforms.hdrMap.value = this.hdrSky;
      uniforms.hasHDR.value = true;
    }
  }
  garageCamera(dt: number, menu: boolean) {
    const zoom = this.garageZoom * (innerWidth < 700 ? 1.3 : 1);
    const p = new T.Vector3(
      Math.sin(this.garageYaw) * zoom,
      1.1 + this.garagePitch * zoom,
      Math.cos(this.garageYaw) * zoom,
    );
    this.camera.position.lerp(p, 1 - Math.exp(-dt * 6));
    this.target.lerp(new T.Vector3(0, 0.85, 0), 1 - Math.exp(-dt * 7));
    this.camera.fov = damp(this.camera.fov, 39, 6, dt);
    const portrait = innerWidth < 600 && innerHeight > innerWidth;
    this.camera.setViewOffset(
      innerWidth,
      innerHeight,
      portrait ? 0 : menu ? -innerWidth * 0.16 : -innerWidth * 0.12,
      portrait ? (menu ? -innerHeight * 0.19 : innerHeight * 0.2) : 0,
      innerWidth,
      innerHeight,
    );
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(this.target);
  }
  raceCamera(
    b: Motorcycle,
    dt: number,
    replay = false,
    visual?: {
      position: T.Vector3;
      heading: number;
      lean: number;
      pitch: number;
    },
  ) {
    this.camera.clearViewOffset();
    this.dof.enabled = replay && !this.low;
    (this.dof.uniforms as any).focus.value = 8;
    this.groundHeight = b.y;
    this.blur.enabled = !replay && this.options.motionBlur > 0;
    const effectiveMode = b.crashed ? 0 : this.cameraMode;
    const modeChanged =
      this.previousCameraMode !== (replay ? 3 : effectiveMode);
    this.previousCameraMode = replay ? 3 : effectiveMode;
    if (!this.cameraHeadingReady || modeChanged) {
      this.cameraHeading = b.heading;
      this.cameraHeadingReady = true;
    }
    const viewHeading = visual?.heading ?? b.heading;
    if (effectiveMode === 2 && !replay) this.cameraHeading = viewHeading;
    else
      this.cameraHeading +=
        wrapAngle(viewHeading - this.cameraHeading) * (1 - Math.exp(-dt * 11));
    const anchor =
      effectiveMode === 2 && visual
        ? visual.position
        : new T.Vector3(b.x, b.y, b.z);
    const viewLean = effectiveMode === 2 ? (visual?.lean ?? b.lean) : b.lean;
    const h = this.cameraHeading,
      forward = new T.Vector3(Math.sin(h), 0, Math.cos(h));
    let offset = new T.Vector3(),
      target = new T.Vector3(b.x, b.y + 1, b.z);
    this.cinemaTime += dt;
    const mode = replay ? 3 : effectiveMode;
    if (mode !== 3) {
      const rig = ridingCameraPose(
        anchor,
        h,
        b.speed,
        mode,
        viewLean,
        b.acceleration,
        this.cinemaTime,
        this.options.speedSense,
        b.build.bike === "Naked",
        mode === 2 ? (visual?.pitch ?? b.pitch) : 0,
      );
      offset.copy(rig.eye).sub(anchor);
      target.copy(rig.target);
    }
    if (mode === 3) {
      const a = h + Math.sin(this.cinemaTime * 0.17) * 1.6 + 2.5;
      offset.set(
        Math.sin(a) * 8 * this.replayZoom,
        (2.4 + Math.sin(this.cinemaTime * 0.3)) * this.replayZoom,
        Math.cos(a) * 8 * this.replayZoom,
      );
      target.addScaledVector(forward, 1.5);
    }
    const desired = anchor.clone().add(offset),
      k = mode === 2 ? 25 : mode === 3 ? 3 : 6;
    if (this.camera.position.distanceTo(desired) > 70)
      this.camera.position.copy(desired);
    if (mode === 3) {
      this.camera.position.lerp(desired, 1 - Math.exp(-dt * k));
      this.target.lerp(target, 1 - Math.exp(-dt * 3));
    } else {
      this.camera.position.copy(desired);
      this.target.copy(target);
    }
    // The camera has terrain contact too: roadside hills must not reveal their underside.
    if (this.terrain) {
      this.camera.position.y = Math.max(
        this.camera.position.y,
        this.terrain.height(this.camera.position.x, this.camera.position.z) +
          0.65,
      );
    }
    this.camera.up.set(0, 1, 0);
    if (mode === 2) {
      const roll = viewLean * 0.22;
      this.camera.up.addScaledVector(
        new T.Vector3(-Math.cos(h), 0, Math.sin(h)),
        Math.sin(roll),
      );
    }
    this.camera.lookAt(this.target);
    this.camera.fov = damp(
      this.camera.fov,
      speedCamera(b.speed, mode, this.options.speedSense).fov,
      4,
      dt,
    );
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    this.grade.uniforms.pace.value = speedCamera(
      b.speed,
      mode,
      this.options.speedSense,
    ).pace;
    this.blur.update(
      this.camera,
      dt,
      this.options.motionBlur * clamp((b.speed - 8) / 45, 0, 1),
      modeChanged,
    );
    this.sun.target.position.set(b.x, b.y, b.z);
    this.sun.position.set(
      b.x + this.sunOffset.x,
      b.y + this.sunOffset.y,
      b.z + this.sunOffset.z,
    );
    this.sky.position.set(b.x, 0, b.z);
    this.headlamp.visible = this.night && this.racing && b.build.lights;
    this.headlamp.castShadow = !this.low && this.options.shadows;
    this.headlamp.position.set(
      b.x + Math.sin(b.heading) * 0.8,
      b.y + 0.95,
      b.z + Math.cos(b.heading) * 0.8,
    );
    this.headlamp.target.position.set(
      b.x + Math.sin(b.heading) * 24,
      b.y - 0.05,
      b.z + Math.cos(b.heading) * 24,
    );
  }
  draw(dt: number, renderScene = true) {
    if (document.hidden || (!renderScene && !this.needsRender)) return;
    this.needsRender = false;
    if (renderScene && this.budget.observe(dt)) this.applyBudget();
    this.ssr.enabled =
      this.racing &&
      !this.low &&
      this.options.wetRoad &&
      this.options.reflections;
    this.ao.enabled =
      this.quality === "High" &&
      !this.ssr.enabled &&
      this.options.ambientOcclusion;
    if (this.ssr.enabled) {
      // Three's SSRPass copies these only on resize; our speed FOV changes every
      // frame. Stale projection matrices make reflection rays miss the bike.
      this.ssr.ssrMaterial.uniforms.cameraProjectionMatrix.value.copy(
        this.camera.projectionMatrix,
      );
      this.ssr.ssrMaterial.uniforms.cameraInverseProjectionMatrix.value.copy(
        this.camera.projectionMatrixInverse,
      );
      this.ssr.ssrMaterial.uniforms.cameraNear.value = this.camera.near;
      this.ssr.ssrMaterial.uniforms.cameraFar.value = this.camera.far;
      const surfaces: T.Mesh[] = [];
      this.scene.traverseVisible((o) => {
        if (o instanceof T.Mesh && o.userData.wetReflector) surfaces.push(o);
      });
      this.ssr.selects = surfaces;
    }
    this.bloom.enabled = this.options.bloom;
    this.projectedSun
      .copy(this.sun.position)
      .sub(this.sun.target.position)
      .normalize()
      .multiplyScalar(400)
      .add(this.camera.position)
      .project(this.camera);
    this.grade.uniforms.sunUV.value.set(
      this.projectedSun.x * 0.5 + 0.5,
      this.projectedSun.y * 0.5 + 0.5,
    );
    this.grade.uniforms.lens.value =
      this.options.lensEffects &&
      !this.low &&
      this.racing &&
      !this.night &&
      this.projectedSun.z < 1 &&
      Math.abs(this.projectedSun.x) < 1 &&
      Math.abs(this.projectedSun.y) < 1
        ? 0.65
        : 0;
    this.grade.uniforms.grade.value =
      this.options.colorGrade === "Neutral"
        ? 0
        : this.options.colorGrade === "Cinema"
          ? 2
          : 1;
    this.volume.enabled = this.racing && !this.low && this.options.volumetrics;
    if (this.volume.enabled)
      this.volume.update(
        this.camera,
        this.sun,
        this.groundHeight,
        this.cinemaTime,
        this.renderer.shadowMap.enabled,
      );
    this.fpsFrames++;
    this.fpsWindow += dt;
    if (this.fpsWindow > 1) {
      this.fps = this.fpsFrames / this.fpsWindow;
      this.fpsFrames = 0;
      this.fpsWindow = 0;
    }
    if (this.low) this.renderer.render(this.scene, this.camera);
    else this.composer.render(dt);
  }
}
