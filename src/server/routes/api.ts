import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import { context, redis, reddit } from '@devvit/web/server';
import { BANK } from '../../shared/bank';
import {
  badgeForStreak,
  CARDS_PER_DAY,
  dailyCards,
  factText,
  fooledPct,
  isValidGuess,
  nextStreak,
  playModeFor,
  practiceSet,
  scoreGuesses,
  toPublicCard,
  utcDateString,
} from '../../shared/game';
import type { BankCard, RevealCard, VerificationStatus } from '../../shared/game';
import {
  isBadge,
  isDifficulty,
  isPlayMode,
  isRecord,
  isRevealCard,
} from '../../shared/api';
import type {
  ErrorResponse,
  GuessRequest,
  GuessResponse,
  InitResponse,
  PlayMode,
  PracticeResponse,
} from '../../shared/api';

/**
 * The date a post is pinned to. Daily posts carry { date } in postData;
 * without it, today (UTC, server clock) is the day. Pinning means an old
 * post still shows its own day's set instead of silently changing.
 */
const resolveDate = (today: string): string => {
  const pinned: unknown = context.postData;
  if (
    isRecord(pinned) &&
    typeof pinned.date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(pinned.date)
  ) {
    return pinned.date;
  }
  return today;
};

const crowdKey = (date: string): string => `crowd:${date}`;

const readCrowd = async (
  date: string,
  cards: BankCard[]
): Promise<(number | null)[]> => {
  const hash = await redis.hGetAll(crowdKey(date));
  return cards.map((card) => {
    const total = parseInt(hash[`${card.name}:total`] ?? '0', 10);
    const fooled = parseInt(hash[`${card.name}:fooled`] ?? '0', 10);
    return fooledPct(total, fooled);
  });
};

const buildReveals = (
  cards: BankCard[],
  guesses: boolean[],
  crowd: (number | null)[]
): { reveals: RevealCard[]; correct: boolean[] } => {
  const correct = cards.map((card, i) => guesses[i] === card.isReal);
  const reveals = cards.map((card, i) => ({
    ...toPublicCard(card),
    isReal: card.isReal,
    correct: correct[i] ?? false,
    fooledPct: crowd[i] ?? null,
    // factText returns the card's grounded fact when present and never
    // surfaces placeholder facts; otherwise the honest verdict line.
    fact: factText(card),
  }));
  return { reveals, correct };
};

/**
 * Score a daily set without touching Redis: guest and archive rounds
 * read crowd stats but write no play/streak/best/last/crowd records.
 */
const unscoredResult = async (
  date: string,
  cards: BankCard[],
  guesses: boolean[],
  mode: 'guest' | 'archive'
): Promise<GuessResponse> => {
  const score = scoreGuesses(cards, guesses);
  const crowd = await readCrowd(date, cards);
  const { reveals, correct } = buildReveals(cards, guesses, crowd);
  return {
    type: 'guess',
    date,
    score,
    correct,
    reveals,
    streak: 0,
    bestStreak: 0,
    badge: null,
    perfect: score === CARDS_PER_DAY,
    mode,
    practice: false,
  };
};

const parseGuessRequest = (value: unknown): GuessRequest | null => {
  if (!isRecord(value)) return null;
  if (!isValidGuess(value.guesses)) return null;
  if (typeof value.practice !== 'boolean') return null;
  const practiceId = value.practiceId;
  if (practiceId !== undefined && typeof practiceId !== 'string') return null;
  return {
    guesses: value.guesses,
    practice: value.practice,
    ...(practiceId !== undefined ? { practiceId } : {}),
  };
};

const isVerificationStatus = (
  value: unknown
): value is VerificationStatus =>
  value === 'LIVE-VERIFIED-2026-12-06' ||
  value === 'VERIFIED-SEARCH' ||
  value === 'SEARCH-NO-HIT' ||
  value === 'UNVERIFIED';

const isBankCard = (value: unknown): value is BankCard =>
  isRecord(value) &&
  typeof value.name === 'string' &&
  typeof value.isReal === 'boolean' &&
  isDifficulty(value.difficulty) &&
  typeof value.description === 'string' &&
  isVerificationStatus(value.verification) &&
  (value.fact === undefined || typeof value.fact === 'string');

