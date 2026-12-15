from __future__ import annotations

import math
import random

from server.games.base import BaseMiniGame, is_enemy
from server.games.crown_keep import CrownKeepGame
from server.games.hex_drop import HEX_R, HexDropGame
from server.games.laser_grid import LaserGridGame, _point_seg_dist
from server.games.monster_chase import MonsterChaseGame
from server.games.red_light import RedLightGame
from server.games.safe_zone import SafeZoneGame
from server.games.sumo_ring import SumoRingGame
from server.models import Player, WORLD_H, WORLD_W


def _set_dir(bot: Player, dx: float, dy: float) -> None:
    mag = math.hypot(dx, dy)
    if mag > 0.01:
        bot.input_dx = dx / mag
        bot.input_dy = dy / mag
    else:
        bot.input_dx = 0.0
        bot.input_dy = 0.0


def _want_dash(bot: Player, dx: float, dy: float) -> None:
    bot.dash_requested = True
    bot.dash_dir_x = dx
    bot.dash_dir_y = dy


def update_bot(
    bot: Player,
    game: BaseMiniGame,
    players: list[Player],
    mode: str,
    dt: float,
) -> None:
    if not bot.alive:
        bot.input_dx = 0.0
        bot.input_dy = 0.0
        return

    if isinstance(game, HexDropGame):
        _bot_hex_drop(bot, game, players, mode)
    elif isinstance(game, SumoRingGame):
        _bot_sumo(bot, game, players, mode)
    elif isinstance(game, RedLightGame):
        _bot_red_light(bot, game, players, dt)
    elif isinstance(game, LaserGridGame):
        _bot_laser_grid(bot, game)
    elif isinstance(game, CrownKeepGame):
        _bot_crown(bot, game, players, mode)
    elif isinstance(game, SafeZoneGame):
        _bot_safe_zone(bot, game, players, mode)
    elif isinstance(game, MonsterChaseGame):
        _bot_monster_chase(bot, game)


def _bot_hex_drop(bot: Player, game: HexDropGame, players: list[Player], mode: str) -> None:
    # Check tile directly beneath the bot: don't sprint around destroying the whole floor!
    cur = game._tile_under(bot.x, bot.y)
    if cur is not None and (cur["state"] == 0 or cur["timer"] > 0.78):
        # Gently center on current tile until it gets close to breaking
        dx = cur["x"] - bot.x
        dy = cur["y"] - bot.y
        if math.hypot(dx, dy) > 8.0:
            _set_dir(bot, dx * 0.6, dy * 0.6)
        else:
            _set_dir(bot, 0.0, 0.0)
        return

    safe_tiles = [t for t in game.tiles if t["state"] == 0]
    cracking_tiles = [t for t in game.tiles if t["state"] == 1 and t["timer"] > 0.35]
    candidates = safe_tiles if safe_tiles else cracking_tiles
    if not candidates:
        _set_dir(bot, game.cx - bot.x, game.cy - bot.y)
        return

    # Score tiles by proximity and distance from center (prefer staying reasonably central)
    best_tile = None
    best_score = -1e9
    for t in candidates:
        if cur and t["id"] == cur["id"]:
            continue
        d = math.hypot(t["x"] - bot.x, t["y"] - bot.y)
        center_pen = math.hypot(t["x"] - game.cx, t["y"] - game.cy) * 0.14
        jitter = ((hash(bot.id) + t["id"]) % 17) * 1.4
        score = -d - center_pen + jitter
        if t["state"] == 0:
            score += 45.0
        if score > best_score:
            best_score = score
            best_tile = t

    if best_tile:
        dx = best_tile["x"] - bot.x
        dy = best_tile["y"] - bot.y
        dist = math.hypot(dx, dy)
        _set_dir(bot, dx, dy)
        # Jump across a gap if nearest safe tile is > 1.85 hex away
        if dist > HEX_R * 1.85 and bot.dash_cd <= 0.0:
            _want_dash(bot, dx, dy)


