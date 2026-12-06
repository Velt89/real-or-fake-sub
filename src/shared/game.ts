// Pure game logic for Real or Fake Sub. No Devvit imports here, so this
// file is unit-testable with plain node. The server is the only place that
// knows the answers; the client only ever receives public cards. Nothing
// in this file embeds bank data: every helper takes the bank (or cards)
// as a parameter, so importing these helpers client-side leaks nothing.

export type Difficulty = 'warm-up' | 'core' | 'boss';

export type VerificationStatus =
  | 'LIVE-VERIFIED-2026-12-06'
  | 'VERIFIED-SEARCH'
  | 'SEARCH-NO-HIT'
  | 'UNVERIFIED';

/**
 * How a round counts:
 * - scored: today's set, logged in — saves score, streak and crowd stats.
 * - guest: today's set, logged out — scored for fun, nothing saved.
 * - archive: an old post's set — scored for fun, nothing saved, replayable.
 * - practice: random set — unscored, unlimited.
 */
export type PlayMode = 'scored' | 'guest' | 'archive' | 'practice';

export type BankCard = {
  name: string;
  isReal: boolean;
  difficulty: Difficulty;
  description: string;
  verification: VerificationStatus;
  /**
   * Per-card reveal fact (real: a fun fact; fake: the invented premise).
   * Optional while the bank regeneration that fills it is pending;
   * factText() below guarantees placeholders never reach players.
   */
  fact?: string;
};

/**
 * What the client may see before committing: no answer attached.
 * Difficulty is deliberately excluded too — boss cards must not be
 * identifiable from the payload, only from playing them.
 */
export type PublicCard = {
  name: string;
  description: string;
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

/** FNV-1a 32-bit hash of a string, as an unsigned seed. */
export const hashSeed = (text: string): number => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
};

/** mulberry32 PRNG: same seed, same sequence, on every platform. */
export const mulberry32 = (seed: number): (() => number) => {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** Fisher-Yates shuffle of a copy; the input array is never mutated. */
export const seededShuffle = <T>(
  items: readonly T[],
  rand: () => number
): T[] => {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const a = out[i];
    const b = out[j];
    if (a === undefined || b === undefined) continue;
    out[i] = b;
    out[j] = a;
  }
  return out;
};

/**
 * The day's 8 cards. The bank stores each day as 2 warm-up, 4 core,
 * 2 boss (test-enforced). The first two warm-ups stay first so every
 * round opens gently; the remaining six are shuffled with a PRNG seeded
 * by the date string, so boss position varies by day and difficulty is
 * never leaked by position. Same date = same order for every player;
 * the card multiset and the real/fake split are unchanged.
 */
export const dailyCards = (bank: BankCard[][], dateStr: string): BankCard[] => {
  const day = bank[dayIndexForDate(dateStr)] ?? [];
  const warmUps = day.slice(0, 2);
  const rest = day.slice(2);
  return [...warmUps, ...seededShuffle(rest, mulberry32(hashSeed(dateStr)))];
};

/**
 * A practice set: 8 cards with a 3-5 real split (mirroring daily sets,
 * so counting never works in practice either). Reals and fakes are
 * sampled separately, then combined and shuffled. `rand` is injectable
 * so tests can drive it deterministically; the server passes Math.random.
 */
export const practiceSet = (
  bank: BankCard[][],
  rand: () => number
): BankCard[] => {
  const flat = bank.flat();
  const reals = flat.filter((card) => card.isReal);
  const fakes = flat.filter((card) => !card.isReal);
  const realCount = Math.min(3 + Math.floor(rand() * 3), reals.length);
  const fakeCount = Math.min(CARDS_PER_DAY - realCount, fakes.length);
  const picked = [
    ...seededShuffle(reals, rand).slice(0, realCount),
    ...seededShuffle(fakes, rand).slice(0, fakeCount),
  ];
  return seededShuffle(picked, rand);
};

