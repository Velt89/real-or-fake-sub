// Pure game logic for Real or Fake Sub. No Devvit imports here, so this
// file is unit-testable with plain node. The server is the only place that
// knows the answers; the client only ever receives public cards.

export type Difficulty = 'warm-up' | 'core' | 'boss';

export type VerificationStatus =
  'VERIFIED-SEARCH' | 'SEARCH-NO-HIT' | 'UNVERIFIED';

export type BankCard = {
  name: string;
  isReal: boolean;
  difficulty: Difficulty;
  description: string;
  verification: VerificationStatus;
};

/** What the client may see before committing: no answer attached. */
export type PublicCard = {
  name: string;
  description: string;
  difficulty: Difficulty;
};

/** One card in the staged reveal, after the player committed. */
export type RevealCard = PublicCard & {
  isReal: boolean;
  correct: boolean;
  fooledPct: number | null;
  fact: string;
};

export type Badge = 'Rookie Sleuth' | 'Detective' | 'Master Sleuth' | null;

export const CARDS_PER_DAY = 8;
export const BANK_DAYS = 20;
/** First bank day: 2026-12-01 UTC. Day index = days since then, mod 20. */
export const BANK_EPOCH_UTC = '2026-12-01';

export const utcDateString = (d: Date): string => d.toISOString().slice(0, 10);

export const addDays = (dateStr: string, days: number): string => {
  const d = new Date(`${dateStr}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return utcDateString(d);
};

/** Deterministic day index 0-19 for a UTC date string (YYYY-MM-DD). */
export const dayIndexForDate = (dateStr: string): number => {
  const epoch = Date.parse(`${BANK_EPOCH_UTC}T00:00:00.000Z`);
  const day = Date.parse(`${dateStr}T00:00:00.000Z`);
  const diff = Math.floor((day - epoch) / 86_400_000);
  return ((diff % BANK_DAYS) + BANK_DAYS) % BANK_DAYS;
};

/**
 * The day's 8 cards, in bank order (2 warm-up, 4 core, 2 boss).
 * The split is fixed by the bank itself (3, 4 or 5 real) and is never
 * announced to the player — counting is impossible.
 */
export const dailyCards = (bank: BankCard[][], dateStr: string): BankCard[] =>
  bank[dayIndexForDate(dateStr)] ?? [];

export const toPublicCard = (card: BankCard): PublicCard => ({
  name: card.name,
  description: card.description,
  difficulty: card.difficulty,
});

export const scoreGuesses = (cards: BankCard[], guesses: boolean[]): number =>
  cards.reduce(
    (score, card, i) => score + (guesses[i] === card.isReal ? 1 : 0),
    0
  );

/**
 * Streak after playing on `today`, given the last scored date and the
 * streak that ended on that date. Missed UTC day = reset to 1.
 * Same-day replay is blocked server-side; this is a pure helper.
 */
export const nextStreak = (
  lastPlayedDate: string | null,
  currentStreak: number,
  today: string
): number => {
  if (!lastPlayedDate) return 1;
  if (lastPlayedDate === today) return currentStreak;
  if (lastPlayedDate === addDays(today, -1)) return currentStreak + 1;
  return 1;
};

export const badgeForStreak = (streak: number): Badge => {
  if (streak >= 14) return 'Master Sleuth';
  if (streak >= 7) return 'Detective';
  if (streak >= 3) return 'Rookie Sleuth';
  return null;
};

/** Spoiler-free share grid: no sub names, only ✅/❌ in play order. */
export const shareGrid = (correct: boolean[]): string =>
  correct.map((c) => (c ? '✅' : '❌')).join('');

export const shareText = (
  correct: boolean[],
  streak: number,
  dateStr: string
): string =>
  `Real or Fake Sub — ${dateStr}\n${shareGrid(correct)} ${
    correct.filter(Boolean).length
  }/${CARDS_PER_DAY} · streak ${streak}`;

/** Crowd % fooled for one card, from stored totals. Null when no data yet. */
export const fooledPct = (total: number, fooled: number): number | null =>
  total <= 0 ? null : Math.round((fooled / total) * 100);

export const isValidGuess = (guesses: unknown): guesses is boolean[] =>
  Array.isArray(guesses) &&
  guesses.length === CARDS_PER_DAY &&
  guesses.every((g) => typeof g === 'boolean');
