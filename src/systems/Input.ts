import { ControlFilter, analogSteering } from "./ControlFilter";
import type { Controls } from "../physics/Motorcycle";
export class Input {
  keys = new Set<string>();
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
    let pads: (Gamepad | null)[] = [];
    try {
      pads = Array.from(navigator.getGamepads?.() || []);
    } catch {
      /* Permissions-policy may block gamepads in an embedded browser. */
    }
    const pad = pads.find((p) => p?.connected);
    this.gamepad = !!pad;
    if (pad) {
      const axis = pad.axes[0] || 0;
      steer += analogSteering(axis);
      throttle = Math.max(
        throttle,
        pad.buttons[7]?.value || 0,
        pad.buttons[0]?.value || 0,
      );
      brake = Math.max(brake, pad.buttons[6]?.value || 0);
      // Independent rising edges: holding a trigger or another button cannot
      // swallow a camera, pause or gear-shift press.
      for (const [index, action] of [
        [3, "camera"],
        [9, "pause"],
        [5, "up"],
        [4, "down"],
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
      // Bikes face local +Z. From the rear camera, screen-right is local -X,
      // while positive physics steering increases heading toward local +X.
      // Convert human controls here only; AI/replay stay in world convention.
      -steer,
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
      tuck: this.keys.has("ShiftLeft"),
    };
  }
}
