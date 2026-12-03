export interface RankTier {
  id: string;
  name: string;
  minPts: number;
  minWins: number;
  badgeColor: string;
  skinId: SnakeSkinId;
}

export type SnakeSkinId = 'emerald' | 'crimson' | 'gold' | 'cyan' | 'amethyst' | 'mythic';

export interface SnakeSkinDef {
  id: SnakeSkinId;
  name: string;
  requiredRank: string;
  headHex: string;
  bodyRgb: [number, number, number];
  glowHex: string;
  isRainbow?: boolean;
}

export const ARCADE_RANKS: ReadonlyArray<RankTier> = [
  { id: 'bronze', name: 'Bronze Rookie', minPts: 0, minWins: 0, badgeColor: '#CD7F32', skinId: 'emerald' },
  { id: 'silver', name: 'Silver Challenger', minPts: 150, minWins: 1, badgeColor: '#E2E8F0', skinId: 'crimson' },
  { id: 'gold', name: 'Gold Striker', minPts: 500, minWins: 3, badgeColor: '#FBBF24', skinId: 'gold' },
  { id: 'platinum', name: 'Platinum Viper', minPts: 1200, minWins: 6, badgeColor: '#25F4EE', skinId: 'cyan' },
  { id: 'diamond', name: 'Diamond Master', minPts: 2500, minWins: 10, badgeColor: '#A855F7', skinId: 'amethyst' },
  { id: 'grandmaster', name: 'Grandmaster Legend', minPts: 5000, minWins: 18, badgeColor: '#FE2C55', skinId: 'mythic' },
];

export const SNAKE_SKINS: ReadonlyArray<SnakeSkinDef> = [
  {
    id: 'emerald',
    name: 'Neon Emerald',
    requiredRank: 'Bronze Rookie (Starter)',
    headHex: '#25F4EE',
    bodyRgb: [16, 185, 129],
    glowHex: '#10B981',
  },
  {
    id: 'crimson',
    name: 'Cyber Crimson',
    requiredRank: 'Silver Challenger (150+ pts or 1 win)',
    headHex: '#FDE047',
    bodyRgb: [254, 44, 85],
    glowHex: '#FE2C55',
  },
  {
    id: 'gold',
    name: 'Solar Gold',
    requiredRank: 'Gold Striker (500+ pts or 3 wins)',
    headHex: '#FFFFFF',
    bodyRgb: [245, 158, 11],
    glowHex: '#FBBF24',
  },
  {
    id: 'cyan',
    name: 'Arctic Cyan',
    requiredRank: 'Platinum Viper (1,200+ pts or 6 wins)',
    headHex: '#FFFFFF',
    bodyRgb: [56, 189, 248],
    glowHex: '#25F4EE',
  },
  {
    id: 'amethyst',
    name: 'Royal Amethyst',
    requiredRank: 'Diamond Master (2,500+ pts or 10 wins)',
    headHex: '#F472B6',
    bodyRgb: [168, 85, 247],
    glowHex: '#A855F7',
  },
  {
    id: 'mythic',
    name: 'Prismatic Mythic',
    requiredRank: 'Grandmaster Legend (5,000+ pts or 18 wins)',
    headHex: '#FFFFFF',
    bodyRgb: [254, 44, 85],
    glowHex: '#FDE047',
    isRainbow: true,
  },
];

export interface GameLevelMeta {
  level: number;
  label: string;
  subtitle: string;
}

