from __future__ import annotations

import math
from typing import Any

from server.models import GAME_CATALOG, Player, WORLD_H, WORLD_W


def is_enemy(a: Player, b: Player, mode: str) -> bool:
    if a.id == b.id:
        return False
    if mode == "ffa":
        return True
    return a.team != b.team


def clamp(val: float, lo: float, hi: float) -> float:
    return lo if val < lo else hi if val > hi else val


class BaseMiniGame:
    game_id: str = ""
    default_duration: float = 45.0

    def __init__(self, players: list[Player], mode: str) -> None:
        self.mode = mode
        meta = GAME_CATALOG[self.game_id]
        self.duration: float = float(meta["duration"])
        self.elapsed: float = 0.0
        self.events: list[dict[str, Any]] = []
        self.feed: list[dict[str, Any]] = []
        self._end_countdown: float | None = None
        self._initial_teams: set[int] = {p.team for p in players}
        self._initial_count: int = len(players)
        self.setup(players)

    def setup(self, players: list[Player]) -> None:
        raise NotImplementedError

    def step(self, dt: float, players: list[Player]) -> bool:
        """Advance simulation by dt. Return True when round is over."""
        raise NotImplementedError

    def serialize_map(self, players: list[Player]) -> dict[str, Any]:
        return {}

    def metric_label(self, player: Player) -> str:
        return f"{player.round_metric:.1f}"

    def sort_key(self, player: Player) -> tuple[Any, ...]:
        """Higher tuple sorts earlier (better rank)."""
        return (1 if player.alive else 0, player.round_metric, player.round_bonus)

    def emit(self, event_type: str, **payload: Any) -> None:
        ev = {"type": event_type}
        ev.update(payload)
        self.events.append(ev)

    def add_feed(self, text: str, tone: str = "info") -> None:
        self.feed.append({"text": text, "tone": tone, "t": round(self.elapsed, 2)})
        if len(self.feed) > 5:
            self.feed.pop(0)
        self.emit("feed", text=text, tone=tone)

    def pop_events(self) -> list[dict[str, Any]]:
        out = self.events
        self.events = []
        return out

    # --- Shared arcade movement & collision physics ---

    def move_player(
        self,
        p: Player,
        dt: float,
        *,
        max_speed: float = 265.0,
        accel: float = 1750.0,
        friction: float = 8.5,
        dash_speed: float = 550.0,
        dash_duration: float = 0.25,
        dash_cooldown: float = 1.65,
        allow_dash: bool = True,
        dash_invuln: float = 0.0,
    ) -> bool:
        """Apply input acceleration, friction, and dash. Returns True if dash triggered."""
        now = self.elapsed
        p.dash_cd = max(0.0, p.dash_cd - dt)

        if not p.alive:
            p.dash_requested = False
            if p.fall_progress > 0.0 and p.fall_progress < 1.0:
                p.fall_progress = min(1.0, p.fall_progress + dt * 2.2)
            return False

        stunned = now < p.stun_until
        boosted = now < p.boost_until
        speed_mult = 1.15 if boosted else 1.0
        if p.has_crown:
            speed_mult *= 1.14

        dx = 0.0 if stunned else p.input_dx
        dy = 0.0 if stunned else p.input_dy
        mag = math.hypot(dx, dy)
        if mag > 0.01:
            dx /= mag
            dy /= mag
            p.facing_x = dx
            p.facing_y = dy

        dashed = False
        if p.dash_requested:
            p.dash_requested = False
            if allow_dash and not stunned and p.dash_cd <= 0.0:
                ddx, ddy = p.dash_dir_x, p.dash_dir_y
                dmag = math.hypot(ddx, ddy)
                if dmag > 0.01:
                    ddx /= dmag
                    ddy /= dmag
                elif mag > 0.01:
                    ddx, ddy = dx, dy
                else:
                    ddx, ddy = p.facing_x, p.facing_y
                p.facing_x = ddx
                p.facing_y = ddy
                p.vx = ddx * dash_speed * (1.12 if boosted else 1.0)
                p.vy = ddy * dash_speed * (1.12 if boosted else 1.0)
                p.dash_cd = dash_cooldown
                p.dash_cd_max = dash_cooldown
                p.dash_active_until = now + dash_duration
                if dash_invuln > 0.0:
                    p.invuln_until = max(p.invuln_until, now + dash_invuln)
                self.emit("dash", x=round(p.x, 1), y=round(p.y, 1), pid=p.id)
                dashed = True

        dashing = now < p.dash_active_until
        if not dashing:
            if mag > 0.01:
                p.vx += dx * accel * dt
                p.vy += dy * accel * dt
            # Exponential damping
            damp = math.exp(-friction * dt)
            if mag <= 0.01:
                p.vx *= damp
                p.vy *= damp
            else:
                # Apply softer drag when steering so turning stays snappy
                p.vx *= math.exp(-(friction * 0.45) * dt)
                p.vy *= math.exp(-(friction * 0.45) * dt)

            cur_spd = math.hypot(p.vx, p.vy)
            cap = max_speed * speed_mult
            # Only smoothly pull down speed above cap so knockbacks carry momentum!
            if cur_spd > cap:
                excess = cur_spd - cap
                pull = min(excess, (friction * 110.0) * dt)
                scale = (cur_spd - pull) / cur_spd
                p.vx *= scale
                p.vy *= scale
        else:
            # Slight air drag during dash
            d_damp = math.exp(-2.0 * dt)
            p.vx *= d_damp
            p.vy *= d_damp

        p.x += p.vx * dt
        p.y += p.vy * dt
        return dashed

    def resolve_player_collisions(
        self,
        players: list[Player],
        *,
        base_bump: float = 210.0,
        dash_knockback: float = 470.0,
        friendly_fire: bool = False,
        ghost_player_ids: set[str] | None = None,
    ) -> list[tuple[Player, Player, bool]]:
        """Resolve circle collisions & knockback. Returns list of (a, b, heavy_hit)."""
        now = self.elapsed
        contacts: list[tuple[Player, Player, bool]] = []
        alive = [p for p in players if p.alive]
        n = len(alive)

        for i in range(n):
            a = alive[i]
            for j in range(i + 1, n):
                b = alive[j]
                if ghost_player_ids and (a.id in ghost_player_ids or b.id in ghost_player_ids):
                    continue
                dx = b.x - a.x
                dy = b.y - a.y
                dist = math.hypot(dx, dy)
                min_dist = a.radius + b.radius
                if dist >= min_dist:
                    continue

                if dist < 0.001:
                    nx, ny = 1.0, 0.0
                    dist = 0.001
                else:
                    nx, ny = dx / dist, dy / dist

                overlap = min_dist - dist
                a.x -= nx * overlap * 0.5
                a.y -= ny * overlap * 0.5
                b.x += nx * overlap * 0.5
                b.y += ny * overlap * 0.5

                a_dash = now < a.dash_active_until
                b_dash = now < b.dash_active_until
                enemy = friendly_fire or is_enemy(a, b, self.mode)
                heavy = False

                if enemy:
                    a_mult = 1.6 if now < a.boost_until else 1.0
                    b_mult = 1.6 if now < b.boost_until else 1.0

                    if a_dash and not b_dash:
                        impulse = dash_knockback * a_mult
                        b.vx += nx * impulse
                        b.vy += ny * impulse
                        a.vx -= nx * 120.0
                        a.vy -= ny * 120.0
                        b.last_hit_by = a.id
                        b.last_hit_time = now
                        heavy = True
                    elif b_dash and not a_dash:
                        impulse = dash_knockback * b_mult
                        a.vx -= nx * impulse
                        a.vy -= ny * impulse
                        b.vx += nx * 120.0
                        b.vy += ny * 120.0
                        a.last_hit_by = b.id
                        a.last_hit_time = now
                        heavy = True
                    elif a_dash and b_dash:
                        # Head-on clash!
                        a.vx -= nx * dash_knockback * 0.72 * b_mult
                        a.vy -= ny * dash_knockback * 0.72 * b_mult
                        b.vx += nx * dash_knockback * 0.72 * a_mult
                        b.vy += ny * dash_knockback * 0.72 * a_mult
                        a.last_hit_by = b.id
                        a.last_hit_time = now
                        b.last_hit_by = a.id
                        b.last_hit_time = now
                        heavy = True
                    else:
                        # Standard elastic push
                        rvx = b.vx - a.vx
                        rvy = b.vy - a.vy
                        rel = rvx * nx + rvy * ny
                        if rel < 0:
                            imp = max(base_bump * 0.55, -rel * 0.92)
                            a.vx -= nx * imp * 0.55 * b_mult
                            a.vy -= ny * imp * 0.55 * b_mult
                            b.vx += nx * imp * 0.55 * a_mult
                            b.vy += ny * imp * 0.55 * a_mult
                            if abs(rel) > 130:
                                b.last_hit_by = a.id
                                b.last_hit_time = now
                                a.last_hit_by = b.id
                                a.last_hit_time = now
                else:
                    # Teammates gently separate without knocking each other off
                    rvx = b.vx - a.vx
                    rvy = b.vy - a.vy
                    rel = rvx * nx + rvy * ny
                    if rel < 0:
                        imp = -rel * 0.35
                        a.vx -= nx * imp
                        a.vy -= ny * imp
                        b.vx += nx * imp
                        b.vy += ny * imp

                mx = (a.x + b.x) * 0.5
                my = (a.y + b.y) * 0.5
                if heavy:
                    self.emit("bump", x=round(mx, 1), y=round(my, 1), heavy=True)
                contacts.append((a, b, heavy))

        return contacts

    def clamp_to_rect(
        self,
        p: Player,
        left: float,
        top: float,
        right: float,
        bottom: float,
        bounce: float = 0.35,
    ) -> None:
        if p.x - p.radius < left:
            p.x = left + p.radius
            p.vx = abs(p.vx) * bounce
        elif p.x + p.radius > right:
            p.x = right - p.radius
            p.vx = -abs(p.vx) * bounce
        if p.y - p.radius < top:
            p.y = top + p.radius
            p.vy = abs(p.vy) * bounce
        elif p.y + p.radius > bottom:
            p.y = bottom - p.radius
            p.vy = -abs(p.vy) * bounce

    def resolve_circle_obstacle(
        self, p: Player, ox: float, oy: float, orad: float, bounce: float = 0.45
    ) -> bool:
        dx = p.x - ox
        dy = p.y - oy
        dist = math.hypot(dx, dy)
        min_d = p.radius + orad
        if dist >= min_d:
            return False
        if dist < 0.001:
            nx, ny = 1.0, 0.0
            dist = 0.001
        else:
            nx, ny = dx / dist, dy / dist
        p.x = ox + nx * min_d
        p.y = oy + ny * min_d
        dot = p.vx * nx + p.vy * ny
        if dot < 0:
            p.vx -= (1.0 + bounce) * dot * nx
            p.vy -= (1.0 + bounce) * dot * ny
        return True

    def check_survival_done(self, dt: float, players: list[Player]) -> bool:
        """End when time runs out, or 1 player / 1 team remains (with 1.1s dramatic pause)."""
        if self.elapsed >= self.duration:
            return True

        alive = [p for p in players if p.alive]
        should_end = False
        if self._initial_count <= 1:
            should_end = len(alive) == 0
        elif self.mode == "ffa":
            should_end = len(alive) <= 1
        else:
            alive_teams = {p.team for p in alive}
            if len(self._initial_teams) <= 1:
                should_end = len(alive) == 0
            else:
                should_end = len(alive_teams) <= 1

        if should_end:
            if self._end_countdown is None:
                self._end_countdown = 1.65
            else:
                self._end_countdown -= dt
                if self._end_countdown <= 0.0:
                    return True
        return False

    def eliminate(
        self,
        p: Player,
        *,
        killer: Player | None = None,
        falling: bool = False,
        reason: str = "탈락!",
    ) -> None:
        if not p.alive:
            return
        p.alive = False
        p.eliminated_at = self.elapsed
        p.round_metric = max(p.round_metric, self.elapsed)
        p.has_crown = False
        if falling:
            p.fall_progress = 0.05
        self.emit(
            "ko",
            x=round(p.x, 1),
            y=round(p.y, 1),
            pid=p.id,
            name=p.name,
            falling=falling,
        )
        if killer and killer.id != p.id:
            killer.eliminations += 1
            killer.round_bonus += 10
            self.add_feed(f"{killer.name} 💥 {p.name} {reason} (+10)", "ko")
        else:
            self.add_feed(f"☠️ {p.name} {reason}", "ko")

    def spawn_circle(self, players: list[Player], radius: float = 150.0) -> None:
        cx, cy = WORLD_W / 2, WORLD_H / 2
        n = max(1, len(players))
        for idx, p in enumerate(players):
            angle = (2 * math.pi * idx) / n - math.pi / 2
            p.reset_for_round(
                cx + math.cos(angle) * radius,
                cy + math.sin(angle) * radius,
            )
            p.facing_x = -math.cos(angle)
            p.facing_y = -math.sin(angle)
