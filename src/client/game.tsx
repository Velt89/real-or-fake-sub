import './index.css';

import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { shareText } from '../shared/game';
import type { GuessResponse, PracticeResponse } from '../shared/api';
import type { PublicCard } from '../shared/game';
import { useGame } from './hooks/useGame';

type Phase =
  | { name: 'playing'; practice: boolean; practiceId?: string }
  | { name: 'revealing'; result: GuessResponse; step: number }
  | { name: 'summary'; result: GuessResponse };

const DIFFICULTY_LABEL: Record<PublicCard['difficulty'], string> = {
  'warm-up': 'Warm-up',
  core: 'Core',
  boss: 'Boss',
};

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
  const [practiceId, setPracticeId] = useState<string | undefined>(undefined);
  const [submitting, setSubmitting] = useState(false);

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
              className="cursor-pointer rounded-full bg-[#d93900] px-5 py-2 font-bold text-white"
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

  const isPractice = activePhase.name === 'playing' && activePhase.practice;
  const cards: PublicCard[] =
    isPractice && practiceCards ? practiceCards : init.cards;
  const card = cards[index];
  const total = cards.length;

  const startPractice = async () => {
    const data: PracticeResponse | null = await loadPractice();
    if (!data) return;
    setPracticeCards(data.cards);
    setPracticeId(data.practiceId);
    setGuesses([]);
    setIndex(0);
    setPhase({ name: 'playing', practice: true, practiceId: data.practiceId });
  };

  const startDaily = () => {
    setPracticeCards(null);
    setPracticeId(undefined);
    setGuesses([]);
    setIndex(0);
    if (init.alreadyPlayed && init.previous) {
      setPhase({ name: 'summary', result: init.previous });
    } else {
      setPhase({ name: 'playing', practice: false });
    }
  };

  const answer = async (value: boolean) => {
    if (!card || submitting) return;
    const next = [...guesses, value];
    setGuesses(next);
    if (next.length < total) {
      setIndex(index + 1);
      return;
    }
    setSubmitting(true);
    const result = await submitGuesses(next, isPractice, practiceId);
    setSubmitting(false);
    if (result) setPhase({ name: 'revealing', result, step: 0 });
  };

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
            {reveal.fooledPct === null
              ? 'No crowd data yet — you are one of the first.'
              : `${reveal.fooledPct}% of players were fooled by this one.`}
          </p>
        </div>
        <button
          className="cursor-pointer rounded-full bg-[#d93900] px-6 py-3 font-bold text-white"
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
    const share = shareText(
      result.correct,
      result.practice ? 0 : result.streak,
      result.date
    );
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-white px-6 py-8 dark:bg-gray-900">
        <p className="text-2xl font-bold text-gray-900 dark:text-white">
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
        {!result.practice && (
          <p className="text-center text-gray-600 dark:text-gray-300">
            Streak: {result.streak} day{result.streak === 1 ? '' : 's'}
            {result.badge ? ` · Badge: ${result.badge}` : ''}
            {result.bestStreak > result.streak
              ? ` · Best: ${result.bestStreak}`
              : ''}
          </p>
        )}
        {result.practice && (
          <p className="text-center text-gray-600 dark:text-gray-300">
            Practice round — unscored, streak untouched.
          </p>
        )}
        <button
          className="cursor-pointer rounded-full bg-[#d93900] px-6 py-3 font-bold text-white"
          onClick={() => void copyShare(share)}
        >
          Copy result to share
        </button>
        <p className="text-center text-sm text-gray-500 dark:text-gray-400">
          Which one fooled you? Tell us in the comments.
        </p>
        <div className="flex gap-3">
          <button
            className="cursor-pointer rounded-full bg-gray-200 px-5 py-2 font-bold text-gray-900 dark:bg-gray-700 dark:text-white"
            onClick={() => void startPractice()}
          >
            Practice again
          </button>
          {!result.practice && (
            <button
              className="cursor-pointer rounded-full bg-gray-200 px-5 py-2 font-bold text-gray-900 dark:bg-gray-700 dark:text-white"
              onClick={() => {
                setPhase(null);
                void reload();
              }}
            >
              Back to today
            </button>
          )}
        </div>
        {!result.practice && (
          <p className="text-center text-sm text-gray-500 dark:text-gray-400">
            New set tomorrow. Come back for your streak.
          </p>
        )}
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
        <span>{DIFFICULTY_LABEL[card.difficulty].toUpperCase()}</span>
        {!isPractice && init.loggedIn && <span>🔥 {init.streak}</span>}
      </div>
      <p className="text-center text-2xl font-bold break-words text-gray-900 dark:text-white">
        {card.name}
      </p>
      <p className="text-center text-lg text-gray-600 dark:text-gray-300">
        {card.description}
      </p>
      <p className="text-center text-sm text-gray-500 dark:text-gray-400">
        Real community — or invented? No undo, no hints.
      </p>
      <div className="flex w-full max-w-sm flex-col gap-3">
        <button
          className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl bg-green-600 px-6 py-4 text-xl font-bold text-white disabled:opacity-50"
          onClick={() => void answer(true)}
          disabled={submitting}
        >
          ✓ REAL
        </button>
        <button
          className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl bg-red-600 px-6 py-4 text-xl font-bold text-white disabled:opacity-50"
          onClick={() => void answer(false)}
          disabled={submitting}
        >
          ✕ FAKE
        </button>
      </div>
      {submitting && (
        <p className="text-gray-500 dark:text-gray-400">
          Checking your answers…
        </p>
      )}
      {!init.loggedIn && !isPractice && (
        <p className="max-w-sm text-center text-sm text-gray-500 dark:text-gray-400">
          You are logged out: your score will not be saved. Play in Practice, or
          log in to Reddit to keep your streak.
        </p>
      )}
      {!isPractice && (
        <button
          className="cursor-pointer text-sm font-bold text-[#d93900] underline"
          onClick={() => void startPractice()}
        >
          Switch to Practice (unscored)
        </button>
      )}
      {isPractice && (
        <button
          className="cursor-pointer text-sm font-bold text-[#d93900] underline"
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
