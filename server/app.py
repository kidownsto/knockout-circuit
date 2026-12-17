from __future__ import annotations

import json
import os
import random
import re
import socket
import uuid
from pathlib import Path

from aiohttp import WSMsgType, web

from server.models import AVATARS, GAME_CATALOG, MAX_PLAYERS, PLAYER_COLORS, TEAMS
from server.room import Room, RoomManager
from server.stats import StatsTracker

BASE_DIR = Path(__file__).resolve().parent.parent
PUBLIC_DIR = BASE_DIR / "public"
DATA_DIR = BASE_DIR / "data"
MANAGER_KEY = web.AppKey("manager", RoomManager)
STATS_KEY = web.AppKey("stats", StatsTracker)
LAN_IP_KEY = web.AppKey("lan_ip", str)
PORT_KEY = web.AppKey("port", int)
_GA_ID_RE = re.compile(r"^[A-Za-z0-9-]{4,32}$")


def detect_lan_ip() -> str:
    """Detect local network IPv4 address for easy LAN sharing."""
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            ip = s.getsockname()[0]
            if ip and not ip.startswith("127."):
                return ip
    except OSError:
        pass
    try:
        hostname = socket.gethostname()
        for info in socket.getaddrinfo(hostname, None, socket.AF_INET):
            ip = info[4][0]
            if ip and not ip.startswith("127."):
                return ip
    except OSError:
        pass
    return "127.0.0.1"


def _render_html_with_integrations(file_path: Path) -> str:
    html = file_path.read_text(encoding="utf-8")
    snippets: list[str] = []

    client_id = os.environ.get("AD_CLIENT_ID", "").strip()
    provider = os.environ.get("AD_PROVIDER", "none").strip().lower()
    if client_id and provider in ("adsense", "auto", ""):
        snippets.append(f'  <meta name="google-adsense-account" content="{client_id}" />')
        snippets.append(
            f'  <script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client={client_id}" crossorigin="anonymous"></script>'
        )

    ga_id = os.environ.get("GA_MEASUREMENT_ID", "").strip()
    if ga_id and _GA_ID_RE.match(ga_id):
        snippets.append(f'  <script async src="https://www.googletagmanager.com/gtag/js?id={ga_id}"></script>')
        snippets.append(
            "  <script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}"
            f"gtag('js',new Date());gtag('config','{ga_id}');</script>"
        )

    if snippets:
        html = html.replace("</head>", "\n".join(snippets) + "\n</head>", 1)
    return html


@web.middleware
async def _no_cache_frontend_middleware(request: web.Request, handler):
    resp = await handler(request)
    p = request.path
    if p == "/" or p.endswith((".html", ".css", ".js")):
        resp.headers["Cache-Control"] = "no-cache, must-revalidate"
    return resp


