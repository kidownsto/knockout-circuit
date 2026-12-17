from __future__ import annotations

import asyncio
import math
import random

import pytest
from aiohttp.test_utils import TestClient, TestServer

from server.app import create_app
from server.bots import update_bot
from server.games import GAME_CLASSES, create_game
from server.games.base import is_enemy
from server.models import DEFAULT_GAMES, MAX_PLAYERS, Player, TICK_DT
from server.room import Room


def _make_bots(count: int, team_count: int = 0) -> list[Player]:
    players = []
    for i in range(count):
        p = Player(
            id=f"p{i}",
            name=f"플레이어{i+1}",
            color_idx=i,
            avatar_idx=i,
            team=(i % team_count) if team_count > 0 else 0,
            is_bot=True,
        )
        players.append(p)
    return players


@pytest.mark.parametrize("game_id", DEFAULT_GAMES)
@pytest.mark.parametrize("mode,team_count", [("ffa", 0), ("team2", 2), ("team4", 4)])
def test_all_five_minigames_simulate_cleanly_with_8_players(game_id: str, mode: str, team_count: int):
    random.seed(42)
    players = _make_bots(8, team_count)
    game = create_game(game_id, players, mode)

    finished = False
    max_ticks = int((game.duration + 5.0) / TICK_DT)
    for _ in range(max_ticks):
        for p in players:
            update_bot(p, game, players, mode, TICK_DT)
        done = game.step(TICK_DT, players)
        # Ensure no NaN/Inf positions or velocities
        for p in players:
            assert math.isfinite(p.x) and math.isfinite(p.y)
            assert math.isfinite(p.vx) and math.isfinite(p.vy)
        # Ensure serialization succeeds every tick
        mdata = game.serialize_map(players)
        assert isinstance(mdata, dict)
        game.pop_events()
        if done:
            finished = True
            break

    assert finished, f"{game_id} ({mode}) did not terminate within duration"

    # Rankings and labels work cleanly
    ordered = sorted(players, key=lambda p: game.sort_key(p), reverse=True)
    assert len(ordered) == 8
    for p in ordered:
        lbl = game.metric_label(p)
        assert isinstance(lbl, str) and len(lbl) > 0


def test_team_friendly_fire_and_crown_protection():
    # Two teammates colliding in Crown Keep should NOT steal each other's crown
    p1 = Player(id="a", name="A", team=0)
    p2 = Player(id="b", name="B", team=0)
    p3 = Player(id="c", name="C", team=1)
    assert not is_enemy(p1, p2, "team2")
    assert is_enemy(p1, p3, "team2")
    assert is_enemy(p1, p2, "ffa")

    game = create_game("crown_keep", [p1, p2, p3], "team2")
    # Put p1 on crown to claim it
    p1.x, p1.y = game.crown_x, game.crown_y
    game.step(TICK_DT, [p1, p2, p3])
    assert p1.has_crown

    # Wait out steal lock (1.55s -> 55 ticks = 1.83s)
    for _ in range(55):
        game.step(TICK_DT, [p1, p2, p3])

    # Teammate p2 collides with p1 -> p1 MUST keep crown
    p2.x, p2.y = p1.x + 5, p1.y
    game.step(TICK_DT, [p1, p2, p3])
    assert p1.has_crown and not p2.has_crown

    # Enemy p3 collides with p1 -> p3 steals crown
    p3.x, p3.y = p1.x + 5, p1.y
    game.step(TICK_DT, [p1, p2, p3])
    assert p3.has_crown and not p1.has_crown

    # Entering a portal teleports crown holder far away (>= 200px) and triggers cooldown
    pt = game.portals[0]
    p3.x, p3.y = pt["x"], pt["y"]
    game.step(TICK_DT, [p1, p2, p3])
    assert math.hypot(p3.x - pt["x"], p3.y - pt["y"]) >= 200.0
    assert game.crown_x == p3.x and game.crown_y == p3.y


def test_hex_drop_wide_arena_tile_count():
    players = _make_bots(8, 0)
    game = create_game("hex_drop", players, "ffa")
    assert len(game.tiles) >= 180


