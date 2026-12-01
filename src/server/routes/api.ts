import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import { context, redis, reddit } from '@devvit/web/server';
import { BANK } from '../../shared/bank';
import {
  badgeForStreak,
  CARDS_PER_DAY,
  dailyCards,
  fooledPct,
  isValidGuess,
  nextStreak,
  scoreGuesses,
  toPublicCard,
  utcDateString,
} from '../../shared/game';
import type { BankCard, RevealCard } from '../../shared/game';
import type {
  ErrorResponse,
  GuessRequest,
  GuessResponse,
  InitResponse,
  PracticeResponse,
} from '../../shared/api';

/**
 * The date a post is pinned to. Daily posts carry { date } in postData;
 * without it, today (UTC, server clock) is the day. Pinning means an old
 * post still shows its own day's set instead of silently changing.
 */
const resolveDate = (): string => {
  const pinned = context.postData as { date?: unknown } | undefined;
  if (
    pinned &&
    typeof pinned.date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(pinned.date)
  ) {
    return pinned.date;
  }
  return utcDateString(new Date());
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
    // Honest verdict line, not invented trivia. Per-card fun facts are a
    // known polish gap (see README) — never fabricate a "fact".
    fact: card.isReal
      ? 'Real — this community exists on Reddit.'
      : 'Fake — invented for this game.',
  }));
  return { reveals, correct };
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
  const date = resolveDate();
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
      if (playedRaw) {
        alreadyPlayed = true;
        try {
          previous = JSON.parse(playedRaw) as GuessResponse;
        } catch {
          previous = null;
        }
      }
    }
    return c.json<InitResponse>({
      type: 'init',
      postId,
      date,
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
  // Random 8 from the whole bank, shuffled. Answers never leave the server:
  // the set is stored under a token and scored on submit.
  const flat = BANK.flat();
  const shuffled = [...flat].sort(() => Math.random() - 0.5);
  const cards = shuffled.slice(0, CARDS_PER_DAY);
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
  let body: GuessRequest;
  try {
    body = (await c.req.json()) as GuessRequest;
  } catch {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Invalid JSON body' },
      400
    );
  }
  if (!isValidGuess(body.guesses)) {
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: `guesses must be an array of ${CARDS_PER_DAY} booleans`,
      },
      400
    );
  }

  // Practice: unscored, unlimited, no Redis writes except the stored set.
  if (body.practice) {
    if (!body.practiceId) {
      return c.json<ErrorResponse>(
        { status: 'error', message: 'practiceId is required for practice' },
        400
      );
    }
    const stored = await redis.get(`practice:${body.practiceId}`);
    if (!stored) {
      return c.json<ErrorResponse>(
        {
          status: 'error',
          message: 'Practice set expired — start a new practice round',
        },
        400
      );
    }
    const cards = JSON.parse(stored) as BankCard[];
    const score = scoreGuesses(cards, body.guesses);
    const { reveals, correct } = buildReveals(
      cards,
      body.guesses,
      cards.map(() => null)
    );
    return c.json<GuessResponse>({
      type: 'guess',
      date: resolveDate(),
      score,
      correct,
      reveals,
      streak: 0,
      bestStreak: 0,
      badge: null,
      perfect: score === CARDS_PER_DAY,
      practice: true,
    });
  }

  // Scored daily play: login required to save a score and streak.
  if (!userId) {
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message:
          'Log in to Reddit to save your score and streak. Practice mode needs no login.',
      },
      401
    );
  }
  const date = resolveDate();
  const cards = dailyCards(BANK, date);
  const existing = await redis.get(`play:${userId}:${date}`);
  if (existing) {
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: 'You already played today — come back tomorrow.',
      },
      409
    );
  }

  const score = scoreGuesses(cards, body.guesses);
  const correct = cards.map((card, i) => body.guesses[i] === card.isReal);

  // Crowd stats: scored plays only. Practice never pollutes them.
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
