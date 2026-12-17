from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

WORLD_W = 960
WORLD_H = 600
MAX_PLAYERS = 8
TICK_RATE = 30
TICK_DT = 1.0 / TICK_RATE

PLAYER_COLORS = [
    {"name": "코랄", "hex": "#FF4D6D", "dark": "#B5173B"},
    {"name": "블루", "hex": "#3A86FF", "dark": "#1D4ED8"},
    {"name": "민트", "hex": "#2EC4B6", "dark": "#0F766E"},
    {"name": "골드", "hex": "#FFBE0B", "dark": "#B45309"},
    {"name": "퍼플", "hex": "#9B5DE5", "dark": "#6D28D9"},
    {"name": "오렌지", "hex": "#FF7F11", "dark": "#C2410C"},
    {"name": "핑크", "hex": "#F15BB5", "dark": "#BE185D"},
    {"name": "라임", "hex": "#70E000", "dark": "#3F7D00"},
]

# 9 quirky/meme base characters + 3 deluxe hidden characters (indices 9..11)
AVATARS = ["☕", "🧻", "💼", "😎", "🍙", "💩", "🌵", "🗿", "🚀", "⚔️", "🐉", "🐰"]

BAD_WORDS = [
    "시발", "씨발", "ㅅㅂ", "ㅆㅂ", "병신", "ㅂㅅ", "개새끼", "새끼", "존나", "ㅈㄴ",
    "미친놈", "미친년", "꺼져", "닥쳐", "지랄", "ㅈㄹ", "애미", "느금",
    "fuck", "shit", "bitch", "asshole", "bastard",
]


def sanitize_text(text: str, max_len: int = 100) -> str:
    clean = (text or "").strip()[:max_len]
    if not clean:
        return ""
    lowered = clean.lower()
    result = clean
    for word in BAD_WORDS:
        if word in lowered:
            # Replace case-insensitively with asterisks
            idx = result.lower().find(word)
            while idx != -1:
                result = result[:idx] + ("*" * len(word)) + result[idx + len(word) :]
                idx = result.lower().find(word, idx + len(word))
            lowered = result.lower()
    return result

TEAMS = [
    {"id": 0, "name": "레드 팀", "hex": "#FF4D6D", "bg": "rgba(255, 77, 109, 0.22)"},
    {"id": 1, "name": "블루 팀", "hex": "#3A86FF", "bg": "rgba(58, 134, 255, 0.22)"},
    {"id": 2, "name": "그린 팀", "hex": "#2EC4B6", "bg": "rgba(46, 196, 182, 0.22)"},
    {"id": 3, "name": "옐로 팀", "hex": "#FFBE0B", "bg": "rgba(255, 190, 11, 0.22)"},
]

BOT_NAMES = [
    "봇-태풍",
    "봇-번개",
    "봇-불꽃",
    "봇-유령",
    "봇-로켓",
    "봇-닌자",
    "봇-타이거",
    "봇-알파",
]

DEFAULT_GAMES = [
    "hex_drop",
    "sumo_ring",
    "red_light",
    "laser_grid",
    "crown_keep",
    "safe_zone",
    "monster_chase",
]