/** Parse a stored practice set; null when missing or malformed. */
const parseStoredCards = (raw: string): BankCard[] | null => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed) || parsed.length !== CARDS_PER_DAY) return null;
  const cards: BankCard[] = [];
  for (const item of parsed) {
    if (!isBankCard(item)) return null;
    cards.push(item);
  }
  return cards;
};

/**
 * Parse a stored scored result. Records written before PlayMode existed
 * have no `mode`; they were all scored plays, so default accordingly.
 */
const parseStoredGuess = (raw: string): GuessResponse | null => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(parsed) || parsed.type !== 'guess') return null;
  const date = parsed.date;
  const score = parsed.score;
  const streak = parsed.streak;
  const bestStreak = parsed.bestStreak;
  const badge = parsed.badge;
  const perfect = parsed.perfect;
  if (typeof date !== 'string' || typeof score !== 'number') return null;
  if (typeof streak !== 'number' || typeof bestStreak !== 'number') {
    return null;
  }
  if (!isBadge(badge) || typeof perfect !== 'boolean') return null;
  if (!Array.isArray(parsed.correct) || !Array.isArray(parsed.reveals)) {
    return null;
  }
  const correct: boolean[] = [];
  for (const entry of parsed.correct) {
    if (typeof entry !== 'boolean') return null;
    correct.push(entry);
  }
  const reveals: RevealCard[] = [];
  for (const entry of parsed.reveals) {
    if (!isRevealCard(entry)) return null;
    reveals.push(entry);
  }
  let mode: PlayMode = 'scored';
  if (isPlayMode(parsed.mode)) {
    mode = parsed.mode;
  } else if (parsed.practice === true) {
    mode = 'practice';
  }
  return {
    type: 'guess',
    date,
    score,
    correct,
    reveals,
    streak,
    bestStreak,
    badge,
    perfect,
    mode,
    practice: mode === 'practice',
  };
};

export const api = new Hono();

api.get('/init', async (c) => {
  const { postId, userId } = context;
  if (!postId) {
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: 'postId is required but missing from context',
      },
      400
    );
  }
  const today = utcDateString(new Date());
  const date = resolveDate(today);
  const isArchive = date !== today;
  const cards = dailyCards(BANK, date);
  try {
    const username = await reddit.getCurrentUsername().catch(() => undefined);
    const crowd = await readCrowd(date, cards);
    let alreadyPlayed = false;
    let previous: GuessResponse | null = null;
    let streak = 0;
    let bestStreak = 0;
    if (userId) {
      const [playedRaw, streakRaw, bestRaw] = await Promise.all([
        redis.get(`play:${userId}:${date}`),
        redis.get(`streak:${userId}`),
        redis.get(`best:${userId}`),
      ]);
      streak = streakRaw ? parseInt(streakRaw, 10) : 0;
      bestStreak = bestRaw ? parseInt(bestRaw, 10) : 0;
      // Archive posts are always replayable: a play record from when
      // this date was today must not lock the archive round.
      if (playedRaw && !isArchive) {
        alreadyPlayed = true;
        previous = parseStoredGuess(playedRaw);
      }
    }
    return c.json<InitResponse>({
      type: 'init',
      postId,
      date,
      today,
      isArchive,
      username: username ?? null,
      loggedIn: Boolean(userId),
      cards: cards.map(toPublicCard),
      alreadyPlayed,
      streak,
      bestStreak,
      badge: badgeForStreak(streak),
      crowdFooledPct: crowd,
      previous,
    });
  } catch (error) {
    console.error(`API Init Error for post ${postId}:`, error);
    const message =
      error instanceof Error
        ? error.message
        : 'Unknown error during initialization';
    return c.json<ErrorResponse>({ status: 'error', message }, 400);
  }
});

api.get('/practice', async (c) => {
  if (!context.postId) {
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: 'postId is required but missing from context',
      },
      400
    );
  }
  // 8 cards with a 3-5 real split, drawn from the whole bank. Answers
  // never leave the server: the set is stored under a token and scored
  // on submit.
  const cards = practiceSet(BANK, Math.random);
  const practiceId = randomUUID();
  await redis.set(`practice:${practiceId}`, JSON.stringify(cards));
  await redis.expire(`practice:${practiceId}`, 3600);
  return c.json<PracticeResponse>({
    type: 'practice',
    practiceId,
    cards: cards.map(toPublicCard),
  });
});

