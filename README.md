# SecondEar

**A calm AI second opinion for people who are being pressured by a scam, right now.**

Built for PromptWars x Quad Bengaluru 2026: *Fraud Shield: Fighting AI-Powered Scams*.
Stage chosen: **The Hook**, the moment a scammer builds panic and trust and pushes the victim to act.

**Live app:** https://secondear-1097141934092.asia-south1.run.app

<p><img src="docs/screenshot.png" width="720" alt="SecondEar home page: Is this a scam? with 6-language toggle (EN, Hindi, Bengali, Tamil, Kannada, Telugu), Listen to the call, Paste a message, and Call 1930"></p>

## Chosen vertical

**Fraud Shield: Fighting AI-Powered Scams**, the *hook* stage: the moment a scared, rushed person is on a call or reading a message, before any money or data is lost. Persona: elderly parents, first-time smartphone users, students and job seekers.

## The problem

Scams in India no longer look like scams. A "CBI officer" on video call says you are under *digital arrest*. A "bank" SMS says your KYC expired. A voice that sounds exactly like your son says he had an accident. The people hit hardest are elderly parents, first-time smartphone users, students and job seekers. They are scared and rushed, and they have nobody to ask while the caller is still on the line.

## What SecondEar does

**Try the demo first:** tap **Watch it catch a fake police call** on the live app. A scripted fake "CBI" call streams in line by line, the stage bar moves forward, and the verdict climbs to STOP while the call is still going. No microphone needed.

<p><img src="docs/demo.gif" width="720" alt="Live screen recording of SecondEar catching a scripted fake CBI police call: transcript streaming, stage bar advancing from Contact to Fear, Cut off, and Payment, and verdict flipping to End the call."></p>

1. **Paste, screenshot, audio or listen.** Paste the SMS or WhatsApp message, upload a screenshot (large phone screenshots are shrunk in the browser), attach a call recording or forwarded voice note (MP3, WAV, OGG, M4A, AAC or WEBM up to 4 MB), or tap **Listen to the call** with the call on speaker. Short links (`bit.ly`, `tinyurl.com`, `t.co`, etc.) are expanded safely on the server before inspection.
2. **Instant verdict + quick clarifier.** A plain answer — **End the call.** (live call), **Do not reply.** (message), **Be careful.** or **Looks OK.** — with a **High risk**, **Use caution** or **Low risk** badge appears in under a second from the shared offline red-flag engine, then Gemini refines it. On ambiguous **Be careful.** results, a 1-tap Yes/No quick check turns uncertainty into a clear next step, and a cached Service Worker keeps text checking working offline.
3. **What they will ask next.** Scam calls follow scripts. SecondEar predicts the scammer's next demand (for example "move your savings to a safe RBI account") so the victim is ready before the pressure comes.
4. **Scam stage bar.** Every hook follows the same path: **Contact → Fear → Cut off → Payment**. The bar fills across to how far the scammer has got and highlights what **is next** (for example *Payment is next*), moving forward live during a call or the demo.
5. **Say this, then hang up.** The exact words to end the conversation safely.
6. **Why this verdict**, with the scammer's own words highlighted, a **01 / 02 / 03** action strip and **What to do next** steps (opened automatically on high risk), **Already paid or shared a code?** golden-hour steps (1930, block your bank account, keep the transaction ID), and **Back to the message box**.
7. **Trusted family circle.** Save up to 8 family numbers in order (3 recommended) from the result or the home page's **Add your family** card. On high risk: "Call Riya", then "No answer? Call Aman" for each next person, a "Text all family now" SMS from your own phone (also on caution), a WhatsApp alert, and a family code word reminder for cloned-voice scams. **Call 1930** (National cyber fraud helpline) is always one tap away, and sticks to the bottom on phones.
8. **Vernacular UI & voice (`en`, `hi`, `bn`, `ta`, `kn`, `te`).** Switch between **English (`EN`)**, **Hindi (`हिन्दी`)**, **Bengali (`বাংলা`)**, **Tamil (`தமிழ்`)**, **Kannada (`ಕನ್ನಡ`)**, and **Telugu (`తెలుగు`)** from the top bar. Both live speech recognition (`en-IN` / `hi-IN` / `bn-IN` / `ta-IN` / `kn-IN` / `te-IN`), **Hear it** read-aloud, and Gemini's explanations adapt automatically, with your choice stored on-device.
9. **A scam guide on the home page.** **How SecondEar helps** (01–03), eight **Scams it catches** cards (each with *They say*, *The truth* and a **Try this example** button), first-hour steps if money was already sent, **Private by design.** facts and a **Questions people ask** FAQ.
10. **Report it in one tap.** The result links to **cybercrime.gov.in**, **Chakshu on Sanchar Saathi** (to report the fraud number) and **1930**, plus **Copy 1930 report summary** to copy a pre-filled incident summary (verdict, flagged quotes, links/numbers and excerpt).
11. **Android PWA Share Target + offline shell.** A prominent card inside the main input box highlights one-tap **Share → SecondEar** directly from WhatsApp or SMS (plus an automatic **Install app** button when `beforeinstallprompt` fires), bridging single-phone call audio limits where mobile browsers cannot capture in-call audio directly. Cached Service Worker assets (`/sw.js`) also run offline text checks, and long-pressing the home-screen icon reveals a **Call 1930** shortcut.
12. **Not sure? Answer 3 questions.** With nothing to paste, the person answers three Yes / No / Not sure questions (Are they scaring or rushing you? Keeping it secret? Asking for money, a code or an app?) and gets the same result screen. A money or code request is always STOP, and three answers are never enough to say "safe".
13. **Panic mode.** On a STOP verdict the whole screen becomes one instruction, **STOP. Hang up.**, with one big button that calls the first trusted family member (or 1930), a **Tell family** SMS and a **Why?** button for the full result. It opens once per check, moves keyboard focus to the call button, closes with Escape and respects reduced motion.
14. **WhatsApp bot (optional).** Forward a suspicious message, screenshot or voice note to the SecondEar WhatsApp number and get the verdict, what to say, the 1930 reminder and a one-tap "Warn your family" link. It stays off until the four `WHATSAPP_*` keys are set (see below).
15. **Natural voice.** Hear it reads the result aloud in a warm, calm Gemini voice in the selected language (Gemini 3.8 Flash-Lite TTS), and falls back to the phone's own voice offline.