export const GAME_LEVELS: Record<string, ReadonlyArray<GameLevelMeta>> = {
  ludo: [
    { level: 1, label: 'Lv.1 Casual', subtitle: 'Balanced rolls' },
    { level: 2, label: 'Lv.2 Blitz', subtitle: 'Aggressive bots' },
    { level: 3, label: 'Lv.3 Tactician', subtitle: 'Safe-zone hunter bots' },
    { level: 4, label: 'Lv.4 Pro', subtitle: 'Smart capture AI' },
    { level: 5, label: 'Lv.5 Royale', subtitle: 'Grandmaster bots' },
  ],
  connect4: [
    { level: 1, label: 'Lv.1 Casual', subtitle: 'Depth 1 AI' },
    { level: 2, label: 'Lv.2 Club', subtitle: 'Depth 2 AI' },
    { level: 3, label: 'Lv.3 Tactical', subtitle: 'Depth 3 AI' },
    { level: 4, label: 'Lv.4 Master', subtitle: 'Depth 4 AI' },
    { level: 5, label: 'Lv.5 Genius', subtitle: 'Depth 5 Minimax' },
  ],
  tictactoe: [
    { level: 1, label: 'Lv.1 Novice', subtitle: '3x3 Friendly AI' },
    { level: 2, label: 'Lv.2 Smart', subtitle: '3x3 Block & Fork' },
    { level: 3, label: 'Lv.3 Unbeatable', subtitle: '3x3 Perfect AI' },
    { level: 4, label: 'Lv.4 Blitz 5x5', subtitle: '5x5 · 4-in-row' },
    { level: 5, label: 'Lv.5 Master 5x5', subtitle: '5x5 Tactical AI' },
  ],
  snake: [
    { level: 1, label: 'Lv.1 Classic', subtitle: 'Open Neon Arena' },
    { level: 2, label: 'Lv.2 Pillars', subtitle: 'Center Barriers' },
    { level: 3, label: 'Lv.3 Gates', subtitle: 'Cross Dividers' },
    { level: 4, label: 'Lv.4 Vault', subtitle: 'Quad Obstacles' },
    { level: 5, label: 'Lv.5 Turbo', subtitle: 'Fast Neon Matrix' },
  ],
  '2048': [
    { level: 1, label: 'Lv.1 Sprint', subtitle: 'Goal: 256 Tile' },
    { level: 2, label: 'Lv.2 Builder', subtitle: 'Goal: 512 Tile' },
    { level: 3, label: 'Lv.3 Classic', subtitle: 'Goal: 1024 Tile' },
    { level: 4, label: 'Lv.4 2048 Pro', subtitle: 'Goal: 2048 Tile' },
    { level: 5, label: 'Lv.5 4096 God', subtitle: 'Goal: 4096 Tile' },
  ],
  pong: [
    { level: 1, label: 'Lv.1 Warmup', subtitle: 'First to 5 · Calm' },
    { level: 2, label: 'Lv.2 Rally', subtitle: 'First to 7 · Standard' },
    { level: 3, label: 'Lv.3 Spin', subtitle: 'First to 7 · Fast Spin' },
    { level: 4, label: 'Lv.4 Turbo', subtitle: 'First to 9 · High Speed' },
    { level: 5, label: 'Lv.5 Hyper', subtitle: 'First to 11 · Master AI' },
  ],
  memory: [
    { level: 1, label: 'Lv.1 Warmup', subtitle: '3x4 · 6 Pairs' },
    { level: 2, label: 'Lv.2 Standard', subtitle: '4x4 · 8 Pairs' },
    { level: 3, label: 'Lv.3 Extended', subtitle: '4x5 · 10 Pairs' },
    { level: 4, label: 'Lv.4 Pro Deck', subtitle: '4x6 · 12 Pairs' },
    { level: 5, label: 'Lv.5 Legend', subtitle: '4x5 · Fast Peek' },
  ],
  checkers: [
    { level: 1, label: 'Lv.1 Casual', subtitle: 'Light tactics' },
    { level: 2, label: 'Lv.2 Club', subtitle: 'Capture chains' },
    { level: 3, label: 'Lv.3 Tactical', subtitle: '2-Ply lookahead' },
    { level: 4, label: 'Lv.4 Master', subtitle: 'Deep chain search' },
    { level: 5, label: 'Lv.5 Blitz Pro', subtitle: 'Maximum lookahead' },
  ],
  racing: [
    { level: 1, label: 'Lv.1 City', subtitle: 'Goal: 150m' },
    { level: 2, label: 'Lv.2 Highway', subtitle: 'Goal: 250m' },
    { level: 3, label: 'Lv.3 Night Drift', subtitle: 'Goal: 400m' },
    { level: 4, label: 'Lv.4 Storm', subtitle: 'Goal: 600m' },
    { level: 5, label: 'Lv.5 Hyper', subtitle: 'Goal: 900m' },
  ],
};

export function snakeSkinById(id?: string): SnakeSkinDef {
  return SNAKE_SKINS.find((s) => s.id === id) ?? SNAKE_SKINS[0]!;
}