def test_safe_zone_single_seat_and_elimination():
    p1 = Player(id="a", name="A")
    p2 = Player(id="b", name="B")
    p3 = Player(id="c", name="C")
    game = create_game("safe_zone", [p1, p2, p3], "ffa")

    # Force wave directly to SCRAMBLE with 1 chair for clean unit verification
    game.stage = "SCRAMBLE"
    game.stage_timer = 0.05
    game.stage_duration = 4.0
    game.chairs = [
        {"id": 1, "x": 480.0, "y": 300.0, "r": 33.0, "occupantId": None, "contested": False}
    ]
    # p1 sits right on center, p2 is also inside pad but further, p3 is far away
    p1.x, p1.y = 480.0, 300.0
    p2.x, p2.y = 502.0, 300.0
    p3.x, p3.y = 120.0, 120.0

    # Advance past SCRAMBLE -> JUDGE
    for _ in range(4):
        game.step(TICK_DT, [p1, p2, p3])
    assert game.stage == "JUDGE"
    assert p1.alive is True
    assert p2.alive is False
    assert p3.alive is False


def test_monster_chase_catch_no_pillar_stun_and_extra_spawns():
    p1 = Player(id="a", name="A")
    p2 = Player(id="b", name="B")
    p3 = Player(id="c", name="C")
    game = create_game("monster_chase", [p1, p2, p3], "ffa")

    # Wake monster up directly and verify touching monster causes instant KO
    game.monster["state"] = "CHASE"
    game.monster["x"], game.monster["y"] = 480.0, 310.0
    p1.x, p1.y = 485.0, 310.0
    p2.x, p2.y = 120.0, 120.0
    p3.x, p3.y = 820.0, 480.0
    game.step(TICK_DT, [p1, p2, p3])
    assert p1.alive is False
    assert p2.alive is True

    # Verify charging directly into a pillar does NOT stun the monster (brief bounce recovery only)
    pil = game.pillars[0]
    game.monster["state"] = "CHARGE"
    game.monster["timer"] = 0.5
    game.monster["x"] = pil["x"] - (game.monster["r"] + pil["r"] + 3.0)
    game.monster["y"] = pil["y"]
    game.monster["vx"] = 560.0
    game.monster["vy"] = 0.0
    game.step(TICK_DT, [p1, p2, p3])
    assert game.monster["state"] == "RECOVER"
    assert game.monster["stunned"] is False
    assert game.monster["timer"] <= 0.25

    # Verify extra monsters spawn over time at 18s and 36s while >=2 players survive
    assert len(game.monsters) == 1
    game.elapsed = 18.1
    game.step(TICK_DT, [p1, p2, p3])
    assert len(game.monsters) == 2
    game.elapsed = 36.1
    game.step(TICK_DT, [p1, p2, p3])
    assert len(game.monsters) == 3
    mdata = game.serialize_map([p1, p2, p3])
    assert len(mdata["monsters"]) == 3


def test_red_light_irregular_signal_variance():
    random.seed(123)
    players = _make_bots(4, 0)
    game = create_game("red_light", players, "ffa")
    greens = [game._next_green_duration() for _ in range(120)]
    yellows = [game._next_yellow_duration() for _ in range(120)]
    reds = [game._next_red_duration() for _ in range(120)]
    # Wide unpredictable span while keeping fair minimum reaction time on short bursts
    assert 0.84 <= min(greens) < 1.10 and max(greens) > 2.5
    assert 0.45 <= min(yellows) < 0.55 and max(yellows) > 0.88
    assert 0.84 <= min(reds) < 1.15 and max(reds) > 2.5


def test_round_start_clears_stale_player_input_so_idle_player_stays_still():
    async def run():
        for game_id in ("sumo_ring", "monster_chase"):
            room = Room("DRFT")
            dummy_ws = type("DummyWS", (), {"closed": True})()
            human, err = room.add_human("h1", "테스터", dummy_ws, 0, 0)
            assert human is not None and err is None
            room.add_bot()
            room.update_config({"mode": "ffa", "selectedGames": [game_id]})
            ok, _ = room.start_match()
            assert ok and room.phase == "INTRO"

            # Simulate stale held input from previous round + accidental touch during INTRO countdown
            human.input_dx = 1.0
            human.input_dy = -0.7
            human.dash_requested = True
            room.handle_input(human.id, {"dx": -1.0, "dy": 0.5, "dash": True})
            # Movement input during INTRO must be ignored
            assert human.input_dx == 1.0

            # Transition INTRO -> PLAYING must completely zero human input & velocity
            room._enter_playing()
            assert human.input_dx == 0.0 and human.input_dy == 0.0 and human.dash_requested is False
            sx, sy = human.x, human.y
            assert room.current_game is not None
            participants = room.active_players()
            for _ in range(20):
                room.current_game.step(TICK_DT, participants)
            assert abs(human.x - sx) < 0.01 and abs(human.y - sy) < 0.01
            assert human.vx == 0.0 and human.vy == 0.0
            room.stop_loop()

    asyncio.run(run())


