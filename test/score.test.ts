// De samme eksemplene som SQL-en (`_kviss_score`) og appen (scoring.dart) kjører.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { scoreAnswer } from '../src/shared/score.ts';

const cases = JSON.parse(readFileSync(new URL('./scoring-cases.json', import.meta.url), 'utf8')) as {
  q: Record<string, unknown>;
  a: Record<string, unknown> | null;
  points: number;
  note?: string;
}[];

cases.forEach((c, i) => {
  test(`${i + 1} ${String(c.q.kind)} ${c.note ?? ''}`, () => {
    assert.equal(scoreAnswer(c.q, c.a).points, c.points);
  });
});
