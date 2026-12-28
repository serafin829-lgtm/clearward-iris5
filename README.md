# ClearWard — Two-Way ASL Clinical Triage Bridge (Powered by Sign-Speak IRIS 5)

**Built for The IRIS 5 Hackathon (Sign-Speak, Dec 2026).**

ClearWard is a Deaf-first emergency & urgent-care clinical intake bridge that eliminates the dangerous communication gap when a Deaf ASL signer arrives at a hospital ER, urgent care clinic, or pharmacy before a human VRI interpreter connects.

## Why ClearWard? (30% Deaf Community Impact)
- Deaf patients in ERs routinely wait 45–120 minutes for an interpreter or are handed a paper clipboard while in acute pain — even though written English is frequently a second language after ASL.
- ClearWard turns any triage tablet or browser into a **two-way ASL ↔ Clinical English bridge** with zero audio-only alerts, WCAG AAA high-contrast mode, Night Shift ER dark mode, and automatic red-flag extraction (ESI acuity, pain scale, allergies, radiating chest pain).

## Sign-Speak IRIS 5 Integration (5 Endpoints)
1. `POST /v1/files` — Uploads recorded or selected ASL video with `purpose=input` strictly ordered before `file` per Sign-Speak Quickstart, then polls `GET /v1/files/{id}` until `status === "ready"`.
2. `POST /v1/sign/translations` — Submits async translation jobs with `Idempotency-Key` UUID, selectable IRIS 5 model (`iris.5.glimpse`, `iris.5.glance`, `iris.5.view`, `iris.5.gaze`), and `response_format: "srt"`.
3. `POST /v1/sign/generations` — Converts the clinician's follow-up question or reassurance into an ASL signing avatar video back to the Deaf patient. Request body: `{ "model": "slg.3.md", "input": { "text": "..." } }`.
4. `POST /v1/audio/speech` — Synthesizes spoken English for the triage nurse hands-free. Request body: `{ "input": "...", "voice": "default-female" }`.
5. `POST /v1/realtime/calls` — Prepared WebRTC live-captioning hook for continuous bedside intake.

## Security & Cloudflare Pages Architecture
- **Zero client-side secret exposure:** `functions/api/sign-speak/[[path]].js` proxies only allow-listed Sign-Speak endpoints (`/admin/*` blocked with HTTP 403) using server-side `SIGN_SPEAK_API_KEY`.
- **Instant Judge Evaluation:** Opens in **Clinical Demo Mode** out-of-the-box with 3 realistic clinical scenarios (ESI-2 Chest Tightness + Penicillin Allergy, ESI-3 Pediatric Fever, ESI-4 Insulin Dizziness), and switches to **Live Sign-Speak API** in 1 click.

## Local Run & Deploy to Cloudflare Pages
```bash
# Run automated tests
node tests/smoke.mjs

# Deploy to Cloudflare Pages (once SIGN_SPEAK_API_KEY is ready)
npx wrangler pages deploy public --project-name clearward-iris5
npx wrangler pages secret put SIGN_SPEAK_API_KEY --project-name clearward-iris5
```

## Demo video

- Primary: https://vimeo.com/1258415139
- Backup hosted with the prototype: https://clearward-iris5.pages.dev/demo.mp4
- Live prototype: https://clearward-iris5.pages.dev