def _bot_sumo(bot: Player, game: SumoRingGame, players: list[Player], mode: str) -> None:
    to_cx = game.cx - bot.x
    to_cy = game.cy - bot.y
    dist_c = math.hypot(to_cx, to_cy)

    # Survival priority: stay away from outer edge!
    if dist_c > game.ring_radius * 0.72:
        _set_dir(bot, to_cx, to_cy)
        if dist_c > game.ring_radius * 0.86 and bot.dash_cd <= 0.0:
            _want_dash(bot, to_cx, to_cy)
        return

    # Grab nearby power orb if safe
    for orb in game.orbs:
        od = math.hypot(orb["x"] - bot.x, orb["y"] - bot.y)
        if od < 170.0:
            _set_dir(bot, orb["x"] - bot.x, orb["y"] - bot.y)
            return

    # Target nearest enemy (prefer enemies closer to edge!)
    enemies = [p for p in players if p.alive and is_enemy(bot, p, mode)]
    if not enemies:
        _set_dir(bot, to_cx, to_cy)
        return

    def target_priority(e: Player) -> float:
        d_bot = math.hypot(e.x - bot.x, e.y - bot.y)
        d_edge = math.hypot(e.x - game.cx, e.y - game.cy)
        return d_bot - d_edge * 0.55

    target = min(enemies, key=target_priority)
    dx = target.x - bot.x
    dy = target.y - bot.y
    dist = math.hypot(dx, dy)
    _set_dir(bot, dx, dy)

    # Dash ram when aligned and target isn't pulling us off the ring
    if 40.0 < dist < 145.0 and bot.dash_cd <= 0.0 and dist_c < game.ring_radius * 0.65:
        _want_dash(bot, dx, dy)


def _bot_red_light(bot: Player, game: RedLightGame, players: list[Player], dt: float) -> None:
    if bot.finish_time is not None:
        _set_dir(bot, 0.0, 0.0)
        return

    # Give each bot a reflex reaction delay on tight light switches
    last_seen = bot.bot_memory.get("seen_light", "GREEN")
    if last_seen != game.light:
        bot.bot_memory["seen_light"] = game.light
        bot.bot_memory["react_at"] = game.elapsed + random.uniform(0.14, 0.36)
        bot.bot_memory["greed"] = random.random() < 0.15

    if game.elapsed < bot.bot_memory.get("react_at", 0.0):
        return

    if game.light == "RED" or (game.light == "YELLOW" and not bot.bot_memory.get("greed", False)):
        _set_dir(bot, 0.0, 0.0)
        return

    # Run right while smoothly steering around pillars
    dx = 1.0
    dy = 0.0
    for pil in game.pillars:
        px_diff = pil["x"] - bot.x
        py_diff = pil["y"] - bot.y
        if -15.0 < px_diff < 95.0 and abs(py_diff) < pil["r"] + 34.0:
            dy += -1.3 if py_diff >= 0 else 1.3
    # Keep inside vertical track bounds
    if bot.y < game.top_y + 45:
        dy += 0.8
    elif bot.y > game.bottom_y - 45:
        dy -= 0.8

    _set_dir(bot, dx, dy)
    if game.light == "GREEN" and game.light_timer > 1.1 and bot.dash_cd <= 0.0 and abs(dy) < 0.35:
        _want_dash(bot, 1.0, dy * 0.25)


def _bot_laser_grid(bot: Player, game: LaserGridGame) -> None:
    # Repulsion from imminent lasers & meteors + soft pull toward arena center
    cx = (game.left + game.right) * 0.5
    cy = (game.top + game.bottom) * 0.5
    vx = (cx - bot.x) * 0.004
    vy = (cy - bot.y) * 0.004
    panic = False

    for mt in game.meteors:
        dx = bot.x - mt["x"]
        dy = bot.y - mt["y"]
        dist = math.hypot(dx, dy)
        danger_r = mt["r"] + 46.0
        if dist < danger_r:
            if dist < 1.0:
                dx, dy, dist = 1.0, 0.0, 1.0
            weight = (danger_r - dist) / danger_r * 4.5
            vx += (dx / dist) * weight
            vy += (dy / dist) * weight
            if dist < mt["r"] + 15.0 and mt["fireAt"] - game.elapsed < 0.3:
                panic = True

    for lz in game.lasers:
        d = _point_seg_dist(bot.x, bot.y, lz["x1"], lz["y1"], lz["x2"], lz["y2"])
        if d < 78.0:
            # Perpendicular normal away from laser line
            ldx = lz["x2"] - lz["x1"]
            ldy = lz["y2"] - lz["y1"]
            llen = max(1.0, math.hypot(ldx, ldy))
            nx, ny = -ldy / llen, ldx / llen
            # Choose side bot is already on
            side = (bot.x - lz["x1"]) * nx + (bot.y - lz["y1"]) * ny
            if side < 0:
                nx, ny = -nx, -ny
            weight = (78.0 - d) / 78.0 * 5.0
            vx += nx * weight
            vy += ny * weight
            if d < 28.0 and lz["fireAt"] - game.elapsed < 0.28:
                panic = True

    # Wall avoidance
    if bot.x < game.left + 55:
        vx += 1.6
    elif bot.x > game.right - 55:
        vx -= 1.6
    if bot.y < game.top + 55:
        vy += 1.6
    elif bot.y > game.bottom - 55:
        vy -= 1.6

    _set_dir(bot, vx, vy)
    if panic and bot.dash_cd <= 0.0:
        _want_dash(bot, vx, vy)