GAME_CATALOG: dict[str, dict[str, Any]] = {
    "hex_drop": {
        "id": "hex_drop",
        "title": "무너지는 타일",
        "subtitle": "Hex-A-Gone",
        "icon": "⬡",
        "duration": 60.0,
        "summary": "광활한 벌집 발판이 밟은 뒤 약 1.3초 만에 사라집니다! 끝까지 살아남으세요.",
        "tip": "Space / 클릭 대시로 빈 칸을 뛰어넘거나 상대를 밀칠 수 있어요!",
    },
    "sumo_ring": {
        "id": "sumo_ring",
        "title": "밀어내기 링",
        "subtitle": "Sumo Ring",
        "icon": "🥊",
        "duration": 50.0,
        "summary": "서서히 좁아지는 링 위에서 상대를 대시로 장외로 밀어내세요!",
        "tip": "⚡ 파워 오브를 먹으면 덩치와 밀치기 힘이 1.6배 강해집니다!",
    },
    "red_light": {
        "id": "red_light",
        "title": "무궁화 꽃이 피었습니다",
        "subtitle": "Red Light Dash",
        "icon": "🚦",
        "duration": 50.0,
        "summary": "불규칙하게 바뀌는 신호에 순발력 있게 반응해 결승선까지 질주하세요!",
        "tip": "신호 간격이 매번 바뀝니다! 노랑불이 뜨자마자 키를 떼고, 체크포인트를 노리세요.",
    },
    "laser_grid": {
        "id": "laser_grid",
        "title": "레이저 & 운석 생존",
        "subtitle": "Laser Grid",
        "icon": "⚡",
        "duration": 55.0,
        "summary": "갈수록 거세지는 레이저와 운석 폭격을 뚫고 최후의 생존자가 되세요!",
        "tip": "기본 실드 1회 보호 + 대시 중 짧은 회피 무적을 적극 활용하세요!",
    },
    "crown_keep": {
        "id": "crown_keep",
        "title": "왕관 쟁탈전",
        "subtitle": "Crown Keep",
        "icon": "👑",
        "duration": 55.0,
        "summary": "왕관을 차지하고 도망치세요! 왕관 보유자는 이속이 빨라지며 획득 직후 1.5초 투명 무적(통과) 상태가 됩니다.",
        "tip": "👻 왕관 획득 후 1.5초 투명 무적으로 인파를 뚫고 탈출! 🌀 포탈·피버 2배 점수도 노리세요!",
    },
    "safe_zone": {
        "id": "safe_zone",
        "title": "의자 뺏기",
        "subtitle": "Safe Zone",
        "icon": "🪑",
        "duration": 65.0,
        "summary": "생존자보다 적게 열리는 1인용 의자에 카운트다운 안에 자리를 잡으세요!",
        "tip": "의자당 가장 가까운 1명만 생존! 대시로 상대를 밀어내고 자리를 뺏으세요!",
    },
    "monster_chase": {
        "id": "monster_chase",
        "title": "괴물 추격전",
        "subtitle": "Monster Chase",
        "icon": "👾",
        "duration": 60.0,
        "summary": "갈수록 빨라지고 최대 3마리까지 늘어나는 보스 괴물에게 잡히면 즉시 아웃! 끝까지 생존하세요!",
        "tip": "괴물은 기둥에 부딪혀도 멈추지 않습니다! 대시와 부스트 패드로 돌진을 피해 끝까지 버티세요.",
    },
}

EMOTE_MAP = {
    "1": "🔥",
    "2": "😂",
    "3": "😱",
    "4": "💪",
}


def team_count_for_mode(mode: str) -> int:
    if mode == "team2":
        return 2
    if mode == "team4":
        return 4
    return 0


def rank_points_for(rank_index: int, total_players: int) -> int:
    """Return fair round points from 100 (1st) down to 15 (last)."""
    if total_players <= 1:
        return 100
    ratio = rank_index / max(1, total_players - 1)
    return int(round(100 - ratio * 85))


@dataclass
class RoomConfig:
    mode: str = "ffa"  # "ffa" | "team2" | "team4"
    selected_games: list[str] = field(default_factory=lambda: list(DEFAULT_GAMES))
    penalty_text: str = "커피 사기 당첨! ☕"
    is_public: bool = True

    def to_dict(self) -> dict[str, Any]:
        return {
            "mode": self.mode,
            "selectedGames": list(self.selected_games),
            "penaltyText": self.penalty_text,
            "isPublic": self.is_public,
        }


