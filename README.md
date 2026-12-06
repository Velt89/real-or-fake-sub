# Real or Fake Sub

A daily game for Reddit, built for the **Reddit's Game of the Day Hackathon 2026**
($35k; Best Daily Game $15k) on Devpost. Submission deadline: **Wed Dec 9, 2026,
09:00 WIB**; judging Dec 9 15:00 – Dec 17 09:00 WIB.

- Devpost: https://devpost.com/software/real-or-fake-sub (entry 1328369)
- Play: https://www.reddit.com/r/real_or_fake_sub/ — open today's post
- App listing: https://developers.reddit.com/apps/real-or-fake-sub
- Code: https://github.com/Velt89/real-or-fake-sub
- Video: https://youtu.be/5B0eHuuYWu8

## Judges start here — how to play

1. Open **r/real_or_fake_sub** and open **today's post**. A new set is posted
   daily at **13:00 UTC**.
2. Tap **Tap to play**.
3. Make **8 calls**: tap **REAL** or **FAKE** on each subreddit name +
   one-line description. Progress dots show where you are in the set.
   There is no timer — judgement is the skill, not speed.
4. On the review screen (**"Your 8 calls"**), tap any call to flip it,
   then tap **"Lock in my 8 calls"**. All 8 are committed before any
   answer is revealed.
5. Watch the **staged reveal**, one card at a time: verdict, reveal line,
   and the crowd percentage for that card.
6. Finish on the **summary**: score, streak and next-badge progress, an
   8-reveal recap, and a spoiler-free share grid to paste into the
   comments ("Which one fooled you?").

- **One scored play per day** per logged-in player. 1 point per correct
  call; 8/8 is a Perfect Day — "Sleuth Supreme".
- **Already played today?** Play **Practice**: unlimited, unscored, same
  loop, streak untouched. Practice sets use a balanced 3–5 real split.
- **Opened an old post?** Old posts (pinned date ≠ today UTC) score as
  **archive** plays: you get your score and reveal, but no streak or
  crowd stats are written, and a banner points you to today's post.
- **Logged out?** You get a scored **guest round** with the full reveal
  and summary. No streak is saved — log in to Reddit to save your streak.
  The game never crashes logged out.
- **Streaks:** play a scored day to extend your streak; miss a UTC day
  and it resets. Badges at 3 days (Rookie Sleuth), 7 days (Detective),
  and 14 days (Master Sleuth). The summary shows progress to your next
  badge.
- **Crowd %:** each reveal shows how many players that card fooled
  ("68% were fooled by this one") once at least 5 scored plays are in;
  before that it shows early-days wording instead of a percentage built
  on too few plays.
- **Share:** a spoiler-free emoji grid (✅❌) with no sub names. Scored
  logged-in shares include the streak; practice, guest, and archive
  shares omit it.

The daily split (3, 4, or 5 real) is never announced, and answers are
committed before the reveal, so counting your way to the answer does not
work. Each day opens with 2 warm-up cards; the remaining cards are
shuffled with a per-day seed, so the hardest "boss" cards land in a
different position each day rather than always in the last slots.

## Why this is not a guess-the-subreddit clone

There is no naming, no clues, no typing. The skill is judgement: is this
community real? Binary REAL/FAKE calls, all 8 committed then revealed,
a counting-proof varying split, and a crowd percentage on every card.

## Content

- 160 hand-written cards (80 real, 80 fake) in `../content/bank.md` —
  the single source of truth. `src/shared/bank.ts` is generated from it:
  `python3 scripts/generate-bank.py`.
- Descriptions are 8–14 words, same tone for real and fake, no member
  counts, no giveaways. Fake names follow real naming patterns; real
  subs are SFW communities.
- Reveal lines: fake-card reveal facts are written. Real-card reveal
  lines are honest verdict lines for now; per-card real facts land only
  once each is grounded against the live community during the live
  re-verification pass (below). No trivia was invented to fill the gap.
