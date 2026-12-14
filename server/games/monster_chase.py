from __future__ import annotations

import math
import random
from typing import Any

from server.games.base import BaseMiniGame
from server.models import Player, WORLD_H, WORLD_W


class MonsterChaseGame(BaseMiniGame):
    game_id = "monster_chase"

    def setup(self, players: list[Player]) -> None:
        self.left = 36.0
        self.right = WORLD_W - 36.0
        self.top = 58.0
        self.bottom = WORLD_H - 36.0

        # 4 wide-spaced dungeon pillars (2x2 layout) for kiting & baiting charges
        self.pillars = [
            {"x": 265.0, "y": 200.0, "r": 26.0},
            {"x": 695.0, "y": 200.0, "r": 26.0},
            {"x": 265.0, "y": 420.0, "r": 26.0},
            {"x": 695.0, "y": 420.0, "r": 26.0},
        ]

        # 4 flank speed boost pads (2.4s cooldown per pad so players rotate routes)
        self.pads: list[dict[str, Any]] = [
            {"id": 1, "x": 115.0, "y": 310.0, "r": 23.0, "readyAt": 0.0},
            {"id": 2, "x": 845.0, "y": 310.0, "r": 23.0, "readyAt": 0.0},
            {"id": 3, "x": 480.0, "y": 105.0, "r": 23.0, "readyAt": 0.0},
            {"id": 4, "x": 480.0, "y": 515.0, "r": 23.0, "readyAt": 0.0},
        ]

        # Boss Monster state: SLEEP | CHASE | TELEGRAPH | CHARGE | RECOVER
        self.monster: dict[str, Any] = {
            "x": WORLD_W / 2,
            "y": 310.0,
            "vx": 0.0,
            "vy": 0.0,
            "r": 28.0,
            "state": "SLEEP",
            "timer": 1.6,
            "fx": 1.0,
            "fy": 0.0,
            "chargeDx": 1.0,
            "chargeDy": 0.0,
            "targetId": None,
            "stunned": False,
            "nextChargeAt": 5.5,
            "retargetAt": 0.0,
        }
        self._last_rage = 1

        # Spawn players along wide outer oval far from center monster
        n = max(1, len(players))
        for idx, p in enumerate(players):
            ang = (2.0 * math.pi * idx) / n - math.pi / 2
            sx = WORLD_W / 2 + math.cos(ang) * 340.0
            sy = 310.0 + math.sin(ang) * 190.0
            p.reset_for_round(
                max(self.left + 35.0, min(self.right - 35.0, sx)),
                max(self.top + 35.0, min(self.bottom - 35.0, sy)),
            )
            p.radius = 16.0
            p.facing_x = math.cos(ang)
            p.facing_y = math.sin(ang)

    def rage_level(self) -> int:
        return min(4, 1 + int(self.elapsed // 10.0))

    def _pick_target(self, players: list[Player]) -> Player | None:
        alive = [p for p in players if p.alive]
        if not alive:
            return None
        m = self.monster
        return min(alive, key=lambda p: math.hypot(p.x - m["x"], p.y - m["y"]))

    def _step_monster(self, dt: float, players: list[Player]) -> None:
        m = self.monster
        rage = self.rage_level()
        if rage > self._last_rage:
            self._last_rage = rage
            if rage == 4:
                self.emit("monster_roar", x=round(m["x"], 1), y=round(m["y"], 1), rage=rage)
                self.add_feed("🔥 괴물 광폭화! 이동 속도가 크게 빨라집니다!", "ko")
            else:
                self.add_feed(f"💢 괴물 분노 Lv.{rage}! 더 빠르게 쫓아옵니다!", "warn")

        # Stick relentlessly to current target unless another survivor is much closer
        alive_map = {p.id: p for p in players if p.alive}
        target = alive_map.get(m["targetId"]) if m["targetId"] else None
        if target is None or self.elapsed >= m["retargetAt"]:
            nearest = self._pick_target(players)
            if target is None:
                target = nearest
            elif nearest and nearest.id != target.id:
                d_cur = math.hypot(target.x - m["x"], target.y - m["y"])
                d_new = math.hypot(nearest.x - m["x"], nearest.y - m["y"])
                if d_new + 65.0 < d_cur:
                    target = nearest
            m["targetId"] = target.id if target else None
            m["retargetAt"] = self.elapsed + 0.65

        state = m["state"]
        if state == "SLEEP":
            m["timer"] -= dt
            m["vx"] = 0.0
            m["vy"] = 0.0
            if m["timer"] <= 0.0:
                m["state"] = "CHASE"
                self.emit("monster_roar", x=round(m["x"], 1), y=round(m["y"], 1), rage=rage)
                self.add_feed("👾 괴물이 깨어났습니다! 도망치세요!", "ko")
            return

        if state == "CHASE":
            if target is None:
                m["vx"] *= 0.85
                m["vy"] *= 0.85
                return

            dx = target.x - m["x"]
            dy = target.y - m["y"]
            dist = max(1.0, math.hypot(dx, dy))
            dir_x = dx / dist
            dir_y = dy / dist

            # Smooth obstacle avoidance around pillars so boss never gets stuck!
            avoid_x, avoid_y = 0.0, 0.0
            for pil in self.pillars:
                px = m["x"] - pil["x"]
                py = m["y"] - pil["y"]
                pd = math.hypot(px, py)
                safe_d = m["r"] + pil["r"] + 34.0
                if pd < safe_d:
                    if pd < 1.0:
                        px, py, pd = 1.0, 0.0, 1.0
                    # Push away + tangential slide toward target
                    nx, ny = px / pd, py / pd
                    push = (safe_d - pd) / safe_d * 2.1
                    tx, ty = -ny, nx
                    if tx * dir_x + ty * dir_y < 0:
                        tx, ty = -tx, -ty
                    avoid_x += nx * push + tx * (push * 0.9)
                    avoid_y += ny * push + ty * (push * 0.9)

            steer_x = dir_x + avoid_x
            steer_y = dir_y + avoid_y
            smag = max(0.01, math.hypot(steer_x, steer_y))
            steer_x /= smag
            steer_y /= smag

            chase_speeds = {1: 188.0, 2: 208.0, 3: 228.0, 4: 248.0}
            spd = chase_speeds[rage]
            m["vx"] += (steer_x * spd - m["vx"]) * min(1.0, dt * 8.0)
            m["vy"] += (steer_y * spd - m["vy"]) * min(1.0, dt * 8.0)
            m["fx"] = steer_x
            m["fy"] = steer_y

            m["x"] += m["vx"] * dt
            m["y"] += m["vy"] * dt
            self._clamp_and_collide_monster(charging=False)

            # Trigger telegraphed charge attack when in range!
            if self.elapsed >= m["nextChargeAt"] and 75.0 <= dist <= 360.0:
                aim_x = target.x + target.vx * 0.28 - m["x"]
                aim_y = target.y + target.vy * 0.28 - m["y"]
                amag = max(1.0, math.hypot(aim_x, aim_y))
                m["chargeDx"] = aim_x / amag
                m["chargeDy"] = aim_y / amag
                m["fx"] = m["chargeDx"]
                m["fy"] = m["chargeDy"]
                m["vx"] = 0.0
                m["vy"] = 0.0
                m["state"] = "TELEGRAPH"
                m["timer"] = max(0.46, 0.68 - (rage - 1) * 0.07)
                m["stunned"] = False
                self.emit("monster_roar", x=round(m["x"], 1), y=round(m["y"], 1), rage=rage)

        elif state == "TELEGRAPH":
            m["timer"] -= dt
            m["vx"] = 0.0
            m["vy"] = 0.0
            if m["timer"] <= 0.0:
                charge_spd = 515.0 + (rage - 1) * 32.0
                m["vx"] = m["chargeDx"] * charge_spd
                m["vy"] = m["chargeDy"] * charge_spd
                m["state"] = "CHARGE"
                m["timer"] = 0.62

        elif state == "CHARGE":
            m["timer"] -= dt
            m["x"] += m["vx"] * dt
            m["y"] += m["vy"] * dt
            hit_kind = self._clamp_and_collide_monster(charging=True)
            if hit_kind == "pillar":
                # Baited into a stone pillar -> stunned recovery!
                m["vx"] = 0.0
                m["vy"] = 0.0
                m["state"] = "RECOVER"
                m["timer"] = 0.90
                m["stunned"] = True
                m["nextChargeAt"] = self.elapsed + max(2.8, 4.2 - (rage - 1) * 0.45)
                self.emit("monster_crash", x=round(m["x"], 1), y=round(m["y"], 1))
                self.add_feed("💫 괴물이 기둥에 박치기! 잠시 기절!", "buff")
            elif hit_kind == "wall" or m["timer"] <= 0.0:
                m["vx"] *= 0.2
                m["vy"] *= 0.2
                m["state"] = "RECOVER"
                m["timer"] = 0.42
                m["stunned"] = False
                m["nextChargeAt"] = self.elapsed + max(2.6, 3.9 - (rage - 1) * 0.4)

        elif state == "RECOVER":
            m["timer"] -= dt
            m["vx"] *= math.exp(-7.0 * dt)
            m["vy"] *= math.exp(-7.0 * dt)
            if m["timer"] <= 0.0:
                m["state"] = "CHASE"
                m["stunned"] = False

    def _clamp_and_collide_monster(self, *, charging: bool) -> str | None:
        m = self.monster
        hit_wall = False
        hit_pillar = False
        r = m["r"]
        if m["x"] - r < self.left:
            m["x"] = self.left + r
            hit_wall = True
        elif m["x"] + r > self.right:
            m["x"] = self.right - r
            hit_wall = True
        if m["y"] - r < self.top:
            m["y"] = self.top + r
            hit_wall = True
        elif m["y"] + r > self.bottom:
            m["y"] = self.bottom - r
            hit_wall = True

        for pil in self.pillars:
            dx = m["x"] - pil["x"]
            dy = m["y"] - pil["y"]
            dist = math.hypot(dx, dy)
            min_d = r + pil["r"]
            if dist < min_d:
                if dist < 0.001:
                    nx, ny = 1.0, 0.0
                else:
                    nx, ny = dx / dist, dy / dist
                m["x"] = pil["x"] + nx * min_d
                m["y"] = pil["y"] + ny * min_d
                hit_pillar = True

        if not charging:
            return None
        if hit_pillar:
            return "pillar"
        if hit_wall:
            return "wall"
        return None

    def step(self, dt: float, players: list[Player]) -> bool:
        self.elapsed += dt
        player_map = {p.id: p for p in players}

        for p in players:
            self.move_player(
                p,
                dt,
                max_speed=196.0,
                accel=1400.0,
                friction=9.2,
                dash_speed=430.0,
                dash_duration=0.24,
                dash_cooldown=2.2,
            )
            if p.alive:
                self.clamp_to_rect(p, self.left, self.top, self.right, self.bottom, bounce=0.35)
                for pil in self.pillars:
                    self.resolve_circle_obstacle(p, pil["x"], pil["y"], pil["r"], bounce=0.45)

                # Speed boost pads
                for pad in self.pads:
                    if self.elapsed < pad["readyAt"]:
                        continue
                    if math.hypot(p.x - pad["x"], p.y - pad["y"]) < p.radius + pad["r"] * 0.72:
                        p.boost_until = self.elapsed + 2.0
                        pad["readyAt"] = self.elapsed + 2.4
                        self.emit("powerup", x=round(pad["x"], 1), y=round(pad["y"], 1), pid=p.id)

                p.round_metric = self.elapsed

        # Player bumps (allowing sneaky betrayal dashes in FFA / vs enemy team!)
        self.resolve_player_collisions(players, base_bump=170.0, dash_knockback=365.0)

        # Advance AI Boss Monster
        self._step_monster(dt, players)

        # Monster catch check -> instant KO! (Active whenever monster isn't asleep/stunned and round not already won)
        m = self.monster
        if self._end_countdown is None and m["state"] not in ("SLEEP",) and not m["stunned"]:
            catch_margin = 5.0
            for p in players:
                if not p.alive:
                    continue
                if math.hypot(p.x - m["x"], p.y - m["y"]) <= (m["r"] + p.radius - catch_margin):
                    killer = None
                    if p.last_hit_by and (self.elapsed - p.last_hit_time) <= 2.2:
                        killer = player_map.get(p.last_hit_by)
                    self.eliminate(p, killer=killer, falling=False, reason="괴물에게 잡힘!")

        return self.check_survival_done(dt, players)

    def metric_label(self, player: Player) -> str:
        if player.alive:
            return f"생존 ({player.round_metric:.1f}초)"
        return f"{player.round_metric:.1f}초"

    def serialize_map(self, players: list[Player]) -> dict[str, Any]:
        m = self.monster
        return {
            "bounds": [self.left, self.top, self.right, self.bottom],
            "rage": self.rage_level(),
            "pillars": self.pillars,
            "pads": [
                {
                    "x": pad["x"],
                    "y": pad["y"],
                    "r": pad["r"],
                    "ready": self.elapsed >= pad["readyAt"],
                }
                for pad in self.pads
            ],
            "monster": {
                "x": round(m["x"], 1),
                "y": round(m["y"], 1),
                "vx": round(m["vx"], 1),
                "vy": round(m["vy"], 1),
                "r": m["r"],
                "fx": round(m["fx"], 2),
                "fy": round(m["fy"], 2),
                "state": m["state"],
                "stunned": m["stunned"],
                "chargeDx": round(m["chargeDx"], 3),
                "chargeDy": round(m["chargeDy"], 3),
                "targetId": m["targetId"],
            },
        }
