from __future__ import annotations

import math
import random
from typing import Any

from server.games.base import BaseMiniGame
from server.models import Player, WORLD_H, WORLD_W


def _point_seg_dist(px: float, py: float, x1: float, y1: float, x2: float, y2: float) -> float:
    dx = x2 - x1
    dy = y2 - y1
    l2 = dx * dx + dy * dy
    if l2 < 1e-6:
        return math.hypot(px - x1, py - y1)
    t = max(0.0, min(1.0, ((px - x1) * dx + (py - y1) * dy) / l2))
    proj_x = x1 + t * dx
    proj_y = y1 + t * dy
    return math.hypot(px - proj_x, py - proj_y)


class LaserGridGame(BaseMiniGame):
    game_id = "laser_grid"

    def setup(self, players: list[Player]) -> None:
        self.left = 70.0
        self.right = WORLD_W - 70.0
        self.top = 60.0
        self.bottom = WORLD_H - 60.0
        self.lasers: list[dict[str, Any]] = []
        self.meteors: list[dict[str, Any]] = []
        self._wave_timer = 1.15
        self._hazard_id = 0

        self.spawn_circle(players, radius=135.0)
        for p in players:
            p.hp = 2
            p.max_hp = 2

    def _difficulty(self) -> int:
        return min(6, 1 + int(self.elapsed // 7.5))

    def _add_laser_line(
        self, x1: float, y1: float, x2: float, y2: float, warn_sec: float, width: float = 24.0
    ) -> None:
        self._hazard_id += 1
        self.lasers.append(
            {
                "id": self._hazard_id,
                "x1": round(x1, 1),
                "y1": round(y1, 1),
                "x2": round(x2, 1),
                "y2": round(y2, 1),
                "width": width,
                "spawnAt": self.elapsed,
                "fireAt": self.elapsed + warn_sec,
                "endAt": self.elapsed + warn_sec + 0.44,
                "fired": False,
            }
        )

    def _spawn_laser(self, warn_sec: float, players: list[Player]) -> None:
        kind = random.choice(["h", "v", "diag"])
        alive = [p for p in players if p.alive]
        target = random.choice(alive) if (alive and random.random() < 0.65) else None

        if kind == "h":
            y = target.y if target else random.uniform(self.top + 32, self.bottom - 32)
            self._add_laser_line(self.left, y, self.right, y, warn_sec)
        elif kind == "v":
            x = target.x if target else random.uniform(self.left + 36, self.right - 36)
            self._add_laser_line(x, self.top, x, self.bottom, warn_sec)
        else:
            tx = target.x if target else random.uniform(self.left + 110, self.right - 110)
            ty = target.y if target else random.uniform(self.top + 80, self.bottom - 80)
            ang = random.choice([math.pi * 0.25, -math.pi * 0.25, math.pi * 0.17, -math.pi * 0.17])
            dx, dy = math.cos(ang) * 760.0, math.sin(ang) * 760.0
            self._add_laser_line(tx - dx, ty - dy, tx + dx, ty + dy, warn_sec)

    def _spawn_cross_laser(self, warn_sec: float, players: list[Player]) -> None:
        """Spawn a '+' or 'X' intersecting laser pair targeting a survivor."""
        alive = [p for p in players if p.alive]
        if alive:
            t = random.choice(alive)
            tx, ty = t.x, t.y
        else:
            tx = (self.left + self.right) * 0.5
            ty = (self.top + self.bottom) * 0.5

        if random.random() < 0.5:
            # Plus (+) cross
            self._add_laser_line(self.left, ty, self.right, ty, warn_sec, width=23.0)
            self._add_laser_line(tx, self.top, tx, self.bottom, warn_sec, width=23.0)
        else:
            # X diagonal cross
            for ang in (math.pi * 0.25, -math.pi * 0.25):
                dx, dy = math.cos(ang) * 760.0, math.sin(ang) * 760.0
                self._add_laser_line(tx - dx, ty - dy, tx + dx, ty + dy, warn_sec, width=23.0)

    def _spawn_meteor(self, warn_sec: float, players: list[Player], lvl: int) -> None:
        self._hazard_id += 1
        alive = [p for p in players if p.alive]
        if alive and random.random() < 0.72:
            t = random.choice(alive)
            # Slightly lead the moving player for intense dodging
            mx = max(self.left + 45, min(self.right - 45, t.x + t.vx * 0.28 + random.uniform(-48, 48)))
            my = max(self.top + 45, min(self.bottom - 45, t.y + t.vy * 0.28 + random.uniform(-48, 48)))
        else:
            mx = random.uniform(self.left + 55, self.right - 55)
            my = random.uniform(self.top + 55, self.bottom - 55)

        rad = random.uniform(52.0, 68.0) + min(10.0, (lvl - 1) * 2.0)
        self.meteors.append(
            {
                "id": self._hazard_id,
                "x": round(mx, 1),
                "y": round(my, 1),
                "r": round(rad, 1),
                "spawnAt": self.elapsed,
                "fireAt": self.elapsed + warn_sec,
                "endAt": self.elapsed + warn_sec + 0.28,
                "fired": False,
            }
        )

    def _damage_player(self, p: Player, source: str) -> None:
        if not p.alive or self.elapsed < p.invuln_until:
            return
        p.hp -= 1
        if p.hp > 0:
            p.invuln_until = self.elapsed + 0.85
            self.emit("shield_break", x=round(p.x, 1), y=round(p.y, 1), pid=p.id)
            self.add_feed(f"🛡️ {p.name} 실드 파괴!", "warn")
        else:
            self.eliminate(p, falling=False, reason=f"{source} 피격 탈락!")

    def step(self, dt: float, players: list[Player]) -> bool:
        self.elapsed += dt
        lvl = self._difficulty()

        # Escalating bullet-hell laser & meteor waves
        self._wave_timer -= dt
        if self._wave_timer <= 0.0:
            warn = max(0.72, 1.24 - (lvl - 1) * 0.105)
            laser_count = 2 + (1 if lvl >= 3 else 0) + (1 if lvl >= 5 else 0)
            meteor_count = 1 + (1 if lvl >= 2 else 0) + (1 if lvl >= 4 else 0) + (1 if lvl >= 6 else 0)

            if lvl >= 3 and random.random() < 0.55:
                self._spawn_cross_laser(warn + 0.05, players)
                laser_count = max(1, laser_count - 1)

            for _ in range(laser_count):
                self._spawn_laser(warn, players)
            for _ in range(meteor_count):
                self._spawn_meteor(warn + 0.06, players, lvl)

            self._wave_timer = max(0.74, 1.72 - (lvl - 1) * 0.20)
            self.emit("warn", level=lvl)

        for p in players:
            self.move_player(
                p,
                dt,
                max_speed=205.0,
                accel=1420.0,
                friction=10.2,
                dash_speed=420.0,
                dash_duration=0.23,
                dash_cooldown=2.2,
                dash_invuln=0.21,
            )
            if p.alive:
                self.clamp_to_rect(p, self.left, self.top, self.right, self.bottom, bounce=0.2)
                p.round_metric = self.elapsed

        self.resolve_player_collisions(players, base_bump=125.0, dash_knockback=230.0)

        # Fire & check lasers
        for lz in self.lasers:
            if not lz["fired"] and self.elapsed >= lz["fireAt"]:
                lz["fired"] = True
                self.emit("laser_fire", x1=lz["x1"], y1=lz["y1"], x2=lz["x2"], y2=lz["y2"])
            if lz["fireAt"] <= self.elapsed <= lz["endAt"]:
                hit_r = lz["width"] * 0.5
                for p in players:
                    if not p.alive or self.elapsed < p.invuln_until:
                        continue
                    d = _point_seg_dist(p.x, p.y, lz["x1"], lz["y1"], lz["x2"], lz["y2"])
                    if d < p.radius * 0.88 + hit_r:
                        self._damage_player(p, "레이저")

        # Fire & check meteors
        for mt in self.meteors:
            if not mt["fired"] and self.elapsed >= mt["fireAt"]:
                mt["fired"] = True
                self.emit("meteor_hit", x=mt["x"], y=mt["y"], r=mt["r"])
            if mt["fireAt"] <= self.elapsed <= mt["endAt"]:
                for p in players:
                    if not p.alive or self.elapsed < p.invuln_until:
                        continue
                    if math.hypot(p.x - mt["x"], p.y - mt["y"]) < p.radius * 0.82 + mt["r"]:
                        self._damage_player(p, "운석")

        self.lasers = [lz for lz in self.lasers if lz["endAt"] > self.elapsed]
        self.meteors = [mt for mt in self.meteors if mt["endAt"] > self.elapsed]

        return self.check_survival_done(dt, players)

    def metric_label(self, player: Player) -> str:
        if player.alive:
            return f"생존 ({player.round_metric:.1f}초)"
        return f"{player.round_metric:.1f}초"

    def serialize_map(self, players: list[Player]) -> dict[str, Any]:
        return {
            "bounds": [self.left, self.top, self.right, self.bottom],
            "level": self._difficulty(),
            "lasers": [
                {
                    "x1": lz["x1"],
                    "y1": lz["y1"],
                    "x2": lz["x2"],
                    "y2": lz["y2"],
                    "w": lz["width"],
                    "active": self.elapsed >= lz["fireAt"],
                    "prog": round(
                        min(
                            1.0,
                            max(0.0, (self.elapsed - lz["spawnAt"]) / max(0.01, lz["fireAt"] - lz["spawnAt"])),
                        ),
                        2,
                    ),
                }
                for lz in self.lasers
            ],
            "meteors": [
                {
                    "x": mt["x"],
                    "y": mt["y"],
                    "r": mt["r"],
                    "active": self.elapsed >= mt["fireAt"],
                    "prog": round(
                        min(
                            1.0,
                            max(0.0, (self.elapsed - mt["spawnAt"]) / max(0.01, mt["fireAt"] - mt["spawnAt"])),
                        ),
                        2,
                    ),
                }
                for mt in self.meteors
            ],
        }
