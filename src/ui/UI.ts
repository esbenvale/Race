import { CAREER_EVENTS, licensedBikes } from "../core/Career";
import { KEY_OPTIONS } from "../core/Bindings";
import {
  BRAND_MARKUP,
  GAME_NAME,
  GAME_NAME_ACCESSIBLE,
  PRESENTED_BY,
} from "../core/Brand";
import { ButtonFeedback } from "./ButtonFeedback";
import { CONTRIBUTORS } from "./Credits";
import type { Replay, ReplayClock } from "../systems/Replay";
import { sectorName } from "../world/RouteIdentity";
import { SPEED_UNITS, speedText, type SpeedUnit } from "../core/units";
import {
  type Build,
  type Mode,
  type SavedData,
  DEFAULT_BUILD,
  getSpec,
  machineName,
  SETUP_FIELDS,
  HANDLING_LEVELS,
} from "../core/config";
import { TRACKS, type Track } from "../world/Track";
import { formatTime, clamp } from "../core/math";
import { MODE_DESCRIPTIONS, type RaceEntry } from "../systems/Race";
import type { Motorcycle } from "../physics/Motorcycle";
export type Screen =
  | "career"
  | "home"
  | "select"
  | "garage"
  | "replay"
  | "racing"
  | "pause"
  | "results"
  | "settings"
  | "help"
  | "credits";
