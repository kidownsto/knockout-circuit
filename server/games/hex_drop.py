from __future__ import annotations

import math
import random
from typing import Any

from server.games.base import BaseMiniGame
from server.models import Player, WORLD_H, WORLD_W

HEX_R = 26.5
SQRT3 = math.sqrt(3.0)


class HexDropGame(BaseMiniGame):
    game_id = "hex_drop"

    def setup(self, players: list[Player]) -> None:
        self.cx = WORLD_W / 2
        self.cy = WORLD_H / 2
        self.tiles: list[dict[str, Any]] = []
        self._decay_timer = 18.0
        self.crack_duration = 1.35

        # Build wide hexagonal arena filling the 960x600 screen (~215 tiles!)
        tid = 0
        for r in range(-6, 7):
            for q in range(-12, 13):
                x = self.cx + SQRT3 * HEX_R * (q + r * 0.5)
                y = self.cy + 1.5 * HEX_R * r
                if x < 54.0 or x > WORLD_W - 54.0 or y < 48.0 or y > WORLD_H - 48.0:
                    continue
                # Slight chamfer on outer corners so arena looks like a clean stadium
                nx = (x - self.cx) / 435.0
                ny = (y - self.cy) / 260.0
                if nx * nx + ny * ny > 1.32:
                    continue
                dist_norm = math.hypot(nx, ny)
                self.tiles.append(
                    {
                        "id": tid,
                        "q": q,
                        "r": r,
                        "dist": round(dist_norm, 3),
                        "x": round(x, 1),
                        "y": round(y, 1),
                        "state": 0,  # 0=intact, 1=cracking, 2=gone
                        "timer": 0.0,
                    }
                )
                tid += 1

        # Spread 8 players widely across an elliptical ring so nobody starts crowded
        spawn_candidates = [t for t in self.tiles if 0.55 <= t["dist"] <= 0.82]
        spawn_candidates.sort(key=lambda t: math.atan2(t["y"] - self.cy, t["x"] - self.cx))
        n = max(1, len(players))
        step = max(1, len(spawn_candidates) // n)
        for idx, p in enumerate(players):
            tile = spawn_candidates[(idx * step) % len(spawn_candidates)]
            p.reset_for_round(tile["x"], tile["y"])
            p.radius = 16.0  # Proportional to wider hex arena
            ang = math.atan2(self.cy - tile["y"], self.cx - tile["x"])
            p.facing_x = math.cos(ang)
            p.facing_y = math.sin(ang)

    def _tile_under(self, x: float, y: float) -> dict[str, Any] | None:
        best: dict[str, Any] | None = None
        best_d2 = (HEX_R * 1.06) ** 2
        for t in self.tiles:
            if t["state"] == 2:
                continue
            dx = x - t["x"]
            dy = y - t["y"]
            d2 = dx * dx + dy * dy
            if d2 < best_d2:
                best_d2 = d2
                best = t
        return best

    def step(self, dt: float, players: list[Player]) -> bool:
        self.elapsed += dt
        player_map = {p.id: p for p in players}

        for p in players:
            self.move_player(
                p,
                dt,
                max_speed=155.0,
                accel=1250.0,
                friction=9.4,
                dash_speed=335.0,
                dash_duration=0.29,
                dash_cooldown=2.3,
            )
            if p.alive:
                p.round_metric = self.elapsed

        self.resolve_player_collisions(players, base_bump=125.0, dash_knockback=245.0)

        # Update cracking tiles
        for t in self.tiles:
            if t["state"] == 1:
                t["timer"] -= dt
                if t["timer"] <= 0.0:
                    t["state"] = 2
                    self.emit("tile_break", x=t["x"], y=t["y"])

        # Gentle outer-rim decay after 18s to guide survivors toward center climax
        if self.elapsed >= self._decay_timer:
            self._decay_timer += 1.05
            intact = [t for t in self.tiles if t["state"] == 0]
            if intact:
                intact.sort(key=lambda t: t["dist"], reverse=True)
                outer_pool = intact[: max(6, len(intact) // 8)]
                for chosen in random.sample(outer_pool, k=min(3, len(outer_pool))):
                    chosen["state"] = 1
                    chosen["timer"] = self.crack_duration

        # Check tile step & falling (1.5s start grace)
        grace = self.elapsed < 1.5
        for p in players:
            if not p.alive:
                continue
            airborne = self.elapsed < p.dash_active_until
            tile = self._tile_under(p.x, p.y)
            if tile is not None:
                if not grace and not airborne and tile["state"] == 0:
                    tile["state"] = 1
                    tile["timer"] = self.crack_duration
            elif not airborne:
                killer = None
                if p.last_hit_by and (self.elapsed - p.last_hit_time) <= 2.4:
                    killer = player_map.get(p.last_hit_by)
                self.eliminate(p, killer=killer, falling=True, reason="추락!")

        return self.check_survival_done(dt, players)

    def metric_label(self, player: Player) -> str:
        if player.alive:
            return f"생존 ({player.round_metric:.1f}초)"
        return f"{player.round_metric:.1f}초"

    def serialize_map(self, players: list[Player]) -> dict[str, Any]:
        return {
            "hexR": HEX_R,
            "crackDur": self.crack_duration,
            "tiles": [
                [t["x"], t["y"], t["state"], round(t["timer"], 2)]
                for t in self.tiles
                if t["state"] != 2
            ],
        }
