import './index.css';

import { context, requestExpandedMode } from '@devvit/web/client';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

export const Splash = () => {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-white px-6 py-8 dark:bg-gray-900">
      <p className="text-4xl" aria-hidden="true">
        🔍
      </p>
      <h1 className="text-center text-2xl font-bold text-gray-900 dark:text-white">
        Real or Fake Sub
      </h1>
      <p className="max-w-sm text-center text-base text-gray-600 dark:text-gray-300">
        8 subreddits. Real or invented? Make your 8 calls — then the reveal.
      </p>
      <p className="text-center text-sm font-bold text-[#d93900]">
        New set every day · Streaks · No spoilers
      </p>
      <button
        className="mt-2 cursor-pointer rounded-full bg-[#d93900] px-6 py-3 font-bold text-white transition-colors hover:bg-[#c23300] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#d93900]/50"
        onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}
      >
        Tap to play
      </button>
      {context.username ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Playing as u/{context.username}
        </p>
      ) : (
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Log in to save your streak — guests and Practice play free.
        </p>
      )}
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);