export const icon = (name: string, size = 20) => {
  const paths: Record<string, string> = {
    arrow: "M4 12h16m-6-6 6 6-6 6",
    up: "m6 18 12-12M6 6h12v12",
    chevron: "m9 5 7 7-7 7",
    back: "M20 12H4m6-6-6 6 6 6",
    gear: "m9 3 1-1h4l1 3 3 1 3 3-1 3 1 3-3 3-3 1-1 3h-4l-1-3-3-1-3-3 1-3-1-3 3-3 3-1Z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
    sound: "m4 9 4 0 5-4v14l-5-4H4z M16 8q6 4 0 8 M19 5q9 7 0 14",
    mute: "m4 9 4 0 5-4v14l-5-4H4z M17 9l5 6m0-6-5 6",
    pause: "M8 5v14M16 5v14",
    camera: "M3 7h5l2-3h4l2 3h5v13H3z M16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0",
    reset: "M4 11a8 8 0 1 1 2 7 M4 4v7h7",
    flag: "M5 21V3m0 0h14l-2 4 2 4H5",
    check: "m5 12 4 4L19 6",
    close: "m6 6 12 12M6 18 18 6",
    helmet: "M4 15v-3a8 8 0 0 1 16 0v6H9l-5-3Z M12 8h8v6h-8z",
    bike: "M9 16a4 4 0 1 1-8 0 4 4 0 0 1 8 0m14 0a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M5 16l5-9h5l4 9M8 4h4m2 0h3l2 4M8 12h8",
    fullscreen: "M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6",
    trophy:
      "M8 3h8v7a4 4 0 0 1-8 0z M8 5H4v3q0 4 4 4m8-7h4v3q0 4-4 4M12 14v6M7 21h10",
  };
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name] || paths.arrow}"/></svg>`;
};
const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
export function trackSVG(index: number, cls = "") {
  const p = TRACKS[index].points;
  const xs = p.map((v) => v[0]),
    zs = p.map((v) => v[1]),
    minX = Math.min(...xs),
    minZ = Math.min(...zs),
    w = Math.max(...xs) - minX,
    h = Math.max(...zs) - minZ;
  const pts = p
    .map(
      ([x, z]) =>
        `${22 + ((x - minX) / Math.max(w, h)) * 156},${178 - ((z - minZ) / Math.max(w, h)) * 156}`,
    )
    .join(" ");
  return `<svg class="track-map ${cls}" viewBox="0 0 200 200" aria-hidden="true"><defs><pattern id="grid${index}${cls}" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0v20" stroke="currentColor" stroke-width=".3" fill="none" opacity=".15"/></pattern></defs><rect width="200" height="200" fill="url(#grid${index}${cls})"/><polygon points="${pts}" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linejoin="round"/><circle cx="${22 + ((p[0][0] - minX) / Math.max(w, h)) * 156}" cy="${178 - ((p[0][1] - minZ) / Math.max(w, h)) * 156}" r="5" fill="var(--lime)" stroke="var(--bg)" stroke-width="2"/></svg>`;
}
interface HUDData {
  bike: Motorcycle;
  time: number;
  lapTime: number;
  lap: number;
  laps: number;
  position: number;
  entries: RaceEntry[];
  countdown: number;
  track: Track;
  fps: number;
  manual: boolean;
  speedUnit?: SpeedUnit;
  mode: Mode;
  routeWarning?: string;
  personalBest?: number;
}
export class UI {
  root = document.querySelector<HTMLDivElement>("#ui")!;
  screen: Screen = "home";
  category = "Machine";
  onAction: (action: string, value?: any) => void = () => {};
  onBuild: (key: keyof Build, value: any) => void = () => {};
  cachedHUD: Record<string, string> = {};
  mapCtx: CanvasRenderingContext2D | null = null;
  toastTimer = 0;
  private replayScrubbing = false;
  constructor() {
    new ButtonFeedback(this.root);
    this.root.addEventListener("pointerdown", (e) => {
      if ((e.target as HTMLElement).dataset.replay === "time")
        this.replayScrubbing = true;
    });
    window.addEventListener("pointerup", () => (this.replayScrubbing = false));
    window.addEventListener(
      "pointercancel",
      () => (this.replayScrubbing = false),
    );
    window.addEventListener("blur", () => (this.replayScrubbing = false));
    this.root.addEventListener("click", (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>(
        "[data-action]",
      );
      if (el) {
        this.onAction(el.dataset.action!, el.dataset.value);
      }
    });
    this.root.addEventListener("change", (e) => {
      const el = e.target as HTMLInputElement;
      if (el.dataset.binding)
        this.onAction("binding", { key: el.dataset.binding, value: el.value });
      if (el.dataset.pad)
        this.onAction("pad-binding", {
          key: el.dataset.pad,
          value: Number(el.value),
        });
      if (el.dataset.replay && el.type !== "range")
        this.onAction("replay-param", {
          key: el.dataset.replay,
          value: el.value,
        });
      if (el.dataset.build) {
        this.onBuild(
          el.dataset.build as keyof Build,
          el.type === "checkbox"
            ? el.checked
            : el.type === "range" || el.type === "number"
              ? Number(el.value)
              : el.value,
        );
      }
      if (el.dataset.setting)
        this.onAction("setting", {
          key: el.dataset.setting,
          value:
            el.type === "checkbox"
              ? el.checked
              : el.type === "range"
                ? Number(el.value)
                : el.value,
        });
    });
    this.root.addEventListener("input", (e) => {
      const el = e.target as HTMLInputElement;
      if (el.dataset.replay && el.type === "range")
        this.onAction("replay-param", {
          key: el.dataset.replay,
          value: el.value,
        });
      if (el.type === "color" && el.dataset.build)
        this.onBuild(el.dataset.build as keyof Build, el.value);
      if (el.type === "range") {
        const output = el.parentElement?.querySelector("output");
        if (output) output.textContent = el.value;
      }
    });
  }
  muteButton(muted: boolean) {
    return `<button class="icon-button" data-action="mute" aria-label="${muted ? "Unmute all sounds" : "Mute all sounds"}" aria-pressed="${muted}" title="${muted ? "Unmute" : "Mute"} (M)">${icon(muted ? "mute" : "sound")}</button>`;
  }
  syncMute(muted: boolean) {
    this.muted = muted;
    this.root
      .querySelectorAll<HTMLElement>('[data-action="mute"]')
      .forEach((el) => {
        el.setAttribute(
          "aria-label",
          muted ? "Unmute all sounds" : "Mute all sounds",
        );
        el.setAttribute("aria-pressed", String(muted));
        el.title = `${muted ? "Unmute" : "Mute"} (M)`;
        el.innerHTML = icon(muted ? "mute" : "sound");
      });
    const checkbox = this.root.querySelector<HTMLInputElement>(
      '[data-setting="muted"]',
    );
    if (checkbox) checkbox.checked = muted;
  }
  private muted = false;
  header(active = "Ride") {
    return `<header class="topbar"><button class="brand" data-action="home" aria-label="${GAME_NAME_ACCESSIBLE} home">${BRAND_MARKUP}</button><nav aria-label="Main navigation"><button class="${active === "Career" ? "active" : ""}" data-action="career">CAREER</button><button class="${active === "Ride" ? "active" : ""}" data-action="home">THE RIDE</button><button class="${active === "Garage" ? "active" : ""}" data-action="garage">MY GARAGE</button><button data-action="help">RIDER’S GUIDE ${icon("up", 12)}</button><button class="${active === "Credits" ? "active" : ""}" data-action="credits" ${active === "Credits" ? 'aria-current="page"' : ""}>CREDITS</button></nav><div class="header-right">${this.muteButton(this.muted)}<span class="offline"><i></i> LOCAL / OFFLINE</span><button class="icon-button" data-action="settings" aria-label="Settings">${icon("gear")}</button><span class="app-version" data-testid="app-version" title="Built ${__BUILD_DATE__}">v${__APP_VERSION__}<small>${__BUILD_REVISION__}</small></span></div><span class="asset-status" aria-live="polite" role="status"></span></header>`;
  }
  render(
    screen: Screen,
    save: SavedData,
    trackIndex: number,
    mode: Mode,
    extra?: any,
  ) {
    this.screen = screen;
    if (this.root.dataset)
      this.root.dataset.spring = save.springButtons ? "on" : "off";
    this.muted = save.muted;
    this.cachedHUD = {};
    this.mapCtx = null;
    this.root.className = screen;
    const track = TRACKS[trackIndex],
      b = save.current,
      s = getSpec(b);
    if (screen === "home")
      this.root.innerHTML = `${this.header()}<div class="menu-backdrop" aria-hidden="true"></div><main class="hero"><p class="presented-by">${PRESENTED_BY}</p><div class="home-wordmark" aria-label="${GAME_NAME_ACCESSIBLE}">${GAME_NAME}</div><div class="eyebrow"><span class="tiny-line"></span> TWO WHEELS. NO LIMITS.</div><h1>YOUR LINE.<br><em>YOUR LEGACY.</em></h1><p class="hero-copy">Read the road. Choose your gap. Own the replay.<br>${TRACKS.length} road circuits. One rider. No paywalls.</p><div class="hero-actions"><button class="primary" data-action="select">LET’S RIDE ${icon("up")}</button><button class="text-button" data-action="garage">Explore garage ${icon("arrow", 17)}</button></div><div class="featured-track"><div class="featured-map">${trackSVG(trackIndex, "small")}</div><div><span class="eyebrow">YOUR NEXT CHALLENGE</span><h3>${track.name}</h3><p>${track.location} <span>•</span> ${track.type}</p></div><button class="icon-button" data-action="select" aria-label="Choose circuit">${icon("chevron")}</button></div></main><div class="hero-machine"><div class="machine-index">${b.model === "Endurance" ? "E" : "R"} <span>/ 05</span></div><span class="eyebrow">READY TO RIDE</span><h2>${machineName(b)}</h2><p>${b.bike.toUpperCase()} <span> / </span> ${b.model.toUpperCase()} SPEC</p><span class="paint-dot" style="background:${b.paint}"></span><span class="machine-tag">${b.finish.toUpperCase()} ${b.livery.toUpperCase()}</span></div><div class="drag-hint">${icon("reset", 14)} DRAG TO EXPLORE <span>•</span> SCROLL TO ZOOM</div><footer class="home-bottom"><div class="bottom-statement"><span class="micro">BUILT FOR THE FEELING.</span><span>A pure motorcycle experience.</span></div><div class="stat"><strong>${Math.round(s.power / 0.7457)}<small> HP</small></strong><span>MAX. POWER</span></div><div class="stat"><strong>${Math.round(s.torque)}<small> NM</small></strong><span>PEAK TORQUE</span></div><div class="stat"><strong>${s.mass - 76}<small> KG</small></strong><span>WET WEIGHT</span></div><div class="bottom-note"><i></i> ${TRACKS.length} CIRCUITS.<br>ENDLESS POSSIBILITIES.</div></footer>`;
    if (screen === "career")
      this.root.innerHTML = `${this.header("Career")}<main class="page career-page"><div class="page-title"><div><span class="eyebrow">YOUR PRIVATE SINGLE-PLAYER CAREER</span><h1>Build your legacy<span>.</span></h1></div></div><div class="career-wallet"><b>${save.career.credits.toLocaleString()} CR</b><b>${save.career.stars} / 18 ★</b><span>LICENSES · ${licensedBikes(save.career).join(" / ")}</span></div><p class="field-note">Start on a Naked. Earn 3 stars for a Supersport license and 8 for Superbike. Career uses only purchased engine/ECU/exhaust/brake stages; Quick Race and the garage remain unrestricted. Event credits pay once; improve a finish to a podium to gain the third star. All progress stays on this device.</p><div class="career-upgrades">${Object.entries(
        save.career.upgrades,
      )
        .map(
          ([key, level]) =>
            `<button class="secondary" data-action="career-upgrade" data-value="${key}" ${level >= 3 || save.career.credits < (level + 1) * 1000 ? "disabled" : ""}>${key.toUpperCase()} · ${level}/3 <small>${level === 3 ? "MAX" : `${(level + 1) * 1000} CR`}</small></button>`,
        )
        .join(
          "",
        )}</div><div class="career-grid">${CAREER_EVENTS.map((e, i) => `<button class="track-card" data-action="career-event" data-value="${e.id}" ${save.career.stars < e.stars ? "disabled" : ""}><span class="eyebrow">CHAPTER ${i + 1} · ${save.career.completed.includes(e.id) ? "COMPLETED" : save.career.stars < e.stars ? `LOCKED · ${e.stars} ★` : "READY"}</span><h3>${e.name}</h3><p>${e.description}</p><b>${e.laps} LAP${e.laps > 1 ? "S" : ""} · ${e.reward} CR</b></button>`).join("")}</div></main>`;
    if (screen === "select")
      this.root.innerHTML = `${this.header()}<main class="selection page"><div class="page-title"><div><span class="eyebrow">THE WORLD IS YOUR GRID</span><h1>Find your line<span>.</span></h1></div><button class="text-button" data-action="home">${icon("back", 18)} Back</button></div><div class="mode-tabs" role="tablist">${(["Quick Race", "Championship", "Time Trial", "Practice", "Free Ride"] as Mode[]).map((m) => `<button role="tab" aria-selected="${mode === m}" class="${mode === m ? "selected" : ""}" data-action="mode" data-value="${m}">${m}</button>`).join("")}</div><div class="track-grid">${TRACKS.map((t, i) => `<button class="track-card ${trackIndex === i ? "selected" : ""}" data-action="track" data-value="${i}"><div class="track-card-top"><span>${String(i + 1).padStart(2, "0")}</span><span>${trackIndex === i ? icon("check", 16) : icon("up", 16)}</span></div>${trackSVG(i, "cardmap")}<span class="micro">${t.location}</span><h3>${t.name}</h3><p>${t.type}</p><div class="track-card-bottom"><span>${t.lengthLabel} KM · ${t.turns} TURNS</span><span>${t.difficulty}</span></div></button>`).join("")}</div><div class="race-brief"><div><span class="eyebrow">${mode.toUpperCase()}</span><h3>${track.description}</h3><p>${MODE_DESCRIPTIONS[mode]} <span class="best-label">PERSONAL BEST <b>${formatTime(save.bests[track.id] ?? Infinity)}</b></span></p><p class="session-rules">16 ordered checkpoints · stay inside track limits · recovery invalidates the lap.</p><label class="event-option"><input type="checkbox" data-setting="routeEvents" aria-label="Roadcraft work zones" ${save.routeEvents && mode !== "Time Trial" ? "checked" : ""} ${mode === "Time Trial" ? "disabled" : ""}> ROADCRAFT WORK ZONES <small>${mode === "Time Trial" ? "Always off in Time Trial" : "Signposted closures & breakaway cones · applies next session"}</small></label></div><button class="primary" data-action="start">${mode === "Championship" ? "START CHAMPIONSHIP" : "TO THE GRID"} ${icon("arrow")}</button></div></main><div class="page-footer"><span>${icon("helmet", 15)} YOUR MACHINE <b>${b.bike.toUpperCase()} / #${b.number}</b></span><button data-action="garage">TUNE IN GARAGE ${icon("up", 14)}</button></div>`;
    if (screen === "garage") {
      this.root.innerHTML = `${this.header("Garage")}<div class="garage-title"><span class="eyebrow">MAKE IT YOURS</span><h1>The workshop<span>.</span></h1></div><aside class="garage-panel"><div class="garage-tabs">${["Machine", "Performance", "Rider", "Builds"].map((c) => `<button class="${this.category === c ? "selected" : ""}" data-action="category" data-value="${c}">${c}</button>`).join("")}</div><div class="garage-controls">${this.garageControls(b, save)}</div><div class="garage-save"><button class="secondary" data-action="compare">${icon("reset", 15)} COMPARE STOCK</button><button class="primary compact" data-action="save-build">SAVE BUILD ${icon("check", 16)}</button></div></aside><div class="garage-preview-label"><span class="eyebrow">LIVE 3D CONFIGURATOR</span><h2 id="preview-name">${esc(b.name)} <span>/ #${b.number}</span></h2><p>Drag to rotate · Scroll / pinch to zoom</p></div><div class="garage-specs"><div><span>POWER</span><strong id="spec-power">${Math.round(s.power / 0.7457)} <small>HP</small></strong></div><div><span>TORQUE</span><strong id="spec-torque">${Math.round(s.torque)} <small>NM</small></strong></div><div><span>GRIP</span><strong id="spec-grip">${s.grip.toFixed(2)} <small>G</small></strong></div><div><span>STOPPING</span><strong id="spec-brake">${((100 / 3.6) ** 2 / (2 * s.brake)).toFixed(1)} <small>M</small></strong></div><button class="primary compact" data-action="select">TEST YOUR BUILD ${icon("arrow", 16)}</button></div>`;
      this.updateSpecs(b);
    }
    if (screen === "settings")
      this.root.innerHTML = `${this.header()}<div class="modal-shade"><section class="modal"><span class="eyebrow">YOUR EXPERIENCE</span><h2>Ride your way<span>.</span></h2><p>Settings are saved on this device.</p><h3 class="control-section">HANDLING</h3><label class="control-row"><span>Riding assists</span><select data-setting="handling">${HANDLING_LEVELS.map((h) => `<option ${save.handling === h ? "selected" : ""}>${h}</option>`).join("")}</select></label><p class="field-note">Arcade limits bank and maximizes electronics; Assisted reserves cornering grip. Sport adds partial intervention. Simulation uses your garage TC/ABS (factory off). None steers for you or exceeds tire grip. The chassis solver is still simplified, not a full multi-body simulator.</p><label class="control-row"><span>Steering sensitivity</span><input data-setting="sensitivity" aria-label="Steering sensitivity" type="range" min="0.5" max="1.5" step="0.05" value="${save.sensitivity}"></label><h3 class="control-section">RACE CONDITIONS</h3><label class="control-row"><span>Weather</span><select data-setting="weather" aria-label="Weather">${["Static", "Dry", "Rain", "Changeable"].map((w) => `<option ${save.weather === w ? "selected" : ""}>${w}</option>`).join("")}</select></label><label class="control-row"><span>Daylight cycle</span><input type="checkbox" data-setting="daylightCycle" ${save.daylightCycle ? "checked" : ""}></label><p class="field-note">Applies next session. Static retains the manual wet visual. Rain/Changeable alters tire grip, wet lines, spray and visibility. Time Trial is always dry and fixed. A motorcycle slick has less wet grip than a road tire.</p><h3 class="control-section">APP CONTROLS</h3><label class="control-row"><span>Spring button feedback</span><input type="checkbox" data-setting="springButtons" ${save.springButtons ? "checked" : ""}></label><p class="field-note">Press depth and release spring; respects your device’s reduced-motion preference. Touch pedals stay independent.</p><details class="binding-settings"><summary>Remap keyboard &amp; controller</summary><p class="field-note">Choose unique bindings. Arrow keys, Space (brake), Escape (pause) and M (mute) remain fixed safety shortcuts. Controller values are standard button indexes; steer uses an axis.</p>${Object.entries(
        save.keys,
      )
        .map(
          ([key, value]) =>
            `<label class="control-row"><span>${key}</span><select data-binding="${key}" aria-label="Keyboard ${key}">${KEY_OPTIONS.map((code) => `<option ${value === code ? "selected" : ""}>${code}</option>`).join("")}</select></label>`,
        )
        .join("")}${Object.entries(save.pad)
        .map(
          ([key, value]) =>
            `<label class="control-row"><span>Controller ${key}</span><select data-pad="${key}" aria-label="Controller ${key}">${Array.from({ length: key === "steerAxis" ? 4 : 16 }, (_, i) => `<option value="${i}" ${value === i ? "selected" : ""}>${i}</option>`).join("")}</select></label>`,
        )
        .join(
          "",
        )}<button class="secondary wide" data-action="reset-bindings">RESET CONTROLS</button></details><h3 class="control-section">RENDERING</h3><label class="control-row"><span>Lens glare &amp; subtle dirt</span><input type="checkbox" data-setting="lensEffects" ${save.lensEffects ? "checked" : ""}></label><label class="control-row"><span>Bloom</span><input type="checkbox" data-setting="bloom" ${save.bloom ? "checked" : ""}></label><label class="control-row"><span>Ambient occlusion · High only</span><input type="checkbox" data-setting="ambientOcclusion" ${save.ambientOcclusion ? "checked" : ""}></label><label class="control-row"><span>Graphics quality</span><select data-setting="quality">${["Auto", "High", "Low", "Performance"].map((q) => `<option ${save.quality === q ? "selected" : ""}>${q}</option>`).join("")}</select></label><p class="field-note">Auto reduces render resolution/effects when frame times are slow. Performance starts with an aggressive pixel budget for weaker devices. UI stays sharp; bike/track geometry and handling do not change.</p><label class="control-row"><span>Dynamic shadows</span><input data-setting="shadows" type="checkbox" ${save.shadows ? "checked" : ""}></label><label class="control-row"><span>Volumetric fog &amp; light</span><input data-setting="volumetrics" type="checkbox" ${save.volumetrics ? "checked" : ""}></label><label class="control-row"><span>Motion blur</span><input data-setting="motionBlur" aria-label="Motion blur amount" type="range" min="0" max="1" step="0.05" value="${save.motionBlur}"></label><label class="control-row"><span>Particles &amp; skid marks</span><input data-setting="particles" type="checkbox" ${save.particles ? "checked" : ""}></label><p class="field-note">Low bypasses postprocessing and dynamic shadows. Terrain detail adapts to viewing distance. All accessibility and handling settings persist on this device.</p><h3 class="control-section">RIDER VIEW &amp; SURFACES</h3><label class="control-row"><span>Speed units</span><select data-setting="speedUnit" aria-label="Speed units">${SPEED_UNITS.map((u) => `<option ${save.speedUnit === u ? "selected" : ""}>${u}</option>`).join("")}</select></label><label class="control-row"><span>Speed sensation</span><input data-setting="speedSense" aria-label="Speed sensation" type="range" min="0" max="1" step=".05" value="${save.speedSense}"></label><label class="control-row"><span>Wet road surface</span><input data-setting="wetRoad" aria-label="Wet road surface" type="checkbox" ${save.wetRoad ? "checked" : ""}></label><label class="control-row"><span>Wet reflections (SSR)</span><input data-setting="reflections" aria-label="Wet reflections" type="checkbox" ${save.reflections ? "checked" : ""}></label><label class="control-row"><span>Color grading</span><select data-setting="colorGrade" aria-label="Color grading">${["Natural", "Cinema", "Neutral"].map((g) => `<option ${save.colorGrade === g ? "selected" : ""}>${g}</option>`).join("")}</select></label><p class="field-note">Rider-eye view keeps hands, tank and live instruments visible. Speed sensation adds progressive field of view and gentle load movement; set to zero for a stable view. Static wet surface is visual only; Rain/Changeable sessions also reduce tire grip. SSR reflects visible objects only; off-screen objects use sky lighting. <a href="${import.meta.env.BASE_URL}assets/CREDITS.md" target="_blank" rel="noopener">Visual asset credits</a>.</p><h3 class="control-section">AUDIO &amp; TRANSMISSION</h3><label class="control-row"><span>Mute all sounds</span><input aria-label="Mute all sounds" data-setting="muted" type="checkbox" ${save.muted ? "checked" : ""}></label><p class="field-note">M toggles every sound, including menus. Volume is preserved when muted. Engines, road/water, tires, suspension, impacts, rivals, race events and menu/workshop cues are synthesized locally.</p><label class="control-row"><span>Master volume</span><input aria-label="Master volume" data-setting="volume" type="range" min="0" max="1" step=".05" value="${save.volume}"></label><label class="control-row"><span>Manual transmission</span><input data-setting="manual" type="checkbox" ${save.manual ? "checked" : ""}></label><button class="secondary wide" data-action="fullscreen">${icon("fullscreen", 17)} ENTER FULLSCREEN</button><button class="primary wide" data-action="close-overlay">ALL SET ${icon("check", 18)}</button></section></div>`;
    if (screen === "credits")
      this.root.innerHTML = `${this.header("Credits")}<main class="page credits-page" aria-labelledby="credits-title"><div class="page-title"><div><span class="eyebrow">ACKNOWLEDGEMENTS</span><h1 id="credits-title">Credits<span>.</span></h1></div><button class="text-button" data-action="close-overlay">${icon("back", 18)} Back</button></div><section class="credits-panel" aria-labelledby="contributors-title"><h2 id="contributors-title">Special Thanks</h2><p>With appreciation to the contributors who support the development and refinement of VΛLΞZ∅R GT.</p><dl class="credits-list">${CONTRIBUTORS.map((entry) => `<div><dt>${esc(entry.name)}</dt><dd>${esc(entry.contribution)}</dd></div>`).join("")}</dl></section><p class="credits-assets"><a href="${import.meta.env.BASE_URL}assets/CREDITS.md" target="_blank" rel="noopener">Third-party visual assets and licenses ${icon("up", 14)}</a></p></main>`;
    if (screen === "help")
      this.root.innerHTML = `${this.header()}<div class="modal-shade"><section class="modal guide"><span class="eyebrow">RIDER’S GUIDE</span><h2>Feel the machine<span>.</span></h2><p>Tap to make small corrections; hold to lean deeper. Release to straighten up. Brake before the corner, then roll on the throttle. Adjust steering sensitivity and riding assists in Settings.</p><div class="key-grid"><span><kbd>W</kbd> <kbd>↑</kbd></span><b>Throttle</b><span><kbd>S</kbd> <kbd>↓</kbd> <kbd>SPACE</kbd></span><b>Brake</b><span><kbd>A</kbd> <kbd>D</kbd> <kbd>←</kbd> <kbd>→</kbd></span><b>Steer / lean</b><span><kbd>Q</kbd> <kbd>E</kbd></span><b>Shift down / up (manual)</b><span><kbd>C</kbd> <kbd>R</kbd></span><b>Camera / recover to track</b><span><kbd>SHIFT</kbd></span><b>Aerodynamic tuck</b><span><kbd>ESC</kbd> <kbd>P</kbd></span><b>Pause</b><span><kbd>M</kbd></span><b>Mute / unmute all sounds</b></div><div class="guide-tip"><b>TOUCH & GAMEPAD READY</b><p>On mobile, hold the large steering and pedal buttons. Use landscape for the best view. Default gamepad: left stick, triggers for throttle/brake, Y for camera, Start to pause, bumpers to shift. Keyboard and controller actions can be remapped in Settings; the keys above are defaults.</p></div><p class="field-note">Grass has less grip. Excessive lean or hard braking in a corner can cause a crash. Pass all 16 checkpoints in order, inside track limits, to complete a valid lap. R resets your current lap.</p><button class="primary wide" data-action="close-overlay">GOT IT ${icon("arrow", 18)}</button></section></div>`;
    if (screen === "racing") {
      this.root.innerHTML = `<div class="race-top"><div class="race-brand" aria-label="${GAME_NAME_ACCESSIBLE}">${BRAND_MARKUP}</div><div class="race-meta"><span class="micro">${track.name.toUpperCase()}</span><span>${mode.toUpperCase()}</span></div><div class="hud-top-item"><span>LAP</span><strong><b id="hud-lap">1</b><small> / <span id="hud-laps">3</span></small></strong></div><div class="hud-top-item"><span>POSITION</span><strong id="hud-position">1<small> / 5</small></strong></div><button class="icon-button" data-action="pause" aria-label="Pause race">${icon("pause")}</button></div><div class="leaderboard" id="leaderboard"></div><div class="timing"><div><span>RACE TIME</span><strong id="hud-time">0:00.000</strong></div><div><span>CURRENT LAP</span><strong id="hud-current">0:00.000</strong></div><div><span>BEST LAP</span><strong id="hud-best">—:——.———</strong></div></div><div class="countdown" id="countdown"></div><div class="racing-notice" id="race-notice"></div><div class="roadcraft-hud"><span id="route-sector"></span><b id="route-warning" role="status"></b><small id="checkpoint-status"></small><small id="tire-status" aria-label="Tire and brake condition"></small></div><div class="minimap-box"><canvas id="minimap" width="240" height="220" aria-label="Circuit mini map"></canvas><span><i class="player-dot"></i> YOU <i class="rival-dot"></i> RIVALS</span></div><div class="tach"><div class="rpm-label"><span id="hud-rpm">1,500</span> RPM <b id="hud-transmission">AUTO</b></div><div class="rpm-track"><div id="rpm-fill"></div>${Array.from({ length: 12 }, () => "<i></i>").join("")}</div><div class="speed-row"><div class="gear"><span>GEAR</span><strong id="hud-gear">1</strong></div><strong class="speed" id="hud-speed">000</strong><span class="speed-unit" id="hud-speed-unit">${save.speedUnit.toUpperCase()}</span></div><div class="pedal-bars"><span>THR <i><b id="throttle-bar"></b></i></span><span>BRK <i><b id="brake-bar"></b></i></span></div></div><div class="race-utilities">${this.muteButton(save.muted)}<button class="icon-button" data-action="camera" aria-label="Change camera">${icon("camera")}</button><button class="icon-button" data-action="reset" aria-label="Recover motorcycle">${icon("reset")}</button><span id="hud-fps"></span></div><div class="desktop-hints"><span><kbd>W A S D</kbd> RIDE</span><span><kbd>C</kbd> CAMERA</span><span><kbd>R</kbd> RECOVER</span><span><kbd>ESC</kbd> PAUSE</span></div><div class="touch-controls"><div class="steering-buttons"><button data-control="left" aria-label="Steer left">‹</button><button data-control="right" aria-label="Steer right">›</button></div><div class="shift-buttons"><button data-action="shift-down" aria-label="Shift down">−</button><button data-action="shift-up" aria-label="Shift up">+</button></div><div class="pedals"><button class="brake-pedal" data-control="brake">BRAKE</button><button class="throttle-pedal" data-control="throttle">THROTTLE<span>↑</span></button></div></div>`;
      if (mode === "Free Ride") {
        this.root.querySelector(".timing")?.remove();
        this.root.querySelector(".leaderboard")?.remove();
        this.root
          .querySelectorAll(".hud-top-item")
          .forEach((el) => el.remove());
      }
      this.mapCtx = this.root
        .querySelector<HTMLCanvasElement>("#minimap")!
        .getContext("2d");
    }
    if (screen === "pause")
      this.root.innerHTML = `<div class="modal-shade pause-shade"><section class="modal pause-modal"><span class="eyebrow">TAKE A BREATH</span><h2>In the pits<span>.</span></h2><p>${track.name} <span> / </span> ${mode}</p>${this.muteButton(save.muted)}<button class="primary wide" data-action="resume">BACK ON TRACK ${icon("arrow")}</button><button class="secondary wide" data-action="restart">${icon("reset", 17)} RESTART SESSION</button><button class="secondary wide" data-action="settings">${icon("gear", 17)} SETTINGS</button><button class="text-button wide" data-action="quit">RETURN TO GARAGE ${icon("up", 17)}</button></section></div>`;
    if (screen === "results")
      this.root.innerHTML = `<div class="modal-shade"><section class="modal results"><span class="eyebrow">${extra?.championship ? "CHAMPIONSHIP · ROUND " + extra.round + " / 5" : "SESSION COMPLETE"}</span>${this.muteButton(save.muted)}<h2>${extra?.position === 1 ? "Own the podium." : "That’s a wrap."}<span> ↗</span></h2><p>${track.name} / ${mode}</p><div class="result-stats"><div><span>POSITION</span><strong>P${extra?.position || 1}</strong></div><div><span>BEST LAP</span><strong>${formatTime(extra?.best ?? Infinity)}</strong></div><div><span>TOTAL TIME</span><strong>${formatTime(extra?.time || 0)}</strong></div></div><div class="result-table">${(extra?.rows || []).map((r: any, i: number) => `<div class="${r.player ? "is-player" : ""}"><span>${String(i + 1).padStart(2, "0")}</span><b>${esc(r.name)}</b><span>${r.points !== undefined ? r.points + " PTS" : r.status || formatTime(r.time)}</span></div>`).join("")}</div>${extra?.invalid ? `<p class="field-note">No valid lap recorded. ${esc(extra?.invalidReason || "Pass every checkpoint in order inside track limits")}. Recovery invalidates a lap.</p>` : ""}<p class="career-reward">${extra?.careerReward || ""}</p><p class="field-note">DEVICE PERSONAL BEST: ${formatTime(extra?.personalBest ?? Infinity)}${extra?.championship ? " · 25 / 20 / 16 / 13 / 11 points per round · highest five-round total wins" : ""}</p><button class="primary wide" data-action="${extra?.championship && extra?.round < 5 ? "next-round" : "restart"}">${extra?.championship && extra?.round < 5 ? "NEXT ROUND" : "RACE AGAIN"} ${icon("arrow")}</button><button class="text-button wide" data-action="quit">BACK TO THE GARAGE ${icon("up", 17)}</button><button class="text-button wide" data-action="replay">${icon("camera", 17)} WATCH REPLAY</button></section></div>`;
  }
  replayControls(replay: Replay, entries: RaceEntry[], muted: boolean) {
    this.screen = "replay";
    this.root.className = "replay";
    this.cachedHUD = {};
    this.mapCtx = null;
    this.root.innerHTML = `<div class="race-top"><div class="race-brand" aria-label="${GAME_NAME_ACCESSIBLE}">${BRAND_MARKUP}</div><div class="race-meta"><span class="micro">LINE LAB</span><span>REVIEW YOUR RIDE · INPUT TELEMETRY</span></div>${this.muteButton(muted)}<button class="secondary" data-action="end-replay">BACK TO RESULTS ${icon("close", 15)}</button></div>
    <section class="replay-panel" aria-label="Replay controls"><div class="replay-telemetry"><strong id="replay-speed"></strong><span id="replay-rpm"></span><span id="replay-inputs"></span><span id="replay-condition"></span></div>
    <label class="replay-timeline">SESSION <output id="replay-time"></output><input data-replay="time" type="range" aria-label="Replay timeline" min="0" max="${replay.endTime}" step=".01" value="0"></label>
    <div class="replay-buttons"><button data-action="replay-skip" data-value="-5" aria-label="Rewind five seconds">−5s</button><button data-action="replay-toggle" id="replay-toggle" aria-label="Pause replay">PAUSE</button><button data-action="replay-skip" data-value="5" aria-label="Forward five seconds">+5s</button>
    <label>Speed<select aria-label="Replay speed" data-replay="rate">${[0.25, 0.5, 1, 2].map((v) => `<option value="${v}" ${v === 1 ? "selected" : ""}>${v}×</option>`).join("")}</select></label>
    <label>Rider<select aria-label="Replay rider" data-replay="focus">${entries.map((e, i) => `<option value="${i}">${esc(e.name)}</option>`).join("")}</select></label>
    <label>Camera<select aria-label="Replay camera" data-replay="camera">${["Orbit", "Chase", "Rider"].map((v) => `<option>${v}</option>`).join("")}</select></label>
    <label>Orbit distance<input aria-label="Replay orbit distance" type="range" data-replay="zoom" min=".65" max="1.7" step=".05" value="1"></label></div>
    <div class="replay-markers" aria-label="Replay highlights">${
      replay.markers
        .slice(-12)
        .map(
          (m) =>
            `<button data-action="replay-highlight" data-value="${m.time}">${esc(m.label)} · ${formatTime(m.time)}</button>`,
        )
        .join("") || "Finish a lap or make contact to mark a highlight."
    }</div></section>`;
  }
  replayHUD(
    clock: ReplayClock,
    replay: Replay,
    b: Motorcycle,
    unit: SpeedUnit,
  ) {
    this.text(
      "replay-speed",
      `${speedText(b.speed, unit)} ${unit} · G${b.gear}`,
    );
    this.text("replay-rpm", `${Math.round(b.rpm).toLocaleString()} RPM`);
    this.text(
      "replay-inputs",
      `THR ${Math.round(b.throttleInput * 100)}% · BRAKE ${Math.round(b.brakeInput * 100)}%`,
    );
    this.text(
      "replay-condition",
      b.crashed
        ? "RIDER DOWN"
        : `LEAN ${Math.round((Math.abs(b.lean) * 180) / Math.PI)}° · SLIP ${Math.round(b.slip * 100)}%`,
    );
    this.text(
      "replay-time",
      `${formatTime(clock.time)} / ${formatTime(replay.endTime)}`,
    );
    this.text("replay-toggle", clock.paused ? "PLAY" : "PAUSE");
    this.root
      .querySelector("#replay-toggle")
      ?.setAttribute(
        "aria-label",
        clock.paused ? "Play replay" : "Pause replay",
      );
    const input = this.root.querySelector<HTMLInputElement>(
      '[data-replay="time"]',
    );
    if (input && !this.replayScrubbing) input.value = String(clock.time);
  }
  garageControls(b: Build, save: SavedData) {
    const select = (key: keyof Build, label: string, options: string[]) =>
      `<label class="control-row"><span>${label}</span><select data-build="${key}">${options.map((o) => `<option ${b[key] === o ? "selected" : ""}>${o}</option>`).join("")}</select></label>`;
    const color = (key: keyof Build, label: string) =>
      `<label class="control-row"><span>${label}</span><div class="color-field"><span>${String(b[key]).toUpperCase()}</span><input type="color" value="${b[key]}" data-build="${key}" aria-label="${label}"></div></label>`;
    const toggle = (key: keyof Build, label: string) =>
      `<label class="control-row"><span>${label}</span><input data-build="${key}" type="checkbox" ${b[key] ? "checked" : ""}></label>`;
    const range = (key: keyof Build, label: string, max = 100) =>
      `<label class="range-control"><span>${label}<output>${b[key]}</output></span><input data-build="${key}" aria-label="${label}" type="range" min="0" max="${max}" step="1" value="${b[key]}"></label>`;
    const section = (s: string) => `<h3 class="control-section">${s}</h3>`;
    if (this.category === "Machine")
      return (
        `<p id="class-character" class="field-note"></p>` +
        section("01 / THE MACHINE") +
        select("bike", "Motorcycle class", [
          "Superbike",
          "Supersport",
          "Naked",
        ]) +
        (b.bike !== "Naked"
          ? select("model", "Machine variant", ["Factory", "Endurance"])
          : "") +
        `<p class="field-note">${machineName(b)} · ${b.model === "Endurance" ? "Endurance nose, expanded tank and enclosed tail. +8 kg, +4% base torque, −6% base power, +6% drag." : "Factory geometry and specification."}</p>` +
        select("kit", "Bodywork", ["Aero", "Standard"]) +
        section("02 / PAINT & FINISH") +
        color("paint", "Body colour") +
        select("finish", "Paint finish", [
          "Gloss",
          "Matte",
          "Metallic",
          "Pearl",
        ]) +
        select("livery", "Livery", ["Factory", "Stripes", "Stealth"]) +
        `<label class="control-row"><span>Race number</span><input type="number" data-build="number" min="0" max="999" value="${b.number}" aria-label="Race number"></label>` +
        section("03 / HARDWARE") +
        select("wheels", "Wheel design", ["Forged", "Split spoke"]) +
        color("rims", "Rim colour") +
        color("calipers", "Brake calipers") +
        select("exhaust", "Silencer", ["Titanium", "Carbon", "Shorty"]) +
        select("screen", "Windscreen", ["Clear", "Smoke", "Tall"]) +
        select("seat", "Seat", ["Race", "Comfort"]) +
        toggle("mirrors", "Mirrors") +
        toggle("lights", "Lighting")
      );
    if (this.category === "Performance")
      return (
        `<div id="upgrade-comparison" class="upgrade-comparison"></div><p class="field-note">Physics changes: engine/ECU/exhaust stages, gearing, springs/damping, brakes, tire compound, aero efficiency and Aero bodywork. Paint, wheel/silencer designs and rider equipment are cosmetic. Figures below compare stock in the same class.</p>` +
        section("01 / POWERTRAIN") +
        range("engine", "Engine stage", 3) +
        range("ecu", "ECU stage", 3) +
        range("pipe", "Exhaust stage", 3) +
        range("gearing", "Final drive · tall → short") +
        section("02 / CHASSIS") +
        range("suspension", "Suspension · soft → firm") +
        range("brakes", "Brake stage", 3) +
        select("tire", "Tire compound", ["Road", "Sport", "Slick"]) +
        range("aero", "Aero efficiency") +
        section("03 / DETAILED SETUP") +
        `<div class="setup-presets" role="group" aria-label="Setup presets">${["Balanced", "Compliant", "Firm"].map((p) => `<button class="secondary" data-action="setup-preset" data-value="${p}">${p}</button>`).join("")}</div>` +
        Object.entries(SETUP_FIELDS)
          .map(
            ([key, f]) =>
              `<label class="range-control"><span>${f.label} <small>${f.unit}</small><output>${b[key as keyof Build]}</output></span><input type="range" data-build="${key}" aria-label="${f.label}" min="${f.min}" max="${f.max}" step="${f.step}" value="${b[key as keyof Build]}"></label>`,
          )
          .join("") +
        `<p class="field-note">Setup is saved with each build and applies next session. Preload changes sag, not spring rate. Compression/rebound damping are independent. Gear ratios remain descending. Pressures are cold setup values, not a thermodynamic gas model. TC/ABS controls set minimum intervention; assist tiers may add more. Brush slips are steady-state estimates, not free-wheel dynamics.</p>` +
        `<div class="guide-tip"><b>FEEL THE DIFFERENCE</b><p>Short gearing improves acceleration. Slicks increase cornering grip. Firmer springs and preload reduce sag; damping changes transient travel and grip response. Brake upgrades reduce stopping distances.</p></div>`
      );
    if (this.category === "Rider")
      return (
        section("01 / RIDER FIT") +
        select("rider", "Physique", ["Athletic", "Tall", "Compact"]) +
        select("ridingStyle", "Riding style", [
          "Classic",
          "Hang-off",
          "Attack",
        ]) +
        select("suit", "Leathers", ["One-piece", "Two-piece"]) +
        color("suitColor", "Suit colour") +
        color("accent", "Accent & helmet") +
        select("riderLivery", "Suit design", ["Panels", "Stripes"]) +
        section("02 / EQUIPMENT") +
        select("helmet", "Helmet shape", ["Race", "Street"]) +
        select("visor", "Visor", ["Gold", "Smoke", "Clear"]) +
        color("gloves", "Gloves") +
        color("boots", "Boots")
      );
    return `<h3 class="control-section">YOUR PERSONAL COLLECTION</h3><label class="control-row"><span>Build name</span><input type="text" maxlength="32" data-build="name" value="${esc(b.name)}" aria-label="Build name"></label><p class="field-note">Save up to 12 complete motorcycle and rider configurations on this device.</p><div class="saved-builds">${save.builds.length ? save.builds.map((v, i) => `<div class="saved-build"><i style="background:${v.paint}"></i><div><b>${esc(v.name)}</b><span>${v.bike} / #${v.number}</span></div><button data-action="load-build" data-value="${i}" aria-label="Load ${esc(v.name)}">${icon("arrow", 16)}</button><button data-action="delete-build" data-value="${i}" aria-label="Delete ${esc(v.name)}">${icon("close", 15)}</button></div>`).join("") : '<div class="empty-builds">Your next great build starts here.<br>Make it yours, then hit Save Build.</div>'}</div><button class="secondary wide" data-action="factory">RESTORE FACTORY BUILD</button>`;
  }
  updateSpecs(b: Build) {
    const s = getSpec(b),
      stock = getSpec({ ...DEFAULT_BUILD, bike: b.bike });
    const diff = (value: number, digits = 1) =>
      `${value >= 0 ? "+" : ""}${value.toFixed(digits)}`;
    const comparison = document.getElementById("upgrade-comparison");
    if (comparison)
      comparison.innerHTML = `<b>VS STOCK ${b.bike.toUpperCase()}</b><span>${diff((s.power - stock.power) / 0.7457, 0)} HP · ${diff(s.torque - stock.torque)} Nm</span><span>${diff((s.grip / stock.grip - 1) * 100)}% grip · ${diff(((100 / 3.6) ** 2 / 2) * (1 / s.brake - 1 / stock.brake))} m stopping</span><span>${diff((s.finalDrive / stock.finalDrive - 1) * 100)}% final drive · ${diff((s.spring / stock.spring - 1) * 100)}% spring rate</span><small>Stopping estimate: 100–0 km/h, level road, upright. Not a measured test run.</small>`;
    const character = document.getElementById("class-character");
    if (character)
      character.textContent = {
        Superbike:
          "Superbike · maximum power, high-speed aero bodywork. Demands earlier braking.",
        Supersport:
          "Supersport · lighter machine, high-revving delivery, strongest stock grip.",
        Naked: "Naked · broad torque, upright cockpit, more aerodynamic drag.",
      }[b.bike];
    const values: Record<string, string> = {
      "spec-power": `${Math.round(s.power / 0.7457)} <small>HP</small>`,
      "spec-torque": `${Math.round(s.torque)} <small>NM</small>`,
      "spec-grip": `${s.grip.toFixed(2)} <small>G</small>`,
      "spec-brake": `${((100 / 3.6) ** 2 / (2 * s.brake)).toFixed(1)} <small>M</small>`,
      "preview-name": `${esc(b.name)} <span>/ #${b.number}</span>`,
    };
    for (const [id, val] of Object.entries(values)) {
      const e = document.getElementById(id);
      if (e) e.innerHTML = val;
    }
  }
  text(id: string, value: string) {
    if (this.cachedHUD[id] === value) return;
    this.cachedHUD[id] = value;
    const el = document.getElementById(id);
    if (el) el.textContent = value;
  }
  hud(d: HUDData, throttle: number, brake: number) {
    const shifts = this.root.querySelector<HTMLElement>(".shift-buttons");
    if (shifts) shifts.style.display = d.manual ? "flex" : "none";
    const b = d.bike;
    this.text("hud-speed", speedText(b.speed, d.speedUnit || "km/h"));
    this.text("hud-speed-unit", (d.speedUnit || "km/h").toUpperCase());
    this.text("hud-gear", String(b.gear));
    this.text("hud-rpm", Math.round(b.rpm).toLocaleString());
    this.text("hud-lap", String(d.lap));
    this.text("hud-laps", d.laps === 999 ? "∞" : String(d.laps));
    this.text("hud-time", formatTime(d.time));
    this.text("hud-current", formatTime(d.lapTime));
    const you = d.entries.find((r) => r.player);
    this.text(
      "hud-best",
      formatTime(
        Math.min(you?.tracker.best ?? Infinity, d.personalBest ?? Infinity),
      ),
    );
    const t = d.track.nearest(b.x, b.z).t;
    this.text("route-sector", sectorName(d.track.info.id, t));
    this.text("route-warning", d.routeWarning ?? "");
    this.text(
      "checkpoint-status",
      `NEXT: ${you?.tracker.next === 0 ? "FINISH" : `CHECKPOINT ${(you?.tracker.next ?? 0) + 1} / 16`} · ${you?.tracker.validLap ? "LAP VALID" : "LAP INVALID"}`,
    );
    this.text(
      "tire-status",
      `TIRES F ${Math.round((1 - b.frontWear) * 100)}% / R ${Math.round((1 - b.rearWear) * 100)}% · BRAKES ${Math.round(b.brakeTemperature)}°C${b.tcIntervention > 0.1 ? " · TC" : ""}${b.absIntervention > 0.1 ? " · ABS" : ""}`,
    );
    this.text("hud-transmission", d.manual ? "MANUAL" : "AUTO");
    this.text("hud-fps", `${Math.round(d.fps)} FPS`);
    const pos = document.getElementById("hud-position");
    if (pos)
      pos.innerHTML = `${d.position}<small> / ${d.entries.length}</small>`;
    const rpm = document.getElementById("rpm-fill");
    if (rpm) {
      rpm.style.width = `${clamp(b.rpm / b.spec.redline, 0, 1) * 100}%`;
      rpm.style.background =
        b.rpm > b.spec.redline * 0.9 ? "#ff8e72" : "var(--lime)";
    }
    const thr = document.getElementById("throttle-bar"),
      brk = document.getElementById("brake-bar");
    if (thr) thr.style.width = `${throttle * 100}%`;
    if (brk) brk.style.width = `${brake * 100}%`;
    const count =
      d.countdown > 0
        ? String(Math.ceil(d.countdown))
        : d.countdown > -0.85
          ? "GO"
          : "";
    this.text("countdown", count);
    this.text(
      "race-notice",
      b.crashed
        ? "RIDER DOWN · Recovering…"
        : !you?.tracker.validLap
          ? `LAP INVALIDATED · ${you?.tracker.invalidReason || "Track limits"}`
          : Math.abs(d.track.nearest(b.x, b.z).distance) >
              d.track.info.width / 2
            ? "OFF TRACK · Reduced grip"
            : "",
    );
    const leaderboard = document.getElementById("leaderboard");
    if (leaderboard)
      leaderboard.innerHTML = d.entries
        .map(
          (e, i) =>
            `<div class="${e.player ? "is-player" : ""}"><span>${i + 1}</span><b>${esc(e.name)}</b><small>${e.player ? "YOU" : e.tracker.finished ? "FIN" : esc(e.style ?? "RIVAL")}</small></div>`,
        )
        .join("");
    this.drawMap(d);
  }
  drawMap(d: HUDData) {
    const ctx = this.mapCtx;
    if (!ctx) return;
    const samples = d.track.samples;
    let minX = Infinity,
      maxX = -Infinity,
      minZ = Infinity,
      maxZ = -Infinity;
    for (const p of samples) {
      minX = Math.min(minX, p.position.x);
      maxX = Math.max(maxX, p.position.x);
      minZ = Math.min(minZ, p.position.z);
      maxZ = Math.max(maxZ, p.position.z);
    }
    const scale = Math.min(190 / (maxX - minX), 170 / (maxZ - minZ));
    const x = (v: number) => 25 + (v - minX) * scale,
      z = (v: number) => 195 - (v - minZ) * scale;
    ctx.clearRect(0, 0, 240, 220);
    ctx.strokeStyle = "#637267";
    ctx.lineWidth = 5;
    ctx.lineJoin = "round";
    ctx.beginPath();
    samples.forEach((p, i) =>
      i
        ? ctx.lineTo(x(p.position.x), z(p.position.z))
        : ctx.moveTo(x(p.position.x), z(p.position.z)),
    );
    ctx.closePath();
    ctx.stroke();
    for (const e of [...d.entries].reverse()) {
      const p = d.track.at(e.t);
      ctx.beginPath();
      ctx.fillStyle = e.player ? "#c1f663" : "#f2f1e6";
      ctx.arc(
        x(p.position.x),
        z(p.position.z),
        e.player ? 5 : 3,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
  }
  toast(message: string) {
    const el = document.getElementById("toast")!;
    el.textContent = message;
    el.classList.add("show");
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(
      () => el.classList.remove("show"),
      3200,
    );
  }
}
