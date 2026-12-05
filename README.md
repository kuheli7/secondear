# SecondEar

**A calm AI second opinion for people who are being pressured by a scam, right now.**

Built for PromptWars x Quad Bengaluru 2026: *Fraud Shield: Fighting AI-Powered Scams*.
Stage chosen: **The Hook**, the moment a scammer builds panic and trust and pushes the victim to act.

**Live app:** https://secondear-1097141934092.asia-south1.run.app

<p><img src="docs/screenshot.png" width="720" alt="SecondEar home page: Is this a scam? beside an illustration of a grandmother on a call, with Listen to the call, Paste a message, the message box and example buttons"></p>

## Chosen vertical

**Fraud Shield: Fighting AI-Powered Scams**, the *hook* stage: the moment a scared, rushed person is on a call or reading a message, before any money or data is lost. Persona: elderly parents, first-time smartphone users, students and job seekers.

## The problem

Scams in India no longer look like scams. A "CBI officer" on video call says you are under *digital arrest*. A "bank" SMS says your KYC expired. A voice that sounds exactly like your son says he had an accident. The people hit hardest are elderly parents, first-time smartphone users, students and job seekers. They are scared and rushed, and they have nobody to ask while the caller is still on the line.

## What SecondEar does

**Try the demo first:** tap **Watch it catch a fake police call** on the live app. A scripted fake "CBI" call streams in line by line, the stage bar moves forward, and the verdict climbs to STOP while the call is still going. No microphone needed.

1. **Paste, screenshot or listen.** Paste the SMS or WhatsApp message, upload a screenshot (large phone screenshots are shrunk in the browser), or tap **Listen to the call** with the call on speaker.
2. **Instant verdict.** A plain answer such as **End the call.**, **Do not reply.**, **Be careful.** or **Looks OK.** appears in under a second from an offline red-flag engine, then Gemini refines it.
3. **What they will ask you next.** Scam calls follow scripts. SecondEar predicts the scammer's next demand (for example "move your savings to a safe RBI account") so the victim is ready before the pressure comes.
4. **Scam stage bar.** Every hook follows the same path: **Contact → Fear → Cut off → Payment**. The bar shows how far the scammer has got and moves forward live during a call or the demo.
5. **Say this, then hang up.** The exact words to end the conversation safely.
6. **Why**, with the scammer's own words highlighted, **What to do now** steps that open by themselves on a STOP, and **Already paid or shared a code?** golden-hour steps (1930, block your bank account, keep the transaction ID).
7. **Trusted family circle.** Save up to 8 family numbers in order (3 recommended). On a STOP: "Call Riya", then "No answer? Call Aman" for each next person, a "Text all family now" SMS from your own phone (also on CAREFUL), a WhatsApp alert, and a family code word reminder for cloned-voice scams. Call 1930 (National Cyber Crime Helpline) is always one tap away.
8. **Read aloud** in an Indian English voice.
9. **A scam guide on the home page.** It covers eight common scams in India, each with what the scammer says, the truth and a **Try this example** button. It also has first-hour steps if money was already sent, privacy facts and a short FAQ.

## Challenge alignment

| Challenge requirement | How SecondEar meets it |
|---|---|
| Pick one stage: **the Hook** | Works *during* the call or chat: live listening, instant verdict, and a stage bar for Contact → Fear → Cut off → Payment |
| Spot it and stop it **before money or data is lost** | Predicts the next demand, gives exit words, and puts 1930 and family one tap away. An OTP or "safe account" request is never shown as safe |
| Scams listed in the brief | Digital arrest, fake police/CBI, KYC/bank, courier, job/investment, cloned voice of a relative, pressure and urgency, plus SIM-block, call-forwarding codes and UPI collect requests |
| Users who are **not tech-savvy, scared and rushed** | Large readable type, a plain-words verdict with a red, amber or green badge, read aloud, no sign-up |
| **Build in English** | All UI, prompts, code and docs are in English. Common Hinglish speakerphone phrases are still detected |
| Security and testing | Server-side key, prompt-injection fencing, safety floor, input limits, rate limit, 58 automated tests in CI |

