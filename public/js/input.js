/**
 * Keyboard (WASD / Arrow / Space / Shift / 1-4)
 * + Mouse click directional dash
 * + Multitouch Virtual Joystick & DASH button for smartphones and tablets!
 */
export class InputController {
  constructor(canvas, onSendInput) {
    this.canvas = canvas;
    this.onSendInput = onSendInput;
    this.enabled = false;
    this.keys = new Set();
    this.lastDx = 0;
    this.lastDy = 0;
    this.joyDx = 0;
    this.joyDy = 0;
    this.myPlayerPos = { x: 480, y: 300 };

    // Multitouch joystick tracking (independent pointer/touch id so DASH works simultaneously)
    this.joyZone = document.getElementById("touch-joy-zone");
    this.joyBase = this.joyZone ? this.joyZone.querySelector(".joy-base") : null;
    this.joyKnob = document.getElementById("touch-joy-knob");
    this.touchDashBtn = document.getElementById("btn-touch-dash");
    this._joyPointerId = null;
    this._joyOrigin = { x: 0, y: 0 };
    this._joyMaxR = 40;

    this._onKeyDown = this._onKeyDown.bind(this);
    this._onKeyUp = this._onKeyUp.bind(this);
    this._onBlur = this._onBlur.bind(this);
    this._onMouseDown = this._onMouseDown.bind(this);

    window.addEventListener("keydown", this._onKeyDown);
    window.addEventListener("keyup", this._onKeyUp);
    window.addEventListener("blur", this._onBlur);
    canvas.addEventListener("mousedown", this._onMouseDown);

    this._bindTouchControls();
  }

