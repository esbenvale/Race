import { afterEach, describe, expect, it, vi } from "vitest";
import { Input } from "../src/systems/Input";
class TouchButton extends EventTarget {
  dataset = { control: "throttle" };
  classes = new Set<string>();
  classList = {
    add: (v: string) => this.classes.add(v),
    remove: (v: string) => this.classes.delete(v),
    toggle: (v: string, on: boolean) =>
      on ? this.classes.add(v) : this.classes.delete(v),
  };
  hasPointerCapture() {
    return false;
  }
  setPointerCapture() {}
}
function setup(getGamepads: () => any[] = () => []) {
  const button = new TouchButton(),
    window = new EventTarget(),
    document = Object.assign(new EventTarget(), {
      hidden: false,
      querySelectorAll: () => [button],
    });
  vi.stubGlobal("window", window);
  vi.stubGlobal("document", document);
  vi.stubGlobal("navigator", { getGamepads });
  const input = new Input();
  input.bindTouch({ querySelectorAll: () => [button] } as any);
  return { input, button, window };
}
function pointer(button: TouchButton, type: string, id: number) {
  button.dispatchEvent(
    Object.assign(new Event(type, { cancelable: true }), { pointerId: id }),
  );
}
afterEach(() => vi.unstubAllGlobals());
describe("keyboard, gamepad and touch regression checks", () => {
  it("opposing keys cancel and releasing steering recenters", () => {
    const { input } = setup();
    input.keys.add("KeyD");
    for (let i = 0; i < 30; i++) input.sample(1 / 60);
    expect(input.steer).toBeGreaterThan(0.95);
    input.keys.add("KeyA");
    for (let i = 0; i < 20; i++) input.sample(1 / 60);
    expect(Math.abs(input.steer)).toBeLessThan(0.001);
  });
  it("an embedded-browser gamepad policy error does not break riding", () => {
    const { input } = setup(() => {
      throw new Error("Permissions Policy");
    });
    input.keys.add("KeyW");
    expect(() => input.sample(0.016)).not.toThrow();
    expect(input.sample(0.016).throttle).toBeGreaterThan(0);
  });
  it("uses a connected gamepad even if the first slot is empty", () => {
    const { input } = setup(() => [
      null,
      { connected: true, axes: [0.5], buttons: [] },
    ]);
    for (let i = 0; i < 30; i++) input.sample(1 / 60);
    expect(input.steer).toBeGreaterThan(0.2);
    expect(input.gamepad).toBe(true);
  });
  it("a held camera button does not swallow a new shift or pause", () => {
    const buttons = Array.from({ length: 10 }, () => ({
      pressed: false,
      value: 0,
    }));
    const { input } = setup(() => [{ connected: true, axes: [0], buttons }]);
    const actions: string[] = [];
    input.onAction = (a) => actions.push(a);
    buttons[3].pressed = true;
    input.sample(0.016);
    buttons[5].pressed = true;
    buttons[9].pressed = true;
    expect(input.sample(0.016).shift).toBe(1);
    expect(actions).toEqual(["camera", "pause"]);
    expect(input.sample(0.016).shift).toBe(0);
  });
  it("two fingers on one pedal remain held until both release", () => {
    const { input, button } = setup();
    pointer(button, "pointerdown", 1);
    pointer(button, "pointerdown", 2);
    pointer(button, "pointerup", 1);
    expect(input.touch.throttle).toBe(1);
    pointer(button, "pointercancel", 2);
    expect(input.touch.throttle).toBe(0);
    expect(button.classes.has("pressed")).toBe(false);
  });
  it("focus loss clears touch ownership, not just its displayed value", () => {
    const { input, button, window } = setup();
    pointer(button, "pointerdown", 1);
    window.dispatchEvent(new Event("blur"));
    expect(input.touch.throttle).toBe(0);
    pointer(button, "pointerdown", 2);
    pointer(button, "pointerup", 2);
    expect(input.touch.throttle).toBe(0);
    expect(button.classes.has("pressed")).toBe(false);
  });
});

it("remapped keyboard and controller pedals replace old bindings without changing arrow safety controls", () => {
  const buttons = Array.from({ length: 16 }, () => ({
    pressed: false,
    value: 0,
  }));
  const { input } = setup(() => [
    { connected: true, axes: [0, 0, 0.7], buttons },
  ]);
  input.bindings = { ...input.bindings, throttle: "KeyT" };
  input.padBindings = { ...input.padBindings, throttle: 12, steerAxis: 2 };
  input.keys.add("KeyW");
  buttons[7].value = 1;
  for (let i = 0; i < 60; i++) input.sample(1 / 60);
  expect(input.sample(1 / 60).throttle).toBe(0);
  expect(input.steer).toBeGreaterThan(0.5);
  input.keys.clear();
  input.keys.add("KeyT");
  for (let i = 0; i < 60; i++) input.sample(1 / 60);
  expect(input.sample(1 / 60).throttle).toBeGreaterThan(0.95);
  input.clear();
  buttons[12].value = 1;
  for (let i = 0; i < 60; i++) input.sample(1 / 60);
  expect(input.sample(1 / 60).throttle).toBeGreaterThan(0.95);
  input.clear();
  buttons[12].value = 0;
  input.keys.add("ArrowDown");
  for (let i = 0; i < 60; i++) input.sample(1 / 60);
  expect(input.sample(1 / 60).brake).toBeGreaterThan(0.95);
});