def test_crown_keep_ghost_phase_and_speed_boost():
    p1 = Player(id="a", name="A")
    p2 = Player(id="b", name="B")
    game = create_game("crown_keep", [p1, p2], "ffa")

    # Claim crown -> p1 gets 1.5s ghost-invulnerability (cannot be stolen or physically body-blocked!)
    p1.x, p1.y = game.crown_x, game.crown_y
    p2.x, p2.y = 120.0, 120.0
    game.step(TICK_DT, [p1, p2])
    assert p1.has_crown
    assert p1.invuln_until >= game.elapsed + 1.4
    assert p1.to_game_dict(game.elapsed, "ffa")["invuln"] is True

    # Place p2 directly overlapping p1 during ghost window -> p1 keeps crown AND passes through unblocked!
    p1.x, p1.y = 400.0, 300.0
    p2.x, p2.y = 404.0, 300.0
    p1.vx, p1.vy = 180.0, 0.0
    p2.vx, p2.vy = 0.0, 0.0
    p1.input_dx, p1.input_dy = 1.0, 0.0
    game.step(TICK_DT, [p1, p2])
    assert p1.has_crown and not p2.has_crown
    assert p2.vx == 0.0 and p2.vy == 0.0  # No physical collision impulse transmitted!

    # Verify crown holder moves faster than non-holder when holding right
    p1.x, p1.y = 200.0, 200.0
    p2.x, p2.y = 200.0, 420.0
    p1.vx = p1.vy = p2.vx = p2.vy = 0.0
    p1.input_dx = p2.input_dx = 1.0
    p1.input_dy = p2.input_dy = 0.0
    for _ in range(30):
        game.step(TICK_DT, [p1, p2])
    assert p1.vx > p2.vx * 1.08


def test_room_team_scoring_fairness_and_bot_capacity():
    async def run():
        room = Room("TEST")
        for _ in range(MAX_PLAYERS):
            assert room.add_bot() is not None
        assert len(room.players) == 8
        assert room.add_bot() is None  # Max 8 cap enforced

        # Odd 7-player 3v4 match fairness check
        assert room.remove_bot() is True
        assert len(room.players) == 7

        room.update_config({"mode": "team2", "selectedGames": ["sumo_ring"]})
        ok, err = room.start_match()
        assert ok and err is None
        assert room.phase == "INTRO"

        # Simulate finishing the round directly and verify team scores
        room._enter_playing()
        assert room.current_game is not None
        participants = room.active_players()
        for _ in range(30):
            room.current_game.step(TICK_DT, participants)
        room._finish_round()
        assert room.phase == "ROUND_RESULT"
        assert room.last_round_result is not None
        assert len(room.last_round_result["playerRows"]) == 7
        assert len(room.last_round_result["teamRows"]) == 2
        # Team average scoring ensures both 3-member and 4-member teams score in comparable range
        assert room.last_round_result["teamRows"][0]["roundPoints"] > 0
        assert room.last_round_result["teamRows"][1]["roundPoints"] > 0
        room.stop_loop()

    asyncio.run(run())


