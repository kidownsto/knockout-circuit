from __future__ import annotations

import math
from typing import Any

from server.games.base import BaseMiniGame
from server.models import Player, WORLD_H, WORLD_W


class MonsterChaseGame(BaseMiniGame):
    game_id = "monster_chase"

    def _create_monster(
        self,
        mid: int,
        x: float,
        y: float,
        *,
        sleep_time: float = 1.4,
        next_charge_at: float = 4.2,
    ) -> dict[str, Any]:
        return {
            "id": mid,
            "x": x,
            "y": y,
            "vx": 0.0,
            "vy": 0.0,
            "r": 28.0,
            "state": "SLEEP",  # SLEEP | CHASE | TELEGRAPH | CHARGE | RECOVER
            "timer": sleep_time,
            "fx": 1.0,
            "fy": 0.0,
            "chargeDx": 1.0,
            "chargeDy": 0.0,
            "targetId": None,
            "stunned": False,
            "nextChargeAt": next_charge_at,
            "retargetAt": 0.0,
        }

    @property
    def monster(self) -> dict[str, Any]:
        """Primary boss monster (backward-compatible accessor)."""
        return self.monsters[0]

    def setup(self, players: list[Player]) -> None:
        self.left = 36.0
        self.right = WORLD_W - 36.0
        self.top = 58.0
        self.bottom = WORLD_H - 36.0

        # 4 wide-spaced dungeon pillars (2x2 layout) for kiting
        self.pillars = [
            {"x": 265.0, "y": 200.0, "r": 26.0},
            {"x": 695.0, "y": 200.0, "r": 26.0},
            {"x": 265.0, "y": 420.0, "r": 26.0},
            {"x": 695.0, "y": 420.0, "r": 26.0},
        ]

        # 4 flank speed boost pads (3.0s cooldown per pad so players rotate routes)
        self.pads: list[dict[str, Any]] = [
            {"id": 1, "x": 115.0, "y": 310.0, "r": 23.0, "readyAt": 0.0},
            {"id": 2, "x": 845.0, "y": 310.0, "r": 23.0, "readyAt": 0.0},
            {"id": 3, "x": 480.0, "y": 105.0, "r": 23.0, "readyAt": 0.0},
            {"id": 4, "x": 480.0, "y": 515.0, "r": 23.0, "readyAt": 0.0},
        ]

        # Escalating multi-monster roster: starts with 1, spawns #2 at 18s and #3 at 36s!
        self.monsters: list[dict[str, Any]] = [
            self._create_monster(1, WORLD_W / 2, 310.0, sleep_time=1.35, next_charge_at=4.2)
        ]
        self._spawn_schedule: list[tuple[float, int]] = [(18.0, 2), (36.0, 3)]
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

    def _pick_spawn_point(self, players: list[Player]) -> tuple[float, float]:
        """Pick a fair spawn point farthest from alive survivors so extra monsters never insta-spawn on top of someone."""
        candidates = [
            (WORLD_W / 2, 310.0),
            (WORLD_W / 2, 165.0),
            (WORLD_W / 2, 455.0),
            (170.0, 310.0),
            (790.0, 310.0),
        ]
        alive = [p for p in players if p.alive]
        if not alive:
            return candidates[0]
        return max(
            candidates,
            key=lambda pt: min(math.hypot(p.x - pt[0], p.y - pt[1]) for p in alive),
        )

    def _pick_target(self, m: dict[str, Any], players: list[Player]) -> Player | None:
        alive = [p for p in players if p.alive]
        if not alive:
            return None
        # Prefer an untargeted survivor so multiple monsters flank & pincer the lobby!
        taken = {
            other["targetId"]
            for other in self.monsters
            if other["id"] != m["id"] and other["targetId"] is not None
        }
        unclaimed = [p for p in alive if p.id not in taken]
        pool = unclaimed if unclaimed else alive
        return min(pool, key=lambda p: math.hypot(p.x - m["x"], p.y - m["y"]))

    def _step_monster(self, m: dict[str, Any], dt: float, players: list[Player], rage: int) -> None:
        alive_map = {p.id: p for p in players if p.alive}
        target = alive_map.get(m["targetId"]) if m["targetId"] else None
        if target is None or self.elapsed >= m["retargetAt"]:
            nearest = self._pick_target(m, players)
            if target is None:
                target = nearest
            elif nearest and nearest.id != target.id:
                d_cur = math.hypot(target.x - m["x"], target.y - m["y"])
                d_new = math.hypot(nearest.x - m["x"], nearest.y - m["y"])
                if d_new + 55.0 < d_cur:
                    target = nearest
            m["targetId"] = target.id if target else None
            m["retargetAt"] = self.elapsed + 0.55

        state = m["state"]
        if state == "SLEEP":
            m["timer"] -= dt
            m["vx"] = 0.0
            m["vy"] = 0.0
            if m["timer"] <= 0.0:
                m["state"] = "CHASE"
                self.emit("monster_roar", x=round(m["x"], 1), y=round(m["y"], 1), rage=rage)
                if m["id"] == 1:
                    self.add_feed("👾 괴물이 깨어났습니다! 끝까지 도망치세요!", "ko")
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

            # Smooth obstacle avoidance around pillars & gentle separation from sibling monsters
            avoid_x, avoid_y = 0.0, 0.0
            for pil in self.pillars:
                px = m["x"] - pil["x"]
                py = m["y"] - pil["y"]
                pd = math.hypot(px, py)
                safe_d = m["r"] + pil["r"] + 34.0
                if pd < safe_d:
                    if pd < 1.0:
                        px, py, pd = 1.0, 0.0, 1.0
                    nx, ny = px / pd, py / pd
                    push = (safe_d - pd) / safe_d * 2.2
                    tx, ty = -ny, nx
                    if tx * dir_x + ty * dir_y < 0:
                        tx, ty = -tx, -ty
                    avoid_x += nx * push + tx * (push * 0.95)
                    avoid_y += ny * push + ty * (push * 0.95)

            for other in self.monsters:
                if other["id"] == m["id"]:
                    continue
                ox = m["x"] - other["x"]
                oy = m["y"] - other["y"]
                od = math.hypot(ox, oy)
                min_sep = m["r"] * 3.1
                if od < min_sep:
                    if od < 1.0:
                        ox, oy, od = 1.0, 0.0, 1.0
                    push = (min_sep - od) / min_sep * 1.4
                    avoid_x += (ox / od) * push
                    avoid_y += (oy / od) * push

            steer_x = dir_x + avoid_x
            steer_y = dir_y + avoid_y
            smag = max(0.01, math.hypot(steer_x, steer_y))
            steer_x /= smag
            steer_y /= smag

            # Relentless faster chase speeds (exceeds base player 196 so kiting & dashes are essential!)
            chase_speeds = {1: 204.0, 2: 222.0, 3: 242.0, 4: 262.0}
            spd = chase_speeds[rage]
            m["vx"] += (steer_x * spd - m["vx"]) * min(1.0, dt * 8.5)
            m["vy"] += (steer_y * spd - m["vy"]) * min(1.0, dt * 8.5)
            m["fx"] = steer_x
            m["fy"] = steer_y

            m["x"] += m["vx"] * dt
            m["y"] += m["vy"] * dt
            self._clamp_and_collide_monster(m, charging=False)

            # Trigger telegraphed charge attack when in range!
            if self.elapsed >= m["nextChargeAt"] and 68.0 <= dist <= 390.0:
                aim_x = target.x + target.vx * 0.30 - m["x"]
                aim_y = target.y + target.vy * 0.30 - m["y"]
                amag = max(1.0, math.hypot(aim_x, aim_y))
                m["chargeDx"] = aim_x / amag
                m["chargeDy"] = aim_y / amag
                m["fx"] = m["chargeDx"]
                m["fy"] = m["chargeDy"]
                m["vx"] = 0.0
                m["vy"] = 0.0
                m["state"] = "TELEGRAPH"
                m["timer"] = max(0.38, 0.56 - (rage - 1) * 0.06)
                m["stunned"] = False
                self.emit("monster_roar", x=round(m["x"], 1), y=round(m["y"], 1), rage=rage)

        elif state == "TELEGRAPH":
            m["timer"] -= dt
            m["vx"] = 0.0
            m["vy"] = 0.0
            if m["timer"] <= 0.0:
                charge_spd = 565.0 + (rage - 1) * 35.0
                m["vx"] = m["chargeDx"] * charge_spd
                m["vy"] = m["chargeDy"] * charge_spd
                m["state"] = "CHARGE"
                m["timer"] = 0.62

        elif state == "CHARGE":
            m["timer"] -= dt
            m["x"] += m["vx"] * dt
            m["y"] += m["vy"] * dt
            hit_kind = self._clamp_and_collide_monster(m, charging=True)
            if hit_kind in ("pillar", "wall") or m["timer"] <= 0.0:
                # No pillar stun! Monster bounces sharply and resumes hunting right away.
                m["vx"] *= 0.15
                m["vy"] *= 0.15
                m["state"] = "RECOVER"
                m["timer"] = 0.18 if hit_kind in ("pillar", "wall") else 0.22
                m["stunned"] = False
                m["nextChargeAt"] = self.elapsed + max(1.85, 3.05 - (rage - 1) * 0.35)
                if hit_kind == "pillar":
                    self.emit("monster_crash", x=round(m["x"], 1), y=round(m["y"], 1))

        elif state == "RECOVER":
            m["timer"] -= dt
            m["vx"] *= math.exp(-9.0 * dt)
            m["vy"] *= math.exp(-9.0 * dt)
            if m["timer"] <= 0.0:
                m["state"] = "CHASE"
                m["stunned"] = False

    def _clamp_and_collide_monster(self, m: dict[str, Any], *, charging: bool) -> str | None:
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
                        p.boost_until = self.elapsed + 1.6
                        pad["readyAt"] = self.elapsed + 3.0
                        self.emit("powerup", x=round(pad["x"], 1), y=round(pad["y"], 1), pid=p.id)

                p.round_metric = self.elapsed

        # Player bumps (allowing sneaky betrayal dashes in FFA / vs enemy team!)
        self.resolve_player_collisions(players, base_bump=170.0, dash_knockback=365.0)

        # Spawn additional monsters on schedule if survivors remain!
        alive_count = sum(1 for p in players if p.alive)
        if self._end_countdown is None and alive_count >= 2:
            while self._spawn_schedule and self.elapsed >= self._spawn_schedule[0][0]:
                _, mid = self._spawn_schedule.pop(0)
                sx, sy = self._pick_spawn_point(players)
                nm = self._create_monster(
                    mid,
                    sx,
                    sy,
                    sleep_time=0.85,
                    next_charge_at=self.elapsed + 2.6,
                )
                self.monsters.append(nm)
                self.emit("monster_roar", x=round(sx, 1), y=round(sy, 1), rage=self.rage_level())
                if mid == 2:
                    self.add_feed("🚨 경고! 두 번째 괴물이 출현했습니다! (총 2마리)", "ko")
                else:
                    self.add_feed(f"🔥 최종 경보! {mid}번째 괴물 출현!! (총 {mid}마리)", "ko")

        # Escalate rage announcements
        rage = self.rage_level()
        if rage > self._last_rage:
            self._last_rage = rage
            lead = self.monsters[0]
            if rage == 4:
                self.emit("monster_roar", x=round(lead["x"], 1), y=round(lead["y"], 1), rage=rage)
                self.add_feed("🔥 괴물 광폭화! 이동 속도가 극한까지 올라갑니다!", "ko")
            else:
                self.add_feed(f"💢 괴물 분노 Lv.{rage}! 더 빠르게 추격합니다!", "warn")

        # Advance ALL active AI Boss Monsters
        for m in self.monsters:
            self._step_monster(m, dt, players, rage)

        # Catch check for EVERY awake monster -> instant KO!
        if self._end_countdown is None:
            catch_margin = 4.0
            for m in self.monsters:
                if m["state"] == "SLEEP":
                    continue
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

    def _serialize_one_monster(self, m: dict[str, Any]) -> dict[str, Any]:
        return {
            "id": m["id"],
            "x": round(m["x"], 1),
            "y": round(m["y"], 1),
            "vx": round(m["vx"], 1),
            "vy": round(m["vy"], 1),
            "r": m["r"],
            "fx": round(m["fx"], 2),
            "fy": round(m["fy"], 2),
            "state": m["state"],
            "stunned": False,
            "chargeDx": round(m["chargeDx"], 3),
            "chargeDy": round(m["chargeDy"], 3),
            "targetId": m["targetId"],
        }

    def serialize_map(self, players: list[Player]) -> dict[str, Any]:
        serialized = [self._serialize_one_monster(m) for m in self.monsters]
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
            "monster": serialized[0],
            "monsters": serialized,
        }
