from __future__ import annotations

import asyncio
import json
import random
import string
import time
from typing import Any

from aiohttp import web

from server.bots import update_bot
from server.games import create_game
from server.games.base import BaseMiniGame
from server.models import (
    AVATARS,
    BOT_NAMES,
    DEFAULT_GAMES,
    EMOTE_MAP,
    GAME_CATALOG,
    MAX_PLAYERS,
    PLAYER_COLORS,
    TEAMS,
    TICK_DT,
    Player,
    RoomConfig,
    rank_points_for,
    sanitize_text,
    team_count_for_mode,
)


def _gen_code(existing: set[str]) -> str:
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    for _ in range(200):
        code = "".join(random.choices(alphabet, k=4))
        if code not in existing:
            return code
    return "".join(random.choices(alphabet, k=6))


class Room:
    def __init__(self, code: str, is_public: bool = True) -> None:
        self.code = code
        self.created_at = time.monotonic()
        self.config = RoomConfig(is_public=is_public)
        self.players: dict[str, Player] = {}
        self.sockets: dict[str, web.WebSocketResponse] = {}
        self.chat: list[dict[str, Any]] = []
        self._last_chat_at: dict[str, float] = {}

        # Match phase: LOBBY | INTRO | PLAYING | ROUND_RESULT | PODIUM
        self.phase: str = "LOBBY"
        self.phase_timer: float = 0.0
        self.round_queue: list[str] = []
        self.round_idx: int = -1
        self.current_game: BaseMiniGame | None = None
        self.last_round_result: dict[str, Any] | None = None
        self.team_total_scores: dict[int, int] = {0: 0, 1: 0, 2: 0, 3: 0}

        self._loop_task: asyncio.Task[None] | None = None
        self._closed = False
        self._bot_counter = 0

    def active_players(self) -> list[Player]:
        return [p for p in self.players.values() if not p.spectator]

    def human_players(self) -> list[Player]:
        return [p for p in self.players.values() if not p.is_bot]

    def is_empty_of_humans(self) -> bool:
        return len(self.human_players()) == 0

    def _pick_free_color(self) -> int:
        used = {p.color_idx for p in self.players.values()}
        for i in range(len(PLAYER_COLORS)):
            if i not in used:
                return i
        return random.randrange(len(PLAYER_COLORS))

    def _pick_free_avatar(self) -> int:
        used = {p.avatar_idx for p in self.players.values()}
        for i in range(len(AVATARS)):
            if i not in used:
                return i
        return random.randrange(len(AVATARS))

    def _pick_balanced_team(self) -> int:
        tc = team_count_for_mode(self.config.mode)
        if tc <= 0:
            return 0
        counts = {t: 0 for t in range(tc)}
        for p in self.players.values():
            if not p.spectator:
                counts[p.team % tc] += 1
        return min(counts, key=lambda t: counts[t])

    def add_human(
        self,
        player_id: str,
        name: str,
        ws: web.WebSocketResponse,
        color_idx: int | None = None,
        avatar_idx: int | None = None,
    ) -> tuple[Player | None, str | None]:
        if len(self.players) >= MAX_PLAYERS:
            # If room is full because of bots during LOBBY, replace a bot!
            if self.phase == "LOBBY":
                bots = [p for p in self.players.values() if p.is_bot]
                if bots:
                    del self.players[bots[-1].id]
                else:
                    return None, "방이 가득 찼습니다 (최대 8명)."
            else:
                return None, "방이 가득 찼습니다 (최대 8명)."

        clean_name = sanitize_text(name or "", max_len=10)
        if not clean_name:
            clean_name = f"도전자{random.randint(10, 99)}"

        is_host = not any(p.is_host for p in self.players.values() if not p.is_bot)
        spectator = self.phase != "LOBBY"

        c_idx = color_idx % len(PLAYER_COLORS) if isinstance(color_idx, int) else self._pick_free_color()
        a_idx = avatar_idx % len(AVATARS) if isinstance(avatar_idx, int) else self._pick_free_avatar()

        p = Player(
            id=player_id,
            name=clean_name,
            color_idx=c_idx,
            avatar_idx=a_idx,
            team=self._pick_balanced_team(),
            is_bot=False,
            is_host=is_host,
            connected=True,
            spectator=spectator,
        )
        self.players[player_id] = p
        self.sockets[player_id] = ws
        self.add_system_chat(f"{p.name} 님이 입장했습니다.")
        return p, None

    def remove_player(self, player_id: str) -> None:
        p = self.players.pop(player_id, None)
        self.sockets.pop(player_id, None)
        if not p:
            return
        if not p.is_bot:
            self.add_system_chat(f"{p.name} 님이 퇴장했습니다.")
        if p.is_host:
            humans = self.human_players()
            if humans:
                humans[0].is_host = True
                self.add_system_chat(f"👑 {humans[0].name} 님이 새로운 방장이 되었습니다.")
        if self.is_empty_of_humans():
            self.stop_loop()

    def add_bot(self) -> Player | None:
        if self.phase != "LOBBY" or len(self.players) >= MAX_PLAYERS:
            return None
        self._bot_counter += 1
        used_names = {p.name for p in self.players.values()}
        bot_name = next((n for n in BOT_NAMES if n not in used_names), f"봇-{self._bot_counter}")
        bot_id = f"bot_{self._bot_counter}_{random.randint(100, 999)}"
        bot = Player(
            id=bot_id,
            name=bot_name,
            color_idx=self._pick_free_color(),
            avatar_idx=self._pick_free_avatar(),
            team=self._pick_balanced_team(),
            is_bot=True,
            is_host=False,
        )
        self.players[bot_id] = bot
        return bot

    def remove_bot(self, bot_id: str | None = None) -> bool:
        if self.phase != "LOBBY":
            return False
        if bot_id and bot_id in self.players and self.players[bot_id].is_bot:
            del self.players[bot_id]
            return True
        bots = [p for p in self.players.values() if p.is_bot]
        if bots:
            del self.players[bots[-1].id]
            return True
        return False

    def rebalance_teams(self, shuffle: bool = False) -> None:
        tc = team_count_for_mode(self.config.mode)
        if tc <= 0:
            return
        roster = list(self.players.values())
        if shuffle:
            random.shuffle(roster)
        for idx, p in enumerate(roster):
            p.team = idx % tc

    def update_config(self, payload: dict[str, Any]) -> None:
        if self.phase != "LOBBY":
            return
        mode = payload.get("mode")
        if mode in ("ffa", "team2", "team4") and mode != self.config.mode:
            self.config.mode = mode
            self.rebalance_teams(shuffle=False)

        games = payload.get("selectedGames")
        if isinstance(games, list):
            valid = [g for g in games if g in GAME_CATALOG]
            if valid:
                self.config.selected_games = valid

        penalty = payload.get("penaltyText")
        if isinstance(penalty, str):
            self.config.penalty_text = sanitize_text(penalty, max_len=30)

        if "isPublic" in payload and isinstance(payload["isPublic"], bool):
            self.config.is_public = payload["isPublic"]

    def update_profile(self, player_id: str, payload: dict[str, Any]) -> None:
        p = self.players.get(player_id)
        if not p:
            return
        if "name" in payload and isinstance(payload["name"], str):
            nm = payload["name"].strip()[:10]
            if nm:
                p.name = nm
        if "colorIdx" in payload and isinstance(payload["colorIdx"], int):
            p.color_idx = payload["colorIdx"] % len(PLAYER_COLORS)
        if "avatarIdx" in payload and isinstance(payload["avatarIdx"], int):
            p.avatar_idx = payload["avatarIdx"] % len(AVATARS)
        if "team" in payload and isinstance(payload["team"], int) and self.phase == "LOBBY":
            tc = team_count_for_mode(self.config.mode)
            if tc > 0:
                p.team = payload["team"] % tc

    def set_player_team(self, target_id: str, team_idx: int) -> None:
        if self.phase != "LOBBY":
            return
        tc = team_count_for_mode(self.config.mode)
        if tc <= 0:
            return
        target = self.players.get(target_id)
        if target:
            target.team = team_idx % tc

    def add_chat(self, player_id: str, text: str) -> tuple[bool, str | None]:
        p = self.players.get(player_id)
        now = time.monotonic()
        if now - self._last_chat_at.get(player_id, 0.0) < 0.85:
            return False, "채팅은 잠시 후 다시 보내주세요."
        clean = sanitize_text(text or "", max_len=100)
        if not p or not clean:
            return False, None
        self._last_chat_at[player_id] = now
        self.chat.append(
            {
                "id": f"{time.time():.4f}",
                "sender": p.name,
                "color": p.display_color(self.config.mode),
                "text": clean,
                "system": False,
            }
        )
        if len(self.chat) > 30:
            self.chat.pop(0)
        return True, None

    def kick_player(self, target_id: str) -> tuple[Player | None, web.WebSocketResponse | None]:
        target = self.players.get(target_id)
        if not target or target.is_host:
            return None, None
        ws = self.sockets.pop(target_id, None)
        self.players.pop(target_id, None)
        if not target.is_bot:
            self.add_system_chat(f"🚫 {target.name} 님이 방장에 의해 퇴장되었습니다.")
        return target, ws

    def add_system_chat(self, text: str) -> None:
        self.chat.append(
            {
                "id": f"{time.time():.4f}",
                "sender": "SYSTEM",
                "color": "#94A3B8",
                "text": text,
                "system": True,
            }
        )
        if len(self.chat) > 30:
            self.chat.pop(0)

    def handle_input(self, player_id: str, payload: dict[str, Any]) -> None:
        p = self.players.get(player_id)
        if not p or p.is_bot:
            return
        # Allow emotes anytime in-game, but accept movement/dash ONLY during active PLAYING phase
        emote_key = payload.get("emote")
        if isinstance(emote_key, str) and emote_key in EMOTE_MAP:
            p.emote = EMOTE_MAP[emote_key]
            now = self.current_game.elapsed if self.current_game else 0.0
            p.emote_until = now + 2.2
        if self.phase != "PLAYING":
            return
        if "dx" in payload:
            try:
                p.input_dx = max(-1.0, min(1.0, float(payload["dx"])))
            except (TypeError, ValueError):
                pass
        if "dy" in payload:
            try:
                p.input_dy = max(-1.0, min(1.0, float(payload["dy"])))
            except (TypeError, ValueError):
                pass
        if payload.get("dash"):
            p.dash_requested = True
            try:
                p.dash_dir_x = float(payload.get("dashDx", 0.0))
                p.dash_dir_y = float(payload.get("dashDy", 0.0))
            except (TypeError, ValueError):
                p.dash_dir_x = 0.0
                p.dash_dir_y = 0.0

    # --- Match lifecycle ---

    def start_match(self) -> tuple[bool, str | None]:
        if self.phase != "LOBBY":
            return False, "이미 게임이 진행 중입니다."
        if len(self.players) < 2:
            return False, "최소 2명 이상 필요합니다. 혼자 테스트할 땐 'AI 봇 추가'를 눌러보세요!"
        if not self.config.selected_games:
            self.config.selected_games = list(DEFAULT_GAMES)

        tc = team_count_for_mode(self.config.mode)
        if tc > 0:
            # Make sure at least 2 distinct teams have players
            occupied = {p.team % tc for p in self.players.values()}
            if len(occupied) < 2:
                self.rebalance_teams(shuffle=False)

        for p in self.players.values():
            p.reset_match_stats()

        self.team_total_scores = {0: 0, 1: 0, 2: 0, 3: 0}
        self.round_queue = list(self.config.selected_games)
        self.round_idx = 0
        self.last_round_result = None
        self._enter_intro()
        self.ensure_loop()
        return True, None

    def return_to_lobby(self) -> None:
        self.phase = "LOBBY"
        self.phase_timer = 0.0
        self.current_game = None
        self.round_idx = -1
        for p in self.players.values():
            p.spectator = False
        self.stop_loop()

    def skip_intermission(self) -> None:
        if self.phase == "ROUND_RESULT":
            self.phase_timer = 0.05

    def _enter_intro(self) -> None:
        game_id = self.round_queue[self.round_idx]
        # Let waiting spectators join on the next round if slots allow
        for p in self.players.values():
            if p.spectator:
                p.spectator = False
                p.team = self._pick_balanced_team()
        participants = self.active_players()
        self.current_game = create_game(game_id, participants, self.config.mode)
        self.phase = "INTRO"
        self.phase_timer = 5.0

    def _enter_playing(self) -> None:
        # Guarantee every human player starts completely stationary unless actively pressing a control
        for p in self.players.values():
            if not p.is_bot:
                p.input_dx = 0.0
                p.input_dy = 0.0
                p.dash_requested = False
                p.vx = 0.0
                p.vy = 0.0
        self.phase = "PLAYING"
        if self.current_game:
            self.current_game.emit("round_start", gameId=self.current_game.game_id)

    def _finish_round(self) -> None:
        assert self.current_game is not None
        game = self.current_game
        participants = self.active_players()

        ordered = sorted(participants, key=lambda p: game.sort_key(p), reverse=True)
        n = len(ordered)

        player_rows: list[dict[str, Any]] = []
        team_bucket: dict[int, list[int]] = {}

        for idx, p in enumerate(ordered):
            base_pts = rank_points_for(idx, n)
            bonus = p.round_bonus
            gained = base_pts + bonus
            p.total_score += gained
            p.round_scores.append(gained)
            if idx == 0:
                p.wins += 1
            if self.config.mode != "ffa":
                team_bucket.setdefault(p.team, []).append(gained)

            player_rows.append(
                {
                    "id": p.id,
                    "name": p.name,
                    "avatar": AVATARS[p.avatar_idx % len(AVATARS)],
                    "avatarIdx": p.avatar_idx % len(AVATARS),
                    "color": PLAYER_COLORS[p.color_idx % len(PLAYER_COLORS)]["hex"],
                    "team": p.team,
                    "rank": idx + 1,
                    "metricLabel": game.metric_label(p),
                    "basePoints": base_pts,
                    "bonusPoints": bonus,
                    "roundPoints": gained,
                    "totalScore": p.total_score,
                    "isBot": p.is_bot,
                }
            )

        team_rows: list[dict[str, Any]] = []
        tc = team_count_for_mode(self.config.mode)
        if tc > 0:
            # Use team average so odd player counts (e.g., 3 vs 4) remain completely fair!
            temp_teams = []
            for t_id in range(tc):
                scores = team_bucket.get(t_id)
                if not scores:
                    continue
                avg_pts = int(round(sum(scores) / len(scores)))
                temp_teams.append((t_id, avg_pts, len(scores)))
            temp_teams.sort(key=lambda item: item[1], reverse=True)

            for r_idx, (t_id, avg_pts, members) in enumerate(temp_teams):
                # Extra team placement bonus (+20 for 1st team)
                team_bonus = 20 if r_idx == 0 and len(temp_teams) > 1 else 0
                gained_team = avg_pts + team_bonus
                self.team_total_scores[t_id] = self.team_total_scores.get(t_id, 0) + gained_team
                team_rows.append(
                    {
                        "team": t_id,
                        "name": TEAMS[t_id]["name"],
                        "hex": TEAMS[t_id]["hex"],
                        "rank": r_idx + 1,
                        "memberCount": members,
                        "roundPoints": gained_team,
                        "teamBonus": team_bonus,
                        "totalScore": self.team_total_scores[t_id],
                    }
                )

        # Build overall standings
        overall_players = sorted(
            participants,
            key=lambda p: (p.total_score, p.wins, p.eliminations),
            reverse=True,
        )
        overall_list = [
            {
                "id": p.id,
                "name": p.name,
                "avatar": AVATARS[p.avatar_idx % len(AVATARS)],
                "avatarIdx": p.avatar_idx % len(AVATARS),
                "color": PLAYER_COLORS[p.color_idx % len(PLAYER_COLORS)]["hex"],
                "team": p.team,
                "totalScore": p.total_score,
                "wins": p.wins,
                "eliminations": p.eliminations,
                "isBot": p.is_bot,
            }
            for p in overall_players
        ]

        overall_teams = sorted(team_rows, key=lambda r: r["totalScore"], reverse=True)

        self.last_round_result = {
            "roundNumber": self.round_idx + 1,
            "totalRounds": len(self.round_queue),
            "game": GAME_CATALOG[game.game_id],
            "mode": self.config.mode,
            "playerRows": player_rows,
            "teamRows": team_rows,
            "overallPlayers": overall_list,
            "overallTeams": overall_teams,
            "penaltyText": self.config.penalty_text,
        }
        self.phase = "ROUND_RESULT"
        self.phase_timer = 7.5

    def ensure_loop(self) -> None:
        if self._loop_task is None or self._loop_task.done():
            self._loop_task = asyncio.create_task(self._run_loop())

    def stop_loop(self) -> None:
        if self._loop_task and not self._loop_task.done():
            self._loop_task.cancel()
        self._loop_task = None

    async def _run_loop(self) -> None:
        try:
            prev = time.monotonic()
            while not self._closed and self.phase != "LOBBY":
                now = time.monotonic()
                dt = min(0.05, max(0.001, now - prev))
                prev = now

                events: list[dict[str, Any]] = []
                if self.phase == "INTRO":
                    self.phase_timer -= dt
                    if self.phase_timer <= 0.0:
                        self._enter_playing()
                        if self.current_game:
                            events = self.current_game.pop_events()
                elif self.phase == "PLAYING":
                    assert self.current_game is not None
                    participants = self.active_players()
                    for p in participants:
                        if p.is_bot:
                            update_bot(p, self.current_game, participants, self.config.mode, dt)
                    done = self.current_game.step(dt, participants)
                    events = self.current_game.pop_events()
                    if done:
                        self._finish_round()
                        await self.broadcast_room_state()
                elif self.phase == "ROUND_RESULT":
                    self.phase_timer -= dt
                    if self.phase_timer <= 0.0:
                        self.round_idx += 1
                        if self.round_idx >= len(self.round_queue):
                            self.phase = "PODIUM"
                            await self.broadcast_room_state()
                            break
                        else:
                            self._enter_intro()
                            await self.broadcast_room_state()
                            await self.broadcast_tick([])

                if self.phase in ("INTRO", "PLAYING"):
                    await self.broadcast_tick(events)

                elapsed_tick = time.monotonic() - now
                await asyncio.sleep(max(0.002, TICK_DT - elapsed_tick))
        except asyncio.CancelledError:
            return
        except Exception as exc:  # pragma: no cover
            print(f"[Room {self.code}] Loop error: {exc!r}")

    # --- Serialization & broadcasting ---

    def build_room_state(self) -> dict[str, Any]:
        mode = self.config.mode
        return {
            "type": "room_state",
            "code": self.code,
            "phase": self.phase,
            "phaseTimer": round(max(0.0, self.phase_timer), 2),
            "config": self.config.to_dict(),
            "roundNumber": self.round_idx + 1 if self.round_idx >= 0 else 0,
            "totalRounds": len(self.round_queue) if self.round_queue else len(self.config.selected_games),
            "currentGameMeta": GAME_CATALOG[self.current_game.game_id] if self.current_game else None,
            "players": [p.to_lobby_dict(mode) for p in self.players.values()],
            "teams": TEAMS,
            "colors": PLAYER_COLORS,
            "avatars": AVATARS,
            "catalog": GAME_CATALOG,
            "chat": self.chat[-25:],
            "lastRoundResult": self.last_round_result,
            "teamTotalScores": self.team_total_scores,
        }

    def build_tick_state(self, events: list[dict[str, Any]]) -> dict[str, Any]:
        assert self.current_game is not None
        game = self.current_game
        participants = self.active_players()
        mode = self.config.mode
        remaining = max(0.0, game.duration - game.elapsed)
        return {
            "type": "tick",
            "phase": self.phase,
            "phaseTimer": round(max(0.0, self.phase_timer), 2),
            "gameId": game.game_id,
            "mode": mode,
            "elapsed": round(game.elapsed, 2),
            "remaining": round(remaining, 2),
            "duration": game.duration,
            "roundNumber": self.round_idx + 1,
            "totalRounds": len(self.round_queue),
            "players": [p.to_game_dict(game.elapsed, mode) for p in participants],
            "map": game.serialize_map(participants),
            "events": events,
            "feed": game.feed,
        }

    async def _send_json(self, pid: str, ws: web.WebSocketResponse, data_str: str) -> None:
        try:
            if not ws.closed:
                await ws.send_str(data_str)
        except Exception:
            pass

    async def broadcast_raw(self, payload: dict[str, Any]) -> None:
        if not self.sockets:
            return
        data_str = json.dumps(payload, separators=(",", ":"), ensure_ascii=False)
        tasks = [self._send_json(pid, ws, data_str) for pid, ws in list(self.sockets.items())]
        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)

    async def broadcast_room_state(self) -> None:
        await self.broadcast_raw(self.build_room_state())

    async def broadcast_tick(self, events: list[dict[str, Any]]) -> None:
        if not self.current_game:
            return
        await self.broadcast_raw(self.build_tick_state(events))