def test_websocket_8_simultaneous_players_and_host_migration():
    async def scenario():
        app = create_app(port=8000)
        async with TestClient(TestServer(app)) as client:
            # Verify /, /health, and /api/info
            resp = await client.get("/")
            assert resp.status == 200
            h_resp = await client.get("/health")
            assert h_resp.status == 200
            info_resp = await client.get("/api/info")
            assert info_resp.status == 200
            info = await info_resp.json()
            assert info["maxPlayers"] == 8
            assert len(info["catalog"]) == 7

            sockets = []
            # Player 1 creates room
            ws1 = await client.ws_connect("/ws")
            sockets.append(ws1)
            await ws1.send_json({"type": "create_room", "name": "팀장님", "colorIdx": 0, "avatarIdx": 0})
            joined = await ws1.receive_json()
            assert joined["type"] == "joined"
            code = joined["code"]
            state1 = await ws1.receive_json()
            assert state1["type"] == "room_state"
            assert len(state1["players"]) == 1
            assert state1["players"][0]["isHost"] is True

            # Players 2..8 join simultaneously
            for idx in range(2, 9):
                ws = await client.ws_connect("/ws")
                sockets.append(ws)
                await ws.send_json({"type": "join_room", "code": code, "name": f"팀원{idx}"})
                j = await ws.receive_json()
                assert j["type"] == "joined" and j["code"] == code

            # 9th player should be rejected because 8 human players are in the room
            ws9 = await client.ws_connect("/ws")
            await ws9.send_json({"type": "join_room", "code": code, "name": "초과인원"})
            err9 = await ws9.receive_json()
            assert err9["type"] == "error"
            await ws9.close()

            # Switch to 2-team mode (4v4), select 2 games, and start match
            await ws1.send_json({
                "type": "update_config",
                "mode": "team2",
                "selectedGames": ["sumo_ring", "crown_keep"],
            })
            await ws1.send_json({"type": "start_match"})

            # Wait until ws1 receives a tick packet with all 8 players
            got_tick = False
            for _ in range(40):
                msg = await asyncio.wait_for(ws1.receive_json(), timeout=2.0)
                if msg["type"] == "tick":
                    assert len(msg["players"]) == 8
                    assert msg["mode"] == "team2"
                    assert msg["gameId"] == "sumo_ring"
                    got_tick = True
                    break
            assert got_tick

            # Send movement + dash input from player 2
            await sockets[1].send_json({"type": "input", "dx": 1, "dy": 0, "dash": True})

            # Host leaves -> verify host migrates cleanly to another human player
            await ws1.close()
            migrated = False
            for _ in range(50):
                msg = await asyncio.wait_for(sockets[1].receive_json(), timeout=2.0)
                if msg["type"] == "room_state":
                    hosts = [p for p in msg["players"] if p["isHost"]]
                    if len(hosts) == 1 and hosts[0]["name"] != "팀장님":
                        migrated = True
                        break
            assert migrated

            for ws in sockets[1:]:
                await ws.close()

    asyncio.run(scenario())


def test_public_private_rooms_quick_join_kick_and_moderation():
    async def scenario():
        app = create_app(port=8000)
        async with TestClient(TestServer(app)) as client:
            # Legal, guide, and AdSense SEO endpoints return 200 OK
            for path in ("/about.html", "/privacy.html", "/terms.html", "/ads.txt", "/robots.txt", "/sitemap.xml"):
                r = await client.get(path)
                assert r.status == 200

            # 1. Create PRIVATE room -> must NOT show in public list or quick_join
            ws_priv = await client.ws_connect("/ws")
            await ws_priv.send_json({"type": "create_room", "name": "지인방장", "isPublic": False})
            j_priv = await ws_priv.receive_json()
            assert j_priv["type"] == "joined" and j_priv["isPublic"] is False
            await ws_priv.receive_json()  # room_state

            info1 = await (await client.get("/api/info")).json()
            assert info1["publicRoomCount"] == 0
            assert info1["onlineCount"] == 1

            # 2. Quick join with no public rooms -> auto-creates a new PUBLIC room
            ws_pub1 = await client.ws_connect("/ws")
            await ws_pub1.send_json({"type": "quick_join", "name": "공개방장"})
            j_pub1 = await ws_pub1.receive_json()
            assert j_pub1["type"] == "joined" and j_pub1["isPublic"] is True and j_pub1["quickCreated"] is True
            pub_code = j_pub1["code"]
            await ws_pub1.receive_json()

            # 3. Second player clicks quick_join -> matches into the SAME public room!
            ws_pub2 = await client.ws_connect("/ws")
            await ws_pub2.send_json({"type": "quick_join", "name": "랜덤유저"})
            j_pub2 = await ws_pub2.receive_json()
            assert j_pub2["type"] == "joined" and j_pub2["code"] == pub_code and j_pub2["quickCreated"] is False
            pub2_id = j_pub2["playerId"]
            await ws_pub2.receive_json()
            await ws_pub1.receive_json()

            # 4. Profanity filter masks bad words in chat
            await ws_pub2.send_json({"type": "chat", "text": "아 시발 재밌다"})
            chat_state = await ws_pub1.receive_json()
            assert chat_state["type"] == "room_state"
            assert "**" in chat_state["chat"][-1]["text"]
            assert "시발" not in chat_state["chat"][-1]["text"]
            await ws_pub2.receive_json()

            # 5. Host kicks player 2
            await ws_pub1.send_json({"type": "kick_player", "targetId": pub2_id})
            kicked_msg = await ws_pub2.receive_json()
            assert kicked_msg["type"] == "kicked"
            after_kick = await ws_pub1.receive_json()
            assert len(after_kick["players"]) == 1

            await ws_priv.close()
            await ws_pub1.close()
            await ws_pub2.close()

    asyncio.run(scenario())


