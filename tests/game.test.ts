import test from 'node:test';
import assert from 'node:assert/strict';
import { BANK } from '../src/shared/bank.ts';
import {
  badgeForStreak,
  CARDS_PER_DAY,
  dailyCards,
  fooledPct,
  isValidGuess,
  nextStreak,
  scoreGuesses,
  shareGrid,
  shareText,
  dayIndexForDate,
} from '../src/shared/game.ts';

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

void test('share grid is spoiler-free and reflects the actual pattern', () => {
  const correct = [true, false, true, true, false, true, true, true];
  assert.equal(shareGrid(correct), '✅❌✅✅❌✅✅✅');
  const text = shareText(correct, 4, '2026-12-01');
  assert.ok(text.includes('6/8'));
  assert.ok(text.includes('streak 4'));
  assert.ok(!text.includes('r/'), 'share must not name subreddits');
});

void test('fooled %: null with no data, rounded otherwise', () => {
  assert.equal(fooledPct(0, 0), null);
  assert.equal(fooledPct(100, 68), 68);
  assert.equal(fooledPct(3, 1), 33);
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
