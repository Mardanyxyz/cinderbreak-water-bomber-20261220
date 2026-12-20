// Keyboard + mouse controls. Mouse position steers (bank/pitch) when it moves;
// arrow keys always work. Space or click drops. One-shot keys are queued.
import { clamp } from "./config.js";

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.mouse = { x: 0, y: 0, active: false, down: false };
    this.pressed = new Set();
    window.addEventListener("keydown", (e) => {
      const k = e.key.toLowerCase();
      if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k)) e.preventDefault();
      if (!this.keys.has(k)) this.pressed.add(k);
      this.keys.add(k);
    });
    window.addEventListener("keyup", (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener("blur", () => { this.keys.clear(); this.mouse.down = false; });
    canvas.addEventListener("mousemove", (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouse.x = clamp(((e.clientX - r.left) / r.width) * 2 - 1, -1, 1);
      this.mouse.y = clamp(((e.clientY - r.top) / r.height) * 2 - 1, -1, 1);
      this.mouse.active = true;
    });
    canvas.addEventListener("mousedown", () => { this.mouse.down = true; this.pressed.add("click"); });
    window.addEventListener("mouseup", () => { this.mouse.down = false; });
    canvas.addEventListener("mouseleave", () => { this.mouse.active = false; });
  }
  take(key) {
    const had = this.pressed.has(key);
    this.pressed.delete(key);
    return had;
  }
  // Flight axes for this frame. Keyboard overrides the mouse when held.
  axes() {
    let bank = 0, pitch = 0, throttleDelta = 0;
    if (this.keys.has("arrowleft") || this.keys.has("a")) bank -= 1;
    if (this.keys.has("arrowright") || this.keys.has("d")) bank += 1;
    if (this.keys.has("arrowup")) pitch -= 1;
    if (this.keys.has("arrowdown")) pitch += 1;
    if (bank === 0 && this.mouse.active) bank = clamp(this.mouse.x * 1.5, -1, 1);
    if (pitch === 0 && this.mouse.active) pitch = clamp(-this.mouse.y * 1.35, -1, 1);
    if (this.keys.has("w") || this.keys.has("shift")) throttleDelta += 1;
    if (this.keys.has("s") || this.keys.has("control")) throttleDelta -= 1;
    return { bank, pitch, throttleDelta,
      drop: this.take(" ") || this.take("click") || this.take("enter") };
  }
}
