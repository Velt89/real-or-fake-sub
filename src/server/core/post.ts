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
      text: [
        'Real or Fake Sub — 8 subreddits a day. Real or invented?',
        '',
        'How to play: read each subreddit name and description, call REAL or FAKE for all 8, review your calls, then lock in to see the reveal — crowd scores included. No timer, no hints, no spoilers in the share grid.',
        '',
        'One scored play a day builds your streak, with badges at 3, 7 and 14 days. Guests can play free, and Practice mode is unlimited and unscored. New set daily at 13:00 UTC.',
      ].join('\n'),
    },
  });
};
