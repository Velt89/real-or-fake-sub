import { useCallback, useEffect, useState } from 'react';
import { showToast } from '@devvit/web/client';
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

export const useGame = () => {
  const [state, setState] = useState<GameState>({
    init: null,
    loading: true,
    error: null,
  });

  const loadInit = useCallback(async () => {
    setState((prev) => ({ ...prev, loading: true, error: null }));
    try {
      const res = await fetch('/api/init');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: InitResponse = await res.json();
      if (data.type !== 'init') throw new Error('Unexpected response');
      setState({ init: data, loading: false, error: null });
    } catch (err) {
      console.error('Failed to init game', err);
      setState((prev) => ({
        ...prev,
        loading: false,
        error: 'Could not load today’s game. Try again.',
      }));
    }
  }, []);

  useEffect(() => {
    const init = async () => {
      setState((prev) => ({ ...prev, loading: true, error: null }));
      try {
        const res = await fetch('/api/init');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data: InitResponse = await res.json();
        if (data.type !== 'init') throw new Error('Unexpected response');
        setState({ init: data, loading: false, error: null });
      } catch (err) {
        console.error('Failed to init game', err);
        setState((prev) => ({
          ...prev,
          loading: false,
          error: 'Could not load today’s game. Try again.',
        }));
      }
    };
    void init();
  }, []);

  const submitGuesses = useCallback(
    async (
      guesses: boolean[],
      practice: boolean,
      practiceId?: string
    ): Promise<GuessResponse | null> => {
      try {
        const res = await fetch('/api/guess', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ guesses, practice, practiceId }),
        });
        const data = await res.json();
        if (!res.ok) {
          const message =
            typeof data?.message === 'string'
              ? data.message
              : `HTTP ${res.status}`;
          void showToast(message);
          return null;
        }
        return data as GuessResponse;
      } catch (err) {
        console.error('Failed to submit guesses', err);
        void showToast(
          'Could not submit — check your connection and try again.'
        );
        return null;
      }
    },
    []
  );

  const loadPractice =
    useCallback(async (): Promise<PracticeResponse | null> => {
      try {
        const res = await fetch('/api/practice');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (await res.json()) as PracticeResponse;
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
