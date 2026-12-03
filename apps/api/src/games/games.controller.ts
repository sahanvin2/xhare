import { Body, Controller, Get, NotFoundException, Param, Post, Query } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { CurrentUser, Public } from "../common/decorators";
import { GamesService } from "./games.service";

@ApiTags("games")
@Controller("games")
export class GamesController {
  constructor(private readonly games: GamesService) {}

  @Public()
  @Get("catalog")
  @ApiOperation({ summary: "List all 9 XHARE Arcade mini-games sorted by play count with live room counts." })
  catalog() {
    return this.games.getCatalog();
  }

  @Public()
  @Get("rooms")
  @ApiOperation({ summary: "List active public multiplayer game lobbies." })
  openRooms(@Query("gameId") gameId?: string) {
    return this.games.listOpenRooms(gameId);
  }

  @Public()
  @Get("rooms/:code")
  @ApiOperation({ summary: "Look up an active multiplayer room or team code to resolve its exact game and team status." })
  findRoom(@Param("code") code: string) {
    const room = this.games.getRoom(code);
    if (!room) throw new NotFoundException(`Room or team code "${code.toUpperCase()}" was not found or has ended.`);
    return {
      code: room.code,
      gameId: room.gameId,
      mode: room.mode,
      status: room.status,
      playerCount: room.players.length,
      maxPlayers: room.maxPlayers,
      players: room.players.map((p) => ({
        displayName: p.displayName,
        username: p.username,
        team: p.team,
        seat: p.seat,
        isHost: p.isHost,
      })),
    };
  }

  @Public()
  @Get("leaderboard")
  @ApiOperation({ summary: "Fetch global or per-game Arcade leaderboard." })
  leaderboard(@Query("gameId") gameId?: string, @Query("limit") limit?: string) {
    return this.games.getLeaderboard(gameId, limit ? Number(limit) : 20);
  }

  @Public()
  @Get("profile")
  @ApiOperation({ summary: "Fetch player Arcade XP, rank tier, wins, and unlocked Snake skins." })
  profile(@CurrentUser("id") userId: string | undefined, @Query("displayName") displayName?: string) {
    return this.games.getPlayerProfile(userId, displayName);
  }

  @Public()
  @Post("score")
  @ApiOperation({ summary: "Record a solo or multiplayer match score and update play statistics." })
  recordScore(
    @CurrentUser("id") userId: string | undefined,
    @Body()
    body: {
      gameId: string;
      score: number;
      won?: boolean;
      mode?: string;
      team?: string;
      level?: number;
      username?: string;
      displayName?: string;
    },
  ) {
    return this.games.recordScore({
      gameId: body?.gameId || "tictactoe",
      userId,
      score: Number(body?.score) || 0,
      won: Boolean(body?.won),
      mode: body?.mode,
      team: body?.team,
      level: body?.level,
      username: body?.username,
      displayName: body?.displayName,
    });
  }
}
