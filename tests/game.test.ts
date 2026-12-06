import test from 'node:test';
import assert from 'node:assert/strict';
import { BANK } from '../src/shared/bank.ts';
import {
  badgeForStreak,
  CARDS_PER_DAY,
  dailyCards,
  factText,
  fooledPct,
  isValidGuess,
  mulberry32,
  nextBadgeProgress,
  nextStreak,
  playModeFor,
  practiceSet,
  scoreGuesses,
  seededShuffle,
  shareGrid,
  shareText,
  shareTextForMode,
  toPublicCard,
  dayIndexForDate,
} from '../src/shared/game.ts';
import type { BankCard } from '../src/shared/game.ts';

void test('bank: 20 days x 8, 80 real / 80 fake, unique names', () => {
  assert.equal(BANK.length, 20);
  const names = new Set<string>();
  let real = 0;
  for (const day of BANK) {
    assert.equal(day.length, 8);
    for (const card of day) {
      assert.ok(!names.has(card.name), `duplicate ${card.name}`);
      names.add(card.name);
      if (card.isReal) real += 1;
    }
  }
  assert.equal(names.size, 160);
  assert.equal(real, 80);
});

void test('bank: descriptions are 8-14 words, no member counts', () => {
  for (const day of BANK) {
    for (const card of day) {
      const words = card.description.split(' ').length;
      assert.ok(words >= 8 && words <= 14, `${card.name}: ${words} words`);
      assert.ok(
        !/member/i.test(card.description),
        `${card.name}: member count leak`
      );
      assert.ok(
        !/join/i.test(card.description),
        `${card.name}: join hint leak`
      );
    }
  }
});

void test('bank: per-day split is 3/4/5 real, difficulty order 2 warm-up / 4 core / 2 boss', () => {
  for (const day of BANK) {
    const real = day.filter((c) => c.isReal).length;
    assert.ok(real >= 3 && real <= 5, `split ${real}`);
    assert.deepEqual(
      day.map((c) => c.difficulty),
      ['warm-up', 'warm-up', 'core', 'core', 'core', 'core', 'boss', 'boss']
    );
  }
});

void test('daily set is deterministic per date and varies across dates', () => {
  const a = dailyCards(BANK, '2026-12-01');
  const b = dailyCards(BANK, '2026-12-01');
  assert.deepEqual(a, b);
  assert.equal(a.length, CARDS_PER_DAY);
  const c = dailyCards(BANK, '2026-12-02');
  assert.notDeepEqual(
    a.map((x) => x.name),
    c.map((x) => x.name)
  );
  assert.equal(dayIndexForDate('2026-12-01'), 0);
  assert.equal(dayIndexForDate('2026-12-21'), 0); // bank cycles every 20 days
  assert.equal(dayIndexForDate('2026-12-20'), 19);
});

void test('daily set: warm-ups first, same cards and split as the bank day, boss position varies', () => {
  const bossPositionSets = new Set<string>();
  for (let i = 0; i < 20; i++) {
    const date = `2026-12-${String(i + 1).padStart(2, '0')}`;
    const cards = dailyCards(BANK, date);
    const bankDay = BANK[dayIndexForDate(date)] ?? [];
    // First two cards are the warm-ups, in bank order.
    assert.deepEqual(
      cards.slice(0, 2).map((c) => c.difficulty),
      ['warm-up', 'warm-up'],
      `${date}: first two must be warm-ups`
    );
    assert.deepEqual(
      cards.slice(0, 2).map((c) => c.name),
      bankDay.slice(0, 2).map((c) => c.name),
      `${date}: warm-ups keep bank order`
    );
    // Same multiset of cards and same real/fake split as the bank day.
    assert.deepEqual(
      cards.map((c) => c.name).sort(),
      bankDay.map((c) => c.name).sort(),
      `${date}: card multiset changed`
    );
    assert.equal(
      cards.filter((c) => c.isReal).length,
      bankDay.filter((c) => c.isReal).length,
      `${date}: split changed`
    );
    const bossPositions: number[] = [];
    cards.forEach((c, idx) => {
      if (c.difficulty === 'boss') bossPositions.push(idx);
    });
    assert.equal(bossPositions.length, 2, `${date}: expected 2 bosses`);
    bossPositionSets.add(bossPositions.join(','));
  }
  // Seeded shuffle of the last six: boss slots must not be fixed.
  assert.ok(
    bossPositionSets.size > 1,
    `boss positions never vary: ${[...bossPositionSets].join(' | ')}`
  );
});

