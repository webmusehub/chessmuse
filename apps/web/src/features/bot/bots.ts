export type BotCategory = 'beginner' | 'intermediate' | 'advanced' | 'expert';

export interface BotCharacter {
  readonly id: string;
  readonly name: string;
  readonly category: BotCategory;
  readonly targetDifficulty: number | 'Max';
  readonly difficultyLabel: string;
  readonly personality: string;
  readonly playingStyle: string;
  readonly accentColor: string;
  readonly glyph: 'pawn' | 'rook' | 'knight' | 'bishop' | 'queen' | 'king';
  readonly skillLevel: number;
  readonly depth: number;
  readonly maxMoveTimeMs: number;
  readonly multiPv: number;
  /** Probability (0..1) of picking a sub-optimal MultiPV/legal move for beginner calibration. */
  readonly inaccuracyRate: number;
}

/**
 * Original ChessMuse AI bot roster (all free, clearly labelled as AI, approximate difficulty targets).
 */
export const BOT_CHARACTERS: readonly BotCharacter[] = [
  // Beginner
  {
    id: 'pawn',
    name: 'Pawn',
    category: 'beginner',
    targetDifficulty: 200,
    difficultyLabel: '~200 (Approximate)',
    personality: 'Curious newcomer learning how pieces move and capture.',
    playingStyle: 'Casual & forgiving',
    accentColor: '#6EE7A0',
    glyph: 'pawn',
    skillLevel: 0,
    depth: 1,
    maxMoveTimeMs: 350,
    multiPv: 5,
    inaccuracyRate: 0.78,
  },
  {
    id: 'rookie',
    name: 'Rookie',
    category: 'beginner',
    targetDifficulty: 400,
    difficultyLabel: '~400 (Approximate)',
    personality: 'Enthusiastic club starter who spots simple captures.',
    playingStyle: 'Direct & open',
    accentColor: '#6EE7A0',
    glyph: 'rook',
    skillLevel: 1,
    depth: 2,
    maxMoveTimeMs: 400,
    multiPv: 4,
    inaccuracyRate: 0.6,
  },
  {
    id: 'scout',
    name: 'Scout',
    category: 'beginner',
    targetDifficulty: 600,
    difficultyLabel: '~600 (Approximate)',
    personality: 'Likes active knights and early flank probes.',
    playingStyle: 'Opportunistic',
    accentColor: '#6EE7A0',
    glyph: 'knight',
    skillLevel: 2,
    depth: 3,
    maxMoveTimeMs: 450,
    multiPv: 4,
    inaccuracyRate: 0.45,
  },
  // Intermediate
  {
    id: 'knight',
    name: 'Knight',
    category: 'intermediate',
    targetDifficulty: 800,
    difficultyLabel: '~800 (Approximate)',
    personality: 'Loves forks and tricky knight outposts.',
    playingStyle: 'Tricky & tactical',
    accentColor: '#93C5FD',
    glyph: 'knight',
    skillLevel: 4,
    depth: 4,
    maxMoveTimeMs: 550,
    multiPv: 3,
    inaccuracyRate: 0.25,
  },
  {
    id: 'tactician',
    name: 'Tactician',
    category: 'intermediate',
    targetDifficulty: 1000,
    difficultyLabel: '~1000 (Approximate)',
    personality: 'Punishes hanging pieces and uncastled kings.',
    playingStyle: 'Sharp & punishing',
    accentColor: '#93C5FD',
    glyph: 'bishop',
    skillLevel: 6,
    depth: 5,
    maxMoveTimeMs: 650,
    multiPv: 2,
    inaccuracyRate: 0.15,
  },
  {
    id: 'challenger',
    name: 'Challenger',
    category: 'intermediate',
    targetDifficulty: 1200,
    difficultyLabel: '~1200 (Approximate)',
    personality: 'Balanced club competitor who fights for the center.',
    playingStyle: 'Classical & steady',
    accentColor: '#93C5FD',
    glyph: 'rook',
    skillLevel: 8,
    depth: 6,
    maxMoveTimeMs: 750,
    multiPv: 1,
    inaccuracyRate: 0,
  },
  // Advanced
  {
    id: 'strategist',
    name: 'Strategist',
    category: 'advanced',
    targetDifficulty: 1500,
    difficultyLabel: '~1500 (Approximate)',
    personality: 'Patient positional planner targeting weak squares.',
    playingStyle: 'Positional & patient',
    accentColor: '#A78BFA',
    glyph: 'bishop',
    skillLevel: 11,
    depth: 8,
    maxMoveTimeMs: 900,
    multiPv: 1,
    inaccuracyRate: 0,
  },
  {
    id: 'sentinel',
    name: 'Sentinel',
    category: 'advanced',
    targetDifficulty: 1800,
    difficultyLabel: '~1800 (Approximate)',
    personality: 'Solid defender who converts small endgame edges.',
    playingStyle: 'Prophylactic & solid',
    accentColor: '#A78BFA',
    glyph: 'rook',
    skillLevel: 14,
    depth: 10,
    maxMoveTimeMs: 1100,
    multiPv: 1,
    inaccuracyRate: 0,
  },
  {
    id: 'master',
    name: 'Master',
    category: 'advanced',
    targetDifficulty: 2000,
    difficultyLabel: '~2000 (Approximate)',
    personality: 'Relentless calculator with clean endgame technique.',
    playingStyle: 'Dynamic & precise',
    accentColor: '#A78BFA',
    glyph: 'queen',
    skillLevel: 16,
    depth: 12,
    maxMoveTimeMs: 1300,
    multiPv: 1,
    inaccuracyRate: 0,
  },
  // Expert
  {
    id: 'grandmaster',
    name: 'Grandmaster',
    category: 'expert',
    targetDifficulty: 2500,
    difficultyLabel: '~2500 (Approximate)',
    personality: 'Deep tactical and strategic pressure on every move.',
    playingStyle: 'Grandmaster-level calculation',
    accentColor: '#FCD34D',
    glyph: 'king',
    skillLevel: 19,
    depth: 14,
    maxMoveTimeMs: 1600,
    multiPv: 1,
    inaccuracyRate: 0,
  },
  {
    id: 'chessmuse-ultimate',
    name: 'ChessMuse Ultimate',
    category: 'expert',
    targetDifficulty: 'Max',
    difficultyLabel: 'Max Engine Strength',
    personality: 'Unrestricted Stockfish 19 Lite WASM at full skill level.',
    playingStyle: 'Maximum browser strength',
    accentColor: '#FCD34D',
    glyph: 'king',
    skillLevel: 20,
    depth: 16,
    maxMoveTimeMs: 2000,
    multiPv: 1,
    inaccuracyRate: 0,
  },
];

export function getBotById(id: string): BotCharacter | undefined {
  return BOT_CHARACTERS.find((b) => b.id === id);
}
