import { useCallback, useEffect, useState } from 'react';
import { showToast } from '@devvit/web/client';
import {
  isGuessResponse,
  isInitResponse,
  isPracticeResponse,
  isRecord,
} from '../../shared/api';
import type {
  GuessResponse,
  InitResponse,
  PracticeResponse,
} from '../../shared/api';

type GameState = {
  init: InitResponse | null;
  loading: boolean;
  error: string | null;
};

/**
 * Submit outcome for the UI: exactly one of result/error is set. The
 * error string is shown inline next to a Retry button (guesses are
 * preserved), so a failed submit never loses the player's calls.
 */
export type SubmitOutcome = {
  result: GuessResponse | null;
  error: string | null;
};

export const useGame = () => {
  const [state, setState] = useState<GameState>({
    init: null,
    loading: true,
    error: null,
  });

  // Fetch only — no setState here, so the mount effect can subscribe to
  // the result instead of setting state synchronously inside the effect.
  const fetchInit = useCallback(async (): Promise<GameState> => {
    try {
      const res = await fetch('/api/init');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: unknown = await res.json();
      if (!isInitResponse(data)) throw new Error('Unexpected response');
      return { init: data, loading: false, error: null };
    } catch (err) {
      console.error('Failed to init game', err);
      return {
        init: null,
        loading: false,
        error: 'Could not load today’s game. Try again.',
      };
    }
  }, []);

  const loadInit = useCallback(async () => {
    setState((prev) => ({ ...prev, loading: true, error: null }));
    const next = await fetchInit();
    setState((prev) =>
      next.init ? next : { ...prev, loading: false, error: next.error }
    );
  }, [fetchInit]);

  useEffect(() => {
    let cancelled = false;
    void fetchInit().then((next) => {
      if (!cancelled) setState(next);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchInit]);

  const submitGuesses = useCallback(
    async (
      guesses: boolean[],
      practice: boolean,
      practiceId?: string
    ): Promise<SubmitOutcome> => {
      try {
        const res = await fetch('/api/guess', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ guesses, practice, practiceId }),
        });
        const data: unknown = await res.json();
        if (!res.ok) {
          const message =
            isRecord(data) && typeof data.message === 'string'
              ? data.message
              : `HTTP ${res.status}`;
          return { result: null, error: message };
        }
        if (!isGuessResponse(data)) {
          return {
            result: null,
            error: 'Unexpected response from the server. Try again.',
          };
        }
        return { result: data, error: null };
      } catch (err) {
        console.error('Failed to submit guesses', err);
        return {
          result: null,
          error: 'Could not submit — check your connection and try again.',
        };
      }
    },
    []
  );

  const loadPractice =
    useCallback(async (): Promise<PracticeResponse | null> => {
      try {
        const res = await fetch('/api/practice');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data: unknown = await res.json();
        if (!isPracticeResponse(data)) throw new Error('Unexpected response');
        return data;
      } catch (err) {
        console.error('Failed to load practice', err);
        void showToast('Could not load a practice round.');
        return null;
      }
    }, []);

  const copyShare = useCallback(async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      void showToast('Result copied — paste it in the comments!');
    } catch {
      void showToast('Copy failed — long-press the result to copy it.');
    }
  }, []);

  return {
    ...state,
    reload: loadInit,
    submitGuesses,
    loadPractice,
    copyShare,
  } as const;
};
