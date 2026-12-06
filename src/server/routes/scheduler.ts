import { Hono } from 'hono';
import { context, redis, reddit } from '@devvit/web/server';
import { utcDateString } from '../../shared/game';
import { createPost } from '../core/post';

/**
 * Daily post, 13:00 UTC (cron in devvit.json). Creates one post per UTC
 * day, pinned to that date via postData, and records it in Redis so a
 * retry or a duplicate trigger never posts twice for the same day.
 *
 * The new post is stickied (pinned) in slot 2 so today's set sits at
 * the top of the subreddit, and yesterday's scheduler post is
 * unstickied. Reddit's legacy sticky and its Community Highlights
 * carousel are separate systems, so the scheduler also drives the
 * highlight API directly: today's post is highlighted first and the
 * Dec 1 demo post (t3_1y9u24h) second, making the demo the permanent
 * second highlight. The demo is never unstickied. Pin/highlight
 * failures are non-fatal: the post exists either way.
 */
export const scheduler = new Hono();

const PREVIOUS_POST_KEY = 'daily-post:previous-id';
const DEMO_POST_ID_FRAGMENT = '1y9u24h';

type PostId = `t3_${string}`;

const DEMO_POST_ID: PostId = 't3_1y9u24h';

const isPostId = (value: string): value is PostId =>
  value.startsWith('t3_') && value.length > 3;

scheduler.post('/daily-post', async (c) => {
  const date = utcDateString(new Date());
  const subredditName = context.subredditName;
  if (!subredditName) {
    console.error('Scheduler: no subreddit in context');
    return c.json({ status: 'error', message: 'No subreddit in context' }, 400);
  }
  const doneKey = `daily-post:${date}`;
  if (await redis.get(doneKey)) {
    return c.json({ status: 'ok', message: `Post for ${date} already exists` });
  }
  try {
    const post = await createPost(date, subredditName);
    await redis.set(doneKey, post.id);

    // Pin today's post and unpin yesterday's. Best-effort only: a sticky
    // failure (e.g. missing mod permission) must not fail the daily post.
    try {
      const previousId = await redis.get(PREVIOUS_POST_KEY);
      await post.sticky(2);
      if (
        previousId &&
        previousId !== post.id &&
        !previousId.includes(DEMO_POST_ID_FRAGMENT) &&
        isPostId(previousId)
      ) {
        try {
          const previous = await reddit.getPostById(previousId);
          await previous.unsticky();
        } catch (unstickyError) {
          console.error(
            `Scheduler: failed to unsticky previous post ${previousId}:`,
            unstickyError
          );
        }
      }
      // Community Highlights: today's post first, the Dec 1 demo second.
      // highlight() is idempotent, so this also repairs a demo highlight
      // that did not stick from an earlier run. Any other existing
      // highlights keep their relative order after those two, except
      // yesterday's daily post, which drops out with its unsticky.
      try {
        const demoPost = await reddit.getPostById(DEMO_POST_ID);
        await demoPost.highlight();
        await post.highlight();
        const subreddit = await reddit.getSubredditByName(subredditName);
        const existing = await subreddit.getHighlightedPosts();
        const rest = existing
          .map(({ postId }) => postId)
          .filter(
            (postId) =>
              postId !== post.id &&
              postId !== DEMO_POST_ID &&
              postId !== previousId
          );
        await subreddit.reorderHighlightedPosts([
          post.id,
          DEMO_POST_ID,
          ...rest,
        ]);
      } catch (highlightError) {
        console.error(
          `Scheduler: failed to set highlights for ${date} (today ${post.id}, demo ${DEMO_POST_ID}):`,
          highlightError
        );
      }
      await redis.set(PREVIOUS_POST_KEY, post.id);
    } catch (stickyError) {
      console.error(
        `Scheduler: failed to sticky post ${post.id} for ${date}:`,
        stickyError
      );
    }

    return c.json({
      status: 'ok',
      message: `Post created for ${date}: ${post.id}`,
    });
  } catch (error) {
    console.error(`Scheduler: failed to create post for ${date}:`, error);
    const message = error instanceof Error ? error.message : 'Unknown error';
    return c.json({ status: 'error', message }, 400);
  }
});
