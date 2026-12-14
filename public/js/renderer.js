/**
 * 16-bit Retro Pixel-Art 60fps Canvas Renderer (960x600 virtual arena).
 * Features animated walking/running/dashing pixel characters, pixel-art maps,
 * square pixel particles, and crisp pixel-grid aesthetics.
 */
import { sprites } from "./sprites.js";

const WORLD_W = 960;
const WORLD_H = 600;
const PIXEL_FONT = '"DungGeunMo", "Press Start 2P", "Malgun Gothic", monospace';

// Static retro starfield for Hex Drop void
const STARS = Array.from({ length: 65 }, (_, i) => ({
  x: (i * 157 + 43) % WORLD_W,
  y: (i * 97 + 29) % WORLD_H,
  size: i % 3 === 0 ? 4 : 2,
  phase: i * 0.7,
}));

export class ArenaRenderer {
  constructor(canvas, sound) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.sound = sound;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = WORLD_W * this.dpr;
    this.canvas.height = WORLD_H * this.dpr;

    this.myId = null;
    this.tick = null;
    this.prevPlayers = new Map();
    this.currPlayers = new Map();
    this.prevMonster = null;
    this.currMonster = null;
    this.animState = new Map(); // pid -> { phase, facingLeft, dustCd }
    this.lastTickAt = performance.now();