def create_app(port: int = 8000, stats_path: Path | None = None) -> web.Application:
    app = web.Application(middlewares=[_no_cache_frontend_middleware])
    manager = RoomManager()
    stats = StatsTracker(stats_path if stats_path is not None else (DATA_DIR / "stats.json"))
    lan_ip = detect_lan_ip()
    app[MANAGER_KEY] = manager
    app[STATS_KEY] = stats
    app[LAN_IP_KEY] = lan_ip
    app[PORT_KEY] = port

    async def index_handler(_request: web.Request) -> web.Response:
        return web.Response(text=_render_html_with_integrations(PUBLIC_DIR / "index.html"), content_type="text/html")

    async def doc_page_handler(request: web.Request) -> web.Response:
        name = request.path.lstrip("/")
        target = PUBLIC_DIR / name
        if not target.exists():
            raise web.HTTPNotFound()
        return web.Response(text=_render_html_with_integrations(target), content_type="text/html")

    async def ads_txt_handler(_request: web.Request) -> web.Response:
        client_id = os.environ.get("AD_CLIENT_ID", "").strip()
        pub_id = client_id[3:] if client_id.startswith("ca-") else client_id
        if pub_id:
            body = f"google.com, {pub_id}, DIRECT, f08c47fec0942fa0\n"
        else:
            body = "# Set AD_CLIENT_ID (e.g. ca-pub-XXXXXXXXXXXXXXXX) in Render Environment to populate ads.txt\n"
        return web.Response(text=body, content_type="text/plain")

    def _public_origin(request: web.Request) -> str:
        proto = request.headers.get("X-Forwarded-Proto", request.scheme).split(",")[0].strip()
        return f"{proto}://{request.host}"

    async def robots_txt_handler(request: web.Request) -> web.Response:
        origin = _public_origin(request)
        body = f"User-agent: *\nAllow: /\nSitemap: {origin}/sitemap.xml\n"
        return web.Response(text=body, content_type="text/plain")

    async def sitemap_xml_handler(request: web.Request) -> web.Response:
        origin = _public_origin(request)
        urls = ["/", "/about.html", "/privacy.html", "/terms.html"]
        items = "".join(f"<url><loc>{origin}{u}</loc></url>" for u in urls)
        xml = f'<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{items}</urlset>'
        return web.Response(text=xml, content_type="application/xml")

    async def health_handler(_request: web.Request) -> web.Response:
        return web.Response(text="ok")

    async def server_info_handler(request: web.Request) -> web.Response:
        host_header = request.host
        public_rooms = manager.list_public_rooms()
        return web.json_response(
            {
                "lanIp": lan_ip,
                "port": port,
                "lanUrl": f"http://{lan_ip}:{port}",
                "requestOrigin": f"{request.scheme}://{host_header}",
                "maxPlayers": MAX_PLAYERS,
                "onlineCount": manager.online_count(),
                "publicRoomCount": len(public_rooms),
                "stats": stats.snapshot(),
                "rooms": public_rooms,
                "colors": PLAYER_COLORS,
                "avatars": AVATARS,
                "teams": TEAMS,
                "catalog": GAME_CATALOG,
                "ads": {
                    "provider": os.environ.get("AD_PROVIDER", "none"),  # "adsense" | "none"
                    "clientId": os.environ.get("AD_CLIENT_ID", ""),
                    "bannerSlot": os.environ.get("AD_SLOT_BANNER", ""),
                    "resultSlot": os.environ.get("AD_SLOT_RESULT", ""),
                },
            }
        )

    async def ws_handler(request: web.Request) -> web.WebSocketResponse:
        ws = web.WebSocketResponse(heartbeat=20.0)
        await ws.prepare(request)

        player_id = uuid.uuid4().hex[:10]
        current_room: Room | None = None

        async def send_err(msg: str) -> None:
            if not ws.closed:
                await ws.send_json({"type": "error", "message": msg})

        try:
            async for msg in ws:
                if msg.type == WSMsgType.TEXT:
                    try:
                        data = json.loads(msg.data)
                    except json.JSONDecodeError:
                        continue
                    mtype = data.get("type")

                    if mtype == "create_room":
                        if current_room:
                            current_room.remove_player(player_id)
                            await current_room.broadcast_room_state()
                            manager.cleanup_room(current_room.code)
                        is_public = bool(data.get("isPublic", True))
                        room = manager.create_room(is_public=is_public)
                        player, err = room.add_human(
                            player_id,
                            data.get("name", ""),
                            ws,
                            data.get("colorIdx"),
                            data.get("avatarIdx"),
                        )
                        if err or not player:
                            await send_err(err or "방 생성 실패")
                            continue
                        current_room = room
                        await ws.send_json(
                            {
                                "type": "joined",
                                "playerId": player_id,
                                "code": room.code,
                                "isPublic": room.config.is_public,
                                "lanUrl": f"http://{lan_ip}:{port}/?room={room.code}",
                            }
                        )
                        await room.broadcast_room_state()

                    elif mtype == "quick_join":
                        if current_room:
                            current_room.remove_player(player_id)
                            await current_room.broadcast_room_state()
                            manager.cleanup_room(current_room.code)
                        room, created_new = manager.find_or_create_quick_room()
                        player, err = room.add_human(
                            player_id,
                            data.get("name", ""),
                            ws,
                            data.get("colorIdx"),
                            data.get("avatarIdx"),
                        )
                        if err or not player:
                            await send_err(err or "빠른 참가 실패")
                            continue
                        current_room = room
                        await ws.send_json(
                            {
                                "type": "joined",
                                "playerId": player_id,
                                "code": room.code,
                                "isPublic": room.config.is_public,
                                "quickCreated": created_new,
                                "lanUrl": f"http://{lan_ip}:{port}/?room={room.code}",
                            }
                        )
                        await room.broadcast_room_state()

                    elif mtype == "solo_demo":
                        if current_room:
                            current_room.remove_player(player_id)
                            await current_room.broadcast_room_state()
                            manager.cleanup_room(current_room.code)
                        room = manager.create_room(is_public=False)
                        player, err = room.add_human(
                            player_id,
                            data.get("name", ""),
                            ws,
                            data.get("colorIdx"),
                            data.get("avatarIdx"),
                        )
                        if err or not player:
                            await send_err(err or "혼자 체험 시작 실패")
                            continue
                        # Fill 7 smart AI bots for an instant full 8-player party demo!
                        while len(room.players) < MAX_PLAYERS:
                            if not room.add_bot():
                                break
                        # Pick a brisk 3-round medley so solo visitors quickly reach the Last-Place Roast Finale!
                        all_ids = list(GAME_CATALOG.keys())
                        demo_games = random.sample(all_ids, k=min(3, len(all_ids)))
                        room.config.selected_games = demo_games
                        room.config.penalty_text = "AI 봇한테 진 사람 커피 사기! ☕"
                        current_room = room
                        ok, start_err = room.start_match()
                        if not ok:
                            await send_err(start_err or "체험 게임을 시작할 수 없습니다.")
                            continue
                        stats.record_match_start(is_solo=True)
                        await ws.send_json(
                            {
                                "type": "joined",
                                "playerId": player_id,
                                "code": room.code,
                                "isPublic": False,
                                "soloDemo": True,
                                "lanUrl": f"http://{lan_ip}:{port}/?room={room.code}",
                            }
                        )
                        await room.broadcast_room_state()
                        await room.broadcast_tick([])

                    elif mtype == "join_room":
                        code = (data.get("code") or "").strip().upper()
                        room = manager.get_room(code)
                        if not room:
                            await send_err(f"방 코드 '{code}'를 찾을 수 없습니다.")
                            continue
                        if current_room and current_room.code != room.code:
                            current_room.remove_player(player_id)
                            await current_room.broadcast_room_state()
                            manager.cleanup_room(current_room.code)
                        player, err = room.add_human(
                            player_id,
                            data.get("name", ""),
                            ws,
                            data.get("colorIdx"),
                            data.get("avatarIdx"),
                        )
                        if err or not player:
                            await send_err(err or "입장 실패")
                            continue
                        current_room = room
                        await ws.send_json(
                            {
                                "type": "joined",
                                "playerId": player_id,
                                "code": room.code,
                                "lanUrl": f"http://{lan_ip}:{port}/?room={room.code}",
                            }
                        )
                        await room.broadcast_room_state()

                    elif not current_room or player_id not in current_room.players:
                        current_room = None
                        await send_err("먼저 방을 만들거나 입장해주세요.")
                        continue

                    elif mtype == "leave_room":
                        current_room.remove_player(player_id)
                        await current_room.broadcast_room_state()
                        manager.cleanup_room(current_room.code)
                        current_room = None
                        await ws.send_json({"type": "left"})

                    elif mtype == "input":
                        current_room.handle_input(player_id, data)

                    elif mtype == "chat":
                        ok, chat_err = current_room.add_chat(player_id, data.get("text", ""))
                        if chat_err:
                            await send_err(chat_err)
                        elif ok:
                            await current_room.broadcast_room_state()

                    elif mtype == "kick_player":
                        p = current_room.players.get(player_id)
                        target_id = data.get("targetId")
                        if p and p.is_host and isinstance(target_id, str):
                            kicked_p, kicked_ws = current_room.kick_player(target_id)
                            if kicked_p:
                                if kicked_ws and not kicked_ws.closed:
                                    await kicked_ws.send_json(
                                        {"type": "kicked", "message": "방장에 의해 방에서 퇴장되었습니다."}
                                    )
                                await current_room.broadcast_room_state()

                    elif mtype == "update_profile":
                        current_room.update_profile(player_id, data)
                        await current_room.broadcast_room_state()

                    elif mtype == "update_config":
                        p = current_room.players.get(player_id)
                        if p and p.is_host:
                            current_room.update_config(data)
                            await current_room.broadcast_room_state()

                    elif mtype == "set_team":
                        p = current_room.players.get(player_id)
                        target_id = data.get("targetId") or player_id
                        team_idx = int(data.get("team", 0))
                        if p and (p.is_host or target_id == player_id):
                            current_room.set_player_team(target_id, team_idx)
                            await current_room.broadcast_room_state()

                    elif mtype == "shuffle_teams":
                        p = current_room.players.get(player_id)
                        if p and p.is_host:
                            current_room.rebalance_teams(shuffle=True)
                            await current_room.broadcast_room_state()

                    elif mtype == "add_bot":
                        p = current_room.players.get(player_id)
                        if p and p.is_host:
                            if not current_room.add_bot():
                                await send_err("최대 8명까지 추가할 수 있습니다.")
                            else:
                                await current_room.broadcast_room_state()

                    elif mtype == "remove_bot":
                        p = current_room.players.get(player_id)
                        if p and p.is_host:
                            current_room.remove_bot(data.get("botId"))
                            await current_room.broadcast_room_state()

                    elif mtype == "start_match":
                        p = current_room.players.get(player_id)
                        if p and p.is_host:
                            ok, err = current_room.start_match()
                            if not ok:
                                await send_err(err or "게임을 시작할 수 없습니다.")
                            else:
                                stats.record_match_start(is_solo=len(current_room.human_players()) <= 1)
                                await current_room.broadcast_room_state()
                                await current_room.broadcast_tick([])

                    elif mtype == "skip_result":
                        p = current_room.players.get(player_id)
                        if p and p.is_host:
                            current_room.skip_intermission()

                    elif mtype == "return_lobby":
                        p = current_room.players.get(player_id)
                        if p and p.is_host:
                            current_room.return_to_lobby()
                            await current_room.broadcast_room_state()

                elif msg.type == WSMsgType.ERROR:
                    break
        finally:
            if current_room and player_id in current_room.players:
                current_room.remove_player(player_id)
                await current_room.broadcast_room_state()
                manager.cleanup_room(current_room.code)

        return ws

    app.router.add_get("/", index_handler)
    app.router.add_get("/about.html", doc_page_handler)
    app.router.add_get("/privacy.html", doc_page_handler)
    app.router.add_get("/terms.html", doc_page_handler)
    app.router.add_get("/ads.txt", ads_txt_handler)
    app.router.add_get("/robots.txt", robots_txt_handler)
    app.router.add_get("/sitemap.xml", sitemap_xml_handler)
    app.router.add_get("/health", health_handler)
    app.router.add_get("/api/info", server_info_handler)
    app.router.add_get("/ws", ws_handler)
    app.router.add_static("/", PUBLIC_DIR, show_index=False)

    async def on_shutdown(application: web.Application) -> None:
        mgr: RoomManager = application[MANAGER_KEY]
        for room in list(mgr.rooms.values()):
            room._closed = True
            room.stop_loop()
            for ws in list(room.sockets.values()):
                await ws.close()

    app.on_shutdown.append(on_shutdown)
    return app


def main() -> None:
    port = int(os.environ.get("PORT", "8000"))
    host = os.environ.get("HOST", "0.0.0.0")
    lan_ip = detect_lan_ip()
    print("=" * 58, flush=True)
    print("  🏆 서바이벌 8인의 전장 (Knockout Circuit) 서버 실행 중", flush=True)
    print(f"  ▶ 내 PC 접속    : http://localhost:{port}", flush=True)
    print(f"  ▶ 사내망 공유용 : http://{lan_ip}:{port}", flush=True)
    print("  ▶ 종료하려면 Ctrl+C 를 누르세요.", flush=True)
    print("=" * 58, flush=True)
    app = create_app(port=port)
    web.run_app(app, host=host, port=port, print=None)
