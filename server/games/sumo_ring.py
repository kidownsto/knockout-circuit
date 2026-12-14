from __future__ import annotations

import math
import random
from typing import Any

from server.games.base import BaseMiniGame
from server.models import Player, WORLD_H, WORLD_W


class SumoRingGame(BaseMiniGame):
    game_id = "sumo_ring"

    def setup(self, players: list[Player]) -> None:
        self.cx = WORLD_W / 2
        self.cy = WORLD_H / 2
        self.initial_radius = 255.0
        self.ring_radius = self.initial_radius
        self.min_radius = 85.0
        self.orbs: list[dict[str, Any]] = []
        self._orb_timer = 6.0
        self._orb_seq = 0
        self.spawn_circle(players, radius=155.0)

    def step(self, dt: float, players: list[Player]) -> bool:
        self.elapsed += dt
        player_map = {p.id: p for p in players}

        # Shrink ring gently after 8 seconds
        if self.elapsed > 8.0 and self.ring_radius > self.min_radius:
            self.ring_radius = max(self.min_radius, self.ring_radius - 3.3 * dt)

        # Spawn power orbs inside safe zone
        self._orb_timer -= dt
        if self._orb_timer <= 0.0 and len(self.orbs) < 2 and self.ring_radius > 110.0:
            self._orb_timer = 7.0
            self._orb_seq += 1
            ang = random.uniform(0, 2 * math.pi)
            dist = random.uniform(25.0, self.ring_radius * 0.68)
            ox = self.cx + math.cos(ang) * dist
            oy = self.cy + math.sin(ang) * dist
            self.orbs.append({"id": self._orb_seq, "x": round(ox, 1), "y": round(oy, 1), "r": 14.0})
            self.emit("orb_spawn", x=round(ox, 1), y=round(oy, 1))

        # Remove orbs that fell outside shrinking ring
        self.orbs = [
            o for o in self.orbs
            if math.hypot(o["x"] - self.cx, o["y"] - self.cy) < self.ring_radius - 16.0
        ]

        # Move players with controllable sumo momentum
        for p in players:
            boosted = self.elapsed < p.boost_until
            p.radius = 24.0 if boosted else 19.5
            self.move_player(
                p,
                dt,
                max_speed=185.0,
                accel=1020.0,
                friction=4.5,
                dash_speed=435.0,
                dash_duration=0.25,
                dash_cooldown=2.2,
            )
            if p.alive:
                p.round_metric = self.elapsed

        # Sumo collisions
        self.resolve_player_collisions(players, base_bump=200.0, dash_knockback=440.0)

        # Orb pickup check
        for p in players:
            if not p.alive:
                continue
            for orb in list(self.orbs):
                if math.hypot(p.x - orb["x"], p.y - orb["y"]) < p.radius + orb["r"]:
                    self.orbs.remove(orb)
                    p.boost_until = self.elapsed + 4.8
                    self.emit("powerup", x=round(p.x, 1), y=round(p.y, 1), pid=p.id)
                    self.add_feed(f"⚡ {p.name} 파워 업!", "buff")

        # Ring-out check
        for p in players:
            if not p.alive:
                continue
            dist = math.hypot(p.x - self.cx, p.y - self.cy)
            if dist > self.ring_radius + 7.0:
                killer = None
                if p.last_hit_by and (self.elapsed - p.last_hit_time) <= 3.5:
                    killer = player_map.get(p.last_hit_by)
                self.eliminate(p, killer=killer, falling=True, reason="장외!")

        return self.check_survival_done(dt, players)

    def metric_label(self, player: Player) -> str:
        if player.alive:
            return f"생존 ({player.round_metric:.1f}초)"
        return f"{player.round_metric:.1f}초"

    def serialize_map(self, players: list[Player]) -> dict[str, Any]:
        return {
            "cx": self.cx,
            "cy": self.cy,
            "radius": round(self.ring_radius, 1),
            "initialRadius": self.initial_radius,
            "shrinking": self.elapsed > 8.0 and self.ring_radius > self.min_radius,
            "orbs": self.orbs,
        }
