# Real or Fake Sub

A daily game for Reddit, built for the **Reddit's Game of the Day Hackathon 2026**
on Devpost. Submission deadline: **Tue Dec 9, 2026, 09:00 WIB**.

## How to play

Every day, 8 subreddit names appear — each with a one-line description.
Some are real communities. Some are invented. Tap **REAL** or **FAKE** for
each one. You commit all 8 before any answer is revealed, then the reveal
walks through them one by one with the crowd percentage for each card:
how many players were fooled by that one.

- 1 point per correct call. 8/8 is a Perfect Day — "Sleuth Supreme".
- One scored play per day. Miss a UTC day and your streak resets.
- Streak badges: 3 days Rookie Sleuth, 7 days Detective, 14 days
  Master Sleuth.
- Practice mode: random 8 cards, unscored, unlimited — so anyone can
  test the game even after playing today.
- Share your result as a spoiler-free emoji grid (✅❌), no sub names.
- Log in to save your score and streak. Logged-out players can still
  play Practice; the game never crashes logged out.

## Why this is not a guess-the-subreddit clone

There is no naming, no clues, no typing. The skill is judgement:
is this community real? The daily split (3, 4 or 5 real) is never
announced, and answers are committed before the reveal, so counting
your way to the answer does not work.

## Content

- 160 hand-written cards (80 real, 80 fake) in `../content/bank.md` —
  the single source of truth. `src/shared/bank.ts` is generated from it:
  `python3 scripts/generate-bank.py`.
- Descriptions are 8–14 words, same tone for real and fake, no member
  counts, no giveaways.
- Verification (Dec 1, 2026, web search — direct reddit.com fetches
  are blocked in this environment): all 80 REAL cards were named as a
  subreddit by an independent web source; all 80 FAKE cards returned
  no hit on an exact-name web search. **SEARCH-NO-HIT is not proof a
  sub does not exist.** Live Reddit verification of all 160 cards, plus
  a Dec 8 re-check, is still required before submit.
- No card is playtested yet; the fool-rate gate (30–70% fooled per
  card) is untested. Do not claim otherwise.
- Known polish gaps: reveal lines are honest verdicts, not per-card
  trivia fun facts — those were not invented. The last two slots are
  always the boss cards (difficulty order is fixed).

## Tech

Devvit Web: React 19 + Vite + TypeScript client, Hono server,
Devvit Redis. Answers live server-side only — the client never
receives them before committing.

- `src/client/splash.tsx` — feed preview, explains the game in 2 seconds.
- `src/client/game.tsx` — expanded game: play → staged reveal → summary.
- `src/server/routes/api.ts` — `GET /api/init`, `GET /api/practice`,
  `POST /api/guess` (scored daily play + practice).
- `src/server/routes/scheduler.ts` — daily post, 13:00 UTC cron
  (see `devvit.json`), one post per UTC day, pinned via postData.
- `src/shared/game.ts` — pure logic (daily set, scoring, streaks,
  share grid), unit-tested with plain node, no Devvit imports.
- `src/shared/bank.ts` — generated from `../content/bank.md`.

## Commands

- `npm install`
- `npm run build` — builds client + server
- `npm run test:types` — TypeScript check
- `npm run lint` — ESLint
- `npm run test:unit` — unit tests (pure logic, `tests/`)
- `npm run test:types:tests` — type-check the tests
- `npm run dev` — `devvit playtest` (needs Devvit login)
- `npm run deploy` — type-check + lint + `devvit upload` (needs login)
- `npm run launch` — deploy + `devvit publish` (do NOT run for this
  hackathon — the rules say upload and playtest only, do not publish)

## Submission

- App listing: developers.reddit.com/apps/real-or-fake-sub
- Demo post: a public subreddit with fewer than 200 members, running
  the game. Judging scores the demo link.
- This README, a text description, and (optional) a <1 minute demo
  video and a public code repository link go on Devpost.