    this.particles = [];
    this.rings = [];
    this.shake = 0;
    this._running = false;
    this._lastFrameAt = performance.now();
    this._raf = this._raf.bind(this);
  }

  setMyId(id) {
    this.myId = id;
  }

  start() {
    if (this._running) return;
    this._running = true;
    this._lastFrameAt = performance.now();
    requestAnimationFrame(this._raf);
  }

  stop() {
    this._running = false;
  }

  resetVisuals() {
    this.particles = [];
    this.rings = [];
    this.prevPlayers.clear();
    this.currPlayers.clear();
    this.prevMonster = null;
    this.currMonster = null;
    this.animState.clear();
    this.shake = 0;
  }

  pushTick(tick) {
    this.prevPlayers.clear();
    for (const [pid, p] of this.currPlayers.entries()) {
      this.prevPlayers.set(pid, { x: p.x, y: p.y, r: p.r });
    }
    this.currPlayers.clear();
    for (const p of tick.players || []) {
      this.currPlayers.set(p.id, p);
      if (!this.animState.has(p.id)) {
        this.animState.set(p.id, { phase: 0, facingLeft: p.fx < 0, dustCd: 0 });
      }
    }

    if (this.tick && this.tick.gameId !== tick.gameId) {
      this.particles = [];
      this.rings = [];
      this.prevMonster = null;
      this.currMonster = null;
    }

    if (tick.map && tick.map.monster) {
      this.prevMonster = this.currMonster
        ? { x: this.currMonster.x, y: this.currMonster.y }
        : { x: tick.map.monster.x, y: tick.map.monster.y };
      this.currMonster = tick.map.monster;
    } else {
      this.prevMonster = null;
      this.currMonster = null;
    }

    this.tick = tick;
    this.lastTickAt = performance.now();
    this._handleEvents(tick.events || []);
  }

  _handleEvents(events) {
    for (const ev of events) {
      switch (ev.type) {
        case "dash":
          this.rings.push({ x: ev.x, y: ev.y, r: 10, maxR: 38, color: "#4dabf7", life: 0.24, maxLife: 0.24 });
          this._burst(ev.x, ev.y, "#a5d8ff", 8, 125);
          if (ev.pid === this.myId) this.sound.dash();
          break;
        case "bump":
          this._burst(ev.x, ev.y, "#ffcc00", ev.heavy ? 14 : 6, ev.heavy ? 220 : 110);
          this.rings.push({ x: ev.x, y: ev.y, r: 8, maxR: 48, color: "#ffcc00", life: 0.22, maxLife: 0.22 });
          if (ev.heavy) this.shake = Math.max(this.shake, 7);
          this.sound.bump(ev.heavy);
          break;
        case "ko":
          this._burst(ev.x, ev.y, "#ff3b5c", 22, 240);
          this.rings.push({ x: ev.x, y: ev.y, r: 12, maxR: 70, color: "#ff3b5c", life: 0.4, maxLife: 0.4 });
          this.shake = Math.max(this.shake, 8);
          this.sound.ko();
          break;
        case "tile_break":
          this._burst(ev.x, ev.y, "#ff922b", 9, 115);
          break;
        case "powerup":
          this._burst(ev.x, ev.y, "#ffcc00", 16, 190);
          this.rings.push({ x: ev.x, y: ev.y, r: 10, maxR: 54, color: "#ffcc00", life: 0.34, maxLife: 0.34 });
          this.sound.powerup();
          break;
        case "portal":
          this._burst(ev.fx, ev.fy, "#c084fc", 18, 200);
          this.rings.push({ x: ev.fx, y: ev.fy, r: 8, maxR: 54, color: "#a855f7", life: 0.34, maxLife: 0.34 });
          this._burst(ev.tx, ev.ty, "#38bdf8", 22, 220);
          this.rings.push({ x: ev.tx, y: ev.ty, r: 10, maxR: 60, color: "#38bdf8", life: 0.36, maxLife: 0.36 });
          this.sound.portal();
          break;
        case "light":
          this.sound.light(ev.state);
          break;
        case "zap":
          this._burst(ev.x, ev.y, "#ff3b5c", 18, 240);
          this.shake = Math.max(this.shake, 7);
          this.sound.zap();
          break;
        case "finish":
          this._burst(ev.x, ev.y, "#69db7c", 24, 230);
          this.sound.finish();
          break;
        case "laser_fire":
          this.shake = Math.max(this.shake, 4.5);
          this.sound.laser();
          break;
        case "meteor_hit":
          this._burst(ev.x, ev.y, "#ff922b", 22, 250);
          this.rings.push({ x: ev.x, y: ev.y, r: 14, maxR: (ev.r || 50) * 1.35, color: "#ff922b", life: 0.34, maxLife: 0.34 });
          this.shake = Math.max(this.shake, 7);
          this.sound.meteor();
          break;
        case "shield_break":
          this._burst(ev.x, ev.y, "#4dabf7", 16, 200);
          this.rings.push({ x: ev.x, y: ev.y, r: 10, maxR: 50, color: "#4dabf7", life: 0.3, maxLife: 0.3 });
          this.shake = Math.max(this.shake, 6);
          this.sound.shieldBreak();
          break;
        case "crown_steal":
          this._burst(ev.x, ev.y, "#ffcc00", 22, 230);
          this.rings.push({ x: ev.x, y: ev.y, r: 12, maxR: 66, color: "#ffcc00", life: 0.38, maxLife: 0.38 });
          this.shake = Math.max(this.shake, 5);
          this.sound.crown();
          break;
        case "fever":
          this.shake = Math.max(this.shake, 6);
          this.sound.powerup();
          break;
        case "chairs_open":
          this.sound.chairsOpen();
          break;
        case "chair_tick":
          this.sound.countdown(false);
          break;
        case "judge":
          this.shake = Math.max(this.shake, 8);
          this.sound.judgeZap();
          break;
        case "monster_roar":
          this._burst(ev.x, ev.y, "#ff3b5c", 16, 180);
          this.rings.push({ x: ev.x, y: ev.y, r: 16, maxR: 84, color: "#ff3b5c", life: 0.36, maxLife: 0.36 });
          this.shake = Math.max(this.shake, 5);
          this.sound.monsterRoar();
          break;
        case "monster_crash":
          this._burst(ev.x, ev.y, "#ffcc00", 24, 240);
          this.rings.push({ x: ev.x, y: ev.y, r: 16, maxR: 78, color: "#ffcc00", life: 0.38, maxLife: 0.38 });
          this.shake = Math.max(this.shake, 9);
          this.sound.monsterCrash();
          break;
        case "round_start":
          this.sound.countdown(true);
          break;
        default:
          break;
      }
    }
  }

  _burst(x, y, color, count, speed) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = speed * (0.35 + Math.random() * 0.75);
      const life = 0.24 + Math.random() * 0.32;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: Math.random() < 0.5 ? 4 : 6,
        color,
        life,
        maxLife: life,
      });
    }
  }

  _spawnStepDust(x, y, color = "#cbd5e1") {
    this.particles.push({
      x: x + (Math.random() - 0.5) * 10,
      y: y + 10,
      vx: (Math.random() - 0.5) * 28,
      vy: -14 - Math.random() * 18,
      size: 4,
      color,
      life: 0.22,
      maxLife: 0.22,
    });
  }

  _raf(now) {
    if (!this._running) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - this._lastFrameAt) / 1000));
    this._lastFrameAt = now;
    this._updateEffects(dt);
    this._draw(now);
    requestAnimationFrame(this._raf);
  }

  _updateEffects(dt) {
    this.shake = Math.max(0, this.shake - dt * 28);

    // Advance character walking / running leg cycles
    if (this.tick && this.tick.players) {
      for (const p of this.tick.players) {
        let st = this.animState.get(p.id);
        if (!st) {
          st = { phase: 0, facingLeft: p.fx < 0, dustCd: 0 };
          this.animState.set(p.id, st);
        }
        if (Math.abs(p.vx) > 8) {
          st.facingLeft = p.vx < 0;
        } else if (Math.abs(p.fx) > 0.25) {
          st.facingLeft = p.fx < 0;
        }

        const speed = Math.hypot(p.vx, p.vy);
        if (p.alive && speed > 16) {
          st.phase += dt * (5.2 + speed * 0.042);
          st.dustCd -= dt;
          if (st.dustCd <= 0) {
            st.dustCd = p.dashing ? 0.05 : 0.18;
            this._spawnStepDust(p.x, p.y, p.dashing ? "#74c0fc" : "#d8dee9");
          }
        } else {
          st.phase = 0;
        }
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= Math.exp(-5.5 * dt);
      pt.vy *= Math.exp(-5.5 * dt);
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const rg = this.rings[i];
      rg.life -= dt;
      if (rg.life <= 0) {
        this.rings.splice(i, 1);
      }
    }
  }

  _interpPos(p, alpha) {
    const prev = this.prevPlayers.get(p.id);
    if (!prev) return { x: p.x, y: p.y };
    if (Math.hypot(p.x - prev.x, p.y - prev.y) > 125) {
      return { x: p.x, y: p.y };
    }
    return {
      x: prev.x + (p.x - prev.x) * alpha,
      y: prev.y + (p.y - prev.y) * alpha,
    };
  }

  _draw(now) {
    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;

    ctx.fillStyle = "#120d1d";
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    if (!this.tick) {
      ctx.restore();
      return;
    }

    // Crisp integer pixel shake
    if (this.shake > 0.4) {
      const sx = Math.round((Math.random() - 0.5) * this.shake * 2);
      const sy = Math.round((Math.random() - 0.5) * this.shake * 2);
      ctx.translate(sx, sy);
    }

    const alpha = Math.min(1, Math.max(0, (now - this.lastTickAt) / 36));
    const map = this.tick.map || {};
    const gameId = this.tick.gameId;

    // 1. Retro Map Layer
    if (gameId === "hex_drop") this._drawHexMap(ctx, map, now);
    else if (gameId === "sumo_ring") this._drawSumoMap(ctx, map, now);
    else if (gameId === "red_light") this._drawRedLightMap(ctx, map, now);
    else if (gameId === "laser_grid") this._drawLaserMap(ctx, map, now);
    else if (gameId === "crown_keep") this._drawCrownMap(ctx, map, now);
    else if (gameId === "safe_zone") this._drawSafeZoneMap(ctx, map, now);
    else if (gameId === "monster_chase") this._drawMonsterChaseMap(ctx, map, now);

    // 2. Retro Pixel Shockwave Boxes
    for (const rg of this.rings) {
      const t = 1 - rg.life / rg.maxLife;
      const r = Math.round(rg.r + (rg.maxR - rg.r) * t);
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - t) * 0.9;
      ctx.strokeStyle = rg.color;
      ctx.lineWidth = 3;
      ctx.strokeRect(Math.round(rg.x - r), Math.round(rg.y - r), r * 2, r * 2);
      ctx.restore();
    }

    // 3. Draw animated pixel characters (sorted by Y for clean retro 2.5D depth!)
    const players = [...(this.tick.players || [])].sort((a, b) => {
      if (a.alive !== b.alive) return a.alive ? 1 : -1;
      return a.y - b.y;
    });
    for (const p of players) {
      if (!p.alive && p.fall >= 1) continue;
      const pos = this._interpPos(p, alpha);
      this._drawPlayer(ctx, p, pos.x, pos.y, now, gameId);
    }

    // 4. Foreground effects (active lasers, zaps, dropped pixel crown, boss monster)
    if (gameId === "laser_grid") this._drawLaserForeground(ctx, map);
    if (gameId === "red_light") this._drawRedLightForeground(ctx, map);
    if (gameId === "crown_keep") this._drawCrownForeground(ctx, map, now);
    if (gameId === "monster_chase") this._drawMonsterForeground(ctx, map, alpha, now);

    // 5. Crisp square pixel particles
    for (const pt of this.particles) {
      const ratio = Math.max(0, pt.life / pt.maxLife);
      const sz = Math.max(2, Math.round(pt.size * (0.4 + 0.6 * ratio)));
      ctx.save();
      ctx.globalAlpha = ratio;
      ctx.fillStyle = pt.color;
      ctx.fillRect(Math.round(pt.x - sz / 2), Math.round(pt.y - sz / 2), sz, sz);
      ctx.restore();
    }

    // Subtle retro scanlines over canvas for authentic arcade CRT charm
    ctx.fillStyle = "rgba(0, 0, 0, 0.07)";
    for (let y = 0; y < WORLD_H; y += 4) {
      ctx.fillRect(0, y, WORLD_W, 1);
    }

    ctx.restore();
  }

  // ==================== 16-BIT RETRO MAP RENDERERS ====================

  _drawHexMap(ctx, map, now) {
    // Deep 16-bit space sky with twinkling pixel stars
    ctx.fillStyle = "#120c22";
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);
    for (const st of STARS) {
      const blink = Math.sin(now * 0.004 + st.phase) > -0.2;
      if (!blink) continue;
      ctx.fillStyle = st.size === 4 ? "#a5d8ff" : "#5e5285";
      ctx.fillRect(st.x, st.y, st.size, st.size);
    }

    const R = (map.hexR || 26.5) - 1.6;
    const crackDur = map.crackDur || 1.35;
    const tiles = map.tiles || [];

    for (const [x, y, state, timer] of tiles) {
      ctx.save();
      let ox = Math.round(x);
      let oy = Math.round(y);
      let topFill = "#2b4f82";
      let sideFill = "#182d4d";
      let rimColor = "#66a8f5";

      if (state === 1) {
        const urgency = Math.max(0, Math.min(1, 1 - timer / crackDur));
        if (urgency > 0.65) {
          ox += Math.round((Math.random() - 0.5) * 4);
          oy += Math.round((Math.random() - 0.5) * 4);
          topFill = "#e03131";
          sideFill = "#801515";
          rimColor = "#ffc9c9";
        } else if (urgency > 0.32) {
          ox += Math.round((Math.random() - 0.5) * 2);
          topFill = "#f76707";
          sideFill = "#9c3d00";
          rimColor = "#ffd8a8";
        } else {
          topFill = "#f59f00";
          sideFill = "#9e6200";
          rimColor = "#fff3bf";
        }
      }

      // 3D retro platform lip (depth block underneath)
      this._hexPath(ctx, ox, oy + 5, R);
      ctx.fillStyle = sideFill;
      ctx.fill();
      ctx.strokeStyle = "#0e0818";
      ctx.lineWidth = 2;
      ctx.stroke();

      // Main hex top surface
      this._hexPath(ctx, ox, oy, R);
      ctx.fillStyle = topFill;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = rimColor;
      ctx.stroke();

      // Pixel center stud or crack pixel blocks
      if (state === 0) {
        ctx.fillStyle = "rgba(255, 255, 255, 0.14)";
        ctx.fillRect(ox - 4, oy - 4, 8, 4);
      } else {
        ctx.fillStyle = "#180d24";
        ctx.fillRect(ox - 6, oy - 4, 4, 3);
        ctx.fillRect(ox - 2, oy - 1, 5, 3);
        ctx.fillRect(ox + 3, oy - 5, 4, 3);
        ctx.fillRect(ox - 1, oy + 2, 3, 5);
      }
      ctx.restore();
    }
  }

  _hexPath(ctx, cx, cy, r) {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const ang = (Math.PI / 180) * (60 * i - 30);
      const px = Math.round(cx + r * Math.cos(ang));
      const py = Math.round(cy + r * Math.sin(ang));
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  _drawSumoMap(ctx, map, now) {
    const cx = Math.round(map.cx || WORLD_W / 2);
    const cy = Math.round(map.cy || WORLD_H / 2);
    const rad = Math.round(map.radius || 250);
    const initR = Math.round(map.initialRadius || 255);

    // 16-bit Pixel Lava Sea backdrop
    ctx.fillStyle = "#5c1118";
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);
    const tile = 32;
    const shift = Math.floor(now * 0.012) % tile;
    for (let y = 0; y < WORLD_H; y += tile) {
      for (let x = 0; x < WORLD_W; x += tile) {
        const checker = ((x / tile + y / tile) & 1) === 0;
        ctx.fillStyle = checker ? "#7a1620" : "#66121b";
        ctx.fillRect(x, y, tile, tile);
        // Animated lava pixel highlights
        if (((x * 3 + y * 5) % 96) === 0) {
          ctx.fillStyle = "#ff6b35";
          ctx.fillRect(x + ((shift + 6) % 24), y + 10, 10, 4);
          ctx.fillStyle = "#ffcc00";
          ctx.fillRect(x + ((shift + 8) % 24), y + 10, 4, 2);
        }
      }
    }

    // Ghost initial boundary
    ctx.save();
    ctx.setLineDash([8, 8]);
    ctx.strokeStyle = "rgba(255, 204, 0, 0.35)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, initR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // 3D Stone Cliff under Sumo Ring
    ctx.fillStyle = "#1c192b";
    ctx.beginPath();
    ctx.arc(cx, cy + 10, rad + 3, 0, Math.PI * 2);
    ctx.fill();

    // Stone Tile Platform (clipped)
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.clip();

    ctx.fillStyle = "#363352";
    ctx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
    // Retro stone checker grid
    for (let y = cy - rad; y < cy + rad; y += 32) {
      for (let x = cx - rad; x < cx + rad; x += 32) {
        const gx = Math.floor(x / 32);
        const gy = Math.floor(y / 32);
        ctx.fillStyle = (gx + gy) % 2 === 0 ? "#3f3b5e" : "#332f4f";
        ctx.fillRect(gx * 32, gy * 32, 32, 32);
        ctx.fillStyle = "rgba(255,255,255,0.05)";
        ctx.fillRect(gx * 32, gy * 32, 32, 2);
      }
    }
    ctx.restore();

    // Bold pixel-arcade ring border
    ctx.strokeStyle = "#120c1c";
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = map.shrinking ? "#ff3b5c" : "#ffcc00";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(cx, cy, rad - 1, 0, Math.PI * 2);
    ctx.stroke();

    // Center Dohyo lines
    ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, Math.round(rad * 0.5), 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "rgba(255, 255, 255, 0.25)";
    ctx.fillRect(cx - 22, cy - 2, 44, 4);
    ctx.fillRect(cx - 2, cy - 22, 4, 44);

    // Pixel Power Orbs
    for (const orb of map.orbs || []) {
      const bob = Math.round(Math.sin(now * 0.008) * 3);
      ctx.drawImage(sprites.orb, Math.round(orb.x - 16), Math.round(orb.y - 16 + bob), 32, 32);
    }
  }

  _drawRedLightMap(ctx, map, now) {
    const startX = Math.round(map.startX || 85);
    const cpX = Math.round(map.checkpointX || 475);
    const finishX = Math.round(map.finishX || 865);
    const topY = Math.round(map.topY || 65);
    const botY = Math.round(map.bottomY || 535);
    const light = map.light || "GREEN";

    // 16-bit Pixel Grass border field
    ctx.fillStyle = "#2b6e3f";
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);
    for (let y = 0; y < WORLD_H; y += 24) {
      for (let x = 0; x < WORLD_W; x += 24) {
        if (((x / 24 + y / 24) & 1) === 0) {
          ctx.fillStyle = "#245d35";
          ctx.fillRect(x, y, 24, 24);
        }
        if ((x * 7 + y * 13) % 120 === 0) {
          ctx.fillStyle = "#51cf66";
          ctx.fillRect(x + 6, y + 8, 4, 4);
        }
      }
    }

    // Track Dirt/Sand Playground Floor
    ctx.fillStyle = "#d9a066";
    ctx.fillRect(44, topY, WORLD_W - 84, botY - topY);
    for (let y = topY; y < botY; y += 32) {
      for (let x = 44; x < WORLD_W - 40; x += 32) {
        if (((Math.floor(x / 32) + Math.floor(y / 32)) & 1) === 0) {
          ctx.fillStyle = "#cf9357";
          ctx.fillRect(x, y, 32, Math.min(32, botY - y));
        }
      }
    }

    // Track lane white chalk lines
    ctx.fillStyle = "rgba(255, 255, 255, 0.3)";
    for (let y = topY + 58; y < botY - 20; y += 58) {
      ctx.fillRect(48, y, finishX - 48, 2);
    }

    // Crisp dark pixel border around playground
    ctx.strokeStyle = "#120c1c";
    ctx.lineWidth = 6;
    ctx.strokeRect(44, topY, WORLD_W - 84, botY - topY);
    ctx.strokeStyle = light === "RED" ? "#ff3b5c" : light === "YELLOW" ? "#ffcc00" : "#51cf66";
    ctx.lineWidth = 3;
    ctx.strokeRect(44, topY, WORLD_W - 84, botY - topY);

    // Retro Arcade Signal Banner at top center
    const bannerColor = light === "RED" ? "#ff3b5c" : light === "YELLOW" ? "#ffcc00" : "#51cf66";
    const bannerText =
      light === "RED"
        ? "■ RED LIGHT - 멈춰! ■"
        : light === "YELLOW"
        ? "▲ YELLOW - 곧 돌아봅니다! ▲"
        : "▶ GREEN LIGHT - 전진! ▶";
    ctx.fillStyle = "#141020";
    ctx.fillRect(WORLD_W / 2 - 190, 10, 380, 38);
    ctx.strokeStyle = "#08050f";
    ctx.lineWidth = 6;
    ctx.strokeRect(WORLD_W / 2 - 190, 10, 380, 38);
    ctx.strokeStyle = bannerColor;
    ctx.lineWidth = 3;
    ctx.strokeRect(WORLD_W / 2 - 190, 10, 380, 38);
    ctx.fillStyle = bannerColor;
    ctx.font = `bold 15px ${PIXEL_FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(bannerText, WORLD_W / 2, 29);

    // Start line
    ctx.fillStyle = "#339af0";
    ctx.fillRect(startX - 2, topY + 2, 4, botY - topY - 4);

    // Checkpoint line (50%)
    for (let y = topY + 6; y < botY - 6; y += 16) {
      ctx.fillStyle = "#ffcc00";
      ctx.fillRect(cpX - 2, y, 4, 8);
    }
    ctx.fillStyle = "#141020";
    ctx.fillRect(cpX - 42, botY + 8, 84, 20);
    ctx.fillStyle = "#ffcc00";
    ctx.font = `bold 11px ${PIXEL_FONT}`;
    ctx.fillText("SAVE 50%", cpX, botY + 18);

    // Pixel checkerboard finish line
    const sq = 16;
    for (let y = topY; y < botY; y += sq) {
      const idx = Math.floor((y - topY) / sq);
      ctx.fillStyle = idx % 2 === 0 ? "#ffffff" : "#141020";
      ctx.fillRect(finishX, y, sq, Math.min(sq, botY - y));
      ctx.fillStyle = idx % 2 === 0 ? "#141020" : "#ffffff";
      ctx.fillRect(finishX + sq, y, sq, Math.min(sq, botY - y));
    }

    // Red scanner sweep overlay
    if (light === "RED") {
      ctx.save();
      ctx.fillStyle = "rgba(255, 59, 92, 0.22)";
      ctx.beginPath();
      ctx.moveTo(WORLD_W - 28, WORLD_H / 2);
      ctx.lineTo(44, topY);
      ctx.lineTo(44, botY);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 16-bit Pixel Watcher Robot on far right
    const watcherSpr = sprites.watchers[light] || sprites.watchers.GREEN;
    ctx.drawImage(watcherSpr, WORLD_W - 56, Math.round(WORLD_H / 2 - 28), 56, 56);

    // Pixel Stone Pillars
    for (const pil of map.pillars || []) {
      this._drawPixelPillar(ctx, pil.x, pil.y, pil.r);
    }
  }

  _drawSafeZoneMap(ctx, map, now) {
    const [l, t, r, b] = map.bounds || [54, 62, 906, 554];
    const stage = map.stage || "MUSIC";
    const wave = map.wave || 1;
    const timer = map.stageTimer ?? 0;

    ctx.fillStyle = "#120c1e";
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // 16-bit Retro Party Dance Floor!
    const tile = 32;
    const beat = Math.floor(now / 260);
    for (let y = t; y < b; y += tile) {
      for (let x = l; x < r; x += tile) {
        const gx = Math.floor(x / tile);
        const gy = Math.floor(y / tile);
        const even = ((gx + gy) & 1) === 0;
        let col;
        if (stage === "JUDGE") {
          // Electrified red danger floor outside safe chairs!
          col = (gx + gy + beat) % 2 === 0 ? "#7a1426" : "#5c0e1c";
        } else if (stage === "MUSIC") {
          // Subtle musical party-tile pulse
          const pulse = (gx * 3 + gy * 5 + beat) % 11 === 0;
          col = pulse ? "#362b5c" : even ? "#241d3d" : "#1d1733";
        } else {
          col = even ? "#212642" : "#1a1f36";
        }
        ctx.fillStyle = col;
        ctx.fillRect(x, y, Math.min(tile, r - x), Math.min(tile, b - y));
      }
    }

    // Center decorative musical note emblem during MUSIC
    if (stage === "MUSIC") {
      const cx = Math.round((l + r) / 2);
      const cy = Math.round((t + b) / 2);
      const bob = Math.round(Math.sin(now * 0.008) * 5);
      ctx.fillStyle = "rgba(132, 94, 247, 0.16)";
      ctx.fillRect(cx - 56, cy - 56, 112, 112);
      ctx.strokeStyle = "#845ef7";
      ctx.lineWidth = 3;
      ctx.strokeRect(cx - 56, cy - 56, 112, 112);
      ctx.fillStyle = "#d0bfff";
      ctx.font = `bold 36px ${PIXEL_FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("♪", cx, cy + bob);
    }

    // Arena frame
    const frameCol = stage === "JUDGE" ? "#ff3b5c" : stage === "SCRAMBLE" ? "#ffcc00" : "#845ef7";
    ctx.strokeStyle = "#0a0612";
    ctx.lineWidth = 8;
    ctx.strokeRect(l, t, r - l, b - t);
    ctx.strokeStyle = frameCol;
    ctx.lineWidth = 4;
    ctx.strokeRect(l, t, r - l, b - t);

    // Top-center Retro Arcade Status Banner
    let bannerText;
    let bannerCol;
    if (stage === "MUSIC") {
      bannerText = `♪ WAVE ${wave} — 음악 중! (곧 의자 ${map.nextChairs || 1}개 등장) ♪`;
      bannerCol = "#d0bfff";
    } else if (stage === "SCRAMBLE") {
      bannerText = `🪑 의자 ${(map.chairs || []).length}개 오픈! 남은 시간 ${timer.toFixed(1)}초`;
      bannerCol = timer <= 1.6 ? "#ff3b5c" : "#ffcc00";
    } else {
      bannerText = `⚡ WAVE ${wave} 심판! 의자 밖 전원 탈락! ⚡`;
      bannerCol = "#ff3b5c";
    }
    ctx.fillStyle = "#141020";
    ctx.fillRect(WORLD_W / 2 - 220, 10, 440, 38);
    ctx.strokeStyle = "#08050f";
    ctx.lineWidth = 6;
    ctx.strokeRect(WORLD_W / 2 - 220, 10, 440, 38);
    ctx.strokeStyle = bannerCol;
    ctx.lineWidth = 3;
    ctx.strokeRect(WORLD_W / 2 - 220, 10, 440, 38);
    ctx.fillStyle = bannerCol;
    ctx.font = `bold 15px ${PIXEL_FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(bannerText, WORLD_W / 2, 29);

    // Draw Safe Zone Chairs!
    const blink = Math.floor(now / 150) % 2 === 0;
    for (const ch of map.chairs || []) {
      const cx = Math.round(ch.x);
      const cy = Math.round(ch.y);
      const cr = Math.round(ch.r);
      const isMine = ch.occupantId === this.myId;

      let fillCol = "rgba(255, 204, 0, 0.16)";
      let rimCol = blink ? "#ffcc00" : "#ffd43b";
      let tag = "OPEN";

      if (stage === "JUDGE") {
        fillCol = "rgba(56, 217, 169, 0.34)";
        rimCol = "#38d9a9";
        tag = ch.occupied ? "SAFE!" : "EMPTY";
      } else if (ch.contested) {
        fillCol = "rgba(255, 107, 53, 0.32)";
        rimCol = blink ? "#ff3b5c" : "#ff922b";
        tag = "FIGHT!";
      } else if (ch.occupied) {
        fillCol = isMine ? "rgba(56, 217, 169, 0.32)" : "rgba(77, 171, 247, 0.24)";
        rimCol = isMine ? "#38d9a9" : "#4dabf7";
        tag = isMine ? "★ SAFE" : "TAKEN";
      }

      // Square retro safe-zone pad
      ctx.fillStyle = fillCol;
      ctx.fillRect(cx - cr, cy - cr, cr * 2, cr * 2);
      ctx.strokeStyle = "#120c1c";
      ctx.lineWidth = 6;
      ctx.strokeRect(cx - cr, cy - cr, cr * 2, cr * 2);
      ctx.strokeStyle = rimCol;
      ctx.lineWidth = 3;
      ctx.strokeRect(cx - cr, cy - cr, cr * 2, cr * 2);

      // Corner pixel brackets
      ctx.fillStyle = rimCol;
      ctx.fillRect(cx - cr - 2, cy - cr - 2, 8, 8);
      ctx.fillRect(cx + cr - 6, cy - cr - 2, 8, 8);
      ctx.fillRect(cx - cr - 2, cy + cr - 6, 8, 8);
      ctx.fillRect(cx + cr - 6, cy + cr - 6, 8, 8);

      // 16-bit Pixel Chair sprite centered inside safe zone
      ctx.drawImage(sprites.chair, cx - 18, cy - 18, 36, 36);

      // Status micro-label underneath chair pad
      ctx.fillStyle = "#120c1c";
      ctx.fillRect(cx - 26, cy + cr + 3, 52, 15);
      ctx.fillStyle = rimCol;
      ctx.font = `bold 10.5px ${PIXEL_FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(tag, cx, cy + cr + 11);
    }
  }

  _drawMonsterChaseMap(ctx, map, now) {
    const [l, t, r, b] = map.bounds || [36, 58, 924, 564];
    const rage = map.rage || 1;
    const m = map.monster;

    ctx.fillStyle = rage >= 4 ? "#1f0912" : "#110c1a";
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // 16-bit Dark Stone Dungeon Floor
    const tile = 32;
    for (let y = t; y < b; y += tile) {
      for (let x = l; x < r; x += tile) {
        const even = ((Math.floor(x / tile) + Math.floor(y / tile)) & 1) === 0;
        ctx.fillStyle = rage >= 4
          ? even ? "#2d1a24" : "#25141d"
          : even ? "#212136" : "#1a1a2c";
        ctx.fillRect(x, y, Math.min(tile, r - x), Math.min(tile, b - y));
        if ((x * 5 + y * 7) % 128 === 0) {
          ctx.fillStyle = "rgba(255,255,255,0.04)";
          ctx.fillRect(x + 4, y + 6, 8, 2);
        }
      }
    }

    // Flickering pixel torches in 4 dungeon corners
    const flicker = Math.floor(now / 120) % 2;
    const torches = [
      [l + 14, t + 14],
      [r - 14, t + 14],
      [l + 14, b - 14],
      [r - 14, b - 14],
    ];
    for (const [tx, ty] of torches) {
      ctx.fillStyle = "rgba(255, 146, 43, 0.16)";
      ctx.fillRect(tx - 18, ty - 18, 36, 36);
      ctx.fillStyle = "#ff6b35";
      ctx.fillRect(tx - 5, ty - 5 - flicker, 10, 10);
      ctx.fillStyle = "#ffcc00";
      ctx.fillRect(tx - 3, ty - 3 - flicker, 6, 6);
    }

    // Dungeon border
    const borderCol = rage >= 4 ? "#ff3b5c" : rage >= 3 ? "#ff922b" : "#6741d9";
    ctx.strokeStyle = "#08050f";
    ctx.lineWidth = 8;
    ctx.strokeRect(l, t, r - l, b - t);
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = 4;
    ctx.strokeRect(l, t, r - l, b - t);

    // Top Retro Arcade Status Banner
    let bannerText = `👾 RAGE Lv.${rage} — 괴물을 피해 끝까지 도망치세요!`;
    let bannerCol = "#d0bfff";
    if (m) {
      if (m.state === "SLEEP") {
        bannerText = "👾 괴물이 곧 깨어납니다! 거리를 벌리세요!";
        bannerCol = "#ffcc00";
      } else if (m.state === "TELEGRAPH") {
        bannerText = "⚠️ 괴물 돌진 예고! 옆이나 기둥 뒤로 피하세요! ⚠️";
        bannerCol = "#ff3b5c";
      } else if (m.state === "CHARGE") {
        bannerText = "💥 괴물 맹돌진!! 💥";
        bannerCol = "#ff3b5c";
      } else if (m.stunned) {
        bannerText = "💫 괴물 박치기 기절! 지금 도망치세요! 💫";
        bannerCol = "#38d9a9";
      } else if (rage >= 4) {
        bannerText = "🔥 괴물 광폭화 (BERSERK)! 부스트 패드를 활용하세요! 🔥";
        bannerCol = "#ff6b6b";
      }
    }
    ctx.fillStyle = "#141020";
    ctx.fillRect(WORLD_W / 2 - 245, 10, 490, 38);
    ctx.strokeStyle = "#08050f";
    ctx.lineWidth = 6;
    ctx.strokeRect(WORLD_W / 2 - 245, 10, 490, 38);
    ctx.strokeStyle = bannerCol;
    ctx.lineWidth = 3;
    ctx.strokeRect(WORLD_W / 2 - 245, 10, 490, 38);
    ctx.fillStyle = bannerCol;
    ctx.font = `bold 14.5px ${PIXEL_FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(bannerText, WORLD_W / 2, 29);

    // Speed Boost Pads (4 flank pads with ready/cooldown visual)
    const blink = Math.floor(now / 180) % 2 === 0;
    for (const pad of map.pads || []) {
      const px = Math.round(pad.x);
      const py = Math.round(pad.y);
      const pr = Math.round(pad.r);
      ctx.save();
      ctx.globalAlpha = pad.ready ? 1.0 : 0.32;
      ctx.fillStyle = "#102a2e";
      ctx.fillRect(px - pr, py - pr, pr * 2, pr * 2);
      ctx.strokeStyle = blink ? "#63e6be" : "#20c997";
      ctx.lineWidth = 3;
      ctx.strokeRect(px - pr, py - pr, pr * 2, pr * 2);
      ctx.fillStyle = blink ? "#c3fae8" : "#38d9a9";
      ctx.font = `bold 18px ${PIXEL_FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("»", px, py + 1);
      ctx.restore();
    }

    // Telegraphed red charge lane underneath players & monster!
    if (m && (m.state === "TELEGRAPH" || m.state === "CHARGE")) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(l, t, r - l, b - t);
      ctx.clip();
      const ex = m.x + m.chargeDx * 430;
      const ey = m.y + m.chargeDy * 430;
      ctx.strokeStyle = m.state === "CHARGE" ? "rgba(255, 59, 92, 0.55)" : "rgba(255, 59, 92, 0.78)";
      ctx.lineWidth = m.r * 1.45;
      ctx.setLineDash([16, 10]);
      ctx.beginPath();
      ctx.moveTo(m.x, m.y);
      ctx.lineTo(ex, ey);
      ctx.stroke();

      ctx.strokeStyle = "#ffcc00";
      ctx.lineWidth = 3;
      ctx.setLineDash([10, 8]);
      ctx.stroke();
      ctx.restore();
    }

    // 6 Stone Dungeon Pillars
    for (const pil of map.pillars || []) {
      this._drawPixelPillar(ctx, pil.x, pil.y, pil.r);
    }
  }

  _drawMonsterForeground(ctx, map, alpha, now) {
    const m = map.monster;
    if (!m) return;

    // Interpolate monster position smoothly
    let mx = m.x;
    let my = m.y;
    if (this.prevMonster && Math.hypot(m.x - this.prevMonster.x, m.y - this.prevMonster.y) < 120) {
      mx = this.prevMonster.x + (m.x - this.prevMonster.x) * alpha;
      my = this.prevMonster.y + (m.y - this.prevMonster.y) * alpha;
    }

    // Draw target lock-on indicator above the player currently chased by the monster
    if (m.targetId && m.state !== "SLEEP" && !m.stunned) {
      const targetP = (this.tick?.players || []).find((p) => p.id === m.targetId && p.alive);
      if (targetP) {
        const pos = this._interpPos(targetP, alpha);
        const tx = Math.round(pos.x);
        const ty = Math.round(pos.y - 44 + (Math.floor(now / 180) % 2) * 3);
        ctx.fillStyle = "#120c1c";
        ctx.fillRect(tx - 32, ty - 9, 64, 17);
        ctx.strokeStyle = "#ff3b5c";
        ctx.lineWidth = 2;
        ctx.strokeRect(tx - 32, ty - 9, 64, 17);
        ctx.fillStyle = "#ff6b6b";
        ctx.font = `bold 10.5px ${PIXEL_FONT}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("! TARGET", tx, ty);
      }
    }

    // Vibrate monster during TELEGRAPH charge buildup
    if (m.state === "TELEGRAPH") {
      mx += (Math.random() - 0.5) * 6;
      my += (Math.random() - 0.5) * 6;
    }

    const rx = Math.round(mx);
    const ry = Math.round(my);
    const size = Math.round(m.r * 2.65);

    ctx.save();
    // Heavy boss shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
    ctx.fillRect(rx - Math.round(size * 0.4), ry + Math.round(size * 0.3), Math.round(size * 0.8), 9);

    // Danger catch-radius floor frame
    const rage = map.rage || 1;
    if (m.state !== "SLEEP" && !m.stunned) {
      const rr = Math.round(m.r + 3);
      ctx.strokeStyle = m.state === "CHARGE" || rage >= 4 ? "#ff3b5c" : "rgba(255, 59, 92, 0.65)";
      ctx.lineWidth = 3;
      ctx.strokeRect(rx - rr, ry - rr + 4, rr * 2, rr * 2);
    }

    // Pick 24x24 boss sprite pose
    let pose = "walk1";
    if (m.stunned) {
      pose = "stun";
    } else if (m.state === "TELEGRAPH" || m.state === "CHARGE") {
      pose = "charge";
    } else if (Math.floor(now / 170) % 2 === 1) {
      pose = "walk2";
    }

    const spr = sprites.monster[pose] || sprites.monster.walk1;
    ctx.save();
    ctx.translate(rx, ry);
    if (m.fx < 0) ctx.scale(-1, 1);
    ctx.drawImage(spr, -Math.round(size / 2), -Math.round(size * 0.56), size, size);
    ctx.restore();

    // Boss overhead badge (SLEEP / STUN / BOSS)
    if (m.stunned) {
      const spin = Math.floor(now / 120) % 2 === 0 ? -10 : 10;
      ctx.fillStyle = "#ffcc00";
      ctx.fillRect(rx + spin - 4, ry - Math.round(size * 0.56), 8, 8);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(rx - spin - 3, ry - Math.round(size * 0.60), 6, 6);
    } else if (m.state === "SLEEP") {
      ctx.fillStyle = "#ffcc00";
      ctx.font = `bold 13px ${PIXEL_FONT}`;
      ctx.textAlign = "center";
      ctx.fillText("Zzz...", rx, ry - Math.round(size * 0.56));
    }

    ctx.restore();
  }

  _drawRedLightForeground(ctx, map) {
    const wx = WORLD_W - 40;
    const wy = WORLD_H / 2;
    for (const [zx, zy] of map.zaps || []) {
      ctx.save();
      ctx.strokeStyle = "#ff3b5c";
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      ctx.lineTo(zx, zy);
      ctx.stroke();
      ctx.strokeStyle = "#fff5f5";
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.restore();
    }
  }

  _drawLaserMap(ctx, map, now) {
    const [l, t, r, b] = map.bounds || [70, 60, 890, 540];
    ctx.fillStyle = "#100c1c";
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // 16-bit Riveted Steel Fortress Floor
    ctx.fillStyle = "#1e2236";
    ctx.fillRect(l, t, r - l, b - t);
    const tile = 40;
    for (let y = t; y < b; y += tile) {
      for (let x = l; x < r; x += tile) {
        ctx.strokeStyle = "#2b314d";
        ctx.lineWidth = 2;
        ctx.strokeRect(x, y, Math.min(tile, r - x), Math.min(tile, b - y));
        // Corner pixel rivets
        ctx.fillStyle = "#3d466b";
        ctx.fillRect(x + 4, y + 4, 3, 3);
      }
    }

    // Hazard stripe border around arena
    ctx.strokeStyle = "#120c1c";
    ctx.lineWidth = 8;
    ctx.strokeRect(l, t, r - l, b - t);
    ctx.strokeStyle = "#4dabf7";
    ctx.lineWidth = 3;
    ctx.strokeRect(l, t, r - l, b - t);

    // Meteor warning targets (pixel crosshair + filling danger square/circle)
    for (const mt of map.meteors || []) {
      const mx = Math.round(mt.x);
      const my = Math.round(mt.y);
      const mr = Math.round(mt.r);
      ctx.save();
      if (!mt.active) {
        ctx.fillStyle = `rgba(247, 103, 7, ${0.14 + mt.prog * 0.22})`;
        ctx.beginPath();
        ctx.arc(mx, my, mr, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "rgba(255, 59, 92, 0.36)";
        ctx.beginPath();
        ctx.arc(mx, my, Math.round(mr * mt.prog), 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = "#ff922b";
        ctx.lineWidth = 3;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.arc(mx, my, mr, 0, Math.PI * 2);
        ctx.stroke();

        // Retro crosshair
        ctx.setLineDash([]);
        ctx.fillStyle = "#ffcc00";
        ctx.fillRect(mx - 8, my - 1, 16, 2);
        ctx.fillRect(mx - 1, my - 8, 2, 16);
      } else {
        ctx.fillStyle = "#ff6b35";
        ctx.beginPath();
        ctx.arc(mx, my, mr, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#ffcc00";
        ctx.beginPath();
        ctx.arc(mx, my, Math.round(mr * 0.65), 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(mx - 10, my - 10, 20, 20);
      }
      ctx.restore();
    }

    // Laser telegraph dashed lines
    for (const lz of map.lasers || []) {
      if (lz.active) continue;
      ctx.save();
      ctx.beginPath();
      ctx.rect(l, t, r - l, b - t);
      ctx.clip();
      ctx.strokeStyle = lz.prog > 0.7 ? "#ffcc00" : "#ff3b5c";
      ctx.globalAlpha = 0.45 + lz.prog * 0.55;
      ctx.lineWidth = 3 + Math.round(lz.prog * 3);
      ctx.setLineDash([10, 6]);
      ctx.beginPath();
      ctx.moveTo(lz.x1, lz.y1);
      ctx.lineTo(lz.x2, lz.y2);
      ctx.stroke();
      ctx.restore();
    }
  }

  _drawLaserForeground(ctx, map) {
    const [l, t, r, b] = map.bounds || [70, 60, 890, 540];
    ctx.save();
    ctx.beginPath();
    ctx.rect(l, t, r - l, b - t);
    ctx.clip();
    for (const lz of map.lasers || []) {
      if (!lz.active) continue;
      ctx.save();
      ctx.strokeStyle = "#c92a2a";
      ctx.lineWidth = lz.w + 6;
      ctx.beginPath();
      ctx.moveTo(lz.x1, lz.y1);
      ctx.lineTo(lz.x2, lz.y2);
      ctx.stroke();

      ctx.strokeStyle = "#ff6b6b";
      ctx.lineWidth = lz.w;
      ctx.stroke();

      ctx.strokeStyle = "#fff9db";
      ctx.lineWidth = Math.max(4, lz.w * 0.35);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  _drawCrownMap(ctx, map, now) {
    const [l, t, r, b] = map.bounds || [24, 22, 936, 578];
    const fever = Boolean(map.fever);

    ctx.fillStyle = fever ? "#2b1908" : "#120c1f";
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // 16-bit Castle Stone Courtyard floor
    const tile = 32;
    for (let y = t; y < b; y += tile) {
      for (let x = l; x < r; x += tile) {
        const even = ((Math.floor(x / tile) + Math.floor(y / tile)) & 1) === 0;
        ctx.fillStyle = fever
          ? even ? "#33283d" : "#2b2136"
          : even ? "#252b47" : "#1e233b";
        ctx.fillRect(x, y, Math.min(tile, r - x), Math.min(tile, b - y));
      }
    }

    // Royal pixel red carpet cross in center
    ctx.fillStyle = fever ? "rgba(255, 204, 0, 0.16)" : "rgba(201, 42, 42, 0.24)";
    ctx.fillRect(WORLD_W / 2 - 52, WORLD_H / 2 - 52, 104, 104);
    ctx.strokeStyle = "#ffcc00";
    ctx.lineWidth = 3;
    ctx.strokeRect(WORLD_W / 2 - 52, WORLD_H / 2 - 52, 104, 104);

    // Arena pixel brick border
    ctx.strokeStyle = "#0a0612";
    ctx.lineWidth = 8;
    ctx.strokeRect(l, t, r - l, b - t);
    ctx.strokeStyle = fever ? "#ffcc00" : "#845ef7";
    ctx.lineWidth = 4;
    ctx.strokeRect(l, t, r - l, b - t);

    // Blinking Pixel Speed Boost Pads
    const blink = Math.floor(now / 180) % 2 === 0;
    for (const pad of map.pads || []) {
      const px = Math.round(pad.x);
      const py = Math.round(pad.y);
      const pr = Math.round(pad.r);
      ctx.fillStyle = "#102a2e";
      ctx.fillRect(px - pr, py - pr, pr * 2, pr * 2);
      ctx.strokeStyle = blink ? "#63e6be" : "#20c997";
      ctx.lineWidth = 3;
      ctx.strokeRect(px - pr, py - pr, pr * 2, pr * 2);
      ctx.fillStyle = blink ? "#c3fae8" : "#38d9a9";
      ctx.font = `bold 18px ${PIXEL_FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("»", px, py + 1);
    }

    // 16-bit Pixel Vortex Portals (4 corners!)
    const frame = Math.floor(now / 110) % 4;
    for (const pt of map.portals || []) {
      const px = Math.round(pt.x);
      const py = Math.round(pt.y);
      const pr = Math.round(pt.r);
      ctx.save();
      ctx.globalAlpha = pt.ready ? 1.0 : 0.35;

      // Pixelated portal frame
      ctx.fillStyle = "#160a2c";
      ctx.fillRect(px - pr, py - pr, pr * 2, pr * 2);
      ctx.strokeStyle = frame % 2 === 0 ? "#ae3ec9" : "#3bc9db";
      ctx.lineWidth = 4;
      ctx.strokeRect(px - pr, py - pr, pr * 2, pr * 2);

      // Rotating inner pixel vortex rings
      ctx.fillStyle = "#7950f2";
      ctx.fillRect(px - pr + 6, py - pr + 6, (pr - 6) * 2, (pr - 6) * 2);
      ctx.fillStyle = frame % 2 === 0 ? "#3bc9db" : "#e599f7";
      const inner = pr - 12;
      ctx.fillRect(px - inner, py - inner, inner * 2, inner * 2);
      // Orbiting pixel sparkles
      const offsets = [
        [-pr + 4, -pr + 4],
        [pr - 8, -pr + 4],
        [pr - 8, pr - 8],
        [-pr + 4, pr - 8],
      ];
      const [ox1, oy1] = offsets[frame];
      const [ox2, oy2] = offsets[(frame + 2) % 4];
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(px + ox1, py + oy1, 5, 5);
      ctx.fillRect(px + ox2, py + oy2, 5, 5);
      ctx.restore();
    }

    // Pixel Stone Pillars
    for (const pil of map.pillars || []) {
      this._drawPixelPillar(ctx, pil.x, pil.y, pil.r);
    }
  }

  _drawSafeZoneMap(ctx, map, now) {
    const [l, t, r, b] = map.bounds || [54, 62, 906, 554];
    const stage = map.stage || "MUSIC";
    const wave = map.wave || 1;
    const timer = map.stageTimer ?? 0;

    ctx.fillStyle = "#120c1e";
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // 16-bit Retro Party Dance Floor!
    const tile = 32;
    const beat = Math.floor(now / 260);
    for (let y = t; y < b; y += tile) {
      for (let x = l; x < r; x += tile) {
        const gx = Math.floor(x / tile);
        const gy = Math.floor(y / tile);
        const even = ((gx + gy) & 1) === 0;
        let col;
        if (stage === "JUDGE") {
          // Electrified red danger floor outside safe chairs!
          col = (gx + gy + beat) % 2 === 0 ? "#7a1426" : "#5c0e1c";
        } else if (stage === "MUSIC") {
          // Subtle musical party-tile pulse
          const pulse = (gx * 3 + gy * 5 + beat) % 11 === 0;
          col = pulse ? "#362b5c" : even ? "#241d3d" : "#1d1733";
        } else {
          col = even ? "#212642" : "#1a1f36";
        }
        ctx.fillStyle = col;
        ctx.fillRect(x, y, Math.min(tile, r - x), Math.min(tile, b - y));
      }
    }

    // Center decorative musical note emblem during MUSIC
    if (stage === "MUSIC") {
      const cx = Math.round((l + r) / 2);
      const cy = Math.round((t + b) / 2);
      const bob = Math.round(Math.sin(now * 0.008) * 5);
      ctx.fillStyle = "rgba(132, 94, 247, 0.16)";
      ctx.fillRect(cx - 56, cy - 56, 112, 112);
      ctx.strokeStyle = "#845ef7";
      ctx.lineWidth = 3;
      ctx.strokeRect(cx - 56, cy - 56, 112, 112);
      ctx.fillStyle = "#d0bfff";
      ctx.font = `bold 36px ${PIXEL_FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("♪", cx, cy + bob);
    }

    // Arena frame
    const frameCol = stage === "JUDGE" ? "#ff3b5c" : stage === "SCRAMBLE" ? "#ffcc00" : "#845ef7";
    ctx.strokeStyle = "#0a0612";
    ctx.lineWidth = 8;
    ctx.strokeRect(l, t, r - l, b - t);
    ctx.strokeStyle = frameCol;
    ctx.lineWidth = 4;
    ctx.strokeRect(l, t, r - l, b - t);

    // Top-center Retro Arcade Status Banner
    let bannerText;
    let bannerCol;
    if (stage === "MUSIC") {
      bannerText = `♪ WAVE ${wave} — 음악 중! (곧 의자 ${map.nextChairs || 1}개 등장) ♪`;
      bannerCol = "#d0bfff";
    } else if (stage === "SCRAMBLE") {
      bannerText = `🪑 의자 ${(map.chairs || []).length}개 오픈! 남은 시간 ${timer.toFixed(1)}초`;
      bannerCol = timer <= 1.6 ? "#ff3b5c" : "#ffcc00";
    } else {
      bannerText = `⚡ WAVE ${wave} 심판! 의자 밖 전원 탈락! ⚡`;
      bannerCol = "#ff3b5c";
    }
    ctx.fillStyle = "#141020";
    ctx.fillRect(WORLD_W / 2 - 220, 10, 440, 38);
    ctx.strokeStyle = "#08050f";
    ctx.lineWidth = 6;
    ctx.strokeRect(WORLD_W / 2 - 220, 10, 440, 38);
    ctx.strokeStyle = bannerCol;
    ctx.lineWidth = 3;
    ctx.strokeRect(WORLD_W / 2 - 220, 10, 440, 38);
    ctx.fillStyle = bannerCol;
    ctx.font = `bold 15px ${PIXEL_FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(bannerText, WORLD_W / 2, 29);

    // Draw Safe Zone Chairs!
    const blink = Math.floor(now / 150) % 2 === 0;
    for (const ch of map.chairs || []) {
      const cx = Math.round(ch.x);
      const cy = Math.round(ch.y);
      const cr = Math.round(ch.r);
      const isMine = ch.occupantId === this.myId;

      let fillCol = "rgba(255, 204, 0, 0.16)";
      let rimCol = blink ? "#ffcc00" : "#ffd43b";
      let tag = "OPEN";

      if (stage === "JUDGE") {
        fillCol = "rgba(56, 217, 169, 0.34)";
        rimCol = "#38d9a9";
        tag = ch.occupied ? "SAFE!" : "EMPTY";
      } else if (ch.contested) {
        fillCol = "rgba(255, 107, 53, 0.32)";
        rimCol = blink ? "#ff3b5c" : "#ff922b";
        tag = "FIGHT!";
      } else if (ch.occupied) {
        fillCol = isMine ? "rgba(56, 217, 169, 0.32)" : "rgba(77, 171, 247, 0.24)";
        rimCol = isMine ? "#38d9a9" : "#4dabf7";
        tag = isMine ? "★ SAFE" : "TAKEN";
      }

      // Square retro safe-zone pad
      ctx.fillStyle = fillCol;
      ctx.fillRect(cx - cr, cy - cr, cr * 2, cr * 2);
      ctx.strokeStyle = "#120c1c";
      ctx.lineWidth = 6;
      ctx.strokeRect(cx - cr, cy - cr, cr * 2, cr * 2);
      ctx.strokeStyle = rimCol;
      ctx.lineWidth = 3;
      ctx.strokeRect(cx - cr, cy - cr, cr * 2, cr * 2);

      // Corner pixel brackets
      ctx.fillStyle = rimCol;
      ctx.fillRect(cx - cr - 2, cy - cr - 2, 8, 8);
      ctx.fillRect(cx + cr - 6, cy - cr - 2, 8, 8);
      ctx.fillRect(cx - cr - 2, cy + cr - 6, 8, 8);
      ctx.fillRect(cx + cr - 6, cy + cr - 6, 8, 8);

      // 16-bit Pixel Chair sprite centered inside safe zone
      ctx.drawImage(sprites.chair, cx - 18, cy - 18, 36, 36);

      // Status micro-label underneath chair pad
      ctx.fillStyle = "#120c1c";
      ctx.fillRect(cx - 26, cy + cr + 3, 52, 15);
      ctx.fillStyle = rimCol;
      ctx.font = `bold 10.5px ${PIXEL_FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(tag, cx, cy + cr + 11);
    }
  }

  _drawMonsterChaseMap(ctx, map, now) {
    const [l, t, r, b] = map.bounds || [36, 58, 924, 564];
    const rage = map.rage || 1;
    const m = map.monster;

    ctx.fillStyle = rage >= 4 ? "#1f0912" : "#110c1a";
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // 16-bit Dark Stone Dungeon Floor
    const tile = 32;
    for (let y = t; y < b; y += tile) {
      for (let x = l; x < r; x += tile) {
        const even = ((Math.floor(x / tile) + Math.floor(y / tile)) & 1) === 0;
        ctx.fillStyle = rage >= 4
          ? even ? "#2d1a24" : "#25141d"
          : even ? "#212136" : "#1a1a2c";
        ctx.fillRect(x, y, Math.min(tile, r - x), Math.min(tile, b - y));
        if ((x * 5 + y * 7) % 128 === 0) {
          ctx.fillStyle = "rgba(255,255,255,0.04)";
          ctx.fillRect(x + 4, y + 6, 8, 2);
        }
      }
    }

    // Flickering pixel torches in 4 dungeon corners
    const flicker = Math.floor(now / 120) % 2;
    const torches = [
      [l + 14, t + 14],
      [r - 14, t + 14],
      [l + 14, b - 14],
      [r - 14, b - 14],
    ];
    for (const [tx, ty] of torches) {
      ctx.fillStyle = "rgba(255, 146, 43, 0.16)";
      ctx.fillRect(tx - 18, ty - 18, 36, 36);
      ctx.fillStyle = "#ff6b35";
      ctx.fillRect(tx - 5, ty - 5 - flicker, 10, 10);
      ctx.fillStyle = "#ffcc00";
      ctx.fillRect(tx - 3, ty - 3 - flicker, 6, 6);
    }

    // Dungeon border
    const borderCol = rage >= 4 ? "#ff3b5c" : rage >= 3 ? "#ff922b" : "#6741d9";
    ctx.strokeStyle = "#08050f";
    ctx.lineWidth = 8;
    ctx.strokeRect(l, t, r - l, b - t);
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = 4;
    ctx.strokeRect(l, t, r - l, b - t);

    // Top Retro Arcade Status Banner
    let bannerText = `👾 RAGE Lv.${rage} — 괴물을 피해 끝까지 도망치세요!`;
    let bannerCol = "#d0bfff";
    if (m) {
      if (m.state === "SLEEP") {
        bannerText = "👾 괴물이 곧 깨어납니다! 거리를 벌리세요!";
        bannerCol = "#ffcc00";
      } else if (m.state === "TELEGRAPH") {
        bannerText = "⚠️ 괴물 돌진 예고! 옆이나 기둥 뒤로 피하세요! ⚠️";
        bannerCol = "#ff3b5c";
      } else if (m.state === "CHARGE") {
        bannerText = "💥 괴물 맹돌진!! 💥";
        bannerCol = "#ff3b5c";
      } else if (m.stunned) {
        bannerText = "💫 괴물 박치기 기절! 지금 도망치세요! 💫";
        bannerCol = "#38d9a9";
      } else if (rage >= 4) {
        bannerText = "🔥 괴물 광폭화 (BERSERK)! 부스트 패드를 활용하세요! 🔥";
        bannerCol = "#ff6b6b";
      }
    }
    ctx.fillStyle = "#141020";
    ctx.fillRect(WORLD_W / 2 - 245, 10, 490, 38);
    ctx.strokeStyle = "#08050f";
    ctx.lineWidth = 6;
    ctx.strokeRect(WORLD_W / 2 - 245, 10, 490, 38);
    ctx.strokeStyle = bannerCol;
    ctx.lineWidth = 3;
    ctx.strokeRect(WORLD_W / 2 - 245, 10, 490, 38);
    ctx.fillStyle = bannerCol;
    ctx.font = `bold 14.5px ${PIXEL_FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(bannerText, WORLD_W / 2, 29);

    // Speed Boost Pads (4 flank pads with ready/cooldown visual)
    const blink = Math.floor(now / 180) % 2 === 0;
    for (const pad of map.pads || []) {
      const px = Math.round(pad.x);
      const py = Math.round(pad.y);
      const pr = Math.round(pad.r);
      ctx.save();
      ctx.globalAlpha = pad.ready ? 1.0 : 0.32;
      ctx.fillStyle = "#102a2e";
      ctx.fillRect(px - pr, py - pr, pr * 2, pr * 2);
      ctx.strokeStyle = blink ? "#63e6be" : "#20c997";
      ctx.lineWidth = 3;
      ctx.strokeRect(px - pr, py - pr, pr * 2, pr * 2);
      ctx.fillStyle = blink ? "#c3fae8" : "#38d9a9";
      ctx.font = `bold 18px ${PIXEL_FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("»", px, py + 1);
      ctx.restore();
    }

    // Telegraphed red charge lane underneath players & monster!
    if (m && (m.state === "TELEGRAPH" || m.state === "CHARGE")) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(l, t, r - l, b - t);
      ctx.clip();
      const ex = m.x + m.chargeDx * 430;
      const ey = m.y + m.chargeDy * 430;
      ctx.strokeStyle = m.state === "CHARGE" ? "rgba(255, 59, 92, 0.55)" : "rgba(255, 59, 92, 0.78)";
      ctx.lineWidth = m.r * 1.45;
      ctx.setLineDash([16, 10]);
      ctx.beginPath();
      ctx.moveTo(m.x, m.y);
      ctx.lineTo(ex, ey);
      ctx.stroke();

      ctx.strokeStyle = "#ffcc00";
      ctx.lineWidth = 3;
      ctx.setLineDash([10, 8]);
      ctx.stroke();
      ctx.restore();
    }

    // 6 Stone Dungeon Pillars
    for (const pil of map.pillars || []) {
      this._drawPixelPillar(ctx, pil.x, pil.y, pil.r);
    }
  }

  _drawMonsterForeground(ctx, map, alpha, now) {
    const m = map.monster;
    if (!m) return;

    // Interpolate monster position smoothly
    let mx = m.x;
    let my = m.y;
    if (this.prevMonster && Math.hypot(m.x - this.prevMonster.x, m.y - this.prevMonster.y) < 120) {
      mx = this.prevMonster.x + (m.x - this.prevMonster.x) * alpha;
      my = this.prevMonster.y + (m.y - this.prevMonster.y) * alpha;
    }

    // Draw target lock-on indicator above the player currently chased by the monster
    if (m.targetId && m.state !== "SLEEP" && !m.stunned) {
      const targetP = (this.tick?.players || []).find((p) => p.id === m.targetId && p.alive);
      if (targetP) {
        const pos = this._interpPos(targetP, alpha);
        const tx = Math.round(pos.x);
        const ty = Math.round(pos.y - 44 + (Math.floor(now / 180) % 2) * 3);
        ctx.fillStyle = "#120c1c";
        ctx.fillRect(tx - 32, ty - 9, 64, 17);
        ctx.strokeStyle = "#ff3b5c";
        ctx.lineWidth = 2;
        ctx.strokeRect(tx - 32, ty - 9, 64, 17);
        ctx.fillStyle = "#ff6b6b";
        ctx.font = `bold 10.5px ${PIXEL_FONT}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("! TARGET", tx, ty);
      }
    }

    // Vibrate monster during TELEGRAPH charge buildup
    if (m.state === "TELEGRAPH") {
      mx += (Math.random() - 0.5) * 6;
      my += (Math.random() - 0.5) * 6;
    }

    const rx = Math.round(mx);
    const ry = Math.round(my);
    const size = Math.round(m.r * 2.65);

    ctx.save();
    // Heavy boss shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
    ctx.fillRect(rx - Math.round(size * 0.4), ry + Math.round(size * 0.3), Math.round(size * 0.8), 9);

    // Danger catch-radius floor frame
    const rage = map.rage || 1;
    if (m.state !== "SLEEP" && !m.stunned) {
      const rr = Math.round(m.r + 3);
      ctx.strokeStyle = m.state === "CHARGE" || rage >= 4 ? "#ff3b5c" : "rgba(255, 59, 92, 0.65)";
      ctx.lineWidth = 3;
      ctx.strokeRect(rx - rr, ry - rr + 4, rr * 2, rr * 2);
    }

    // Pick 24x24 boss sprite pose
    let pose = "walk1";
    if (m.stunned) {
      pose = "stun";
    } else if (m.state === "TELEGRAPH" || m.state === "CHARGE") {
      pose = "charge";
    } else if (Math.floor(now / 170) % 2 === 1) {
      pose = "walk2";
    }

    const spr = sprites.monster[pose] || sprites.monster.walk1;
    ctx.save();
    ctx.translate(rx, ry);
    if (m.fx < 0) ctx.scale(-1, 1);
    ctx.drawImage(spr, -Math.round(size / 2), -Math.round(size * 0.56), size, size);
    ctx.restore();

    // Boss overhead badge (SLEEP / STUN / BOSS)
    if (m.stunned) {
      const spin = Math.floor(now / 120) % 2 === 0 ? -10 : 10;
      ctx.fillStyle = "#ffcc00";
      ctx.fillRect(rx + spin - 4, ry - Math.round(size * 0.56), 8, 8);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(rx - spin - 3, ry - Math.round(size * 0.60), 6, 6);
    } else if (m.state === "SLEEP") {
      ctx.fillStyle = "#ffcc00";
      ctx.font = `bold 13px ${PIXEL_FONT}`;
      ctx.textAlign = "center";
      ctx.fillText("Zzz...", rx, ry - Math.round(size * 0.56));
    }

    ctx.restore();
  }

  _drawCrownForeground(ctx, map, now) {
    const crown = map.crown;
    if (!crown || crown.holderId) return;
    const bob = Math.round(Math.sin(now * 0.007) * 4);
    const cx = Math.round(crown.x);
    const cy = Math.round(crown.y + bob);
    // Pixel pedestal shine
    ctx.fillStyle = "rgba(255, 204, 0, 0.25)";
    ctx.fillRect(cx - 20, cy - 16, 40, 32);
    ctx.drawImage(sprites.crown, cx - 18, cy - 14, 36, 27);
  }

  _drawPixelPillar(ctx, x, y, r) {
    const px = Math.round(x);
    const py = Math.round(y);
    const pr = Math.round(r);
    // Drop shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
    ctx.fillRect(px - pr + 4, py - pr + 6, pr * 2, pr * 2);
    // Dark stone body
    ctx.fillStyle = "#495057";
    ctx.fillRect(px - pr, py - pr, pr * 2, pr * 2);
    // Top highlight bevel
    ctx.fillStyle = "#868e96";
    ctx.fillRect(px - pr + 3, py - pr + 3, pr * 2 - 6, 6);
    ctx.fillStyle = "#343a40";
    ctx.fillRect(px - pr + 3, py + pr - 8, pr * 2 - 6, 5);
    // Crisp black pixel outline
    ctx.strokeStyle = "#120c1c";
    ctx.lineWidth = 3;
    ctx.strokeRect(px - pr, py - pr, pr * 2, pr * 2);
  }

  // ==================== ANIMATED PIXEL CHARACTER RENDERER ====================

  _drawPlayer(ctx, p, x, y, now, gameId) {
    const isMe = p.id === this.myId;
    const fallScale = p.alive ? 1 : Math.max(0.08, 1 - p.fall);
    const rx = Math.round(x);
    const ry = Math.round(y);

    const anim = this.animState.get(p.id) || { phase: 0, facingLeft: p.fx < 0 };
    const speed = Math.hypot(p.vx, p.vy);

    // Choose sprite animation frame!
    let pose = "idle";
    if (p.dashing && p.alive) {
      pose = "dash";
    } else if (speed > 16 && p.alive) {
      pose = Math.floor(anim.phase) % 2 === 0 ? "walk1" : "walk2";
    }

    // Jump lift when dashing (especially jumping across gaps in Hex Drop!)
    const jumpLift =
      p.dashing && p.alive
        ? gameId === "hex_drop"
          ? 12
          : 5
        : pose === "idle" && p.alive
        ? Math.floor(now / 420) % 2
        : 0;

    const suitColor = p.teamColor || p.color;
    const spr = sprites.getCharacter(p.avatarIdx ?? 0, suitColor, pose);
    const baseSize = Math.max(36, Math.round(p.r * 2.55));
    const drawSize = Math.max(8, Math.round(baseSize * fallScale));

    ctx.save();
    if (!p.alive) {
      ctx.globalAlpha = Math.max(0, 1 - p.fall);
    } else if (p.invuln && Math.floor(now / 65) % 2 === 0) {
      ctx.globalAlpha = 0.5;
    }

    // Ground pixel shadow (stays on floor while character leaps!)
    if (p.alive) {
      ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
      ctx.fillRect(
        rx - Math.round(drawSize * 0.34),
        ry + Math.round(drawSize * 0.28),
        Math.round(drawSize * 0.68),
        6
      );
    }

    // Team / Player colored pixel floor ring for instant 8-player team readability
    if (p.alive) {
      const ringW = Math.round(drawSize * 0.46);
      const ringH = Math.round(drawSize * 0.22);
      ctx.strokeStyle = p.teamColor || (isMe ? "#ffcc00" : "rgba(255,255,255,0.4)");
      ctx.lineWidth = p.teamColor || isMe ? 3 : 2;
      ctx.strokeRect(rx - ringW, ry + Math.round(drawSize * 0.24) - ringH / 2, ringW * 2, ringH);
    }

    // Crown golden pixel aura
    if (p.crown && p.alive) {
      const pulse = Math.floor(now / 150) % 2 === 0 ? 4 : 0;
      ctx.strokeStyle = "#ffcc00";
      ctx.lineWidth = 3;
      ctx.strokeRect(
        rx - Math.round(drawSize * 0.58) - pulse,
        ry - Math.round(drawSize * 0.62) - jumpLift - pulse,
        Math.round(drawSize * 1.16) + pulse * 2,
        Math.round(drawSize * 1.16) + pulse * 2
      );
    }

    // Boost power aura (Sumo orb / Crown speed pad)
    if (p.boosted && p.alive) {
      ctx.strokeStyle = "#ffcc00";
      ctx.lineWidth = 3;
      ctx.setLineDash([5, 3]);
      ctx.strokeRect(
        rx - Math.round(drawSize * 0.55),
        ry - Math.round(drawSize * 0.58) - jumpLift,
        Math.round(drawSize * 1.1),
        Math.round(drawSize * 1.1)
      );
      ctx.setLineDash([]);
    }

    // Shield pixel box (Laser Grid HP > 1)
    if (p.maxHp > 1 && p.hp > 1 && p.alive) {
      ctx.fillStyle = "rgba(77, 171, 247, 0.16)";
      ctx.strokeStyle = "#4dabf7";
      ctx.lineWidth = 3;
      const sr = Math.round(drawSize * 0.58);
      ctx.fillRect(rx - sr, ry - sr - jumpLift, sr * 2, sr * 2);
      ctx.strokeRect(rx - sr, ry - sr - jumpLift, sr * 2, sr * 2);
    }

    // Draw the animated pixel character sprite (flipped horizontally when running left!)
    ctx.save();
    ctx.translate(rx, ry - jumpLift);
    if (anim.facingLeft) {
      ctx.scale(-1, 1);
    }
    ctx.drawImage(spr, -Math.round(drawSize / 2), -Math.round(drawSize * 0.58), drawSize, drawSize);
    ctx.restore();

    // "ME" blinking pixel arrow above head so you never lose yourself in 8-player chaos
    if (isMe && p.alive && !p.crown) {
      const arrowY = ry - Math.round(drawSize * 0.72) - jumpLift + (Math.floor(now / 260) % 2) * 3;
      ctx.fillStyle = "#120c1c";
      ctx.fillRect(rx - 6, arrowY - 7, 12, 5);
      ctx.fillRect(rx - 3, arrowY - 2, 6, 4);
      ctx.fillStyle = "#ffcc00";
      ctx.fillRect(rx - 4, arrowY - 6, 8, 3);
      ctx.fillRect(rx - 2, arrowY - 3, 4, 3);
    }

    // Pixel Crown hovering above head
    if (p.crown && p.alive) {
      const bob = Math.round(Math.sin(now * 0.01) * 3);
      ctx.drawImage(
        sprites.crown,
        rx - 14,
        ry - Math.round(drawSize * 0.92) - jumpLift + bob,
        28,
        21
      );
    }

    // Stun indicator
    if (p.stunned && p.alive) {
      const spin = Math.floor(now / 120) % 2 === 0 ? -6 : 6;
      ctx.fillStyle = "#ffcc00";
      ctx.fillRect(rx + spin - 3, ry - Math.round(drawSize * 0.74), 6, 6);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(rx - spin - 2, ry - Math.round(drawSize * 0.78), 4, 4);
    }

    // Retro pixel emote speech bubble
    if (p.emote && p.alive) {
      const ey = ry - Math.round(drawSize * 0.98) - jumpLift - 16;
      ctx.fillStyle = "#141020";
      ctx.fillRect(rx - 16, ey - 14, 32, 26);
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.strokeRect(rx - 16, ey - 14, 32, 26);
      ctx.font = "16px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(p.emote, rx, ey);
    }

    // Crisp retro pixel nameplate
    if (p.alive) {
      ctx.font = `bold 12px ${PIXEL_FONT}`;
      const label = isMe ? `★${p.name}` : p.name;
      const tw = Math.ceil(ctx.measureText(label).width);
      const py = ry + Math.round(drawSize * 0.45) + 12;
      ctx.fillStyle = "#120c1c";
      ctx.fillRect(rx - Math.round(tw / 2) - 6, py - 9, tw + 12, 18);
      ctx.strokeStyle = p.teamColor || (isMe ? "#ffcc00" : "#5e5285");
      ctx.lineWidth = 2;
      ctx.strokeRect(rx - Math.round(tw / 2) - 6, py - 9, tw + 12, 18);
      ctx.fillStyle = isMe ? "#ffcc00" : "#f8fafc";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, rx, py + 1);
    }

    ctx.restore();
  }
}
