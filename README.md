# kviss-web

Dagens kviss i nettleseren (spill.kviss.games), og forhåndsvisningen admin bruker for å teste spørsmål. Bygget som Land og strand sin nettapp: HTML fra serveren i TypeScript, uten rammeverk og uten bundler.

```bash
npm install
npm run dev        # bygger og kjører på http://localhost:5191
npm test           # poengregler, ingen fasit til nettleseren, hele flyten
npm run typecheck
```

- `src/shared/score.ts`: poengreglene, de samme som `_kviss_score` og `scoring.dart`. `test/scoring-cases.json` er kopiert fra `kviss-backend/content/`.
- `src/shared/play.ts`: hva nettleseren får (`toPlay`, uten fasit), stokking av rekkefølgen og `toCanonical`, som oversetter svaret tilbake.
- `src/server/app.ts`: rutene. Tilstanden ligger i én signert informasjonskapsel (`kvw`). Serveren lager en anonym Supabase-konto først når runden leveres.
- `POST /prov` (felt `q` = spørsmålet som JSON): forhåndsvisning i en iframe fra admin. Vises bare innenfor `PREVIEW_ANCESTORS`.

Vercel: `api/index.js` kjører `dist/server/node.js`. Miljøvariabler: `COOKIE_SECRET` (påkrevd), `PREVIEW_ANCESTORS` (valgfri).