## Approach and logic (prompting and AI design)

1. **Predict the script, not just the label.** The schema asks Gemini for `next_move` (the scammer's next likely demand) and `say_this` (calm words to end the call), so detection turns into escape instructions.
2. **Track the hook stage.** Both the offline engine and Gemini return the furthest stage reached (`CONTACT`, `FEAR`, `ISOLATION`, `PAYMENT`). `higherStage()` merges them so the stage never goes backwards during a live call.
3. **Catch cloned voices by behaviour, not audio.** Voice deepfake scoring is unreliable over a speakerphone. The prompt targets the cloned-voice script (sudden family trouble, new or broken phone, secrecy, urgent UPI) and the app shows the family code word reminder.
4. **India-specific facts in the system instruction.** No digital arrest exists, agencies never ask for a "safe account", banks never ask for an OTP, and 1930 / cybercrime.gov.in for help. Calm, short, blame-free English.
5. **Structured output only.** `RESPONSE_SCHEMA` fixes every field the UI shows, and `normalizeAnswer()` clamps or replaces anything malformed.
6. **Untrusted content is fenced.** Scam text goes inside `<content>` tags as data only, and `fenceContent()` stops it from closing the tag early.
7. **A deterministic safety floor.** If the offline engine finds strong evidence (an OTP request, AnyDesk, a call-forwarding code, a "safe account") but Gemini says it is safe, the verdict is raised and *all* of the model's advice is replaced with the offline playbook. Screenshots get the same floor: Gemini returns `extracted_text`, which the rule engine scans and which is removed before the answer reaches the browser.
8. **Hedged requests for speed and cost.** The first model starts at once. A backup model starts only if the first fails or is slower than 4 seconds, so a normal check costs one call. If both fail, the offline engine answers.

### What failed, and how we fixed it

| What went wrong in testing | Fix |
|---|---|
| Normal family news ("Papa had a small accident, he is fine…") came back CAREFUL | The safety floor now acts only on strong offline evidence, and the prompt says family news with no money, code or secrecy ask is LOOKS_SAFE |
| A genuine bank OTP SMS came back STOP | Prompt rule: a bank's own OTP alert is CAREFUL at most, with "if you did not start this payment, call your bank". A safe offline scan no longer lights the stage bar |
| "Stay safe! Fraudsters never ask… now share your OTP with our executive" slipped past as a bank awareness message | A direct ask or "ignore instructions" cancels the awareness exception, so the offline floor forces STOP |
| A tricked model could keep unsafe advice after the verdict was raised | When the floor applies, all advice fields are replaced with the offline playbook |
| Scam text containing `</content>` could try to close the prompt boundary | `fenceContent()` neutralises the tag before it reaches the model |

## Built for people who are not tech-savvy

- Atkinson Hyperlegible for text (made by the Braille Institute for low-vision readers) and Source Serif 4 for the big headlines.
- A calm, muted blue palette with AA contrast, a verdict badge in red, amber or green, and buttons at least 44px tall.
- Gentle motion that switches off with `prefers-reduced-motion`. The hero illustration is AI-generated.
- Plain words, no jargon, no blame.
- Keyboard support, a skip link, visible focus rings, `aria-live` results, and `prefers-reduced-motion` support.
- Works on a phone. No sign-up and no install.

## How it works

```
Browser (HTML/CSS/JS, no build)
  ├─ Web Speech API: live call transcript (en-IN) by the browser speech service, no audio reaches our server
  ├─ POST /api/quick   → offline red-flag engine (instant)
  └─ POST /api/analyze → Express on Cloud Run
                           ├─ validate input (size, type, base64)
                           ├─ rate limit per IP
                           ├─ Gemini (Interactions API, structured JSON output),
                           │   hedged: a backup model starts only if the first is slow or fails
                           ├─ normalise + clamp the model output
                           ├─ safety floor and stage merge with the offline engine
                           └─ offline fallback if Gemini is unavailable
```

## Assumptions

- The person can type or paste a message, upload a screenshot, or hold a second phone or laptop near the speakerphone. Mobile browsers cannot hear a call on the same phone.
- The interface is in English, as the challenge requires. Common Hinglish scam phrases are still detected.
- Gemini can be slow or unavailable, so the offline rules always give an instant answer and act as a safety floor.
- Family contacts and the code word stay on the device (localStorage). The server stores nothing, and Gemini calls use `store: false`.
- 1930 and cybercrime.gov.in are the official Indian channels for reporting cyber fraud.

## Google services used

- **Gemini API** (`@google/genai`, Interactions API) with JSON schema structured output and image understanding for screenshots. Models: `gemini-3.1-flash-lite`, with `gemini-3.5-flash-lite` as the hedged backup.
- **Google Cloud Run** (asia-south1, Mumbai) for hosting, built from source with Cloud Build.
- **Google Fonts** for Atkinson Hyperlegible and Source Serif 4.

## Security and privacy

- The Gemini key stays on the server as an environment variable. It is never sent to the browser or committed (`.env` and `env.yaml` are git-ignored).
- Prompt-injection defence: scam content is fenced in `<content>` tags, cannot close them early, and the model is told to treat it as data only.
- A tricked model cannot downgrade a hard red flag, and its advice is replaced when the floor applies. Bank and police fraud-awareness messages are recognised, so they are not flagged as scams.
- Strict Content-Security-Policy (no inline scripts), `X-Frame-Options: DENY`, `nosniff`, and no referrer.
- Input limits: 6,000 characters of text, PNG/JPG/WEBP images up to 4 MB, base64 checked. Per-IP rate limit of 60 checks a minute, so shared venue Wi-Fi still works.
- `store: false` on every Gemini call. SecondEar saves no messages or recordings. The trusted family list stays in the browser's localStorage only.

## Run it locally

```bash
npm install
cp .env.example .env   # then add your Gemini key
npm start              # http://localhost:8080
npm test               # 58 tests (node:test)
```

Without a key, the app still runs using the offline engine.

## Deploy

```bash
gcloud run deploy secondear --source . --region asia-south1 \
  --allow-unauthenticated --env-vars-file env.yaml
```

## Project layout

```
server.js                Express app, security headers, routes
lib/analyze.js           System prompt, Gemini call, hedged requests, fallback, stage merge
lib/rules.js             Offline red-flag engine, scam stages and playbook (India-specific)
lib/schema.js            JSON schema, output normaliser, safety floor
lib/validate.js          Input validation and rate limiter
public/index.html        Page
public/styles.css        Styles (design tokens at the top)
public/app.js            Checking, rendering, live listening, demo, family circle
public/stages.js         The four hook stages, shared by browser and server
public/circle.js         Trusted family circle: storage, call/SMS/WhatsApp links, code word
public/hero-grandmother.webp  Hero illustration (AI-generated, 127 KB)
test/secondear.test.js   Detection, normalising, safety floor, validation, rate limit, Gemini paths
test/stage.test.js       Stage order, demo stages, stage merge, screenshot safety floor
test/circle.test.js      Family circle storage, links and code word
test/hardening.test.js   Prompt-injection fencing, tricked-model floor, new scam scripts, hedged requests
test/server.test.js      HTTP routes, security headers, 400/413 errors, rate limiting
test/links.test.js       Look-alike bank and government links
test/requests.test.js    OTP requests hidden behind awareness words, "read me the digits"
.github/workflows/       CI: npm test on every push
```

## Tests

`npm test` runs 58 tests with Node's built-in test runner, and GitHub Actions runs them on every push:

- **Detection (16):** digital arrest, OTP requests vs a genuine bank OTP SMS, jobs, a safe family message, output normalising, the safety floor, input validation, the rate limiter, the Gemini success path, the offline fallback and prompt-injection wrapping.
- **Hardening (10):** a tricked model's advice is fully replaced, family news stays safe, an OTP request after a "do not share" line, new Indian scam scripts, bank awareness SMS, `<content>` fencing, and hedged requests.
- **Look-alike links (2)**, **direct OTP asks hidden behind "stay safe" words or "read me the six digits" (3)**, **stages (8)**, **family circle (7)** and **HTTP server (7):** health, security headers, instant verdict with stage, 400 and 413 errors, and the rate limit.