api.post('/guess', async (c) => {
  const { postId, userId } = context;
  if (!postId) {
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: 'postId is required but missing from context',
      },
      400
    );
  }
  let rawBody: unknown;
  try {
    rawBody = await c.req.json();
  } catch {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Invalid JSON body' },
      400
    );
  }
  const body = parseGuessRequest(rawBody);
  if (!body) {
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: `guesses must be an array of ${CARDS_PER_DAY} booleans`,
      },
      400
    );
  }

  const today = utcDateString(new Date());
  const date = resolveDate(today);
  const isArchive = date !== today;
  // Precedence: practice > archive > guest > scored.
  const mode = playModeFor({
    practice: body.practice,
    isArchive,
    loggedIn: Boolean(userId),
  });

  // Practice: unscored, unlimited, no Redis writes except the stored set.
  if (mode === 'practice') {
    if (!body.practiceId) {
      return c.json<ErrorResponse>(
        { status: 'error', message: 'practiceId is required for practice' },
        400
      );
    }
    const stored = await redis.get(`practice:${body.practiceId}`);
    const cards = stored ? parseStoredCards(stored) : null;
    if (!cards) {
      return c.json<ErrorResponse>(
        {
          status: 'error',
          message: 'Practice set expired — start a new practice round',
        },
        400
      );
    }
    const score = scoreGuesses(cards, body.guesses);
    const { reveals, correct } = buildReveals(
      cards,
      body.guesses,
      cards.map(() => null)
    );
    return c.json<GuessResponse>({
      type: 'guess',
      date,
      score,
      correct,
      reveals,
      streak: 0,
      bestStreak: 0,
      badge: null,
      perfect: score === CARDS_PER_DAY,
      mode: 'practice',
      practice: true,
    });
  }

  const cards = dailyCards(BANK, date);

  // Guest (logged out, today's post) and archive (old post, anyone):
  // full scoring and reveals, crowd read-only, zero Redis writes.
  if (mode === 'guest' || mode === 'archive') {
    return c.json<GuessResponse>(
      await unscoredResult(date, cards, body.guesses, mode)
    );
  }

  // Scored daily play. playModeFor only returns 'scored' for a logged-in
  // user on today's post; this guard keeps that invariant explicit.
  if (!userId) {
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: 'Log in to Reddit to save your score and streak.',
      },
      401
    );
  }
  const existing = await redis.get(`play:${userId}:${date}`);
  if (existing) {
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message:
          'You already played today — new set daily at 13:00 UTC.',
      },
      409
    );
  }

  const score = scoreGuesses(cards, body.guesses);
  const correct = cards.map((card, i) => body.guesses[i] === card.isReal);

  // Crowd stats: scored plays only. Guest, archive and practice plays
  // never pollute them.
  for (let i = 0; i < cards.length; i++) {
    const card = cards[i];
    if (!card) continue;
    await redis.hIncrBy(crowdKey(date), `${card.name}:total`, 1);
    if (!correct[i]) {
      await redis.hIncrBy(crowdKey(date), `${card.name}:fooled`, 1);
    }
  }
  const crowd = await readCrowd(date, cards);
  const { reveals } = buildReveals(cards, body.guesses, crowd);

  const [lastRaw, streakRaw, bestRaw] = await Promise.all([
    redis.get(`last:${userId}`),
    redis.get(`streak:${userId}`),
    redis.get(`best:${userId}`),
  ]);
  const prevStreak = streakRaw ? parseInt(streakRaw, 10) : 0;
  const prevBest = bestRaw ? parseInt(bestRaw, 10) : 0;
  const streak = nextStreak(lastRaw ?? null, prevStreak, date);
  const bestStreak = Math.max(prevBest, streak);

  const response: GuessResponse = {
    type: 'guess',
    date,
    score,
    correct,
    reveals,
    streak,
    bestStreak,
    badge: badgeForStreak(streak),
    perfect: score === CARDS_PER_DAY,
    mode: 'scored',
    practice: false,
  };
  await Promise.all([
    redis.set(`play:${userId}:${date}`, JSON.stringify(response)),
    redis.set(`streak:${userId}`, String(streak)),
    redis.set(`best:${userId}`, String(bestStreak)),
    redis.set(`last:${userId}`, date),
  ]);
  return c.json<GuessResponse>(response);
});
