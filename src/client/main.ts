// Gjør siden levende: setter opp spørsmålet fra `data-play` og sender svaret
// med skjemaet. Fasiten rendres på serveren.

import type { Play } from '../shared/play.ts';
import { choice, clues, imageChoice, multi, trueFalse, zoom } from './questions/choice.ts';
import { map, mapReveal } from './questions/map.ts';
import { category, higherLower, lightning, number, order, pairs, timeline, write } from './questions/other.ts';
import type { Answer, Step } from './questions/types.ts';

function setupQuestion(host: HTMLElement): void {
  const play = JSON.parse(host.dataset.play ?? '{}') as Play;
  const form = document.getElementById('answer-form') as HTMLFormElement | null;
  if (!form) return;
  let sent = false;
  const submit = (value: string) => {
    if (sent) return;
    sent = true;
    (form.elements.namedItem('answer') as HTMLInputElement).value = value;
    host.classList.add('sending');
    // Et øyeblikk, så trykket synes før fasiten kommer.
    setTimeout(() => form.submit(), 180);
  };
  const answer: Answer = (a) => submit(a === null ? 'null' : JSON.stringify(a));

  // «Mer eller mindre» i forhåndsvisningen har ingen kapsel: valgene sendes med.
  const preview = form.elements.namedItem('q') as HTMLInputElement | null;
  const picks: boolean[] = [];
  const step: Step = async (higher) => {
    picks.push(higher);
    const res = await fetch(host.dataset.step ?? '', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(preview ? { q: preview.value, picks } : { higher }),
      credentials: 'same-origin',
    });
    return res.ok ? ((await res.json()) as { value: string; ok: boolean; done: boolean }) : null;
  };
  const stepsDone = () => {
    if (preview) {
      const field = document.createElement('input');
      field.type = 'hidden';
      field.name = 'picks';
      field.value = JSON.stringify(picks);
      form.append(field);
    }
    submit('steg');
  };

  const view = (() => {
    switch (play.kind) {
      case 'flervalg':
      case 'skiller_seg_ut':
      case 'emoji':
        return choice(play, answer);
      case 'sant_usant':
        return trueFalse(play, answer);
      case 'flere_riktige':
        return multi(play, answer);
      case 'ledetrader':
        return clues(play, answer);
      case 'zoom':
        return zoom(play, answer);
      case 'bildevalg':
        return imageChoice(play, answer);
      case 'tall':
      case 'aarstall':
      case 'fotoaar':
        return number(play, answer);
      case 'skriv':
        return write(play, answer);
      case 'rekkefolge':
        return order(play, answer);
      case 'par':
      case 'bildepar':
        return pairs(play, answer);
      case 'kategori':
        return category(play, answer);
      case 'tidsakse':
        return timeline(play, answer);
      case 'lynrunde':
        return lightning(play, answer);
      case 'mer_mindre':
        return higherLower(play, step, stepsDone);
      case 'kart':
        return map(play, answer);
    }
    const p = document.createElement('p');
    p.textContent = 'Denne oppgavetypen kan ikke spilles på nettet ennå.';
    return p;
  })();
  host.replaceChildren(view);
}

/** «Del resultatet»: delingsarket på mobil, ellers kopier teksten. */
function setupShare(box: HTMLElement): void {
  const btn = box.querySelector<HTMLButtonElement>('[data-share-button]');
  const copied = box.querySelector<HTMLElement>('.copied');
  const text = box.dataset.share ?? '';
  const url = box.dataset.url ?? '';
  btn?.addEventListener('click', async () => {
    try {
      if (navigator.share) {
        await navigator.share({ text, url });
        return;
      }
    } catch {
      /* avbrutt */
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      if (copied) {
        copied.hidden = false;
        setTimeout(() => (copied.hidden = true), 2000);
      }
    } catch {
      /* ikke tillatt */
    }
  });
}

const play = document.getElementById('play');
if (play) setupQuestion(play);
const reveal = document.getElementById('map-reveal');
if (reveal) void mapReveal(reveal);
const share = document.querySelector<HTMLElement>('[data-share]');
if (share) setupShare(share);