class RoomManager:
    def __init__(self) -> None:
        self.rooms: dict[str, Room] = {}

    def create_room(self, is_public: bool = True) -> Room:
        code = _gen_code(set(self.rooms.keys()))
        room = Room(code, is_public=is_public)
        self.rooms[code] = room
        return room

    def get_room(self, code: str) -> Room | None:
        return self.rooms.get((code or "").strip().upper())

    def online_count(self) -> int:
        return sum(len(r.human_players()) for r in self.rooms.values())

    def find_or_create_quick_room(self) -> tuple[Room, bool]:
        """Find best open public room with space (preferring lobby with most humans), else create one."""
        lobby_candidates: list[Room] = []
        playing_candidates: list[Room] = []
        for r in self.rooms.values():
            if not r.config.is_public or r.is_empty_of_humans():
                continue
            humans = len(r.human_players())
            if r.phase == "LOBBY" and humans < MAX_PLAYERS:
                lobby_candidates.append(r)
            elif r.phase != "LOBBY" and len(r.players) < MAX_PLAYERS:
                playing_candidates.append(r)

        if lobby_candidates:
            # Join the most populated waiting public room so players gather quickly!
            lobby_candidates.sort(key=lambda r: len(r.human_players()), reverse=True)
            return lobby_candidates[0], False
        if playing_candidates:
            playing_candidates.sort(key=lambda r: len(r.human_players()), reverse=True)
            return playing_candidates[0], False
        return self.create_room(is_public=True), True

    def list_public_rooms(self) -> list[dict[str, Any]]:
        out = []
        for code, r in list(self.rooms.items()):
            if not r.config.is_public or r.is_empty_of_humans():
                continue
            out.append(
                {
                    "code": code,
                    "players": len(r.players),
                    "humans": len(r.human_players()),
                    "maxPlayers": MAX_PLAYERS,
                    "phase": r.phase,
                    "mode": r.config.mode,
                    "hostName": next((p.name for p in r.players.values() if p.is_host), ""),
                }
            )
        out.sort(key=lambda x: (0 if x["phase"] == "LOBBY" else 1, -x["humans"]))
        return out

    def cleanup_room(self, code: str) -> None:
        room = self.rooms.get(code)
        if room and room.is_empty_of_humans():
            room.stop_loop()
            self.rooms.pop(code, None)
