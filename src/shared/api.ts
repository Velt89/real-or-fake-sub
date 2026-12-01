import type { Badge, PublicCard, RevealCard } from './game';

export type InitResponse = {
  type: 'init';
  postId: string;
  date: string;
  username: string | null;
  loggedIn: boolean;
  /** Public cards for today — no answers attached. */
  cards: PublicCard[];
  /** True when this user already used their one scored play today. */
  alreadyPlayed: boolean;
  streak: number;
  bestStreak: number;
  badge: Badge;
  /** Crowd % fooled per card, in card order. Null = no plays yet. */
  crowdFooledPct: (number | null)[];
  /** Previous result, only when alreadyPlayed. */
  previous: GuessResponse | null;
};

export type GuessRequest = {
  /** One boolean per card, in order: true = REAL, false = FAKE. */
  guesses: boolean[];
  /** True for Practice (unscored, unlimited); false for the daily scored play. */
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
  /** Practice plays never touch the streak. */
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
