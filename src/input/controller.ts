import type { GameMode } from "../engine/types";

export const P1_KEYS = ["KeyQ", "KeyW", "KeyE", "KeyA", "KeyS", "KeyD", "KeyZ", "KeyX", "KeyC"] as const;
export const P1_LABELS = ["Q", "W", "E", "A", "S", "D", "Z", "X", "C"] as const;
export const P2_KEYS = ["KeyU", "KeyI", "KeyO", "KeyJ", "KeyK", "KeyL", "KeyM", "Comma", "Period"] as const;
export const P2_NUMPAD = ["Numpad7", "Numpad8", "Numpad9", "Numpad4", "Numpad5", "Numpad6", "Numpad1", "Numpad2", "Numpad3"] as const;
export const P2_LABELS = ["U", "I", "O", "J", "K", "L", "M", ",", "."] as const;

export interface InputCallbacks {
  getMode: () => GameMode;
  isPlaying: () => boolean;
  isTypingTag: () => boolean;
  onTriggerNode: (playerId: 1 | 2, nodeIndex: number) => void;
  onQuickStart: () => void;
  onToggleMute: () => void;
  onRestart: () => void;
}

export class BoothInputController {
  private cb: InputCallbacks;
  private boundKeyDown: (ev: KeyboardEvent) => void;
  private prevGamepadButtons: boolean[][] = [[], []];

  constructor(cb: InputCallbacks) {
    this.cb = cb;
    this.boundKeyDown = this.handleKeyDown.bind(this);
    window.addEventListener("keydown", this.boundKeyDown);
  }

  private handleKeyDown(ev: KeyboardEvent): void {
    if (this.cb.isTypingTag()) return;

    if (ev.code === "KeyM" && this.cb.getMode() === "solo") {
      this.cb.onToggleMute();
      return;
    }

    if (ev.code === "KeyR" && !ev.metaKey && !ev.ctrlKey) {
      this.cb.onRestart();
      return;
    }

    if ((ev.code === "Space" || ev.code === "Enter") && !this.cb.isPlaying()) {
      ev.preventDefault();
      this.cb.onQuickStart();
      return;
    }

    if (!this.cb.isPlaying()) return;

    const p1Idx = (P1_KEYS as readonly string[]).indexOf(ev.code);
    if (p1Idx !== -1) {
      this.cb.onTriggerNode(1, p1Idx);
      return;
    }

    if (this.cb.getMode() === "duel") {
      const p2Idx = (P2_KEYS as readonly string[]).indexOf(ev.code);
      if (p2Idx !== -1) {
        this.cb.onTriggerNode(2, p2Idx);
        return;
      }
      const numIdx = (P2_NUMPAD as readonly string[]).indexOf(ev.code);
      if (numIdx !== -1) {
        this.cb.onTriggerNode(2, numIdx);
      }
    } else {
      // Allow top-row digits 1..9 in Solo mode too
      const digitMatch = /^Digit([1-9])$/.exec(ev.code);
      if (digitMatch) {
        this.cb.onTriggerNode(1, Number.parseInt(digitMatch[1], 10) - 1);
      }
    }
  }

  /** Poll up to 2 connected USB/Bluetooth gamepads at 60Hz */
  pollGamepads(): void {
    if (typeof navigator === "undefined" || !navigator.getGamepads) return;
    const pads = navigator.getGamepads();
    for (let p = 0; p < 2; p++) {
      const pad = pads[p];
      if (!pad) continue;
      const playerId: 1 | 2 = p === 0 ? 1 : 2;
      const prev = this.prevGamepadButtons[p];
      const pressed = pad.buttons.map((b) => b.pressed);

      // Button 0 (A/Cross) or 9 (Start) launches game when idle
      if (!this.cb.isPlaying() && ((pressed[0] && !prev[0]) || (pressed[9] && !prev[9]))) {
        this.cb.onQuickStart();
      } else if (this.cb.isPlaying() && (playerId === 1 || this.cb.getMode() === "duel")) {
        // Directional stick + A/RT triggers the corresponding 3x3 sector
        const triggerPressed = (pressed[0] && !prev[0]) || (pressed[7] && !prev[7]);
        if (triggerPressed) {
          const ax = pad.axes[0] ?? 0;
          const ay = pad.axes[1] ?? 0;
          const col = ax < -0.35 ? 0 : ax > 0.35 ? 2 : 1;
          const row = ay < -0.35 ? 0 : ay > 0.35 ? 2 : 1;
          this.cb.onTriggerNode(playerId, row * 3 + col);
        }
      }
      this.prevGamepadButtons[p] = pressed;
    }
  }

  dispose(): void {
    window.removeEventListener("keydown", this.boundKeyDown);
  }
}