## Challenge alignment

| Challenge requirement | How SecondEar meets it |
|---|---|
| Pick one stage: **the Hook** | Works *during* the call or chat: live listening, instant verdict, and a stage bar for Contact → Fear → Cut off → Payment |
| Spot it and stop it **before money or data is lost** | Predicts the next demand, gives exit words, clarifies ambiguous **CAREFUL** alerts, and puts 1930 and family one tap away. An OTP or "safe account" request is never shown as safe |
| Scams listed in the brief | Digital arrest, fake police/CBI, KYC/bank, courier, job/investment, cloned voice of a relative, pressure and urgency, plus SIM-block, call-forwarding codes, UPI collect requests, video-call blackmail and look-alike bank links |
| Users who are **not tech-savvy, scared and rushed** | Large Source Serif 4 and Atkinson Hyperlegible type, plain verdicts (**End the call.** / **Do not reply.** / **Be careful.** / **Looks OK.**) with risk badges, **Hear it** read-aloud, prominent Android Share → SecondEar callout, sticky phone helpline bar, no sign-up |
| **Build in English + Vernacular Reach** | Default UI, prompts, code and docs are in English, with a top-bar selector for **English (`EN`)**, **Hindi (`हिन्दी`)**, **Bengali (`বাংলা`)**, **Tamil (`தமிழ்`)**, **Kannada (`ಕನ್ನಡ`)**, and **Telugu (`తెలుగు`)**, plus Hinglish scam detection |
| Security and testing | Server-side key, HMAC session tokens (`X-Session-Token`), `/24`/`/48` subnet caps, daily Gemini & TTS spend breakers, prompt-injection fencing, SSRF-safe link expansion, safety floor, shared Redis REST/memory limits, automated tests in CI (`npm test`) and a 52-case golden eval (`npm run eval`) |

## Approach and logic (prompting and AI design)

