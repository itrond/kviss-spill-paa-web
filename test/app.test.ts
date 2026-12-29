// Hele flyten mot en falsk backend: forsiden, sju spørsmål (også stegene i
// «Mer eller mindre»), resultatet og forhåndsvisningen fra admin.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { type Deps, handle } from '../src/server/app.ts';
import { orderOf } from '../src/shared/play.ts';
import type { Backend, Today, Tokens } from '../src/server/supabase.ts';

type Q = Record<string, any>;
const bank = (f: string): Q[] => JSON.parse(readFileSync(new URL(`../../kviss-backend/content/bank/${f}`, import.meta.url), 'utf8'));
const pick = (qs: Q[], kind: string) => qs.find((q) => q.kind === kind)!;
const daily = readdirSync(new URL('../../kviss-backend/content/bank/', import.meta.url)).filter((f) => f.endsWith('.json')).flatMap(bank);
const mm = bank('b-mer-mindre.json');
const questions = [pick(daily, 'flervalg'), pick(daily, 'rekkefolge'), pick(daily, 'par'), pick(daily, 'tall'), pick(daily, 'skriv'), mm[0]!, pick(daily, 'lynrunde')];

function fakeBackend() {
  const submitted: unknown[] = [];
  const backend: Backend = {
    async today(): Promise<Today> {
      return { day: '2026-12-29', questions, maxPoints: 700, players: 12, best: 640, average: 410, secondsToNext: 3600, mine: null };
    },
    async submit(day, answers, _s, tokens) {
      submitted.push({ day, answers, tokens });
      return { players: 13, maxPoints: 700, rank: 1, total: 700, beatPct: 100, average: 420, rounds: [] };
    },
    async signUp(): Promise<Tokens> {
      return { access: 'a', refresh: 'r', expires: Math.floor(Date.now() / 1000) + 3600 };
    },
    async refresh() {
      return null;
    },
  };
  return { backend, submitted };
}

class Browser {
  cookie = '';
  private deps: Deps;
  constructor(deps: Deps) {
    this.deps = deps;
  }
  async go(path: string, init: { method?: string; form?: Record<string, string>; json?: unknown } = {}) {
    const headers: Record<string, string> = { cookie: this.cookie };
    let body: BodyInit | undefined;
    if (init.form) body = new URLSearchParams(init.form);
    if (init.json) {
      body = JSON.stringify(init.json);
      headers['content-type'] = 'application/json';
    }
    const res = await handle(new Request(`http://localhost:5191${path}`, { method: init.method ?? (body ? 'POST' : 'GET'), headers, body }), this.deps);
    const set = res.headers.getSetCookie()[0];
    if (set) this.cookie = set.split(';')[0]!;
    return res;
  }
}

function perfect(q: Q): unknown {
  const order = orderOf(q);
  const pos = (i: number) => order.indexOf(i);
  switch (q.kind) {
    case 'flervalg': return { choice: pos(q.correct) };
    case 'rekkefolge': return { order: q.items.map((_: unknown, i: number) => pos(i)) };
    case 'par': return { match: q.pairs.map((_: unknown, i: number) => pos(i)) };
    case 'tall': return { value: q.answer };
    case 'skriv': return { text: q.answers[0] };
    case 'lynrunde': return { values: q.statements.map((s: Q) => s.correct) };
  }
  return null;
}

test('hele runden gir 700 og leveres én gang', async () => {
  const { backend, submitted } = fakeBackend();
  const b = new Browser({ backend, secret: 'test', now: () => Date.now() });
  const home = await b.go('/');
  assert.equal(home.status, 200);
  assert.match(await home.text(), /Start dagens kviss/);
  assert.equal((await b.go('/spill')).headers.get('location'), '/sporsmal/1');
  // Kan ikke hoppe over.
  assert.equal((await b.go('/sporsmal/3')).headers.get('location'), '/spill');

  for (const [i, q] of questions.entries()) {
    const n = i + 1;
    const page = await (await b.go(`/sporsmal/${n}`)).text();
    assert.match(page, /data-play=/);
    for (const secret of ['"correct"', '"answer"', '"fullMiss"']) assert.ok(!page.includes(secret.replace(/"/g, '&quot;')), `${q.kind} lekker ${secret}`);
    if (q.kind === 'mer_mindre') {
      for (let k = 0; k < q.items.length - 1; k++) {
        const up = q.items[k + 1].value > q.items[k].value;
        const r = (await (await b.go(`/sporsmal/${n}/steg`, { json: { higher: up } })).json()) as { ok: boolean };
        assert.equal(r.ok, true);
      }
      const extra = await b.go(`/sporsmal/${n}/steg`, { json: { higher: true } });
      assert.equal(extra.status, 409);
      await b.go(`/sporsmal/${n}`, { form: { answer: 'steg' } });
    } else {
      await b.go(`/sporsmal/${n}`, { form: { answer: JSON.stringify(perfect(q)) } });
    }
    const reveal = await (await b.go(`/sporsmal/${n}`)).text();
    assert.match(reveal, /\+100/, `${q.kind} ga ikke 100`);
    // Svaret kan ikke endres.
    await b.go(`/sporsmal/${n}`, { form: { answer: 'null' } });
    assert.match(await (await b.go(`/sporsmal/${n}`)).text(), /\+100/);
  }
  const result = await (await b.go('/resultat')).text();
  assert.match(result, /<b>700<\/b>/);
  assert.match(result, /nr\. <b>1<\/b>/);
  assert.equal(submitted.length, 1);
  assert.equal((submitted[0] as { answers: unknown[] }).answers.length, 7);
});

test('ugyldig svar gir spørsmålet igjen', async () => {
  const { backend } = fakeBackend();
  const b = new Browser({ backend, secret: 'test', now: () => Date.now() });
  await b.go('/sporsmal/1');
  await b.go('/sporsmal/1', { form: { answer: '{"choice":99}' } });
  assert.match(await (await b.go('/sporsmal/1')).text(), /data-play=/);
});

test('forhåndsvisningen: spørsmålet, fasiten og stegene', async () => {
  const { backend } = fakeBackend();
  const b = new Browser({ backend, secret: 'test', now: () => Date.now() });
  const q = pick(daily, 'flervalg');
  const page = await b.go('/prov', { form: { q: JSON.stringify(q) } });
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-security-policy') ?? '', /frame-ancestors/);
  assert.match(await page.text(), /action="\/prov"/);
  const rev = await (await b.go('/prov', { form: { q: JSON.stringify(q), steg: 'svar', answer: JSON.stringify(perfect(q)) } })).text();
  assert.match(rev, /\+100/);
  const m = mm[0]!;
  const up = m.items[1].value > m.items[0].value;
  const st = (await (await b.go('/prov/steg', { json: { q: JSON.stringify(m), picks: [up] } })).json()) as { ok: boolean };
  assert.equal(st.ok, true);
});
