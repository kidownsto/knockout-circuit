/**
 * Keyboard (WASD / Arrow / Space / Shift / 1-4)
 * + Mouse click directional dash
 * + Multitouch Virtual Joystick & DASH button with bulletproof mobile anti-zoom armor
 *   (blocks double-tap zoom, 2-finger pinch zoom, long-press callout on iOS Safari / Android Chrome / WebViews).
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

    // Multitouch joystick tracking (tracks native Touch.identifier on mobile + PointerId on desktop/pen)
    this.joyZone = document.getElementById("touch-joy-zone");
    this.joyBase = this.joyZone ? this.joyZone.querySelector(".joy-base") : null;
    this.joyKnob = document.getElementById("touch-joy-knob");
    this.touchDashBtn = document.getElementById("btn-touch-dash");
    this._joyTouchId = null;
    this._joyPointerId = null;
    this._dashTouchIds = new Set();
    this._lastDashTouchAt = 0;
    this._lastEmoteTouchAt = 0;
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
    this._bindAntiZoomArmor();
  }

  _triggerDashFromTouch() {
    if (!this.enabled) return;
    const { dx, dy } = this._computeDir();
    this.onSendInput({ type: "input", dx, dy, dash: true, dashDx: dx, dashDy: dy });
  }

  _measureJoyOrigin() {
    const refEl = this.joyBase || this.joyZone;
    if (!refEl) return;
    const rect = refEl.getBoundingClientRect();
    this._joyMaxR = Math.max(24, Math.round(rect.width * 0.31));
    this._joyOrigin = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
  }

  _bindTouchControls() {
    const noPassive = { passive: false };

    // 1. Virtual Circular Joystick (native Touch Events for 100% double-tap/pinch zoom prevention + Pointer fallback)
    if (this.joyZone) {
      this.joyZone.addEventListener(
        "touchstart",
        (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!this.enabled || this._joyTouchId !== null) return;
          const t = e.changedTouches[0];
          if (!t) return;
          this._joyTouchId = t.identifier;
          this._measureJoyOrigin();
          this._updateJoyFromPoint(t.clientX, t.clientY);
        },
        noPassive
      );

      this.joyZone.addEventListener(
        "touchmove",
        (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (this._joyTouchId === null) return;
          for (let i = 0; i < e.changedTouches.length; i++) {
            const t = e.changedTouches[i];
            if (t.identifier === this._joyTouchId) {
              this._updateJoyFromPoint(t.clientX, t.clientY);
              break;
            }
          }
        },
        noPassive
      );

      const endJoyTouch = (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (this._joyTouchId === null) return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          if (e.changedTouches[i].identifier === this._joyTouchId) {
            this._resetJoy();
            break;
          }
        }
      };
      this.joyZone.addEventListener("touchend", endJoyTouch, noPassive);
      this.joyZone.addEventListener("touchcancel", endJoyTouch, noPassive);

      // Non-touch pointer fallback (desktop mouse / stylus testing)
      this.joyZone.addEventListener("pointerdown", (e) => {
        if (e.pointerType === "touch") {
          e.preventDefault();
          return;
        }
        if (!this.enabled || this._joyPointerId !== null) return;
        e.preventDefault();
        this._joyPointerId = e.pointerId;
        try {
          this.joyZone.setPointerCapture(e.pointerId);
        } catch {}
        this._measureJoyOrigin();
        this._updateJoyFromPoint(e.clientX, e.clientY);
      });

      this.joyZone.addEventListener("pointermove", (e) => {
        if (e.pointerType === "touch" || e.pointerId !== this._joyPointerId) return;
        e.preventDefault();
        this._updateJoyFromPoint(e.clientX, e.clientY);
      });

      const endJoyPtr = (e) => {
        if (e.pointerType === "touch" || e.pointerId !== this._joyPointerId) return;
        e.preventDefault();
        this._resetJoy();
      };
      this.joyZone.addEventListener("pointerup", endJoyPtr);
      this.joyZone.addEventListener("pointercancel", endJoyPtr);
      this.joyZone.addEventListener("dblclick", (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
    }

    // 2. DASH Button (explicit touchstart + touchend preventDefault kills rapid-tap double-tap zoom on iOS & Android!)
    if (this.touchDashBtn) {
      this.touchDashBtn.addEventListener(
        "touchstart",
        (e) => {
          e.preventDefault();
          e.stopPropagation();
          this._lastDashTouchAt = performance.now();
          for (let i = 0; i < e.changedTouches.length; i++) {
            this._dashTouchIds.add(e.changedTouches[i].identifier);
          }
          this.touchDashBtn.classList.add("pressed");
          this._triggerDashFromTouch();
        },
        noPassive
      );

      this.touchDashBtn.addEventListener(
        "touchmove",
        (e) => {
          e.preventDefault();
          e.stopPropagation();
        },
        noPassive
      );

      const endDashTouch = (e) => {
        e.preventDefault();
        e.stopPropagation();
        for (let i = 0; i < e.changedTouches.length; i++) {
          this._dashTouchIds.delete(e.changedTouches[i].identifier);
        }
        if (this._dashTouchIds.size === 0) {
          this.touchDashBtn.classList.remove("pressed");
        }
      };
      this.touchDashBtn.addEventListener("touchend", endDashTouch, noPassive);
      this.touchDashBtn.addEventListener("touchcancel", endDashTouch, noPassive);

      // Non-touch pointer fallback (mouse / pen)
      this.touchDashBtn.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        if (e.pointerType === "touch" || performance.now() - this._lastDashTouchAt < 500) return;
        this.touchDashBtn.classList.add("pressed");
        this._triggerDashFromTouch();
      });
      const unpressPtr = (e) => {
        if (e.pointerType === "touch") return;
        this.touchDashBtn.classList.remove("pressed");
      };
      this.touchDashBtn.addEventListener("pointerup", unpressPtr);
      this.touchDashBtn.addEventListener("pointercancel", unpressPtr);
      this.touchDashBtn.addEventListener("pointerleave", unpressPtr);

      // Block synthetic click / dblclick zoom on rapid tapping
      this.touchDashBtn.addEventListener("dblclick", (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
      this.touchDashBtn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
    }

    // 3. Mini Touch Emotes (same anti-double-tap-zoom protection)
    document.querySelectorAll(".touch-emote-btn").forEach((btn) => {
      btn.addEventListener(
        "touchstart",
        (e) => {
          e.preventDefault();
          e.stopPropagation();
          this._lastEmoteTouchAt = performance.now();
          this.sendEmote(btn.dataset.emote);
        },
        noPassive
      );
      btn.addEventListener(
        "touchend",
        (e) => {
          e.preventDefault();
          e.stopPropagation();
        },
        noPassive
      );
      btn.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        if (e.pointerType === "touch" || performance.now() - this._lastEmoteTouchAt < 500) return;
        this.sendEmote(btn.dataset.emote);
      });
      btn.addEventListener("dblclick", (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
    });
  }

  _bindAntiZoomArmor() {
    const noPassive = { passive: false };
    const viewGame = document.getElementById("view-game");
    const stage = document.querySelector(".canvas-stage");
    const touchControls = document.getElementById("touch-controls");

    // Block stray rapid taps & 2-finger pinch zooms directly on the arena canvas stage
    if (stage) {
      const eatCanvasTouch = (e) => {
        e.preventDefault();
      };
      stage.addEventListener("touchstart", eatCanvasTouch, noPassive);
      stage.addEventListener("touchmove", eatCanvasTouch, noPassive);
      stage.addEventListener("touchend", eatCanvasTouch, noPassive);
      stage.addEventListener("touchcancel", eatCanvasTouch, noPassive);
      stage.addEventListener("dblclick", eatCanvasTouch);
      stage.addEventListener("contextmenu", eatCanvasTouch);
    }

    // Block long-press context menu on virtual touch controls
    if (touchControls) {
      touchControls.addEventListener("contextmenu", (e) => e.preventDefault());
    }

    // iOS Safari proprietary pinch-zoom gesture events + rapid double-tap shield inside #view-game
    if (viewGame) {
      let lastNonHudTouchEnd = 0;

      const blockGesture = (e) => {
        e.preventDefault();
      };
      viewGame.addEventListener("gesturestart", blockGesture, noPassive);
      viewGame.addEventListener("gesturechange", blockGesture, noPassive);
      viewGame.addEventListener("gestureend", blockGesture, noPassive);
      viewGame.addEventListener("dblclick", blockGesture, noPassive);

      // Catch any multi-finger touch or rapid double-tap anywhere in #view-game outside top HUD buttons
      viewGame.addEventListener(
        "touchstart",
        (e) => {
          if (e.target.closest(".game-hud-top")) return;
          if (e.touches.length > 1) {
            e.preventDefault();
          }
        },
        noPassive
      );

      viewGame.addEventListener(
        "touchend",
        (e) => {
          if (e.target.closest(".game-hud-top")) return;
          const now = performance.now();
          if (now - lastNonHudTouchEnd <= 350) {
            e.preventDefault();
          }
          lastNonHudTouchEnd = now;
        },
        noPassive
      );
    }

    // Global iOS Safari gesture shield whenever game view is active (catches pinch starting near edges)
    const blockDocGesture = (e) => {
      if (viewGame && viewGame.classList.contains("active")) {
        e.preventDefault();
      }
    };
    document.addEventListener("gesturestart", blockDocGesture, noPassive);
    document.addEventListener("gesturechange", blockDocGesture, noPassive);
    document.addEventListener("gestureend", blockDocGesture, noPassive);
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
    this._joyTouchId = null;
    this._joyPointerId = null;
    this.joyDx = 0;
    this.joyDy = 0;
    if (this.joyKnob) {
      this.joyKnob.style.transform = "translate(0px, 0px)";
    }
    this._flushDirIfChanged();
  }

  setEnabled(flag) {
    const wasEnabled = this.enabled;
    this.enabled = flag;
    if (!flag) {
      const hadDir = this.lastDx !== 0 || this.lastDy !== 0;
      this.keys.clear();
      this.joyDx = 0;
      this.joyDy = 0;
      this._joyTouchId = null;
      this._joyPointerId = null;
      this._dashTouchIds.clear();
      if (this.touchDashBtn) this.touchDashBtn.classList.remove("pressed");
      if (this.joyKnob) this.joyKnob.style.transform = "translate(0px, 0px)";
      this.lastDx = 0;
      this.lastDy = 0;
      if (wasEnabled && hadDir) {
        this.onSendInput({ type: "input", dx: 0, dy: 0 });
      }
    } else if (!wasEnabled) {
      // Fresh round start: ensure server stays at zero unless player is actively holding a control right now
      this.lastDx = 0;
      this.lastDy = 0;
      this._flushDirIfChanged();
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
    this._dashTouchIds.clear();
    if (this.touchDashBtn) this.touchDashBtn.classList.remove("pressed");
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