  _bindTouchControls() {
    if (this.joyZone) {
      this.joyZone.addEventListener("pointerdown", (e) => {
        if (this._joyPointerId !== null) return;
        e.preventDefault();
        this._joyPointerId = e.pointerId;
        try {
          this.joyZone.setPointerCapture(e.pointerId);
        } catch {}
        const refEl = this.joyBase || this.joyZone;
        const rect = refEl.getBoundingClientRect();
        this._joyMaxR = Math.max(24, Math.round(rect.width * 0.31));
        this._joyOrigin = {
          x: rect.left + rect.width / 2,
          y: rect.top + rect.height / 2,
        };
        this._updateJoyFromPoint(e.clientX, e.clientY);
      });

      this.joyZone.addEventListener("pointermove", (e) => {
        if (e.pointerId !== this._joyPointerId) return;
        e.preventDefault();
        this._updateJoyFromPoint(e.clientX, e.clientY);
      });

      const endJoy = (e) => {
        if (e.pointerId !== this._joyPointerId) return;
        e.preventDefault();
        this._resetJoy();
      };
      this.joyZone.addEventListener("pointerup", endJoy);
      this.joyZone.addEventListener("pointercancel", endJoy);
    }

    if (this.touchDashBtn) {
      this.touchDashBtn.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        this.touchDashBtn.classList.add("pressed");
        if (!this.enabled) return;
        const { dx, dy } = this._computeDir();
        this.onSendInput({ type: "input", dx, dy, dash: true, dashDx: dx, dashDy: dy });
      });
      const unpress = () => this.touchDashBtn.classList.remove("pressed");
      this.touchDashBtn.addEventListener("pointerup", unpress);
      this.touchDashBtn.addEventListener("pointercancel", unpress);
      this.touchDashBtn.addEventListener("pointerleave", unpress);
    }

    document.querySelectorAll(".touch-emote-btn").forEach((btn) => {
      btn.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        this.sendEmote(btn.dataset.emote);
      });
    });
  }

  _updateJoyFromPoint(clientX, clientY) {
    const rawX = clientX - this._joyOrigin.x;
    const rawY = clientY - this._joyOrigin.y;
    const dist = Math.hypot(rawX, rawY);
    const maxR = this._joyMaxR;
    const clamped = Math.min(dist, maxR);
    const angle = Math.atan2(rawY, rawX);
    const kx = Math.cos(angle) * clamped;
    const ky = Math.sin(angle) * clamped;

    if (this.joyKnob) {
      this.joyKnob.style.transform = `translate(${Math.round(kx)}px, ${Math.round(ky)}px)`;
    }

    // 14% deadzone so resting thumb won't trigger accidental moves in Red Light!
    if (dist < maxR * 0.14) {
      this.joyDx = 0;
      this.joyDy = 0;
    } else {
      this.joyDx = Math.round(Math.cos(angle) * 100) / 100;
      this.joyDy = Math.round(Math.sin(angle) * 100) / 100;
    }
    this._flushDirIfChanged();
  }

  _resetJoy() {
    this._joyPointerId = null;
    this.joyDx = 0;
    this.joyDy = 0;
    if (this.joyKnob) {
      this.joyKnob.style.transform = "translate(0px, 0px)";
    }
    this._flushDirIfChanged();
  }

  setEnabled(flag) {
    this.enabled = flag;
    if (!flag) {
      this.keys.clear();
      this.joyDx = 0;
      this.joyDy = 0;
      this._joyPointerId = null;
      if (this.joyKnob) this.joyKnob.style.transform = "translate(0px, 0px)";
      this.lastDx = 0;
      this.lastDy = 0;
    }
  }

  updateSelfPosition(x, y) {
    this.myPlayerPos.x = x;
    this.myPlayerPos.y = y;
  }

  _isTypingInField() {
    const tag = document.activeElement?.tagName;
    return tag === "INPUT" || tag === "TEXTAREA";
  }

  _computeDir() {
    if (this.joyDx !== 0 || this.joyDy !== 0) {
      return { dx: this.joyDx, dy: this.joyDy };
    }
    let dx = 0;
    let dy = 0;
    if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) dx -= 1;
    if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) dx += 1;
    if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) dy -= 1;
    if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) dy += 1;
    return { dx, dy };
  }

  _flushDirIfChanged() {
    if (!this.enabled) return;
    const { dx, dy } = this._computeDir();
    if (Math.abs(dx - this.lastDx) > 0.04 || Math.abs(dy - this.lastDy) > 0.04) {
      this.lastDx = dx;
      this.lastDy = dy;
      this.onSendInput({ type: "input", dx, dy });
    }
  }

  _onKeyDown(e) {
    if (!this.enabled || this._isTypingInField()) return;

    const code = e.code;
    if (
      code === "ArrowUp" ||
      code === "ArrowDown" ||
      code === "ArrowLeft" ||
      code === "ArrowRight" ||
      code === "Space"
    ) {
      e.preventDefault();
    }

    if (code === "Space" || code === "ShiftLeft" || code === "ShiftRight") {
      if (!e.repeat) {
        const { dx, dy } = this._computeDir();
        this.onSendInput({ type: "input", dx, dy, dash: true, dashDx: dx, dashDy: dy });
      }
      return;
    }

    if (e.key === "1" || e.key === "2" || e.key === "3" || e.key === "4") {
      if (!e.repeat) {
        this.sendEmote(e.key);
      }
      return;
    }

    this.keys.add(code);
    this._flushDirIfChanged();
  }

  _onKeyUp(e) {
    if (this.keys.has(e.code)) {
      this.keys.delete(e.code);
      this._flushDirIfChanged();
    }
  }

  _onBlur() {
    this.keys.clear();
    this._resetJoy();
    if (this.enabled && (this.lastDx !== 0 || this.lastDy !== 0)) {
      this.lastDx = 0;
      this.lastDy = 0;
      this.onSendInput({ type: "input", dx: 0, dy: 0 });
    }
  }

  _onMouseDown(e) {
    // Ignore touch-emulated mouse clicks when touch controls are active
    if (document.body.classList.contains("touch-mode")) return;
    if (!this.enabled || e.button !== 0) return;
    const rect = this.canvas.getBoundingClientRect();
    const scaleX = 960 / rect.width;
    const scaleY = 600 / rect.height;
    const wx = (e.clientX - rect.left) * scaleX;
    const wy = (e.clientY - rect.top) * scaleY;
    const ddx = wx - this.myPlayerPos.x;
    const ddy = wy - this.myPlayerPos.y;
    const { dx, dy } = this._computeDir();
    this.onSendInput({ type: "input", dx, dy, dash: true, dashDx: ddx, dashDy: ddy });
  }

  sendEmote(key) {
    if (!this.enabled) return;
    this.onSendInput({ type: "input", emote: String(key) });
  }
}
