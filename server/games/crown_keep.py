from __future__ import annotations

import math
import random
from typing import Any

from server.games.base import BaseMiniGame, is_enemy
from server.models import Player, WORLD_H, WORLD_W


class CrownKeepGame(BaseMiniGame):
    game_id = "crown_keep"

    def setup(self, players: list[Player]) -> None:
        # Wide open stadium (~2.2x effective area relative to player size)
        self.left = 24.0
        self.right = WORLD_W - 24.0
        self.top = 22.0
        self.bottom = WORLD_H - 22.0

        self.crown_x = WORLD_W / 2
        self.crown_y = WORLD_H / 2
        self.crown_holder_id: str | None = None
        self.steal_lock_until: float = 0.0
        self._fever_announced = False

        # 4 wide-spaced cover pillars
        self.pillars = [
            {"x": 265.0, "y": 175.0, "r": 22.0},
            {"x": 695.0, "y": 175.0, "r": 22.0},
            {"x": 265.0, "y": 425.0, "r": 22.0},
            {"x": 695.0, "y": 425.0, "r": 22.0},
        ]
        # 2 speed boost pads on flanks
        self.pads = [
            {"x": 110.0, "y": 300.0, "r": 24.0},
            {"x": 850.0, "y": 300.0, "r": 24.0},
        ]
        # 4 mystery portals near corners -> teleport entrant to a random safe location!
        self.portals: list[dict[str, Any]] = [
            {"id": 1, "x": 115.0, "y": 100.0, "r": 22.0, "readyAt": 0.0},
            {"id": 2, "x": 845.0, "y": 100.0, "r": 22.0, "readyAt": 0.0},
            {"id": 3, "x": 115.0, "y": 500.0, "r": 22.0, "readyAt": 0.0},
            {"id": 4, "x": 845.0, "y": 500.0, "r": 22.0, "readyAt": 0.0},
        ]
        self.player_portal_cd: dict[str, float] = {}

        self.spawn_circle(players, radius=215.0)
        for p in players:
            p.radius = 14.5  # Compact scale makes the arena feel spacious for 8 players

    def is_fever(self) -> bool:
        return (self.duration - self.elapsed) <= 15.0

    def _pick_random_portal_dest(self, from_x: float, from_y: float) -> tuple[float, float]:
        best: tuple[float, float] | None = None
        best_dist = -1.0
        for _ in range(45):
            tx = random.uniform(self.left + 48.0, self.right - 48.0)
            ty = random.uniform(self.top + 48.0, self.bottom - 48.0)
            # Avoid landing inside pillars or right on top of another portal
            if any(math.hypot(tx - pil["x"], ty - pil["y"]) < pil["r"] + 30.0 for pil in self.pillars):
                continue
            if any(math.hypot(tx - pt["x"], ty - pt["y"]) < pt["r"] + 55.0 for pt in self.portals):
                continue
            d = math.hypot(tx - from_x, ty - from_y)
            if d >= 270.0:
                return (round(tx, 1), round(ty, 1))
            if d > best_dist:
                best_dist = d
                best = (round(tx, 1), round(ty, 1))
        return best or (WORLD_W / 2, WORLD_H / 2)

    def step(self, dt: float, players: list[Player]) -> bool:
        self.elapsed += dt
        player_map = {p.id: p for p in players}

        if self.is_fever() and not self._fever_announced:
            self._fever_announced = True
            self.emit("fever")
            self.add_feed("🔥 피버 타임! 마지막 15초 왕관 점수 2배!", "buff")

        for p in players:
            self.move_player(
                p,
                dt,
                max_speed=195.0,
                accel=1350.0,
                friction=9.0,
                dash_speed=410.0,
                dash_duration=0.25,
                dash_cooldown=2.2,
            )
            self.clamp_to_rect(p, self.left, self.top, self.right, self.bottom, bounce=0.4)
            for pil in self.pillars:
                self.resolve_circle_obstacle(p, pil["x"], pil["y"], pil["r"], bounce=0.55)

            # Speed boost pads
            for pad in self.pads:
                if math.hypot(p.x - pad["x"], p.y - pad["y"]) < p.radius + pad["r"] * 0.72:
                    if self.elapsed >= p.boost_until - 0.5:
                        p.boost_until = self.elapsed + 2.1
                        self.emit("powerup", x=round(pad["x"], 1), y=round(pad["y"], 1), pid=p.id)

            # Mystery random teleport portals
            cd_until = self.player_portal_cd.get(p.id, 0.0)
            if self.elapsed >= cd_until:
                for pt in self.portals:
                    if self.elapsed < pt["readyAt"]:
                        continue
                    if math.hypot(p.x - pt["x"], p.y - pt["y"]) < p.radius + pt["r"] * 0.65:
                        old_x, old_y = p.x, p.y
                        tx, ty = self._pick_random_portal_dest(old_x, old_y)
                        p.x, p.y = tx, ty
                        p.vx *= 0.4
                        p.vy *= 0.4
                        pt["readyAt"] = self.elapsed + 1.15
                        self.player_portal_cd[p.id] = self.elapsed + 3.2
                        self.emit(
                            "portal",
                            fx=round(old_x, 1),
                            fy=round(old_y, 1),
                            tx=tx,
                            ty=ty,
                            pid=p.id,
                        )
                        if p.has_crown:
                            self.crown_x, self.crown_y = tx, ty
                            self.add_feed(f"🌀 {p.name} 왕관을 들고 포탈로 탈출!", "buff")
                        break

        # During the 1.5s post-steal phase, crown holder phases cleanly through all players!
        ghost_ids = (
            {self.crown_holder_id}
            if (self.crown_holder_id and self.elapsed < self.steal_lock_until)
            else None
        )
        contacts = self.resolve_player_collisions(
            players,
            base_bump=155.0,
            dash_knockback=340.0,
            ghost_player_ids=ghost_ids,
        )

        # Crown pickup if dropped
        if self.crown_holder_id is None or self.crown_holder_id not in player_map:
            self.crown_holder_id = None
            for p in players:
                if math.hypot(p.x - self.crown_x, p.y - self.crown_y) < p.radius + 20.0:
                    self._assign_crown(p, prev_holder=None, all_players=players)
                    break

        # Crown steal on enemy contact
        if self.crown_holder_id and self.elapsed >= self.steal_lock_until:
            for a, b, _heavy in contacts:
                holder = None
                stealer = None
                if a.id == self.crown_holder_id and is_enemy(a, b, self.mode):
                    holder, stealer = a, b
                elif b.id == self.crown_holder_id and is_enemy(a, b, self.mode):
                    holder, stealer = b, a
                if holder and stealer:
                    self._assign_crown(stealer, prev_holder=holder, all_players=players)
                    break

        # Award crown holding points
        if self.crown_holder_id:
            holder = player_map.get(self.crown_holder_id)
            if holder:
                self.crown_x = holder.x
                self.crown_y = holder.y
                rate = 10.0 if self.is_fever() else 5.0
                holder.round_metric += rate * dt

        return self.elapsed >= self.duration

    def _assign_crown(
        self, new_holder: Player, prev_holder: Player | None, all_players: list[Player]
    ) -> None:
        if prev_holder:
            prev_holder.has_crown = False
        self.crown_holder_id = new_holder.id
        new_holder.has_crown = True
        self.steal_lock_until = self.elapsed + 1.5
        new_holder.invuln_until = self.elapsed + 1.5
        self.crown_x = new_holder.x
        self.crown_y = new_holder.y

        # Shockwave pushes crowded enemies outward so the holder gets breathing room!
        for other in all_players:
            if other.id == new_holder.id or not is_enemy(new_holder, other, self.mode):
                continue
            dx = other.x - new_holder.x
            dy = other.y - new_holder.y
            dist = math.hypot(dx, dy)
            if dist < 135.0:
                if dist < 1.0:
                    dx, dy, dist = 1.0, 0.0, 1.0
                strength = 340.0 * (1.0 - dist / 155.0) + 120.0
                other.vx += (dx / dist) * strength
                other.vy += (dy / dist) * strength

        self.emit("crown_steal", x=round(new_holder.x, 1), y=round(new_holder.y, 1), pid=new_holder.id)
        if prev_holder:
            self.add_feed(f"👑 {new_holder.name}이(가) {prev_holder.name}의 왕관을 강탈!", "win")
        else:
            self.add_feed(f"👑 {new_holder.name} 왕관 획득!", "win")

    def sort_key(self, player: Player) -> tuple[Any, ...]:
        return (round(player.round_metric, 2), player.round_bonus)

    def metric_label(self, player: Player) -> str:
        return f"왕관 {int(round(player.round_metric))}pt"

    def serialize_map(self, players: list[Player]) -> dict[str, Any]:
        return {
            "bounds": [self.left, self.top, self.right, self.bottom],
            "pillars": self.pillars,
            "pads": self.pads,
            "portals": [
                {
                    "x": pt["x"],
                    "y": pt["y"],
                    "r": pt["r"],
                    "ready": self.elapsed >= pt["readyAt"],
                }
                for pt in self.portals
            ],
            "crown": {
                "x": round(self.crown_x, 1),
                "y": round(self.crown_y, 1),
                "holderId": self.crown_holder_id,
                "locked": self.elapsed < self.steal_lock_until,
            },
            "fever": self.is_fever(),
        }
