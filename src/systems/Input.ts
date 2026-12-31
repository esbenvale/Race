import { clamp, damp } from "../core/math";
import type { Controls } from "../physics/Motorcycle";
export class Input {
  keys = new Set<string>();
  touch = { throttle: 0, brake: 0, left: 0, right: 0 };
  steer = 0;
  shift = 0;
  onAction: (s: string) => void = () => {};
  active = false;
  gamepad = false;
  blocked = false;
  constructor() {
    window.addEventListener("keydown", (e) => {
      if ((e.target as HTMLElement).matches("input,select,textarea")) return;
      if (
        ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(
          e.code,
        )
      )
        e.preventDefault();
      if (!this.keys.has(e.code)) {
        if (e.code === "KeyC") this.onAction("camera");
        if (e.code === "Escape" || e.code === "KeyP") this.onAction("pause");
        if (e.code === "KeyR") this.onAction("reset");
        if (e.code === "KeyE") this.shift = 1;
        if (e.code === "KeyQ") this.shift = -1;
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
    container.querySelectorAll<HTMLElement>("[data-control]").forEach((el) => {
      const key = el.dataset.control! as keyof typeof this.touch;
      const release = (e: PointerEvent) => {
        e.preventDefault();
        this.touch[key] = 0;
        el.classList.remove("pressed");
      };
      el.addEventListener("pointerdown", (e) => {
        e.preventDefault();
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
    this.keys.clear();
    this.touch = { throttle: 0, brake: 0, left: 0, right: 0 };
    this.shift = 0;
    this.steer = 0;
  }
  sample(dt: number): Controls {
    let throttle = Math.max(
        this.touch.throttle,
        this.keys.has("KeyW") || this.keys.has("ArrowUp") ? 1 : 0,
      ),
      brake = Math.max(
        this.touch.brake,
        this.keys.has("KeyS") ||
          this.keys.has("ArrowDown") ||
          this.keys.has("Space")
          ? 1
          : 0,
      );
    let steer =
      (this.keys.has("KeyD") || this.keys.has("ArrowRight") ? 1 : 0) -
      (this.keys.has("KeyA") || this.keys.has("ArrowLeft") ? 1 : 0) +
      this.touch.right -
      this.touch.left;
    const pad = navigator.getGamepads?.()[0];
    this.gamepad = !!pad;
    if (pad) {
      const axis = pad.axes[0] || 0;
      steer += Math.abs(axis) > 0.1 ? (axis - Math.sign(axis) * 0.1) / 0.9 : 0;
      throttle = Math.max(
        throttle,
        pad.buttons[7]?.value || 0,
        pad.buttons[0]?.value || 0,
      );
      brake = Math.max(brake, pad.buttons[6]?.value || 0);
      if (pad.buttons[3]?.pressed && !this.blocked) this.onAction("camera");
      if (pad.buttons[9]?.pressed && !this.blocked) this.onAction("pause");
      if (!this.blocked) {
        if (pad.buttons[5]?.pressed) this.shift = 1;
        if (pad.buttons[4]?.pressed) this.shift = -1;
      }
      this.blocked = !!(
        pad.buttons[3]?.pressed ||
        pad.buttons[9]?.pressed ||
        pad.buttons[4]?.pressed ||
        pad.buttons[5]?.pressed
      );
    }
    this.steer = damp(this.steer, clamp(steer, -1, 1), 7, dt);
    const shift = this.shift;
    this.shift = 0;
    return {
      throttle,
      brake,
      steer: this.steer,
      shift,
      tuck: this.keys.has("ShiftLeft"),
    };
  }
}