@dataclass
class Player:
    id: str
    name: str
    color_idx: int = 0
    avatar_idx: int = 0
    team: int = 0
    is_bot: bool = False
    is_host: bool = False
    connected: bool = True
    spectator: bool = False

    # Persistent match stats
    total_score: int = 0
    round_scores: list[int] = field(default_factory=list)
    wins: int = 0
    eliminations: int = 0

    # Live input state
    input_dx: float = 0.0
    input_dy: float = 0.0
    dash_requested: bool = False
    dash_dir_x: float = 0.0
    dash_dir_y: float = 0.0
    emote: str | None = None
    emote_until: float = 0.0

    # In-round physics & game state
    x: float = WORLD_W / 2
    y: float = WORLD_H / 2
    vx: float = 0.0
    vy: float = 0.0
    radius: float = 19.0
    facing_x: float = 1.0
    facing_y: float = 0.0
    alive: bool = True
    hp: int = 1
    max_hp: int = 1
    dash_cd: float = 0.0
    dash_cd_max: float = 2.2
    dash_active_until: float = 0.0
    invuln_until: float = 0.0
    stun_until: float = 0.0
    boost_until: float = 0.0
    fall_progress: float = 0.0  # 0 = grounded, >0..1 = falling animation
    eliminated_at: float | None = None
    finish_time: float | None = None
    round_metric: float = 0.0
    round_bonus: int = 0
    last_hit_by: str | None = None
    last_hit_time: float = -10.0
    checkpoint_x: float = 90.0
    has_crown: bool = False

    # Bot internal scratchpad
    bot_memory: dict[str, Any] = field(default_factory=dict)

    def reset_for_round(self, x: float, y: float) -> None:
        self.x = x
        self.y = y
        self.vx = 0.0
        self.vy = 0.0
        self.radius = 19.0
        self.facing_x = 1.0
        self.facing_y = 0.0
        self.alive = True
        self.hp = 1
        self.max_hp = 1
        self.dash_cd = 0.0
        self.dash_cd_max = 2.2
        self.dash_active_until = -1.0
        self.invuln_until = -1.0
        self.stun_until = -1.0
        self.boost_until = -1.0
        self.fall_progress = 0.0
        self.eliminated_at = None
        self.finish_time = None
        self.round_metric = 0.0
        self.round_bonus = 0
        self.last_hit_by = None
        self.last_hit_time = -10.0
        self.checkpoint_x = 90.0
        self.has_crown = False
        self.input_dx = 0.0
        self.input_dy = 0.0
        self.dash_requested = False
        self.dash_dir_x = 0.0
        self.dash_dir_y = 0.0
        self.bot_memory.clear()

    def reset_match_stats(self) -> None:
        self.total_score = 0
        self.round_scores = []
        self.wins = 0
        self.eliminations = 0
        self.spectator = False

    def display_color(self, mode: str) -> str:
        if mode in ("team2", "team4"):
            return TEAMS[self.team % len(TEAMS)]["hex"]
        return PLAYER_COLORS[self.color_idx % len(PLAYER_COLORS)]["hex"]

    def to_lobby_dict(self, mode: str) -> dict[str, Any]:
        return {
            "id": self.id,
            "name": self.name,
            "colorIdx": self.color_idx,
            "color": PLAYER_COLORS[self.color_idx % len(PLAYER_COLORS)]["hex"],
            "displayColor": self.display_color(mode),
            "avatarIdx": self.avatar_idx,
            "avatar": AVATARS[self.avatar_idx % len(AVATARS)],
            "team": self.team,
            "isBot": self.is_bot,
            "isHost": self.is_host,
            "connected": self.connected,
            "spectator": self.spectator,
            "totalScore": self.total_score,
            "wins": self.wins,
            "eliminations": self.eliminations,
        }

    def to_game_dict(self, now: float, mode: str) -> dict[str, Any]:
        return {
            "id": self.id,
            "name": self.name,
            "color": PLAYER_COLORS[self.color_idx % len(PLAYER_COLORS)]["hex"],
            "team": self.team,
            "teamColor": TEAMS[self.team % len(TEAMS)]["hex"] if mode != "ffa" else None,
            "avatar": AVATARS[self.avatar_idx % len(AVATARS)],
            "avatarIdx": self.avatar_idx % len(AVATARS),
            "isBot": self.is_bot,
            "x": round(self.x, 1),
            "y": round(self.y, 1),
            "vx": round(self.vx, 1),
            "vy": round(self.vy, 1),
            "r": round(self.radius, 1),
            "fx": round(self.facing_x, 2),
            "fy": round(self.facing_y, 2),
            "alive": self.alive,
            "hp": self.hp,
            "maxHp": self.max_hp,
            "dashCd": round(max(0.0, self.dash_cd), 2),
            "dashCdMax": round(max(0.1, self.dash_cd_max), 2),
            "dashing": now < self.dash_active_until,
            "invuln": now < self.invuln_until,
            "stunned": now < self.stun_until,
            "boosted": now < self.boost_until,
            "fall": round(self.fall_progress, 2),
            "crown": self.has_crown,
            "metric": round(self.round_metric, 1),
            "finished": self.finish_time is not None,
            "emote": self.emote if now < self.emote_until else None,
        }