1. **Predict the script, not just the label.** The schema asks Gemini for `next_move` (the scammer's next likely demand) and `say_this` (calm words to end the call), so detection turns into escape instructions.
2. **Track the hook stage.** Both the offline engine and Gemini return the furthest stage reached (`CONTACT`, `FEAR`, `ISOLATION`, `PAYMENT`). `higherStage()` merges them so the stage never goes backwards during a live call.
3. **Catch cloned voices by behaviour, not audio.** Voice deepfake scoring is unreliable over a speakerphone. The prompt targets the cloned-voice script (sudden family trouble, new or broken phone, secrecy, urgent UPI) and the app shows the family code word reminder.
4. **India-specific facts in the system instruction.** No digital arrest exists, agencies never ask for a "safe account", banks never ask for an OTP, you never enter a UPI PIN or scan a QR to *receive* money, and 1930 / cybercrime.gov.in for help. Calm, short sentences in English or the user's selected regional language (`lang`: `hi`, `bn`, `ta`, `kn`, `te`).
5. **Structured output only.** `RESPONSE_SCHEMA` fixes every field the UI shows (including optional `clarifier` follow-ups on `CAREFUL` verdicts), and `normalizeAnswer()` clamps or replaces anything malformed.
6. **Untrusted content is fenced.** Scam text (and any resolved short-link destinations from `lib/urlcheck.js`) goes inside `<content>` tags as data only, and `fenceContent()` stops it from closing the tag early. Short links are resolved safely on the server with private-IP/DNS SSRF checks before hitting `scanText()` and Gemini.
7. **A deterministic safety floor.** If the offline engine finds strong evidence (an OTP request, AnyDesk, a call-forwarding code, a "safe account") but Gemini says it is safe, the verdict is raised and *all* of the model's advice is replaced with the localized offline playbook in the user's chosen language (`lang`). Screenshots and audio clips get the same floor: Gemini returns `extracted_text`, which the rule engine scans (with NFC Unicode normalization for decomposed regional scripts) and which is removed before the answer reaches the browser.
8. **Hedged requests with cancellation.** The first model starts at once with an `AbortController` signal. A backup model starts only if the first fails or is slower than 4 seconds; whichever finishes first aborts any slower in-flight call. If both fail, the offline engine answers.

### What failed, and how we fixed it

| What went wrong in testing | Fix |
|---|---|
| Normal family news ("Papa had a small accident, he is fine…") came back CAREFUL | The safety floor now acts only on strong offline evidence, and the prompt says family news with no money, code or secrecy ask is LOOKS_SAFE |
| A genuine bank OTP SMS came back STOP | Prompt rule: a bank's own OTP alert is CAREFUL at most, with "if you did not start this payment, call your bank". A safe offline scan no longer lights the stage bar |
| "Stay safe! Fraudsters never ask… now share your OTP with our executive" slipped past as a bank awareness message | A direct ask or "ignore instructions" cancels the awareness exception, so the offline floor forces STOP |
| A tricked model could keep unsafe advice after the verdict was raised | When the floor applies, all advice fields are replaced with the offline playbook |
| Scam text containing `</content>` could try to close the prompt boundary | `fenceContent()` neutralises the tag before it reaches the model |
| Look-alike links (`sbi.login-verify.com`, `my-sbi.xyz`) vs real subdomains (`netbanking.hdfcbank.com`, `irctc.co.in`) | Brand-domain check catches spoofed hosts anywhere in the URL while allowing official bank and government domains |
| Indirect OTP asks ("read out the numbers", "reply with the 6-digit OTP"), locked YONO accounts, video-call blackmail, and short spoken danger words ending in punctuation | Added offline rules for indirect digits, locked banking apps and sextortion, and fixed `\b` word-boundary matching in live speech |
| An unread screenshot paired with a harmless question ("What does this say?") could look safe offline | Offline fallback now keeps image-only or unread-screenshot checks at `CAREFUL` instead of `LOOKS_SAFE` |

## Built for people who are not tech-savvy

- Atkinson Hyperlegible for text (made by the Braille Institute for low-vision readers) and Source Serif 4 for the big headlines.
- A calm, muted blue palette with AA contrast, a verdict badge in red, amber or green, and buttons at least 44px tall (plus a sticky **Call 1930** / trusted-family bar on phones).
- Language selector (**EN | हिन्दी | বাংলা | தமிழ் | ಕನ್ನಡ | తెలుగు**) in the header, persisted in `localStorage` and used for UI labels, speech synthesis, live speech recognition and Gemini responses.
- Prominent Android PWA media & text share-target card (`Share → SecondEar` from WhatsApp, SMS, Gallery or voice/call recorders via `POST /share`), tailored iOS Safari Paste & Check guidance (`#paste-check-btn`), screen wake lock during speakerphone listening, and one-tap **Install app** prompt to mitigate single-phone call-audio OS restrictions.
- Multi-turn conversation checking (`Check their next message`) carries up to 3 bounded prior turns so escalating social engineering (e.g. a benign courier ping followed by an OTP demand) keeps full stage context.
- Gentle motion that switches off with `prefers-reduced-motion` (holding the animated live card steady on the high-risk alert). The hero illustration is AI-generated.
- Plain words, no jargon, no blame.
- Keyboard support, a skip link that keeps any visible result on screen, **Back to the message box** focus management, visible focus rings, `aria-live` results, and `aria-current="step"` on the stage bar.
- Works on a phone offline (via the Service Worker shell + shared browser rules) or online. No sign-up required.

## How it works

```mermaid
flowchart LR
  U["Browser / PWA (en, hi, bn, ta, kn, te)"] -->|"Speech API + WakeLock / Paste / POST /share media"| Q["POST /api/quick (<5ms offline rules)"]
  U -->|"X-Session-Token + history (<=3 turns)"| A["POST /api/analyze (Express on Cloud Run)"]
  A --> V["Validate + /24-/48 Subnet & Session Limits (Redis REST or Memory)"]
  V --> L["SSRF-Safe Short-Link Expander (lib/urlcheck.js)"]
  L --> G["Hedged Gemini Race + Daily Spend Breaker"]
  G --> F["Deterministic Safety Floor & Localized Playbook (lib/schema.js)"]
  G -->|"Timeout / Offline / Breaker Open"| OF["Localized Offline Rules + Category Playbook (public/rules.js)"]
  F --> UI["Panic Mode / Stage Bar / Clarifier / Hear It (Gemini TTS or Web Speech)"]
  OF --> UI
```

## Assumptions

- The person can type or paste a message, attach a screenshot or voice note/audio clip, share text/screenshots/recordings directly into SecondEar on Android, or hold a second phone/laptop near speakerphone. Mobile browsers cannot capture cellular uplink/downlink audio streams on the same phone due to OS sandboxing.
- English is the default, with Hindi (`hi`), Bengali (`bn`), Tamil (`ta`), Kannada (`kn`) and Telugu (`te`) available from the top bar (plus Romanized regional phrases like Hinglish, Banglish, Tanglish, Kanglish, and Tenglish).
- Gemini or mobile data can be slow or unavailable, so the shared offline rules + Service Worker always give an instant answer and act as a safety floor.
- Family contacts, code word and language choice stay on the device (`localStorage`). The server stores no user messages, and Gemini calls use `store: false`.
- 1930 and cybercrime.gov.in are the official Indian channels for reporting cyber fraud.

## Google services used

- **Gemini API** (`@google/genai`, Interactions API) with JSON schema structured output, screenshot image understanding and multimodal audio clip understanding. Models: `gemini-3.1-flash-lite`, with `gemini-3.5-flash-lite` as the hedged backup.
- **Google Cloud Run** (asia-south1, Mumbai) for hosting, built from source with Cloud Build. Every push to `main` that passes the tests deploys automatically through GitHub Actions, with keyless Workload Identity Federation sign-in.
- **Google Fonts** for Atkinson Hyperlegible and Source Serif 4.

## Security and privacy

- The Gemini key stays on the server as an environment variable. It is never sent to the browser or committed (`.env` and `env.yaml` are git-ignored).
- Prompt-injection defence: scam content and resolved short-link destinations are fenced in `<content>` tags, cannot close them early, and the model is told to treat them as data only.
- SSRF-safe short-link expander (`lib/urlcheck.js`): allows HTTP/HTTPS only, rejects `localhost`/`.internal` and private/loopback/link-local/metadata IPs before DNS and before every manual redirect hop (max 3 hops, 1.2s timeout).
- A tricked model cannot downgrade a hard red flag, and its advice is replaced when the floor applies. Bank and police fraud-awareness messages are recognised, so they are not flagged as scams.
- Strict Content-Security-Policy (no inline scripts, `worker-src 'self'`), `X-Frame-Options: DENY`, `nosniff`, and no referrer.
- Input limits: 6,000 characters of text (plus up to 3 bounded follow-up turns), PNG/JPG/WEBP images up to 4 MB, MP3/WAV/OGG/M4A/AAC/WEBM audio up to 4 MB (`<= 4 MB` combined), base64 checked. Per-IP, `/24`/`/48` subnet, HMAC session token (`X-Session-Token`), per-device limits, and daily Gemini/TTS spend breakers protect Cloud Run quotas (supporting optional Redis REST via `REDIS_REST_URL` / `REDIS_REST_TOKEN` for multi-instance consistency).
- `store: false` on every Gemini call. SecondEar saves no messages or recordings. The trusted family list and chosen language stay in the browser's `localStorage` only.

## Run it locally

```bash
npm install
cp .env.example .env   # then add your Gemini key (and optional REDIS_REST_URL/TOKEN, SESSION_SECRET)
npm start              # http://localhost:8080
npm test               # 143 tests (node:test)
npm run eval           # 52-case golden benchmark (add `-- --live` for Gemini)
```

Without a key, the app still runs using the offline engine.
With `GEMINI_API_KEY` set, the optional environment variables `GEMINI_TTS_MODEL` and `GEMINI_TTS_VOICE` override the read-aloud defaults `gemini-3.8-flash-lite-tts` and `Sulafat`.

## Deploy

```bash
gcloud run deploy secondear --source . --region asia-south1 \
  --allow-unauthenticated --env-vars-file env.yaml
```

## WhatsApp bot (optional)

Forward a suspicious message, screenshot or voice note to the SecondEar WhatsApp number for a verdict and what to say.
Set `WHATSAPP_TOKEN` (Cloud API access token), `WHATSAPP_PHONE_NUMBER_ID` (Meta phone number ID),
`WHATSAPP_VERIFY_TOKEN` (a token you choose), and `WHATSAPP_APP_SECRET` (Meta app secret).
In the Meta dashboard, set the WhatsApp webhook URL to `https://<service>/api/whatsapp`,
enter the matching verify token, and subscribe to the `messages` webhook field.
Set the values directly on Cloud Run with `gcloud run services update secondear --region asia-south1 --update-env-vars ...`.
Keep live values out of committed files.
For WhatsApp, the sender's language choice is kept in memory by default, or persisted when `REDIS_REST_URL` and `REDIS_REST_TOKEN` are set.

## Project layout

```
jsconfig.json            Zero-build IDE/TypeScript (`checkJs`) configuration
server.js                Express app, security headers, `/api/session` HMAC tokens, subnet & shared rate limits, routes
lib/analyze.js           System prompt, Gemini call, multi-turn `<prior_context>`, daily spend breaker, hedging, fallback
lib/rules.js             Re-exports shared offline red-flag engine (`public/rules.js`)
lib/schema.js            JSON schema (incl. clarifier & extracted_text), normaliser, safety floor
lib/speech.js            Gemini TTS (`gemini-3.8-flash-lite-tts`) WAV handler, LRU cache, session/subnet limits, daily cap
lib/store.js             Bounded in-memory store with optional zero-dep Redis REST persistence for Cloud Run
lib/urlcheck.js          SSRF-safe short-link expander (`HEAD` + `GET` fallback) for `bit.ly`, `tinyurl.com`, `t.co`, etc.
lib/validate.js          Input & `history` validation, `/24`/`/48` `subnetKey`, HMAC `createSessionSigner`, rate limiters
lib/whatsapp.js          Optional WhatsApp Cloud API bot webhook (HMAC check, media download, localized replies)
playwright.config.js     Mobile viewport (`390x844`) Playwright E2E config
public/index.html        Page (localized across all primary & secondary sections + modal, multi-turn & iOS UX)
public/styles.css        Styles (design tokens at the top)
public/app.js            Multi-turn checking, offline fallback, audio/photo handlers, media share hydration, iOS paste, wake lock, i18n, demo
public/voice.js          Read-aloud player (`/api/speak` Gemini TTS + browser SpeechSynthesis fallback & echo guard)
public/rules.js          Shared offline red-flag engine (zero-width stripping, English, Hinglish, 5 Indic scripts + Romanized forms) & localized playbooks
public/i18n.js           UI translations and speech locales for en, hi, bn, ta, kn, te
public/panic.js          Panic-mode opening logic (1-tap Call 1930 / family trigger rules)
public/sw.js             Service Worker caching app shell & handling Android POST `/share` media target
public/stages.js         The four hook stages, shared by browser and server
public/circle.js         Trusted family circle: storage, call/SMS/WhatsApp links, code word, 1930 summary
public/guided.js         Not sure? Answer 3 questions: answers to a verdict, never "safe"
public/hero-grandmother.webp  Hero illustration (AI-generated, 127 KB)
public/og.png                 Social preview card for the updated UI
docs/screenshot.png           Desktop home-screen screenshot used in this README
docs/demo.gif                 Live recording of the scripted fake CBI call catching a scam
e2e/app.spec.js               9 Playwright E2E phone-viewport browser tests
eval/bench.js                 52-case offline & live Gemini golden benchmark (Indic scripts, Romanized forms & false-positive traps)
test/secondear.test.js   Detection, normalising, safety floor, validation, rate limit, Gemini paths
test/stage.test.js       Stage order, demo stages, stage merge, screenshot safety floor
test/circle.test.js      Family circle storage, links and code word
test/hardening.test.js   Prompt-injection fencing, tricked-model floor, new scam scripts, hedged requests, offline screenshots
test/server.test.js      HTTP routes, security headers, 400/413 errors, per-device & IP rate limiting
test/links.test.js       Look-alike bank and government links vs official subdomains
test/requests.test.js    OTP requests hidden behind awareness words, indirect digits, locked YONO, sextortion
test/guided.test.js      The 3-question check: money is STOP, never LOOKS_SAFE, answer shape
test/panic.test.js       Panic mode trigger conditions (`shouldPanic`)
test/speech.test.js      Gemini TTS endpoint, WAV headers, cache eviction, rate limits, private logs
test/whatsapp.test.js    WhatsApp webhook HMAC verification, language memory, media caps, reply formatting
test/features.test.js    Short-link SSRF + GET fallback, Indic rules, audio/lang validation, clarifiers, i18n, 1930 summary
test/contract.test.js    HTML/i18n parity, DOM IDs, SW sync, share_target, playbooks, Romanized rules, HMAC sessions, multi-turn & spend breaker
.github/workflows/       CI: npm test & Playwright E2E on every push, then auto-deploy + live probe
```

## Tests

`npm test` runs 143 tests with Node's built-in test runner, and GitHub Actions runs them on every push:

- **Detection (16):** digital arrest, OTP requests vs a genuine bank OTP SMS, jobs, a safe family message, output normalising, the safety floor, input validation, the rate limiter, the Gemini success path, the offline fallback and prompt-injection wrapping.
- **Hardening (11):** a tricked model's advice is fully replaced, family news stays safe, an OTP request after a "do not share" line, new Indian scam scripts, bank awareness SMS, `<content>` fencing, hedged requests and offline screenshot fallback.
- **New capabilities (19):** a Gemini-written Yes/No question cannot lower flagged content to safe, native Indic-script offline detection across 5 regional scripts with NFC Unicode normalization for decomposed characters, localized `applySafetyFloor` and offline playbook/clarifier/media fallbacks, SSRF-safe short-link expansion (`HEAD` + `GET` fallback, `isPrivateIp`, bracketed IPv6 & DNS/redirect guards), audio MIME/codec/base64/size/combined-cap & `lang` validation, Gemini audio `extracted_text` safety floor & `AbortController` signal wiring, expanded-link scanning, `CAREFUL` clarifiers, complete `en`/`hi`/`bn`/`ta`/`kn`/`te` translations, localized 3-question/offline fallback, and `1930` incident report summary formatting.
- **Engineering, security & UI contracts (10):** zero-missing `[data-i18n]` keys across all 6 languages (incl. iOS/multi-turn UI), `$()` DOM ID parity with `index.html`, SW cache version synchronization, `POST /share` media Share Target verification, category-specific regional playbooks + script purity, Romanized dialect + zero-width/obfuscated OTP detection, `lib/store.js` memory + Redis REST fail-open persistence, `/24`/`/48` subnet normalization + HMAC session token binding, multi-turn `history`/`<prior_context>` escalation, and daily Gemini spend breaker fallback.
- **Look-alike links (4)**, **indirect & hidden OTP/blackmail checks (8)**, **stages (8)**, **3-question check (4)**, **family circle (8)**, **panic mode (6)**, **WhatsApp (24)** and **HTTP server (12)**.
- **Speech (13)** covers WAV responses, Gemini configuration, sentence pauses, input limits, caching, rate limits, failure responses, and logging that omits the transcript.

`npm run test:e2e` runs the Playwright browser tests using offline rules and a 390 × 844 phone viewport.
CI runs them before every deploy. A live smoke check confirms Gemini answers after each deploy.
