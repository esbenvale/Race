/** Delegated app-style press/release. Never captures pointers or dispatches
 * synthetic clicks: riding multi-touch and native keyboard activation stay intact. */
export class ButtonFeedback {
  private pointers = new Map<number, HTMLButtonElement>();
  private keys = new Map<string, HTMLButtonElement>();
  private animations = new WeakMap<HTMLButtonElement, Animation>();
  constructor(private root: HTMLElement) {
    root.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      const button = (e.target as Element).closest<HTMLButtonElement>("button");
      if (!button || button.disabled) return;
      this.pointers.set(e.pointerId, button);
      this.press(button);
    });
    const release = (e: PointerEvent) => {
      const b = this.pointers.get(e.pointerId);
      this.pointers.delete(e.pointerId);
      if (b && !Array.from(this.pointers.values()).includes(b)) this.release(b);
    };
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    root.addEventListener("keydown", (e) => {
      if (e.repeat || !["Space", "Enter"].includes(e.code)) return;
      const b = (e.target as Element).closest<HTMLButtonElement>("button");
      if (b && !b.disabled) {
        this.keys.set(e.code, b);
        this.press(b);
      }
    });
    window.addEventListener("keyup", (e) => {
      const b = this.keys.get(e.code);
      this.keys.delete(e.code);
      if (b) this.release(b);
    });
    window.addEventListener("blur", () => this.clear());
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.clear();
    });
  }
  private press(b: HTMLButtonElement) {
    this.animations.get(b)?.cancel();
    b.classList.add("app-pressed");
  }
  private release(b: HTMLButtonElement) {
    if ([...this.pointers.values(), ...this.keys.values()].includes(b)) return;
    b.classList.remove("app-pressed");
    if (
      this.root.dataset.spring === "off" ||
      !b.isConnected ||
      matchMedia("(prefers-reduced-motion: reduce)").matches ||
      !b.animate
    )
      return;
    const animation = b.animate(
      [
        { scale: ".955", offset: 0 },
        { scale: "1.025", offset: 0.48 },
        { scale: ".994", offset: 0.76 },
        { scale: "1", offset: 1 },
      ],
      { duration: 310, easing: "ease-out" },
    );
    this.animations.set(b, animation);
    animation.onfinish = () => {
      if (this.animations.get(b) === animation) this.animations.delete(b);
    };
  }
  clear() {
    for (const b of [...this.pointers.values(), ...this.keys.values()]) {
      this.animations.get(b)?.cancel();
      b.classList.remove("app-pressed");
    }
    this.pointers.clear();
    this.keys.clear();
  }
}
