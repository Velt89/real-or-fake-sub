import './index.css';

import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  CARDS_PER_DAY,
  nextBadgeProgress,
  playModeFor,
  shareTextForMode,
} from '../shared/game';
import type { GuessResponse, PlayMode, PracticeResponse } from '../shared/api';
import type { PublicCard } from '../shared/game';
import { useGame } from './hooks/useGame';

type Phase =
  | { name: 'playing'; practice: boolean; practiceId?: string }
  | { name: 'review'; practice: boolean; practiceId?: string }
  | { name: 'revealing'; result: GuessResponse; step: number }
  | { name: 'summary'; result: GuessResponse };

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#d93900]/50';

export const App = () => {
  const {
    init,
    loading,
    error,
    reload,
    submitGuesses,
    loadPractice,
    copyShare,
  } = useGame();
  // Null phase = initial view, derived from init below (already-played
  // users see their result, everyone else starts today's set). No effect
  // needed: the first view is a function of the loaded data.
  const [phase, setPhase] = useState<Phase | null>(null);
  const [index, setIndex] = useState(0);
  const [guesses, setGuesses] = useState<boolean[]>([]);
  const [practiceCards, setPracticeCards] = useState<PublicCard[] | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  if (loading || !init) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-white px-6 dark:bg-gray-900">
        <p className="text-2xl font-bold text-gray-900 dark:text-white">
          🔍 Real or Fake Sub
        </p>
        {error ? (
          <>
            <p className="text-center text-gray-600 dark:text-gray-300">
              {error}
            </p>
            <button
              className={`cursor-pointer rounded-full bg-[#d93900] px-5 py-2 font-bold text-white ${FOCUS_RING}`}
              onClick={() => void reload()}
            >
              Retry
            </button>
          </>
        ) : (
          <p className="text-gray-600 dark:text-gray-300">
            Loading today’s set…
          </p>
        )}
      </div>
    );
  }

  // Derived initial view: null phase means "first view from init".
  const activePhase: Phase =
    phase ??
    (init.alreadyPlayed && init.previous
      ? { name: 'summary', result: init.previous }
      : { name: 'playing', practice: false });

  const isPractice =
    (activePhase.name === 'playing' || activePhase.name === 'review') &&
    activePhase.practice;
  const currentPracticeId =
    activePhase.name === 'playing' || activePhase.name === 'review'
      ? activePhase.practiceId
      : undefined;
  const cards: PublicCard[] =
    isPractice && practiceCards ? practiceCards : init.cards;
  const card = cards[index];
  const total = cards.length;

  // The mode this round will count as (server decides authoritatively;
  // this mirrors it for banners and copy before the result returns).
  const expectedMode: PlayMode = playModeFor({
    practice: isPractice,
    isArchive: init.isArchive,
    loggedIn: init.loggedIn,
  });

  const bannerForMode = (mode: PlayMode): string | null => {
    if (mode === 'archive') {
      return `Archive set — ${init.date}. Play today’s post to build your streak.`;
    }
    if (mode === 'guest') return 'Guest round — log in to save your streak';
    if (mode === 'practice') {
      return 'Practice round — unscored, streak untouched.';
    }
    return null;
  };
  const modeBanner = bannerForMode(expectedMode);

  const resetRound = () => {
    setGuesses([]);
    setIndex(0);
    setSubmitError(null);
  };

  const startPractice = async () => {
    const data: PracticeResponse | null = await loadPractice();
    if (!data) return;
    setPracticeCards(data.cards);
    resetRound();
    setPhase({ name: 'playing', practice: true, practiceId: data.practiceId });
  };

  const startDaily = () => {
    setPracticeCards(null);
    resetRound();
    if (init.alreadyPlayed && init.previous) {
      setPhase({ name: 'summary', result: init.previous });
    } else {
      setPhase({ name: 'playing', practice: false });
    }
  };

  const answer = (value: boolean) => {
    if (!card || submitting) return;
    // Hard guard: a round is exactly 8 calls, never more.
    if (guesses.length >= CARDS_PER_DAY) return;
    const next = [...guesses, value];
    setGuesses(next);
    setSubmitError(null);
    if (next.length < total) {
      setIndex(index + 1);
      return;
    }
    // All 8 calls made: review before anything is submitted or revealed.
    setPhase({
      name: 'review',
      practice: isPractice,
      ...(currentPracticeId !== undefined
        ? { practiceId: currentPracticeId }
        : {}),
    });
  };

  const flipCall = (i: number) => {
    setGuesses(guesses.map((g, j) => (j === i ? !g : g)));
    setSubmitError(null);
  };

  const submitReview = async () => {
    if (submitting || guesses.length !== CARDS_PER_DAY) return;
    setSubmitting(true);
    const outcome = await submitGuesses(
      guesses,
      isPractice,
      currentPracticeId
    );
    setSubmitting(false);
    if (outcome.result) {
      setSubmitError(null);
      setPhase({ name: 'revealing', result: outcome.result, step: 0 });
    } else if (outcome.error?.includes('already played')) {
      // The first submit landed server-side but its response was lost,
      // so retrying can never succeed. Reload init and drop back to the
      // derived first view, which lands the user on their summary.
      await reload();
      setSubmitError(null);
      setPhase(null);
    } else {
      // Stay on the review screen with the calls intact; Retry resubmits
      // the same 8. (An expired practice set swaps Retry for a fresh
      // practice round in the error box below — retrying it is futile.)
      setSubmitError(
        outcome.error ??
          'Could not submit — check your connection and try again.'
      );
    }
  };

  const banner = modeBanner ? (
    <div className="w-full max-w-sm rounded-2xl bg-amber-100 px-4 py-3 text-center dark:bg-amber-900">
      <p className="font-bold text-gray-900 dark:text-white">{modeBanner}</p>
      {expectedMode === 'archive' && !init.loggedIn && (
        <p className="mt-1 text-sm text-gray-700 dark:text-gray-200">
          Guest play — log in to save your streak on today’s set.
        </p>
      )}
    </div>
  ) : null;

  if (activePhase.name === 'revealing') {
    const { result, step } = activePhase;
    const reveal = result.reveals[step];
    const last = step >= result.reveals.length - 1;
    if (!reveal) return null;
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-white px-6 py-8 dark:bg-gray-900">
        <p className="text-sm font-bold tracking-wide text-gray-500 dark:text-gray-400">
          REVEAL {step + 1} OF {result.reveals.length}
        </p>
        <p className="text-center text-2xl font-bold break-words text-gray-900 dark:text-white">
          {reveal.name}
        </p>
        <p className="text-center text-gray-600 dark:text-gray-300">
          {reveal.description}
        </p>
        <div
          className={`w-full max-w-sm rounded-2xl p-4 text-center ${
            reveal.correct
              ? 'bg-green-100 dark:bg-green-900'
              : 'bg-red-100 dark:bg-red-900'
          }`}
        >
          <p className="text-xl font-bold text-gray-900 dark:text-white">
            {reveal.correct ? '✓ You got it' : '✕ Fooled you'}
          </p>
          <p className="mt-1 text-gray-700 dark:text-gray-200">
            {reveal.isReal ? 'REAL' : 'FAKE'} — {reveal.fact}
          </p>
          <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">
            {result.mode === 'practice'
              ? 'Practice round — crowd scores count scored plays only.'
              : reveal.fooledPct === null
                ? 'Early days — not enough players yet for a crowd score.'
                : `${reveal.fooledPct}% of players were fooled by this one.`}
          </p>
        </div>
        <button
          className={`cursor-pointer rounded-full bg-[#d93900] px-6 py-3 font-bold text-white ${FOCUS_RING}`}
          aria-label={last ? 'See my score' : 'Next reveal'}
          onClick={() =>
            last
              ? setPhase({ name: 'summary', result })
              : setPhase({ name: 'revealing', result, step: step + 1 })
          }
        >
          {last ? 'See my score' : 'Next reveal'}
        </button>
      </div>
    );
  }

  if (activePhase.name === 'summary') {
    const { result } = activePhase;
    const share = shareTextForMode(
      result.correct,
      result.mode,
      result.streak,
      result.date
    );
    return (
      <div className="flex min-h-screen flex-col items-center gap-4 bg-white px-6 py-8 dark:bg-gray-900">
        <p className="text-center text-2xl font-bold text-gray-900 dark:text-white">
          {result.perfect
            ? '🏆 Sleuth Supreme — 8/8!'
            : `${result.score}/${result.reveals.length} — nice sleuthing`}
        </p>
        <p
          className="text-center font-mono text-2xl text-gray-900 dark:text-white"
          aria-label="Share grid"
        >
          {result.correct.map((ok) => (ok ? '✅' : '❌')).join('')}
        </p>
        {result.mode === 'scored' && (
          <>
            <p className="text-center text-gray-600 dark:text-gray-300">
              Streak: {result.streak} day{result.streak === 1 ? '' : 's'}
              {result.badge ? ` · Badge: ${result.badge}` : ''}
              {result.bestStreak > result.streak
                ? ` · Best: ${result.bestStreak}`
                : ''}
            </p>
            <p className="text-center font-bold text-gray-700 dark:text-gray-200">
              {nextBadgeProgress(result.streak)}
            </p>
          </>
        )}
        {result.mode === 'practice' && (
          <p className="text-center text-gray-600 dark:text-gray-300">
            Practice round — unscored, streak untouched.
          </p>
        )}
        {result.mode === 'guest' && (
          <p className="text-center text-gray-600 dark:text-gray-300">
            Guest round — log in to save your streak.
          </p>
        )}
        {result.mode === 'archive' && (
          <>
            <p className="text-center text-gray-600 dark:text-gray-300">
              Archive set — {result.date}. Play today’s post to build your
              streak.
            </p>
            {!init.loggedIn && (
              <p className="text-center text-gray-600 dark:text-gray-300">
                Guest play — log in to save your streak.
              </p>
            )}
          </>
        )}
        <button
          className={`cursor-pointer rounded-full bg-[#d93900] px-6 py-3 font-bold text-white ${FOCUS_RING}`}
          onClick={() => void copyShare(share)}
        >
          Copy result to share
        </button>
        <p className="text-center text-sm text-gray-500 dark:text-gray-400">
          Which one fooled you? Tell us in the comments.
        </p>
        <div className="flex w-full max-w-sm flex-col gap-2 text-left">
          <p className="text-center font-bold text-gray-900 dark:text-white">
            Your 8 reveals
          </p>
          {result.reveals.map((r) => (
            <div
              key={r.name}
              className="rounded-xl bg-gray-100 px-4 py-3 dark:bg-gray-800"
            >
              <p className="font-bold text-gray-900 dark:text-white">
                <span
                  className={
                    r.correct
                      ? 'text-green-700 dark:text-green-400'
                      : 'text-red-700 dark:text-red-400'
                  }
                >
                  {r.correct ? '✓' : '✕'}
                </span>{' '}
                {r.name} — {r.isReal ? 'REAL' : 'FAKE'}
              </p>
              <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">
                {r.fact}
              </p>
            </div>
          ))}
        </div>
        <div className="flex gap-3">
          <button
            className={`cursor-pointer rounded-full bg-gray-200 px-5 py-2 font-bold text-gray-900 dark:bg-gray-700 dark:text-white ${FOCUS_RING}`}
            onClick={() => void startPractice()}
          >
            Practice again
          </button>
          <button
            className={`cursor-pointer rounded-full bg-gray-200 px-5 py-2 font-bold text-gray-900 dark:bg-gray-700 dark:text-white ${FOCUS_RING}`}
            onClick={() => {
              if (result.mode === 'practice') {
                startDaily();
                return;
              }
              resetRound();
              setPracticeCards(null);
              setPhase(null);
              void reload();
            }}
          >
            {result.mode === 'practice'
              ? 'Back to today’s set'
              : result.mode === 'archive'
                ? 'Play archive set again'
                : result.mode === 'guest'
                  ? 'Play again'
                  : 'Back to today'}
          </button>
        </div>
        {result.mode !== 'practice' && (
          <p className="text-center text-sm text-gray-500 dark:text-gray-400">
            New set daily at 13:00 UTC.
          </p>
        )}
      </div>
    );
  }

  if (activePhase.name === 'review') {
    return (
      <div className="flex min-h-screen flex-col items-center gap-4 bg-white px-6 py-8 dark:bg-gray-900">
        <p className="text-2xl font-bold text-gray-900 dark:text-white">
          Your 8 calls
        </p>
        {banner}
        <p className="max-w-sm text-center text-sm text-gray-500 dark:text-gray-400">
          Tap a call to flip it. Nothing is revealed until you lock in.
        </p>
        <div className="flex w-full max-w-sm flex-col gap-2">
          {cards.map((c, i) => {
            const chosen = guesses[i] ?? false;
            return (
              <button
                key={c.name}
                aria-pressed={chosen}
                aria-label={`Flip call for ${c.name}, currently ${chosen ? 'REAL' : 'FAKE'}`}
                onClick={() => flipCall(i)}
                className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl bg-gray-100 px-4 py-3 text-left dark:bg-gray-800 ${FOCUS_RING}`}
              >
                <span className="font-bold break-words text-gray-900 dark:text-white">
                  {c.name}
                </span>
                <span
                  className={`shrink-0 font-bold ${
                    chosen
                      ? 'text-green-700 dark:text-green-400'
                      : 'text-red-700 dark:text-red-400'
                  }`}
                >
                  {chosen ? '✓ REAL' : '✕ FAKE'}
                </span>
              </button>
            );
          })}
        </div>
        {submitError && (
          <div
            role="alert"
            className="w-full max-w-sm rounded-2xl bg-red-100 px-4 py-3 text-center dark:bg-red-900"
          >
            <p className="font-bold text-gray-900 dark:text-white">
              {submitError}
            </p>
            {submitError.includes('Practice set expired') ? (
              <>
                <p className="mt-1 text-sm text-gray-700 dark:text-gray-200">
                  This practice set has expired, so these calls can no
                  longer be scored. Start a fresh round instead.
                </p>
                <button
                  className={`mt-2 cursor-pointer rounded-full bg-[#d93900] px-5 py-2 font-bold text-white disabled:opacity-50 ${FOCUS_RING}`}
                  disabled={submitting}
                  onClick={() => void startPractice()}
                >
                  Start a new practice round
                </button>
              </>
            ) : (
              <>
                <p className="mt-1 text-sm text-gray-700 dark:text-gray-200">
                  Your 8 calls are saved here — try again when you are
                  ready.
                </p>
                <button
                  className={`mt-2 cursor-pointer rounded-full bg-[#d93900] px-5 py-2 font-bold text-white disabled:opacity-50 ${FOCUS_RING}`}
                  disabled={submitting}
                  onClick={() => void submitReview()}
                >
                  Retry
                </button>
              </>
            )}
          </div>
        )}
        <button
          className={`cursor-pointer rounded-full bg-[#d93900] px-6 py-3 font-bold text-white disabled:opacity-50 ${FOCUS_RING}`}
          disabled={submitting || guesses.length !== CARDS_PER_DAY}
          onClick={() => void submitReview()}
        >
          {submitting ? 'Locking in…' : 'Lock in my 8 calls'}
        </button>
      </div>
    );
  }

  // Playing phase.
  if (!card) return null;
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-white px-6 py-8 dark:bg-gray-900">
      <div className="flex w-full max-w-sm items-center justify-between text-sm font-bold text-gray-500 dark:text-gray-400">
        <span>
          CARD {index + 1} OF {total}
        </span>
        {expectedMode === 'scored' && <span>🔥 {init.streak}</span>}
      </div>
      <div
        className="flex items-center gap-1.5"
        role="img"
        aria-label={`Card ${index + 1} of ${total}`}
      >
        {cards.map((c, i) => (
          <span
            key={c.name}
            aria-hidden="true"
            className={`h-2.5 w-2.5 rounded-full ${
              i < guesses.length
                ? 'bg-[#d93900]'
                : i === index
                  ? 'scale-125 border-2 border-[#d93900] bg-transparent'
                  : 'bg-gray-300 dark:bg-gray-600'
            }`}
          />
        ))}
      </div>
      {banner}
      <p className="text-center text-2xl font-bold break-words text-gray-900 dark:text-white">
        {card.name}
      </p>
      <p className="text-center text-lg text-gray-600 dark:text-gray-300">
        {card.description}
      </p>
      <p className="text-center text-sm text-gray-500 dark:text-gray-400">
        Real community — or invented? You can change your calls before you
        lock in.
      </p>
      <div className="flex w-full max-w-sm flex-col gap-3">
        <button
          className={`flex cursor-pointer items-center justify-center gap-2 rounded-2xl bg-green-600 px-6 py-4 text-xl font-bold text-white ${FOCUS_RING}`}
          aria-label={`Answer REAL for ${card.name}`}
          onClick={() => answer(true)}
        >
          ✓ REAL
        </button>
        <button
          className={`flex cursor-pointer items-center justify-center gap-2 rounded-2xl bg-red-600 px-6 py-4 text-xl font-bold text-white ${FOCUS_RING}`}
          aria-label={`Answer FAKE for ${card.name}`}
          onClick={() => answer(false)}
        >
          ✕ FAKE
        </button>
      </div>
      {!isPractice && (
        <button
          className={`cursor-pointer text-sm font-bold text-[#d93900] underline ${FOCUS_RING}`}
          onClick={() => void startPractice()}
        >
          Switch to Practice (unscored)
        </button>
      )}
      {isPractice && (
        <button
          className={`cursor-pointer text-sm font-bold text-[#d93900] underline ${FOCUS_RING}`}
          onClick={() => startDaily()}
        >
          Back to today’s set
        </button>
      )}
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