void test('seeded shuffle: deterministic, a permutation, varies with seed', () => {
  const input = [1, 2, 3, 4, 5, 6];
  const a = seededShuffle(input, mulberry32(7));
  const b = seededShuffle(input, mulberry32(7));
  assert.deepEqual(a, b);
  assert.deepEqual([...a].sort((x, y) => x - y), input);
  assert.deepEqual(input, [1, 2, 3, 4, 5, 6], 'input must not be mutated');
  const orders = new Set<string>();
  for (let seed = 1; seed <= 20; seed++) {
    orders.add(seededShuffle(input, mulberry32(seed)).join(','));
  }
  assert.ok(orders.size > 1, 'shuffle never varies with seed');
});

void test('practice set: 8 unique cards, split always 3-5 real, deterministic', () => {
  for (let seed = 1; seed <= 50; seed++) {
    const cards = practiceSet(BANK, mulberry32(seed));
    assert.equal(cards.length, CARDS_PER_DAY, `seed ${seed}`);
    assert.equal(
      new Set(cards.map((c) => c.name)).size,
      CARDS_PER_DAY,
      `seed ${seed}: duplicate cards`
    );
    const real = cards.filter((c) => c.isReal).length;
    assert.ok(real >= 3 && real <= 5, `seed ${seed}: split ${real}`);
  }
  const a = practiceSet(BANK, mulberry32(42)).map((c) => c.name);
  const b = practiceSet(BANK, mulberry32(42)).map((c) => c.name);
  assert.deepEqual(a, b);
});

void test('scoring: 1 point per correct call, no timer involved', () => {
  const cards = dailyCards(BANK, '2026-12-01');
  const allCorrect = cards.map((c) => c.isReal);
  assert.equal(scoreGuesses(cards, allCorrect), 8);
  assert.equal(
    scoreGuesses(
      cards,
      allCorrect.map((v) => !v)
    ),
    0
  );
});

void test('streaks: new, consecutive, gap resets, same day holds', () => {
  assert.equal(nextStreak(null, 0, '2026-12-01'), 1);
  assert.equal(nextStreak('2026-11-30', 3, '2026-12-01'), 4);
  assert.equal(nextStreak('2026-11-28', 5, '2026-12-01'), 1);
  assert.equal(nextStreak('2026-12-01', 4, '2026-12-01'), 4);
});

void test('badges at 3 / 7 / 14', () => {
  assert.equal(badgeForStreak(0), null);
  assert.equal(badgeForStreak(2), null);
  assert.equal(badgeForStreak(3), 'Rookie Sleuth');
  assert.equal(badgeForStreak(7), 'Detective');
  assert.equal(badgeForStreak(14), 'Master Sleuth');
  assert.equal(badgeForStreak(30), 'Master Sleuth');
});

void test('next badge progress: countdowns, earn moments, top badge', () => {
  assert.equal(nextBadgeProgress(0), '3 more days to Rookie Sleuth');
  assert.equal(nextBadgeProgress(2), '1 more day to Rookie Sleuth');
  assert.equal(nextBadgeProgress(3), 'Badge earned: Rookie Sleuth');
  assert.equal(nextBadgeProgress(5), '2 more days to Detective');
  assert.equal(nextBadgeProgress(6), '1 more day to Detective');
  assert.equal(nextBadgeProgress(7), 'Badge earned: Detective');
  assert.equal(nextBadgeProgress(10), '4 more days to Master Sleuth');
  assert.equal(nextBadgeProgress(13), '1 more day to Master Sleuth');
  assert.equal(nextBadgeProgress(14), 'Badge earned: Master Sleuth');
  assert.equal(nextBadgeProgress(21), 'Master Sleuth — top badge');
});

void test('play mode precedence: practice > archive > guest > scored', () => {
  assert.equal(
    playModeFor({ practice: true, isArchive: true, loggedIn: false }),
    'practice'
  );
  assert.equal(
    playModeFor({ practice: false, isArchive: true, loggedIn: false }),
    'archive'
  );
  assert.equal(
    playModeFor({ practice: false, isArchive: true, loggedIn: true }),
    'archive'
  );
  assert.equal(
    playModeFor({ practice: false, isArchive: false, loggedIn: false }),
    'guest'
  );
  assert.equal(
    playModeFor({ practice: false, isArchive: false, loggedIn: true }),
    'scored'
  );
});