- Difficulty calibration is judgement-based (warm-up / core / boss
  assigned by hand). The formal fool-rate gate (30–70% fooled per card)
  has not been playtested at scale, so no 30–70% claim is made.

<!-- FINAL EDIT AFTER LIVE VERIFICATION: replace the paragraph below with the final live-verification results (date, method, counts, any cards swapped/removed) once the Dec 6–8 live Reddit re-verification completes. Do not claim "live-verified" until those results are in hand. -->
- Verification status (interim, Dec 6, 2026): the bank was verified on
  Dec 1, 2026 by web search — all 80 REAL cards were named as a
  subreddit by an independent web source; all 80 FAKE cards returned no
  hit on an exact-name web search. **A search no-hit is not proof a
  subreddit does not exist**, and direct reddit.com fetches were blocked
  in the build environment. A live Reddit re-verification of all 160
  cards is in progress (Dec 6–8), including re-checking that no fake
  has since been created and no real has died. This paragraph will be
  replaced with the final results when that pass completes.

## Tech

Devvit Web: React 19 + Vite + TypeScript client, Hono server, Devvit
Redis. **Answers live server-side only** — the client only ever receives
public cards (name + description) and never sees an answer before the
player commits all 8.

- `src/client/splash.tsx` — feed preview; explains the game in 2
  seconds and opens the expanded game.
- `src/client/game.tsx` — expanded game: play (progress dots) → review
  ("Your 8 calls", tap to flip, "Lock in my 8 calls") → staged reveal →
  summary (next-badge progress, 8-reveal recap, per-mode share text).
- `src/server/routes/api.ts` — `GET /api/init`, `GET /api/practice`,
  `POST /api/guess` (scored daily play, guest rounds, archive plays,
  and practice; scoring and crowd writes happen server-side).
- `src/server/routes/scheduler.ts` — daily post at 13:00 UTC cron
  (see `devvit.json`), one post per UTC day, pinned via postData so
  each post knows its date (today's post scores; older posts archive).
  The scheduler stickies today's post (slot 2 — the Dec 1 demo post
  keeps slot 1) and unstickies yesterday's daily post; sticky failures
  never block the daily post.
- `src/shared/game.ts` — pure logic (daily set selection, seeded card
  order, scoring, streaks/badges, share grid/text, crowd %), unit-tested
  with plain node, no Devvit imports.
- `src/shared/bank.ts` — generated from `../content/bank.md`.
- Redis holds, conceptually: one scored-play record per user per UTC
  date (enforces one scored play/day), per-user streak state (current
  streak, best streak, last scored date), and per-card crowd totals
  (plays + fooled counts) for the crowd %. Guest, archive, and practice
  rounds write no streak or crowd data.

## Commands

- `npm install`
- `npm run build` — builds client + server
- `npm run test:types` — TypeScript check
- `npm run lint` — ESLint
- `npm run test:unit` — unit tests (pure logic, `tests/`)
- `npm run test:types:tests` — type-check the tests
- `npm run dev` — `devvit playtest` (needs Devvit login)
- `npm run deploy` — type-check + lint + `devvit upload` (needs login)
- `npm run launch` — deploy + `devvit publish` (**do NOT run** for this
  hackathon — the rules say upload and playtest only, do not publish)

## Submission

- Devpost entry 1328369: https://devpost.com/software/real-or-fake-sub
  (submitted Dec 1, 2026; editable until Wed Dec 9, 09:00 WIB).
- App listing: https://developers.reddit.com/apps/real-or-fake-sub
- Demo subreddit: https://www.reddit.com/r/real_or_fake_sub/ (public,
  fewer than 200 members). Judging scores the demo link — open today's
  post. Dec 1 demo post (archive scoring now):
  https://www.reddit.com/r/real_or_fake_sub/comments/1y9u24h/real_or_fake_sub_20261201_8_subs_real_or_invented/
- Video: https://youtu.be/5B0eHuuYWu8
- Code: https://github.com/Velt89/real-or-fake-sub
- Do NOT submit the app for publishing — upload + playtest only, per
  the hackathon rules.
