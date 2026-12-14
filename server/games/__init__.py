from __future__ import annotations

from server.games.base import BaseMiniGame
from server.games.crown_keep import CrownKeepGame
from server.games.hex_drop import HexDropGame
from server.games.laser_grid import LaserGridGame
from server.games.monster_chase import MonsterChaseGame
from server.games.red_light import RedLightGame
from server.games.safe_zone import SafeZoneGame
from server.games.sumo_ring import SumoRingGame
from server.models import Player

GAME_CLASSES: dict[str, type[BaseMiniGame]] = {
    "hex_drop": HexDropGame,
    "sumo_ring": SumoRingGame,
    "red_light": RedLightGame,
    "laser_grid": LaserGridGame,
    "crown_keep": CrownKeepGame,
    "safe_zone": SafeZoneGame,
    "monster_chase": MonsterChaseGame,
}


def create_game(game_id: str, players: list[Player], mode: str) -> BaseMiniGame:
    cls = GAME_CLASSES.get(game_id, HexDropGame)
    return cls(players, mode)