void test('share grid is spoiler-free and reflects the actual pattern', () => {
  const correct = [true, false, true, true, false, true, true, true];
  assert.equal(shareGrid(correct), '✅❌✅✅❌✅✅✅');
  const text = shareText(correct, 4, '2026-12-01');
  assert.ok(text.includes('6/8'));
  assert.ok(text.includes('streak 4'));
  assert.ok(!text.includes('r/'), 'share must not name subreddits');
});

void test('share text per mode: streak only for scored, archive header', () => {
  const correct = [true, false, true, true, false, true, true, true];
  const scored = shareTextForMode(correct, 'scored', 4, '2026-12-01');
  assert.ok(scored.startsWith('Real or Fake Sub — 2026-12-01'));
  assert.ok(scored.includes('6/8 · streak 4'));

  const practice = shareTextForMode(correct, 'practice', 4, '2026-12-01');
  assert.ok(practice.includes('6/8 · practice round'));
  assert.ok(!practice.includes('streak'));

  const guest = shareTextForMode(correct, 'guest', 4, '2026-12-01');
  assert.ok(guest.includes('6/8 · guest round'));
  assert.ok(!guest.includes('streak'));

  const archive = shareTextForMode(correct, 'archive', 4, '2026-12-01');
  assert.ok(archive.startsWith('Real or Fake Sub — Archive 2026-12-01'));
  assert.ok(archive.includes('6/8 · archive set'));
  assert.ok(!archive.includes('streak'));

  for (const text of [scored, practice, guest, archive]) {
    assert.ok(!text.includes('r/'), 'share must not name subreddits');
  }
});

void test('fact text: grounded fact wins, placeholders and gaps fall back', () => {
  const realCard: BankCard = {
    name: 'r/TestReal',
    isReal: true,
    difficulty: 'core',
    description: 'one two three four five six seven eight',
    verification: 'VERIFIED-SEARCH',
  };
  const realWithFact: BankCard = { ...realCard, fact: 'A grounded fun fact.' };
  const pendingFact: BankCard = {
    ...realCard,
    fact: 'PENDING-GROUNDING: needs a source',
  };
  const fakeCard: BankCard = { ...realCard, name: 'r/TestFake', isReal: false };
  const fakeWithFact: BankCard = {
    ...fakeCard,
    fact: 'Invented premise, called out.',
  };

  assert.equal(factText(realWithFact), 'A grounded fun fact.');
  assert.equal(factText(fakeWithFact), 'Invented premise, called out.');
  assert.equal(
    factText(pendingFact),
    'Real — this community exists on Reddit.'
  );
  assert.equal(factText(realCard), 'Real — this community exists on Reddit.');
  assert.equal(factText(fakeCard), 'Fake — invented for this game.');
});

void test('fooled %: null below 5 plays, rounded otherwise', () => {
  assert.equal(fooledPct(0, 0), null);
  assert.equal(fooledPct(3, 1), null);
  assert.equal(fooledPct(4, 4), null);
  assert.equal(fooledPct(5, 2), 40);
  assert.equal(fooledPct(5, 5), 100);
  assert.equal(fooledPct(100, 68), 68);
});

void test('public cards carry no answer and no difficulty', () => {
  for (const day of BANK) {
    for (const card of day) {
      const pub = toPublicCard(card);
      assert.deepEqual(Object.keys(pub).sort(), ['description', 'name']);
      assert.ok(!('isReal' in pub), `${card.name}: answer leaked`);
      assert.ok(!('difficulty' in pub), `${card.name}: difficulty leaked`);
      assert.ok(!('fact' in pub), `${card.name}: fact leaked pre-reveal`);
    }
  }
});

void test('guess validation: exactly 8 booleans', () => {
  assert.equal(
    isValidGuess([true, false, true, false, true, false, true, false]),
    true
  );
  assert.equal(isValidGuess([true, true, true]), false);
  assert.equal(
    isValidGuess([
      'real',
      'fake',
      'real',
      'fake',
      'real',
      'fake',
      'real',
      'fake',
    ]),
    false
  );
  assert.equal(isValidGuess(null), false);
});
