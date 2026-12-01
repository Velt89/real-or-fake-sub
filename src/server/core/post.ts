import { reddit } from '@devvit/web/server';
import { utcDateString } from '../../shared/game';

/** One daily post, pinned to its UTC date via postData. */
export const createPost = async (
  date: string = utcDateString(new Date()),
  subredditName?: string
) => {
  return await reddit.submitCustomPost({
    subredditName,
    title: `Real or Fake Sub — ${date}: 8 subs. Real or invented?`,
    postData: { date },
    textFallback: {
      text: 'Real or Fake Sub: 8 subreddits a day. Real or invented? Tap to play.',
    },
  });
};
