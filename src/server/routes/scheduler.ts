import { Hono } from 'hono';
import { context, redis } from '@devvit/web/server';
import { utcDateString } from '../../shared/game';
import { createPost } from '../core/post';

/**
 * Daily post, 13:00 UTC (cron in devvit.json). Creates one post per UTC
 * day, pinned to that date via postData, and records it in Redis so a
 * retry or a duplicate trigger never posts twice for the same day.
 */
export const scheduler = new Hono();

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