def _bot_crown(bot: Player, game: CrownKeepGame, players: list[Player], mode: str) -> None:
    holder = next((p for p in players if p.id == game.crown_holder_id), None)
    enemies = [p for p in players if is_enemy(bot, p, mode)]

    if holder is None:
        # Sprint straight to unclaimed crown
        dx, dy = game.crown_x - bot.x, game.crown_y - bot.y
        _set_dir(bot, dx, dy)
        if math.hypot(dx, dy) > 90 and bot.dash_cd <= 0.0:
            _want_dash(bot, dx, dy)
        return

    if holder.id == bot.id:
        # Flee from nearby enemies; dive into a nearby portal if cornered!
        fx, fy = (WORLD_W / 2 - bot.x) * 0.004, (WORLD_H / 2 - bot.y) * 0.004
        closest_d = 9999.0
        for e in enemies:
            dx = bot.x - e.x
            dy = bot.y - e.y
            d = max(1.0, math.hypot(dx, dy))
            closest_d = min(closest_d, d)
            if d < 280.0:
                w = (280.0 - d) / d * 1.4
                fx += (dx / d) * w
                fy += (dy / d) * w

        if closest_d < 135.0 and game.elapsed >= game.player_portal_cd.get(bot.id, 0.0):
            ready_portals = [pt for pt in game.portals if game.elapsed >= pt["readyAt"]]
            if ready_portals:
                nearest_pt = min(ready_portals, key=lambda pt: math.hypot(pt["x"] - bot.x, pt["y"] - bot.y))
                if math.hypot(nearest_pt["x"] - bot.x, nearest_pt["y"] - bot.y) < 165.0:
                    _set_dir(bot, nearest_pt["x"] - bot.x, nearest_pt["y"] - bot.y)
                    return

        # Stay away from walls so we don't get cornered
        if bot.x < game.left + 70:
            fx += 2.2
        elif bot.x > game.right - 70:
            fx -= 2.2
        if bot.y < game.top + 70:
            fy += 2.2
        elif bot.y > game.bottom - 70:
            fy -= 2.2
        _set_dir(bot, fx, fy)
        if closest_d < 95.0 and bot.dash_cd <= 0.0:
            _want_dash(bot, fx, fy)
        return

    if not is_enemy(bot, holder, mode):
        # Teammate holds crown -> escort! Interpose against closest enemy to holder
        if enemies:
            threat = min(enemies, key=lambda e: math.hypot(e.x - holder.x, e.y - holder.y))
            tx = (holder.x + threat.x) * 0.5
            ty = (holder.y + threat.y) * 0.5
            dx, dy = tx - bot.x, ty - bot.y
            _set_dir(bot, dx, dy)
            if math.hypot(threat.x - bot.x, threat.y - bot.y) < 110.0 and bot.dash_cd <= 0.0:
                _want_dash(bot, threat.x - bot.x, threat.y - bot.y)
        return

    # Enemy holds crown -> intercept & dash steal!
    dx = holder.x + holder.vx * 0.18 - bot.x
    dy = holder.y + holder.vy * 0.18 - bot.y
    dist = math.hypot(dx, dy)
    _set_dir(bot, dx, dy)
    if 45.0 < dist < 175.0 and bot.dash_cd <= 0.0 and game.elapsed >= game.steal_lock_until - 0.1:
        _want_dash(bot, dx, dy)


