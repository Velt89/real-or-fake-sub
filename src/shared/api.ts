import type {
  Badge,
  Difficulty,
  PlayMode,
  PublicCard,
  RevealCard,
} from './game';

// PlayMode lives in game.ts (pure logic); re-exported here so API
// consumers can import the whole contract from one module.
export type { PlayMode };

export type InitResponse = {
  type: 'init';
  postId: string;
  /** The date this post is pinned to (its set's date). */
  date: string;
  /** Server UTC today, so the client can label archive posts. */
  today: string;
  /** True when the pinned date is not today: replayable, unscored. */
  isArchive: boolean;
  username: string | null;
  loggedIn: boolean;
  /** Public cards for the pinned date — no answers attached. */
  cards: PublicCard[];
  /** True when this user already used their scored play for `date`. */
  alreadyPlayed: boolean;
  streak: number;
  bestStreak: number;
  badge: Badge;
  /** Crowd % fooled per card, in card order. Null = not enough plays yet. */
  crowdFooledPct: (number | null)[];
  /** Previous result, only when alreadyPlayed. */
  previous: GuessResponse | null;
};

export type GuessRequest = {
  /** One boolean per card, in order: true = REAL, false = FAKE. */
  guesses: boolean[];
  /** True for Practice (unscored, unlimited); false for the daily set. */
  practice: boolean;
  /** Server-issued token for the practice set being answered. */
  practiceId?: string;
};

export type GuessResponse = {
  type: 'guess';
  date: string;
  score: number;
  correct: boolean[];
  reveals: RevealCard[];
  streak: number;
  bestStreak: number;
  badge: Badge;
  perfect: boolean;
  /** How this round counted (see PlayMode). */
  mode: PlayMode;
  /** Kept for compatibility: practice === (mode === 'practice'). */
  practice: boolean;
};

export type PracticeResponse = {
  type: 'practice';
  /** Server-issued token identifying this practice set (answers stay server-side). */
  practiceId: string;
  /** 8 random public cards drawn from the bank (any day), no answers. */
  cards: PublicCard[];
};

export type ErrorResponse = {
  status: 'error';
  message: string;
};

// --- Runtime guards -------------------------------------------------------
// JSON crosses the wire as unknown; these narrow it without type casts.
// They check shapes only — no bank data, no answers.

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const isDifficulty = (value: unknown): value is Difficulty =>
  value === 'warm-up' || value === 'core' || value === 'boss';

export const isBadge = (value: unknown): value is Badge =>
  value === null ||
  value === 'Rookie Sleuth' ||
  value === 'Detective' ||
  value === 'Master Sleuth';

export const isPlayMode = (value: unknown): value is PlayMode =>
  value === 'scored' ||
  value === 'guest' ||
  value === 'archive' ||
  value === 'practice';

export const isPublicCard = (value: unknown): value is PublicCard =>
  isRecord(value) &&
  typeof value.name === 'string' &&
  typeof value.description === 'string';

export const isRevealCard = (value: unknown): value is RevealCard =>
  isRecord(value) &&
  typeof value.name === 'string' &&
  typeof value.description === 'string' &&
  typeof value.isReal === 'boolean' &&
  typeof value.correct === 'boolean' &&
  (value.fooledPct === null || typeof value.fooledPct === 'number') &&
  typeof value.fact === 'string';

export const isGuessResponse = (value: unknown): value is GuessResponse =>
  isRecord(value) &&
  value.type === 'guess' &&
  typeof value.date === 'string' &&
  typeof value.score === 'number' &&
  Array.isArray(value.correct) &&
  value.correct.every((c) => typeof c === 'boolean') &&
  Array.isArray(value.reveals) &&
  value.reveals.every(isRevealCard) &&
  typeof value.streak === 'number' &&
  typeof value.bestStreak === 'number' &&
  isBadge(value.badge) &&
  typeof value.perfect === 'boolean' &&
  typeof value.practice === 'boolean' &&
  isPlayMode(value.mode);

export const isPracticeResponse = (
  value: unknown
): value is PracticeResponse =>
  isRecord(value) &&
  value.type === 'practice' &&
  typeof value.practiceId === 'string' &&
  Array.isArray(value.cards) &&
  value.cards.every(isPublicCard);

export const isInitResponse = (value: unknown): value is InitResponse =>
  isRecord(value) &&
  value.type === 'init' &&
  typeof value.postId === 'string' &&
  typeof value.date === 'string' &&
  typeof value.today === 'string' &&
  typeof value.isArchive === 'boolean' &&
  (value.username === null || typeof value.username === 'string') &&
  typeof value.loggedIn === 'boolean' &&
  Array.isArray(value.cards) &&
  value.cards.every(isPublicCard) &&
  typeof value.alreadyPlayed === 'boolean' &&
  typeof value.streak === 'number' &&
  typeof value.bestStreak === 'number' &&
  isBadge(value.badge) &&
  Array.isArray(value.crowdFooledPct) &&
  value.crowdFooledPct.every((p) => p === null || typeof p === 'number') &&
  (value.previous === null || isGuessResponse(value.previous));