export const toPublicCard = (card: BankCard): PublicCard => ({
  name: card.name,
  description: card.description,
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

/**
 * One-line badge progress for the summary. Landing exactly on a badge
 * threshold celebrates the earn; past the top badge it says so plainly.
 */
export const nextBadgeProgress = (streak: number): string => {
  if (streak === 3) return 'Badge earned: Rookie Sleuth';
  if (streak === 7) return 'Badge earned: Detective';
  if (streak === 14) return 'Badge earned: Master Sleuth';
  if (streak > 14) return 'Master Sleuth — top badge';
  if (streak < 3) {
    const n = 3 - streak;
    return `${n} more day${n === 1 ? '' : 's'} to Rookie Sleuth`;
  }
  if (streak < 7) {
    const n = 7 - streak;
    return `${n} more day${n === 1 ? '' : 's'} to Detective`;
  }
  const n = 14 - streak;
  return `${n} more day${n === 1 ? '' : 's'} to Master Sleuth`;
};

/**
 * Reveal text for a card. Uses the card's grounded fact when present;
 * placeholder facts (PENDING-GROUNDING…) and missing facts fall back to
 * the honest generic verdict line, so unfinished content never ships.
 */
export const factText = (card: BankCard): string => {
  const fact = card.fact?.trim();
  if (fact && !fact.startsWith('PENDING-GROUNDING')) return fact;
  return card.isReal
    ? 'Real — this community exists on Reddit.'
    : 'Fake — invented for this game.';
};

export type PlayModeInput = {
  practice: boolean;
  isArchive: boolean;
  loggedIn: boolean;
};

/**
 * Mode precedence: practice > archive > guest > scored. A guest on an
 * archive post plays archive mode; only a logged-in play on today's
 * post is scored.
 */
export const playModeFor = (input: PlayModeInput): PlayMode => {
  if (input.practice) return 'practice';
  if (input.isArchive) return 'archive';
  if (!input.loggedIn) return 'guest';
  return 'scored';
};

/** Spoiler-free share grid: no sub names, only ✅/❌ in play order. */
export const shareGrid = (correct: boolean[]): string =>
  correct.map((c) => (c ? '✅' : '❌')).join('');

/**
 * Spoiler-free share text per mode. Only scored rounds carry a streak;
 * archive rounds name the archive date in the header.
 */
export const shareTextForMode = (
  correct: boolean[],
  mode: PlayMode,
  streak: number,
  dateStr: string
): string => {
  const score = correct.filter(Boolean).length;
  const grid = shareGrid(correct);
  if (mode === 'archive') {
    return `Real or Fake Sub — Archive ${dateStr}\n${grid} ${score}/${CARDS_PER_DAY} · archive set`;
  }
  if (mode === 'practice') {
    return `Real or Fake Sub — ${dateStr}\n${grid} ${score}/${CARDS_PER_DAY} · practice round`;
  }
  if (mode === 'guest') {
    return `Real or Fake Sub — ${dateStr}\n${grid} ${score}/${CARDS_PER_DAY} · guest round`;
  }
  return `Real or Fake Sub — ${dateStr}\n${grid} ${score}/${CARDS_PER_DAY} · streak ${streak}`;
};

/** Scored share text (kept for compatibility; see shareTextForMode). */
export const shareText = (
  correct: boolean[],
  streak: number,
  dateStr: string
): string => shareTextForMode(correct, 'scored', streak, dateStr);

/**
 * Crowd % fooled for one card, from stored totals. Null until at least
 * 5 scored plays: below that the percentage is noise, not signal.
 */
export const fooledPct = (total: number, fooled: number): number | null =>
  total < 5 ? null : Math.round((fooled / total) * 100);

export const isValidGuess = (guesses: unknown): guesses is boolean[] =>
  Array.isArray(guesses) &&
  guesses.length === CARDS_PER_DAY &&
  guesses.every((g) => typeof g === 'boolean');