def _bot_safe_zone(bot: Player, game: SafeZoneGame, players: list[Player], mode: str) -> None:
    cx = (game.left + game.right) * 0.5
    cy = (game.top + game.bottom) * 0.5

    if game.stage == "MUSIC":
        # Orbit loosely near mid-arena so any spawned chair is reachable
        angle = game.elapsed * 0.8 + (hash(bot.id) % 360) * 0.017
        tx = cx + math.cos(angle) * 145.0
        ty = cy + math.sin(angle) * 105.0
        _set_dir(bot, tx - bot.x, ty - bot.y)
        return

    if not game.chairs:
        _set_dir(bot, 0.0, 0.0)
        return

    # Already holding a chair?
    my_chair = next((ch for ch in game.chairs if ch["occupantId"] == bot.id), None)
    if my_chair:
        dx = my_chair["x"] - bot.x
        dy = my_chair["y"] - bot.y
        if math.hypot(dx, dy) > 6.0:
            _set_dir(bot, dx, dy)
        else:
            _set_dir(bot, 0.0, 0.0)
        # Defend chair by dash-shoving approaching enemy!
        if game.stage == "SCRAMBLE" and bot.dash_cd <= 0.0:
            enemies = [p for p in players if p.alive and is_enemy(bot, p, mode)]
            if enemies:
                threat = min(enemies, key=lambda e: math.hypot(e.x - bot.x, e.y - bot.y))
                td = math.hypot(threat.x - bot.x, threat.y - bot.y)
                if td < 62.0 and math.hypot(dx, dy) < 18.0:
                    _want_dash(bot, threat.x - bot.x, threat.y - bot.y)
        return

    # Prefer nearest open (unoccupied) chair
    open_chairs = [ch for ch in game.chairs if ch["occupantId"] is None]
    if open_chairs:
        target = min(open_chairs, key=lambda ch: math.hypot(ch["x"] - bot.x, ch["y"] - bot.y))
        dx, dy = target["x"] - bot.x, target["y"] - bot.y
        dist = math.hypot(dx, dy)
        _set_dir(bot, dx, dy)
        if dist > 110.0 and bot.dash_cd <= 0.0:
            _want_dash(bot, dx, dy)
        return

    # All chairs taken -> rush nearest enemy-held chair (avoid bumping teammates!)
    player_map = {p.id: p for p in players}
    enemy_chairs = [
        ch
        for ch in game.chairs
        if ch["occupantId"] in player_map and is_enemy(bot, player_map[ch["occupantId"]], mode)
    ]
    pool = enemy_chairs if enemy_chairs else game.chairs
    target = min(pool, key=lambda ch: math.hypot(ch["x"] - bot.x, ch["y"] - bot.y))
    dx, dy = target["x"] - bot.x, target["y"] - bot.y
    dist = math.hypot(dx, dy)
    _set_dir(bot, dx, dy)
    if 32.0 < dist < 135.0 and bot.dash_cd <= 0.0:
        _want_dash(bot, dx, dy)


def _bot_monster_chase(bot: Player, game: MonsterChaseGame) -> None:
    monsters = game.monsters
    if not monsters:
        _set_dir(bot, 0.0, 0.0)
        return

    # 1. If ANY monster is telegraphing or charging along our line, sidestep perpendicularly!
    for m in monsters:
        if m["state"] in ("TELEGRAPH", "CHARGE"):
            cdx, cdy = m["chargeDx"], m["chargeDy"]
            along = (bot.x - m["x"]) * cdx + (bot.y - m["y"]) * cdy
            if -20.0 < along < 420.0:
                perp_x, perp_y = -cdy, cdx
                side = (bot.x - m["x"]) * perp_x + (bot.y - m["y"]) * perp_y
                if side < 0:
                    perp_x, perp_y = -perp_x, -perp_y
                perp_dist = abs(side)
                if perp_dist < 78.0:
                    _set_dir(bot, perp_x, perp_y)
                    if perp_dist < 50.0 and bot.dash_cd <= 0.0:
                        _want_dash(bot, perp_x, perp_y)
                    return

    # 2. Combined flee vector away from ALL active monsters (closest weighs most!)
    cx = (game.left + game.right) * 0.5
    cy = (game.top + game.bottom) * 0.5
    fx = (cx - bot.x) * 0.0028
    fy = (cy - bot.y) * 0.0028
    closest_dist = 9999.0
    for m in monsters:
        dx = bot.x - m["x"]
        dy = bot.y - m["y"]
        dist = max(1.0, math.hypot(dx, dy))
        closest_dist = min(closest_dist, dist)
        weight = 3.2 if dist < 200.0 else (260.0 / dist) * 1.4
        fx += (dx / dist) * weight
        fy += (dy / dist) * weight

    # Grab nearby ready boost pad if it does not run straight into any monster
    for pad in game.pads:
        if game.elapsed < pad["readyAt"]:
            continue
        pd = math.hypot(pad["x"] - bot.x, pad["y"] - bot.y)
        md = min(math.hypot(pad["x"] - m["x"], pad["y"] - m["y"]) for m in monsters)
        if pd < 135.0 and md > 125.0:
            fx += (pad["x"] - bot.x) / max(1.0, pd) * 1.3
            fy += (pad["y"] - bot.y) / max(1.0, pd) * 1.3
            break

    # Steer smoothly around pillars
    for pil in game.pillars:
        px = bot.x - pil["x"]
        py = bot.y - pil["y"]
        pd = math.hypot(px, py)
        if pd < pil["r"] + 34.0:
            if pd < 1.0:
                px, py, pd = 1.0, 0.0, 1.0
            fx += (px / pd) * 2.0
            fy += (py / pd) * 2.0

    # Wall avoidance so bots don't trap themselves in corners
    if bot.x < game.left + 80:
        fx += 2.4
    elif bot.x > game.right - 80:
        fx -= 2.4
    if bot.y < game.top + 80:
        fy += 2.4
    elif bot.y > game.bottom - 80:
        fy -= 2.4

    _set_dir(bot, fx, fy)
    if closest_dist < 118.0 and bot.dash_cd <= 0.0:
        _want_dash(bot, fx, fy)
