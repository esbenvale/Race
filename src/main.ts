import { assetStatus } from "./systems/AssetStatus";
import {
  CAREER_EVENTS,
  careerBuild,
  completeCareer,
  purchaseUpgrade,
} from "./core/Career";
import {
  DEFAULT_KEYS,
  DEFAULT_PAD,
  cleanKeys,
  cleanPad,
} from "./core/Bindings";
import { SessionWeather } from "./systems/SessionWeather";
import { WeatherFX } from "./systems/WeatherFX";
import "./style.css";
import * as T from "three";
import {
  loadSave,
  persist,
  DEFAULT_BUILD,
  cleanBuild,
  setupPreset,
  type Build,
  type Mode,
} from "./core/config";
import { clamp } from "./core/math";
import { WorldStream } from "./world/WorldStream";
import { Track, TRACKS } from "./world/Track";
import {
  createGarage,
  createTrackEnvironment,
  disposeGroup,
} from "./world/Environment";
import { BikeModel } from "./vehicle/Model";
import { Motorcycle, NO_INPUT, type Controls } from "./physics/Motorcycle";
import { CollisionWorld } from "./physics/CollisionWorld";
import { Graphics } from "./systems/Renderer";
import { Input } from "./systems/Input";
import { RaceAudio } from "./systems/Audio";
import { RacerAI } from "./systems/AI";
import { LapTracker, rankEntries, type RaceEntry } from "./systems/Race";
import { Effects } from "./systems/Effects";
import { RouteEvents } from "./world/RouteEvents";
import { Replay, ReplayClock } from "./systems/Replay";
import { UI, type Screen } from "./ui/UI";
class Game {
  save = loadSave();
  ui = new UI();
  graphics: Graphics;
  input = new Input();
  audio = new RaceAudio();
  collision = new CollisionWorld();
  garage = createGarage();
  preview!: BikeModel;
  environment: T.Group | null = null;
  track = new Track(TRACKS[0]);
  trackIndex = 0;
  mode: Mode = "Quick Race";
  bikes: Motorcycle[] = [];
  models: BikeModel[] = [];
  ais: RacerAI[] = [];
  entries: RaceEntry[] = [];
  effects = new Effects();
  time = 0;
  countdown = 3;
  accumulator = 0;
  lastTime = 0;
  hudTimer = 0;
  control: Controls = { ...NO_INPUT };
  running = false;
  returnScreen: Screen = "home";
  championship = false;
  round = 1;
  scores = new Map<string, number>();
  lastResult: any;
  comparison = false;
  buildTimer = 0;
  replay!: Replay;
  replaying = false;
  replayClock = new ReplayClock();
  replayFocus = 0;
  replayCamera = "Orbit";
  savedCameraMode = 0;
  routeEvents = new RouteEvents(this.track, false);
  disposed = false;
  garagePointer = new Map<number, { x: number; y: number }>();
  pinchDistance = 0;
  buildBusy = false;
  activeCareerEvent: string | null = null;
  weather = new SessionWeather();
  rainFX = new WeatherFX();
  replayHighlightEnd = Infinity;
  private weatherBaseline = {
    sun: 1,
    fill: 1,
    environment: 1,
    exposure: 1,
    fog: 0.0026,
  };
  private audioDirection = new T.Vector3();
  private weatherFogColor = new T.Color();
  constructor() {
    this.graphics = new Graphics(
      document.querySelector<HTMLCanvasElement>("#scene")!,
    );
    this.graphics.configure(this.save);
    this.graphics.setQuality(this.save.quality);
    this.audio.setVolume(this.save.volume);
    this.audio.setMuted(this.save.muted);
    this.input.sensitivity = this.save.sensitivity;
    this.input.bindings = this.save.keys;
    this.input.padBindings = this.save.pad;
    this.graphics.scene.add(this.garage, this.effects.group, this.rainFX.group);
    this.ui.onAction = (a, v) => void this.action(a, v);
    this.ui.onBuild = (k, v) => this.changeBuild(k, v);
    this.input.onAction = (a) => void this.action(a);
    this.bindOrbit();
    window.addEventListener("blur", () => {
      if (this.running && !this.replaying) this.pause();
    });
    document.addEventListener("visibilitychange", () => {
      this.audio.setHidden(document.hidden);
      if (document.hidden && this.running) this.pause();
    });
    window.addEventListener("pagehide", () => {
      persist(this.save);
      this.audio.setHidden(true);
    });
    window.addEventListener("pageshow", () =>
      this.audio.setHidden(document.hidden),
    );
  }
  async init() {
    const physicsStatus = document.getElementById("loading-status");
    if (physicsStatus) physicsStatus.textContent = "Starting physics…";
    await this.collision.init();
    const status = document.getElementById("loading-status");
    if (status) status.textContent = "Preparing motorcycles…";
    this.rebuildPreview();
    this.show("home");
    document.getElementById("loading")!.style.opacity = "0";
    setTimeout(() => document.getElementById("loading")?.remove(), 450);
    requestAnimationFrame((t) => this.frame(t));
  }
  saveProfile() {
    if (!persist(this.save)) {
      this.audio.cue("error");
      this.ui.toast(
        "Storage is unavailable. Changes will last for this session only.",
      );
    }
  }
  rebuildPreview() {
    if (this.preview) {
      this.graphics.scene.remove(this.preview.root);
      this.preview.dispose();
    }
    this.preview = new BikeModel(
      this.comparison
        ? { ...DEFAULT_BUILD, bike: this.save.current.bike }
        : this.save.current,
    );
    this.preview.optimizeStaticHardware();
    this.graphics.scene.add(this.preview.root);
    this.preview.root.visible = !this.environment?.visible;
  }
  show(screen: Screen) {
    this.graphics.invalidate();
    const garage =
      [
        "home",
        "garage",
        "select",
        "help",
        "settings",
        "credits",
        "career",
      ].includes(screen) && !this.environment?.visible;
    this.garage.visible = garage;
    this.preview.root.visible = garage;
    this.graphics.camera.up.set(0, 1, 0);
    if (garage) {
      this.graphics.garage();
      this.graphics.garageCamera(1, screen !== "garage");
    }
    this.ui.render(screen, this.save, this.trackIndex, this.mode);
    if (screen === "racing") this.input.bindTouch(this.ui.root);
  }
  async action(action: string, value?: any) {
    if (this.replaying && action.startsWith("replay-")) {
      if (action === "replay-highlight") {
        const time = Number(value);
        if (Number.isFinite(time)) {
          this.seekReplay(Math.max(0, time - 2));
          this.replayClock.rate = 0.25;
          this.replayClock.paused = false;
          this.replayHighlightEnd = Math.min(this.replay.endTime, time + 3);
        }
        return;
      }
      if (action === "replay-toggle") {
        if (this.replayClock.time >= this.replay.endTime) this.seekReplay(0);
        this.replayClock.paused = !this.replayClock.paused;
      }
      if (action === "replay-seek") this.seekReplay(Number(value));
      if (action === "replay-skip")
        this.seekReplay(this.replayClock.time + Number(value));
      if (action === "replay-param") {
        if (value.key === "time") this.seekReplay(Number(value.value));
        if (
          value.key === "rate" &&
          [0.25, 0.5, 1, 2].includes(Number(value.value))
        )
          this.replayClock.rate = Number(value.value);
        if (value.key === "focus")
          this.replayFocus = clamp(
            Math.floor(Number(value.value) || 0),
            0,
            this.bikes.length - 1,
          );
        if (
          value.key === "camera" &&
          ["Orbit", "Chase", "Rider"].includes(value.value)
        ) {
          this.replayCamera = value.value;
          this.graphics.cameraHeadingReady = false;
        }
        if (value.key === "zoom")
          this.graphics.replayZoom = clamp(Number(value.value) || 1, 0.65, 1.7);
      }
      return;
    }
    if (action === "mute") {
      this.save.muted = !this.save.muted;
      this.audio.setMuted(this.save.muted);
      this.ui.syncMute(this.save.muted);
      if (!this.save.muted) void this.audio.unlock();
      this.saveProfile();
      return;
    }
    if (
      ![
        "shift-up",
        "shift-down",
        "pause",
        "resume",
        "reset",
        "camera",
        "setting",
      ].includes(action)
    )
      void this.audio
        .unlock()
        .then(() =>
          this.audio.cue(
            action === "save-build"
              ? "save"
              : action === "load-build" || action === "factory"
                ? "tool"
                : action === "start"
                  ? "confirm"
                  : "ui",
          ),
        );
    if (action === "camera") {
      if (!this.running) return;
      this.graphics.cameraMode = (this.graphics.cameraMode + 1) % 3;
      this.audio.cue("camera");
      this.ui.toast(
        ["CHASE CAMERA", "CLOSE CHASE", "RIDER CAMERA"][
          this.graphics.cameraMode
        ],
      );
      return;
    }
    if (action === "pause") {
      if (this.replaying) {
        await this.action("end-replay");
        return;
      }
      if (this.running) this.pause();
      else if (this.ui.screen === "pause") this.resume();
      return;
    }
    if (action === "resume") {
      this.resume();
      return;
    }
    if (action === "shift-up") {
      this.input.shift = 1;
      return;
    }
    if (action === "shift-down") {
      this.input.shift = -1;
      return;
    }
    if (action === "reset") {
      if (this.running && !this.replaying) {
        this.recover(0, true);
        this.ui.toast("Back on track · current lap invalidated");
      }
      return;
    }
    if (action === "career") {
      this.leaveRace();
      this.activeCareerEvent = null;
      this.show("career");
      return;
    }
    if (action === "career-upgrade") {
      const result = purchaseUpgrade(this.save.career, String(value));
      this.save.career = result.state;
      this.saveProfile();
      this.show("career");
      this.ui.toast(result.message);
      return;
    }
    if (action === "career-event") {
      if (this.buildBusy) return;
      const event = CAREER_EVENTS.find((e) => e.id === value);
      if (!event || this.save.career.stars < event.stars) return;
      this.activeCareerEvent = event.id;
      this.trackIndex = TRACKS.findIndex((t) => t.id === event.track);
      this.mode = "Career";
      this.championship = false;
      await this.startRace();
      return;
    }
    if (action === "binding" || action === "pad-binding") {
      const isPad = action === "pad-binding",
        current = isPad ? this.save.pad : this.save.keys;
      if (!Object.hasOwn(current, value.key)) return;
      const candidate = { ...current, [value.key]: value.value },
        clean = isPad ? cleanPad(candidate) : cleanKeys(candidate);
      if (JSON.stringify(candidate) !== JSON.stringify(clean)) {
        this.ui.toast("Choose a unique, valid binding");
        this.show("settings");
        return;
      }
      if (isPad) this.save.pad = clean as typeof this.save.pad;
      else this.save.keys = clean as typeof this.save.keys;
      this.input.clear();
      this.input.bindings = this.save.keys;
      this.input.padBindings = this.save.pad;
      this.saveProfile();
      return;
    }
    if (action === "reset-bindings") {
      this.save.keys = { ...DEFAULT_KEYS };
      this.save.pad = { ...DEFAULT_PAD };
      this.input.bindings = this.save.keys;
      this.input.padBindings = this.save.pad;
      this.input.clear();
      this.saveProfile();
      this.show("settings");
      return;
    }
    if (action === "home" || action === "garage" || action === "select") {
      this.leaveRace();
      this.activeCareerEvent = null;
      if (this.mode === "Career") this.mode = "Quick Race";
      this.show(action);
      return;
    }
    if (action === "track") {
      this.trackIndex = Number(value);
      this.show("select");
      return;
    }
    if (action === "mode") {
      this.mode = value;
      this.show("select");
      return;
    }
    if (action === "start") {
      this.championship = this.mode === "Championship";
      this.round = 1;
      this.scores.clear();
      await this.startRace();
      return;
    }
    if (action === "next-round") {
      this.round++;
      this.trackIndex = (this.trackIndex + 1) % TRACKS.length;
      await this.startRace();
      return;
    }
    if (action === "restart") {
      if (this.championship) {
        this.round = 1;
        this.scores.clear();
      }
      await this.startRace();
      return;
    }
    if (action === "quit") {
      this.leaveRace();
      this.show("garage");
      return;
    }
    if (action === "settings" || action === "help" || action === "credits") {
      if (action === this.ui.screen) return;
      this.returnScreen = this.ui.screen;
      if (this.running) this.pause();
      this.show(action);
      return;
    }
    if (action === "close-overlay") {
      this.show(
        this.returnScreen === "racing"
          ? "pause"
          : this.returnScreen === "settings" ||
              this.returnScreen === "help" ||
              this.returnScreen === "credits"
            ? "home"
            : this.returnScreen,
      );
      return;
    }
    if (action === "setting") {
      const k = value.key as keyof typeof this.save;
      (this.save as any)[k] = value.value;
      if (k === "quality") this.graphics.setQuality(value.value);
      if (k === "muted") {
        this.audio.setMuted(this.save.muted);
        this.ui.syncMute(this.save.muted);
        if (!this.save.muted) void this.audio.unlock();
      }
      if (k === "volume") this.audio.setVolume(this.save.volume);
      if (k !== "muted")
        void this.audio.unlock().then(() => this.audio.cue("ui"));
      this.input.sensitivity = this.save.sensitivity;
      this.graphics.configure(this.save);
      this.ui.root.dataset.spring = this.save.springButtons ? "on" : "off";
      this.environment?.userData.setWet?.(this.save.wetRoad);
      this.effects.group.visible = this.save.particles;
      if (!this.save.particles) this.effects.clear();
      this.saveProfile();
      return;
    }
    if (action === "fullscreen") {
      try {
        if (!document.fullscreenElement)
          await document.documentElement.requestFullscreen();
        else await document.exitFullscreen();
      } catch {
        this.ui.toast("Fullscreen is not supported in this browser.");
      }
      return;
    }
    if (action === "category") {
      this.ui.category = value;
      this.show("garage");
      return;
    }
    if (action === "compare") {
      this.comparison = !this.comparison;
      this.rebuildPreview();
      this.ui.updateSpecs(
        this.comparison
          ? { ...DEFAULT_BUILD, bike: this.save.current.bike }
          : this.save.current,
      );
      this.ui.toast(
        this.comparison
          ? "Showing stock specification · tap Compare to return"
          : "Showing your custom build",
      );
      return;
    }
    if (action === "factory") {
      this.save.current = { ...DEFAULT_BUILD };
      this.comparison = false;
      this.rebuildPreview();
      this.saveProfile();
      this.show("garage");
      this.ui.toast("Factory configuration restored");
      return;
    }
    if (action === "setup-preset") {
      this.save.current = setupPreset(this.save.current, String(value));
      this.comparison = false;
      this.rebuildPreview();
      this.saveProfile();
      this.show("garage");
      this.ui.toast(`${value} setup applied · next session`);
      return;
    }
    if (action === "save-build") {
      this.comparison = false;
      const copy = { ...this.save.current },
        existing = this.save.builds.findIndex((b) => b.name === copy.name);
      if (existing >= 0) this.save.builds[existing] = copy;
      else if (this.save.builds.length < 12) this.save.builds.push(copy);
      else {
        this.ui.toast("Garage full. Remove a saved build first.");
        return;
      }
      this.saveProfile();
      this.ui.toast(`${copy.name} saved to your garage`);
      if (this.ui.category === "Builds") this.show("garage");
      return;
    }
    if (action === "load-build") {
      this.save.current = { ...this.save.builds[Number(value)] };
      this.comparison = false;
      this.rebuildPreview();
      this.saveProfile();
      this.show("garage");
      this.ui.toast("Build loaded");
      return;
    }
    if (action === "delete-build") {
      this.save.builds.splice(Number(value), 1);
      this.saveProfile();
      this.show("garage");
      return;
    }
    if (action === "finish-session") {
      this.finishRace();
      return;
    }
    if (action === "replay") {
      if (!this.replay?.count) {
        this.ui.toast("No replay recorded yet.");
        return;
      }
      this.replaying = true;
      this.effects.clear();
      this.models.forEach((m) => m.crashRig.reset());
      this.replayClock = new ReplayClock();
      this.replayHighlightEnd = Infinity;
      this.replayFocus = 0;
      this.replayCamera = "Orbit";
      this.graphics.replayZoom = 1;
      this.savedCameraMode = this.graphics.cameraMode;
      this.running = true;
      this.input.clear();
      this.ui.replayControls(this.replay, this.entries, this.save.muted);
      return;
    }
    if (action === "end-replay") {
      this.replaying = false;
      this.running = false;
      this.graphics.cameraMode = this.savedCameraMode;
      this.models.forEach((m) => m.setFirstPerson(false));
      this.ui.render(
        "results",
        this.save,
        this.trackIndex,
        this.mode,
        this.lastResult,
      );
      return;
    }
  }
  seekReplay(time: number) {
    this.replayHighlightEnd = Infinity;
    this.replayClock.seek(time, this.replay.endTime);
    this.effects.clear();
    this.models.forEach((m) => m.crashRig.reset());
    this.replay.apply(this.replayClock.time, this.bikes);
    const crashAge = Math.max(
      0,
      ...this.bikes.map((b) => (b.crashed ? b.crashTime : 0)),
    );
    if (crashAge > 0) {
      // Reconstruct from the recorded pre-crash pose, never from future bones.
      // At most 61 small steps for the normal 2.5s recovery window, on seek only.
      const end = this.replayClock.time,
        start = Math.max(0, end - Math.min(crashAge + 0.1, 3));
      this.replay.apply(start, this.bikes);
      this.models.forEach((m, i) =>
        m.animate(this.bikes[i], 1, this.bikes[i].brakeInput, 1),
      );
      for (let t = start; t < end;) {
        const step = Math.min(0.05, end - t);
        t += step;
        this.replay.apply(t, this.bikes);
        this.models.forEach((m, i) =>
          m.animate(this.bikes[i], 1, this.bikes[i].brakeInput, step),
        );
      }
    }
    this.graphics.cameraHeadingReady = false;
  }
  changeBuild(key: keyof Build, value: any) {
    void this.audio.unlock().then(() => this.audio.cue("tool"));
    this.comparison = false;
    this.save.current = cleanBuild({ ...this.save.current, [key]: value });
    this.saveProfile();
    this.ui.updateSpecs(this.save.current);
    if (key === "bike" || key === "model") this.show("garage");
    clearTimeout(this.buildTimer);
    this.buildTimer = window.setTimeout(
      () => this.rebuildPreview(),
      key === "paint" ? 35 : 70,
    );
  }
  pause() {
    if (!this.running) return;
    if (this.replaying) {
      this.replayClock.paused = true;
      return;
    }
    this.audio.cue("pause");
    this.control = { ...NO_INPUT };
    this.running = false;
    this.input.clear();
    this.show("pause");
    const modal = this.ui.root.querySelector(".pause-modal");
    if (this.mode === "Practice" || this.mode === "Free Ride")
      modal?.insertAdjacentHTML(
        "beforeend",
        '<button class="text-button wide" data-action="finish-session">FINISH SESSION →</button>',
      );
  }
  resume() {
    if (!this.bikes.length) return;
    this.show("racing");
    this.running = true;
    this.accumulator = 0;
    this.input.clear();
    void this.audio.unlock().then(() => this.audio.cue("resume"));
  }
  leaveRace() {
    this.rainFX.group.visible = false;
    if (this.running) this.audio.cue("shutdown");
    this.running = false;
    this.replaying = false;
    this.input.clear();
    if (this.environment) {
      disposeGroup(this.environment);
      this.environment = null;
    }
    this.models.forEach((m) => (m.root.visible = false));
    this.effects.clear();
    this.effects.group.visible = this.save.particles;
    this.preview.root.visible = true;
    this.garage.visible = true;
    this.graphics.garage();
    this.graphics.terrain = undefined;
    if (this.comparison) {
      this.comparison = false;
      this.rebuildPreview();
    }
  }
  async startRace() {
    if (this.buildBusy) return;
    this.buildBusy = true;
    this.ui.root.inert = true;
    this.ui.root.setAttribute("aria-busy", "true");
    this.running = false;
    this.ui.toast("Preparing the grid…");
    try {
      await this.audio.unlock();
      try {
        if (
          matchMedia("(pointer:coarse)").matches &&
          document.fullscreenElement &&
          "lock" in screen.orientation
        )
          await (screen.orientation as any).lock("landscape");
      } catch {
        /* Orientation lock is optional on browsers without support. */
      }
      await new Promise<void>((r) => requestAnimationFrame(() => r()));
      this.models.forEach((m) => {
        this.graphics.scene.remove(m.root);
        m.dispose();
      });
      this.models = [];
      this.bikes = [];
      this.ais = [];
      this.entries = [];
      if (this.environment) {
        this.graphics.scene.remove(this.environment);
        disposeGroup(this.environment);
      }
      this.track = new Track(TRACKS[this.trackIndex]);
      this.weather = new SessionWeather(
        this.mode === "Time Trial" ? "Dry" : this.save.weather,
        this.mode !== "Time Trial" && this.save.daylightCycle,
      );
      this.routeEvents = new RouteEvents(
        this.track,
        this.save.routeEvents && this.mode !== "Time Trial",
      );
      this.environment = createTrackEnvironment(this.track, this.routeEvents);
      this.graphics.terrain = this.environment.userData.heightfield;
      this.environment.userData.setWet(this.save.wetRoad);
      this.graphics.scene.add(this.environment);
      this.environment.visible = true;
      this.garage.visible = false;
      this.preview.root.visible = false;
      const rivals =
        this.mode === "Quick Race" ||
        this.mode === "Championship" ||
        this.mode === "Career"
          ? 4
          : 0;
      const names = ["YOU", "M. Costa", "A. Tanaka", "L. Rossi", "S. Weber"];
      const colors = ["", "#e68666", "#e8e4d3", "#8caadb", "#cfd099"];
      for (let i = 0; i <= rivals; i++) {
        const build: Build =
          i === 0
            ? this.mode === "Career"
              ? careerBuild(this.save.current, this.save.career)
              : { ...this.save.current }
            : {
                ...DEFAULT_BUILD,
                paint: colors[i],
                accent: colors[i],
                number: 11 + i * 7,
                engine: i % 2,
                bike: i === 4 ? "Supersport" : "Superbike",
                livery: "Factory",
              };
        const bike = new Motorcycle(build),
          t = (1 - (10 + i * 5) / this.track.length) % 1,
          p = this.track.at(t),
          side = (i % 2 === 0 ? 1 : -1) * 2.4;
        bike.reset(
          p.position.x + p.normal.x * side,
          p.position.y,
          p.position.z + p.normal.z * side,
          Math.atan2(p.tangent.x, p.tangent.z),
        );
        this.bikes.push(bike);
        const model = new BikeModel(build);
        model.optimizeStaticHardware();
        this.models.push(model);
        this.graphics.scene.add(model.root);
        this.entries.push({
          name: names[i],
          player: i === 0,
          t,
          tracker: new LapTracker(
            t,
            this.mode === "Practice" || this.mode === "Free Ride"
              ? 999
              : this.mode === "Career"
                ? (CAREER_EVENTS.find((e) => e.id === this.activeCareerEvent)
                    ?.laps ?? 1)
                : 3,
          ),
        });
        if (i > 0)
          this.ais.push(
            new RacerAI(bike, 0.88 - i * 0.024, 0.8 - i * 0.05, names[i]),
          );
      }
      this.entries.forEach((entry, i) => {
        if (i > 0) entry.style = this.ais[i - 1].personality;
      });
      // Prime only the immediate spawn area, yielding between small batches.
      // The countdown continues filling the view; distant factories stay unrun.
      for (let frame = 0; frame < 8; frame++) {
        this.updateWorldStream();
        await new Promise<void>((r) => requestAnimationFrame(() => r()));
      }
      this.graphics.applySceneQuality(this.environment!);
      this.collision.setup(
        this.track,
        this.bikes,
        this.environment!.userData.heightfield,
        this.environment!,
        this.routeEvents,
      );
      for (const model of this.models) {
        model.groundHeight = (x, z) =>
          this.collision.ground?.height(x, z) ?? this.bikes[0].y;
        model.riderContact = (p, r) =>
          this.collision.sceneryContacts?.project(p, r) ?? false;
      }
      this.graphics.race(
        this.track.info.sky,
        this.track.info.id === "metro",
        this.track.info.id,
      );
      this.weatherBaseline = {
        sun: this.graphics.sun.intensity,
        fill: this.graphics.fill.intensity,
        environment: this.graphics.scene.environmentIntensity,
        exposure: this.graphics.renderer.toneMappingExposure,
        fog: (this.graphics.scene.fog as T.FogExp2).density,
      };
      this.weatherFogColor.copy((this.graphics.scene.fog as T.FogExp2).color);
      this.time = 0;
      this.countdown = 3;
      this.accumulator = 0;
      this.control = { ...NO_INPUT };
      this.input.clear();
      this.effects.clear();
      this.effects.group.visible = this.save.particles;
      this.replay = new Replay(this.bikes.length);
      this.replay.dynamicWeather = this.weather.mode !== "Static";
      this.replaying = false;
      this.hudTimer = 1;
      this.show("racing");
      this.running = true;
      this.audio.cue("ignition");
      this.audio.cue("countdown");
      this.graphics.cinemaTime = 0;
      this.ui.toast(
        matchMedia("(pointer:coarse)").matches
          ? "Hold throttle to launch · steer smoothly"
          : "W / ↑ throttle · A D / ← → lean · C camera",
      );
    } catch (error) {
      this.audio.cue("error");
      console.error(error);
      this.leaveRace();
      this.show("home");
      this.ui.toast(
        "Could not start the session. Please reload and try again.",
      );
    } finally {
      this.buildBusy = false;
      this.ui.root.inert = false;
      this.ui.root.removeAttribute("aria-busy");
    }
  }
  recover(index: number, manual = false) {
    if (index === 0) this.audio.cue("recover");
    const b = this.bikes[index],
      p = this.track.nearest(b.x, b.z);
    const fallenLean = b.lean;
    const speed = manual ? 0 : Math.min(b.speed, 7),
      completed = this.entries[index].tracker.completed;
    b.reset(
      p.position.x,
      p.position.y,
      p.position.z,
      Math.atan2(p.tangent.x, p.tangent.z),
      true,
    );
    b.speed = speed;
    b.recoveryTime = 0.65;
    b.recoveryLean = fallenLean;
    const entry = this.entries[index];
    entry.t = p.t;
    entry.tracker.lastT = p.t;
    entry.tracker.invalidate("Recovery used");
    entry.tracker.completed = completed;
    // Resume at the first checkpoint after recovery; the invalid lap cannot count.
    entry.tracker.next = (Math.floor(p.t * 16) + 1) % 16;
    const body = this.collision.bodies.get(b);
    body?.setTranslation({ x: b.x, y: b.y + 0.7, z: b.z }, true);
    body?.setLinvel({ x: 0, y: 0, z: 0 }, true);
  }
  fixedStep(dt: number) {
    if (this.countdown > 0) {
      const prev = Math.ceil(this.countdown);
      this.countdown -= dt;
      if (Math.ceil(this.countdown) !== prev)
        this.audio.cue(this.countdown > 0 ? "countdown" : "go");
      for (const b of this.bikes) b.snapshot();
      return;
    }
    this.countdown -= dt;
    this.time += dt;
    this.weather.step(
      dt,
      this.bikes.map((b, i) => ({
        t: this.entries[i].t,
        offset: this.track.nearest(b.x, b.z).distance,
      })),
      this.track.info.width,
    );
    const progress = this.entries.map((e) => e.tracker.progress(e.t));
    for (let i = 0; i < this.bikes.length; i++) {
      const b = this.bikes[i],
        road = this.track.nearest(b.x, b.z);
      const controls =
        i === 0
          ? this.control
          : this.ais[i - 1].drive(
              dt,
              this.track,
              this.bikes,
              progress[0],
              progress[i],
              this.routeEvents,
            );
      b.surfaceWetness = this.weather.wetness(
        road.t,
        road.distance,
        this.track.info.width,
      );
      b.step(
        dt,
        controls,
        road,
        this.track.info.width,
        i === 0 && this.save.manual,
      );
      if (i > 0) this.entries[i].tactic = this.ais[i - 1].tactic;
      if (i === 0) this.control.shift = 0;
      if (
        (b.crashed && b.crashTime > 2.5) ||
        (i > 0 && this.ais[i - 1].stuck > 5)
      ) {
        this.recover(i);
        if (i > 0) this.ais[i - 1].stuck = 0;
      }
    }
    this.collision.step(dt);
    this.routeEvents.contact(this.bikes, this.time);
    for (let i = 0; i < this.bikes.length; i++) {
      const b = this.bikes[i],
        entry = this.entries[i],
        road = this.track.nearest(b.x, b.z);
      b.y =
        this.collision.ground?.height(b.x, b.z) ?? this.track.groundAt(road);
      entry.t = road.t;
      const previousCheckpoint = entry.tracker.next;
      const previousBest = entry.tracker.best,
        completedLaps = entry.tracker.completed,
        rejectedLaps = entry.tracker.rejectedLaps;
      entry.tracker.update(
        road.t,
        road.distance,
        this.track.info.width,
        this.time,
      );
      if (
        i === 0 &&
        entry.tracker.next !== previousCheckpoint &&
        entry.tracker.validLap
      )
        this.audio.cue("checkpoint");
      if (i === 0 && entry.tracker.rejectedLaps > rejectedLaps) {
        this.ui.toast(
          `LAP REJECTED · ${entry.tracker.lastRejection}. New lap started.`,
        );
        this.replay.mark("Lap rejected", this.time);
      }
      if (i === 0 && entry.tracker.completed > completedLaps) {
        this.audio.cue("lap");
        this.replay.mark(`Lap ${entry.tracker.completed}`, this.time);
      }
      if (i === 0 && entry.tracker.best < previousBest) {
        const id = this.track.info.id;
        if (entry.tracker.best < (this.save.bests[id] ?? Infinity)) {
          this.save.bests[id] = entry.tracker.best;
          this.saveProfile();
          this.audio.cue("best");
          this.ui.toast("PERSONAL BEST · A new benchmark.");
        }
      }
    }
    if (this.save.particles)
      for (const b of this.bikes) {
        if (Math.hypot(b.x - this.bikes[0].x, b.z - this.bikes[0].z) < 65)
          this.effects.observe(b);
      }
    this.replay.record(
      dt,
      this.bikes,
      {
        rain: this.weather.rain,
        mean:
          this.weather.mode === "Static"
            ? Number(this.save.wetRoad)
            : this.weather.mean,
        daylight: this.weather.daylight,
      },
      this.weather.water,
    );
    if (this.entries[0].tracker.finished) this.finishRace();
  }
  finishRace() {
    this.audio.cue("finish");
    this.running = false;
    this.input.clear();
    const ranked = rankEntries(this.entries),
      position = ranked.findIndex((e) => e.player) + 1;
    const rows = ranked.map((e, i) => {
      const points = [25, 20, 16, 13, 11][i] || 0;
      if (this.championship)
        this.scores.set(e.name, (this.scores.get(e.name) || 0) + points);
      return {
        name: e.name,
        player: e.player,
        time: e.tracker.finished ? e.tracker.finishTime : Infinity,
        status: e.tracker.finished
          ? undefined
          : e.player
            ? "SESSION ENDED"
            : "ON TRACK",
        points: this.championship ? this.scores.get(e.name) : undefined,
      };
    });
    if (this.championship)
      rows.sort((a, b) => (b.points || 0) - (a.points || 0));
    let careerReward = "";
    if (this.mode === "Career" && this.activeCareerEvent) {
      const reward = completeCareer(this.save.career, this.activeCareerEvent, {
        finished: this.entries[0].tracker.finished,
        valid:
          Number.isFinite(this.entries[0].tracker.best) &&
          this.entries[0].tracker.rejectedLaps === 0,
        position,
      });
      this.save.career = reward.state;
      careerReward = reward.message;
      this.saveProfile();
    }
    this.lastResult = {
      position,
      careerReward,
      best: this.entries[0].tracker.best,
      time: this.time,
      rows,
      championship: this.championship,
      round: this.round,
      invalid: !Number.isFinite(this.entries[0].tracker.best),
      personalBest: this.save.bests[this.track.info.id],
      invalidReason: this.entries[0].tracker.invalidReason,
    };
    this.ui.render(
      "results",
      this.save,
      this.trackIndex,
      this.mode,
      this.lastResult,
    );
  }
  updateWorldStream() {
    if (!this.environment?.visible || !this.bikes.length) return;
    const stream = this.environment.userData.stream as WorldStream | undefined,
      b = this.bikes[this.replaying ? this.replayFocus : 0];
    stream?.update(b.x, b.z, b.heading, b.speed, this.graphics.low, (o) =>
      this.graphics.applySceneQuality(o),
    );
  }
  frame(now: number) {
    if (this.disposed) return;
    const rawDt = Math.max(0.001, (now - (this.lastTime || now)) / 1000);
    const dt = Math.min(0.08, rawDt);
    this.lastTime = now;
    try {
      const worldActive = !!this.environment?.visible;
      if (worldActive && this.running)
        this.environment?.userData.updateWater?.(dt);
      if (!this.running && this.ui.screen === "pause") this.input.sample(dt);
      if (this.running && this.replaying) {
        const replayDt = this.replayClock.paused
          ? 0
          : dt * this.replayClock.rate;
        this.replayClock.advance(dt, this.replay.endTime);
        this.replay.apply(this.replayClock.time, this.bikes);
        this.models.forEach((m, i) => {
          m.setFirstPerson(
            this.replayCamera === "Rider" && i === this.replayFocus,
          );
          m.animate(this.bikes[i], 1, this.bikes[i].brakeInput, replayDt);
          m.updateInstruments(this.bikes[i], this.save.speedUnit);
        });
        if (this.save.particles && replayDt > 0) {
          const b = this.bikes[this.replayFocus],
            road = this.track.nearest(b.x, b.z);
          for (const other of this.bikes)
            if (Math.hypot(other.x - b.x, other.z - b.z) < 65)
              this.effects.observe(other);
          this.effects.update(
            replayDt,
            b,
            Math.abs(road.distance) > this.track.info.width / 2,
            this.graphics.options.wetRoad,
          );
        }
        this.graphics.cameraMode = this.replayCamera === "Rider" ? 2 : 0;
        this.graphics.raceCamera(
          this.bikes[this.replayFocus],
          dt,
          this.replayCamera === "Orbit",
          this.models[this.replayFocus].viewPose,
        );
        if (this.replayClock.time >= this.replayHighlightEnd) {
          this.replayClock.paused = true;
          this.replayHighlightEnd = Infinity;
        }
        this.ui.replayHUD(
          this.replayClock,
          this.replay,
          this.bikes[this.replayFocus],
          this.save.speedUnit,
        );
      } else if (this.running) {
        const pendingShift = this.control.shift;
        this.control = this.input.sample(dt);
        this.control.shift ||= pendingShift;
        this.control.assisted = ["Arcade", "Assisted"].includes(
          this.save.handling,
        );
        this.control.assistLevel = this.save.handling;
        this.accumulator += dt;
        let steps = 0;
        while (this.accumulator >= 1 / 120 && steps++ < 10 && this.running) {
          this.fixedStep(1 / 120);
          this.accumulator -= 1 / 120;
        }
        const alpha = clamp(this.accumulator / (1 / 120), 0, 1);
        this.models.forEach((m, i) => {
          m.animate(this.bikes[i], alpha, i === 0 ? this.control.brake : 0, dt);
          m.setFirstPerson(i === 0 && this.graphics.cameraMode === 2);
          m.updateInstruments(this.bikes[i], this.save.speedUnit);
        });
        this.graphics.raceCamera(
          this.bikes[0],
          dt,
          false,
          this.models[0].viewPose,
        );
        const road = this.track.nearest(this.bikes[0].x, this.bikes[0].z);
        if (this.save.particles)
          this.effects.update(
            dt,
            this.bikes[0],
            Math.abs(road.distance) > this.track.info.width / 2,
            this.graphics.options.wetRoad,
          );
        this.hudTimer += dt;
        if (this.hudTimer > 0.06 && this.running) {
          this.hudTimer = 0;
          const ranked = rankEntries(this.entries),
            e = this.entries[0];
          this.ui.hud(
            {
              bike: this.bikes[0],
              time: this.time,
              lapTime: e.tracker.started ? this.time - e.tracker.lapStart : 0,
              lap: e.tracker.currentLap,
              laps: e.tracker.laps,
              position: ranked.findIndex((e) => e.player) + 1,
              entries: ranked,
              countdown: this.countdown,
              track: this.track,
              fps: this.graphics.fps,
              manual: this.save.manual,
              speedUnit: this.save.speedUnit,
              mode: this.mode,
              routeWarning: this.routeEvents.warning(e.t),
              personalBest: this.save.bests[this.track.info.id],
            },
            this.control.brake > 0.05 ? 0 : this.control.throttle,
            this.control.brake,
          );
        }
      } else if (worldActive && this.bikes.length) {
        this.graphics.raceCamera(
          this.bikes[0],
          dt,
          this.ui.screen === "results",
          this.models[0].viewPose,
        );
      }
      if (!worldActive) {
        this.graphics.garageCamera(dt, this.ui.screen !== "garage");
        if (this.ui.screen === "garage")
          this.preview.rider.pose(
            Math.sin(now * 0.0003) * 0.025,
            0,
            0,
            0,
            0,
            0,
            dt,
          );
      }
      const conditions = this.replaying
        ? this.replay.playbackConditions
        : this.weather;
      if (this.environment?.visible) {
        const wet = this.replaying
          ? conditions.mean > 0.06
          : this.weather.mode === "Static"
            ? this.save.wetRoad
            : this.weather.mean > 0.06;
        this.environment.userData.setWater?.(
          (
            this.replaying
              ? this.replay.dynamicWeather
              : this.weather.mode !== "Static"
          )
            ? this.replaying
              ? this.replay.playbackWater
              : this.weather.water
            : null,
        );
        this.environment.userData.setWet?.(wet);
        this.graphics.options.wetRoad = wet;
        const light = conditions.daylight;
        this.graphics.sun.intensity = this.weatherBaseline.sun * light;
        this.graphics.fill.intensity =
          this.weatherBaseline.fill * (0.4 + 0.6 * light);
        (
          this.graphics.sky.material as T.ShaderMaterial
        ).uniforms.illumination.value = light;
        (this.graphics.scene.fog as T.FogExp2).color
          .copy(this.weatherFogColor)
          .multiplyScalar(0.35 + 0.65 * light);
        this.graphics.headlamp.visible =
          (this.graphics.night || light < 0.6) &&
          this.graphics.racing &&
          this.bikes[this.replaying ? this.replayFocus : 0].build.lights;
        this.graphics.scene.environmentIntensity =
          this.weatherBaseline.environment * (0.45 + 0.55 * light);
        this.graphics.renderer.toneMappingExposure =
          this.weatherBaseline.exposure * (0.65 + 0.35 * light);
        (this.graphics.scene.fog as T.FogExp2).density =
          this.weatherBaseline.fog * (1 + conditions.rain * 1.7);
        this.rainFX.update(
          this.replaying ? this.replayClock.time : this.time,
          conditions.rain,
          this.graphics.camera,
        );
        this.rainFX.group.visible &&= this.save.particles;
      } else this.rainFX.group.visible = false;
      this.audioDirection
        .set(0, 0, -1)
        .applyQuaternion(this.graphics.camera.quaternion);
      const audioBike = this.bikes[this.replaying ? this.replayFocus : 0];
      this.audio.update(
        audioBike || null,
        this.replaying
          ? (this.bikes[this.replayFocus]?.throttleInput ?? 0)
          : this.control.brake > 0.05
            ? 0
            : this.control.throttle,
        this.running && (!this.replaying || !this.replayClock.paused),
        {
          offroad: audioBike
            ? Math.abs(this.track.nearest(audioBike.x, audioBike.z).distance) >
              this.track.info.width / 2
            : false,
          wet: this.graphics.options.wetRoad,
          brake: this.replaying
            ? this.bikes[this.replayFocus].brakeInput
            : this.control.brake,
          opponents: this.bikes,
          manual: this.save.manual,
          camera: {
            x: this.graphics.camera.position.x,
            z: this.graphics.camera.position.z,
            heading: Math.atan2(this.audioDirection.x, this.audioDirection.z),
          },
        },
      );
      this.updateWorldStream();
      if (audioBike && this.environment?.visible)
        this.environment.userData.updateLighting?.(
          audioBike.x,
          audioBike.z,
          this.graphics.low ? 2 : 8,
        );
      this.environment?.userData.updateEvents?.(
        this.replaying ? this.replayClock.time : this.time,
      );
      const assetLabel =
        this.ui.root.querySelector<HTMLElement>(".asset-status");
      if (assetLabel && assetLabel.textContent !== assetStatus.label) {
        assetLabel.textContent = assetStatus.label;
        assetLabel.classList.toggle("loading-detail", assetStatus.pending > 0);
      }
      this.graphics.draw(
        rawDt,
        worldActive
          ? this.running || this.ui.screen === "results"
          : this.ui.screen === "garage",
      );
    } catch (error) {
      console.error("Frame failed", error);
      this.running = false;
      this.ui.toast("Simulation interrupted. Return to the garage or reload.");
    }
    requestAnimationFrame((t) => this.frame(t));
  }
  bindOrbit() {
    const canvas = this.graphics.renderer.domElement;
    canvas.addEventListener("pointerdown", (e) => {
      if (this.environment?.visible) return;
      canvas.setPointerCapture(e.pointerId);
      this.garagePointer.set(e.pointerId, { x: e.clientX, y: e.clientY });
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!this.garagePointer.has(e.pointerId)) return;
      const old = this.garagePointer.get(e.pointerId)!;
      const dx = e.clientX - old.x,
        dy = e.clientY - old.y;
      this.garagePointer.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.garagePointer.size === 2) {
        const [a, b] = [...this.garagePointer.values()],
          d = Math.hypot(a.x - b.x, a.y - b.y);
        if (this.pinchDistance)
          this.graphics.garageZoom = clamp(
            this.graphics.garageZoom + (this.pinchDistance - d) * 0.015,
            2.7,
            8,
          );
        this.pinchDistance = d;
      } else {
        this.graphics.garageYaw -= dx * 0.008;
        this.graphics.garagePitch = clamp(
          this.graphics.garagePitch + dy * 0.003,
          0.03,
          0.7,
        );
      }
    });
    const release = (e: PointerEvent) => {
      this.garagePointer.delete(e.pointerId);
      this.pinchDistance = 0;
    };
    canvas.addEventListener("pointerup", release);
    canvas.addEventListener("pointercancel", release);
    canvas.addEventListener(
      "wheel",
      (e) => {
        if (this.environment?.visible) return;
        e.preventDefault();
        this.graphics.garageZoom = clamp(
          this.graphics.garageZoom + e.deltaY * 0.004,
          2.7,
          8,
        );
      },
      { passive: false },
    );
  }
}
async function boot() {
  try {
    const status = document.getElementById("loading-status");
    if (status) status.textContent = "Preparing graphics…";
    const game = new Game();
    await game.init();
    document.documentElement.dataset.raceBoot = "ready";
    window.dispatchEvent(new Event("race:boot-complete"));
    if (import.meta.env.DEV) (window as any).__RACE__ = game;
  } catch (error) {
    console.error(error);
    document.documentElement.dataset.raceBoot = "failed";
    window.dispatchEvent(new Event("race:boot-complete"));
    const loading = document.getElementById("loading");
    if (loading)
      loading.innerHTML =
        '<section class="fatal"><h2>Let’s get you on track.</h2><p>VΛLΞZ∅R GT could not initialize. Check your connection and use a current browser with WebGL 2, WebAssembly, and hardware acceleration enabled.</p><button class="primary" onclick="location.reload()">TRY AGAIN ↗</button></section>';
  }
}
void boot();