def test_adsense_head_injection_and_ads_txt(monkeypatch):
    async def scenario():
        monkeypatch.setenv("AD_PROVIDER", "adsense")
        monkeypatch.setenv("AD_CLIENT_ID", "ca-pub-1234567890123456")
        monkeypatch.setenv("GA_MEASUREMENT_ID", "G-TEST123456")
        app = create_app(port=8000)
        async with TestClient(TestServer(app)) as client:
            html = await (await client.get("/")).text()
            assert 'name="google-adsense-account" content="ca-pub-1234567890123456"' in html
            assert "adsbygoogle.js?client=ca-pub-1234567890123456" in html
            assert "googletagmanager.com/gtag/js?id=G-TEST123456" in html
            assert 'property="og:image" content="https://8inparty.kr/og-image.png"' in html
            assert '"@type": "VideoGame"' in html
            assert '"@type": "FAQPage"' in html

            about_html = await (await client.get("/about.html")).text()
            assert "자주 묻는 질문" in about_html
            assert "커피내기" in about_html

            og_resp = await client.get("/og-image.png")
            assert og_resp.status == 200
            assert "image/png" in og_resp.headers.get("Content-Type", "")
            og_bytes = await og_resp.read()
            assert og_bytes[:8] == b"\x89PNG\r\n\x1a\n"

            manifest_resp = await client.get("/manifest.json")
            assert manifest_resp.status == 200
            manifest = await manifest_resp.json()
            assert manifest["display"] == "fullscreen"
            assert manifest["orientation"] == "landscape"
            for icon_path in ("/icon-192.png", "/icon-512.png", "/apple-touch-icon.png"):
                ir = await client.get(icon_path)
                assert ir.status == 200
                assert (await ir.read())[:8] == b"\x89PNG\r\n\x1a\n"

            ads_txt = await (await client.get("/ads.txt")).text()
            assert "google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0" in ads_txt

    asyncio.run(scenario())


def test_solo_demo_and_play_stats_counter(tmp_path):
    async def scenario():
        stats_file = tmp_path / "stats.json"
        app = create_app(port=8000, stats_path=stats_file)
        async with TestClient(TestServer(app)) as client:
            info0 = await (await client.get("/api/info")).json()
            assert info0["stats"]["todayPlays"] == 0
            assert info0["stats"]["totalPlays"] == 0

            ws = await client.ws_connect("/ws")
            await ws.send_json({"type": "solo_demo", "name": "체험유저"})
            joined = await ws.receive_json()
            assert joined["type"] == "joined"
            assert joined["soloDemo"] is True
            assert joined["isPublic"] is False

            room_state = await ws.receive_json()
            assert room_state["type"] == "room_state"
            assert room_state["phase"] == "INTRO"
            assert len(room_state["players"]) == 8
            assert sum(1 for p in room_state["players"] if p["isBot"]) == 7
            assert len(room_state["config"]["selectedGames"]) == 3

            # Solo demo room stays private and increments today/total play counters
            info1 = await (await client.get("/api/info")).json()
            assert info1["publicRoomCount"] == 0
            assert info1["stats"]["todayPlays"] == 1
            assert info1["stats"]["totalPlays"] == 1
            assert info1["stats"]["soloPlays"] == 1
            assert stats_file.exists()

            await ws.close()

    asyncio.run(scenario())
