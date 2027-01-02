import { DEFAULT_KEYS, DEFAULT_PAD } from "../core/Bindings";
import { ControlFilter, analogSteering } from "./ControlFilter";
import type { Controls } from "../physics/Motorcycle";
export class Input {
  keys = new Set<string>();
  bindings = { ...DEFAULT_KEYS };
  padBindings = { ...DEFAULT_PAD };
  touch = { throttle: 0, brake: 0, left: 0, right: 0 };
  steer = 0;
  sensitivity = 1;
  filter = new ControlFilter();
  private buttonEdges = new Set<number>();
  private touchContacts = new Set<Set<number>>();
  shift = 0;
  onAction: (s: string) => void = () => {};
  active = false;
  gamepad = false;
  blocked = false;
  constructor() {
    window.addEventListener("keydown", (e) => {
      const target = e.target as HTMLElement;
      if (
        target.matches("input,select,textarea") ||
        (target.closest?.("button") && ["Space", "Enter"].includes(e.code))
      )
        return;
      if (
        ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(
          e.code,
        )
      )
        e.preventDefault();
      if (!this.keys.has(e.code)) {
        if (e.code === "KeyM") this.onAction("mute");
        if (e.code === this.bindings.camera) this.onAction("camera");
        if (e.code === "Escape" || e.code === this.bindings.pause)
          this.onAction("pause");
        if (e.code === this.bindings.recover) this.onAction("reset");
        if (e.code === this.bindings.up) this.shift = 1;
        if (e.code === this.bindings.down) this.shift = -1;
      }
      this.keys.add(e.code);
    });
    window.addEventListener("keyup", (e) => this.keys.delete(e.code));
    window.addEventListener("blur", () => this.clear());
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.clear();
    });
  }
  bindTouch(container: HTMLElement) {
    this.touchContacts.forEach((contacts) => contacts.clear());
    this.touchContacts.clear();
    container.querySelectorAll<HTMLElement>("[data-control]").forEach((el) => {
      const key = el.dataset.control! as keyof typeof this.touch;
      const contacts = new Set<number>();
      this.touchContacts.add(contacts);
      const release = (e: PointerEvent) => {
        e.preventDefault();
        contacts.delete(e.pointerId);
        this.touch[key] = contacts.size ? 1 : 0;
        el.classList.toggle("pressed", contacts.size > 0);
      };
      el.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        contacts.add(e.pointerId);
        if (el.hasPointerCapture(e.pointerId) || e.isTrusted)
          el.setPointerCapture(e.pointerId);
        this.touch[key] = 1;
        el.classList.add("pressed");
      });
      el.addEventListener("pointerup", release);
      el.addEventListener("pointercancel", release);
      el.addEventListener("lostpointercapture", release);
    });
  }
  clear() {
    this.touchContacts.forEach((contacts) => contacts.clear());
    this.keys.clear();
    this.touch = { throttle: 0, brake: 0, left: 0, right: 0 };
    this.shift = 0;
    this.steer = 0;
    this.filter.clear();
    document
      .querySelectorAll("[data-control].pressed")
      .forEach((el) => el.classList.remove("pressed"));
  }
  sample(dt: number): Controls {
    let throttle = Math.max(
        this.touch.throttle,
        this.keys.has(this.bindings.throttle) || this.keys.has("ArrowUp")
          ? 1
          : 0,
      ),
      brake = Math.max(
        this.touch.brake,
        this.keys.has(this.bindings.brake) ||
          this.keys.has("ArrowDown") ||
          this.keys.has("Space")
          ? 1
          : 0,
      );
    let steer =
      (this.keys.has(this.bindings.right) || this.keys.has("ArrowRight")
        ? 1
        : 0) -
      (this.keys.has(this.bindings.left) || this.keys.has("ArrowLeft")
        ? 1
        : 0) +
      this.touch.right -
      this.touch.left;
    let pads: (Gamepad | null)[] = [];
    try {
      pads = Array.from(navigator.getGamepads?.() || []);
    } catch {
      /* Permissions-policy may block gamepads in an embedded browser. */
    }
    const pad = pads.find((p) => p?.connected);
    this.gamepad = !!pad;
    if (pad) {
      const axis = pad.axes[this.padBindings.steerAxis] || 0;
      steer += analogSteering(axis);
      throttle = Math.max(
        throttle,
        pad.buttons[this.padBindings.throttle]?.value || 0,
      );
      brake = Math.max(brake, pad.buttons[this.padBindings.brake]?.value || 0);
      // Independent rising edges: holding a trigger or another button cannot
      // swallow a camera, pause or gear-shift press.
      for (const [index, action] of [
        [this.padBindings.camera, "camera"],
        [this.padBindings.pause, "pause"],
        [this.padBindings.up, "up"],
        [this.padBindings.down, "down"],
      ] as const) {
        const pressed = !!pad.buttons[index]?.pressed;
        if (pressed && !this.buttonEdges.has(index)) {
          if (action === "up") this.shift = 1;
          else if (action === "down") this.shift = -1;
          else this.onAction(action);
        }
        if (pressed) this.buttonEdges.add(index);
        else this.buttonEdges.delete(index);
      }
    } else this.buttonEdges.clear();
    const filtered = this.filter.update(
      dt,
      steer, // Rider-relative: negative = left, positive = right on every device.
      throttle,
      brake,
      this.sensitivity,
    );
    this.steer = filtered.steer;
    const shift = this.shift;
    this.shift = 0;
    return {
      throttle: filtered.throttle,
      brake: filtered.brake,
      steer: this.steer,
      shift,
      tuck: this.keys.has(this.bindings.tuck),
    };
  }
}
