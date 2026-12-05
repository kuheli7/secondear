# SecondEar

**A calm AI second opinion for people who are being pressured by a scam, right now.**

Built for PromptWars x Quad Bengaluru 2026: *Fraud Shield: Fighting AI-Powered Scams*.
Stage chosen: **The Hook**, the moment a scammer builds panic and trust and pushes the victim to act.

**Live app:** https://secondear-1097141934092.asia-south1.run.app

## The problem

Scams in India no longer look like scams. A "CBI officer" on video call says you are under *digital arrest*. A "bank" SMS says your KYC expired. A voice that sounds exactly like your son says he had an accident. The people hit hardest are elderly parents, first-time smartphone users, students and job seekers. They are scared and rushed, and they have nobody to ask while the caller is still on the line.

## What SecondEar does

**Try the demo first:** tap **Watch it catch a fake police call** on the live app. A scripted fake "CBI" call streams in line by line, and the verdict climbs from CAREFUL to STOP while the call is still going. No microphone needed.

1. **Paste, screenshot or listen.** Paste the SMS or WhatsApp message, upload a screenshot, or tap **Listen to a call**, put the call on speaker, and SecondEar transcribes it live in the browser.
2. **Instant verdict.** A big **STOP / CAREFUL / LOOKS OK** appears in under a second from an offline red-flag engine, then Gemini refines it with a deeper reading.
3. **What they will ask you next.** Scam calls follow scripts. SecondEar predicts the scammer's next demand (for example "move your savings to a safe RBI account") so the victim is prepared before the pressure comes.
4. **Scam stage bar.** Every scam follows the same path: **Contact → Fear → Cut off → Payment**. A four-step bar on the verdict shows how far the scammer has got, and it moves forward live during a call or the demo. "Payment" means they are about to ask for money, so hang up now.
5. **Say this, then hang up.** The exact words to end the conversation safely.
6. **Why**, with the scammer's own words highlighted, and **What to do now** steps (folded away until tapped, to keep the screen calm).
7. **Trusted family circle.** Save up to 8 family numbers in order. On a STOP verdict: one big "Call Riya" button, "No answer? Call Aman" buttons for the next people, a "Tell everyone" SMS, and a family code word reminder for cloned-voice scams. Call 1930 (National Cyber Crime Helpline) is always one tap away.
8. **Read aloud** in an Indian English voice for people who struggle to read small text.

## Built for people who are not tech-savvy

- Atkinson Hyperlegible typeface (designed by the Braille Institute for low-vision readers), large text (19px base), a calm muted road-sign palette with AA contrast, a traffic-signal verdict anyone can read, and buttons at least 44px tall.
- Plain words, no jargon, no blame.
- Full keyboard support, a skip link, visible focus rings, `aria-live` results, a labelled risk meter, and `prefers-reduced-motion` support.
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
                           │   two fast models raced, first valid answer wins
                           ├─ normalise + clamp the model output
                           ├─ safety floor: offline engine can raise, never lower, the verdict
                           └─ offline fallback if Gemini is unavailable
```

**Why both AI and rules?** Gemini understands context, screenshots and new scam scripts. The rule engine is instant, works when the network is bad, and guarantees that hard red flags (an OTP request, AnyDesk, "safe account", "digital arrest") can never be marked safe, even if the model is fooled.

## Google services used

- **Gemini API** (`@google/genai`, Interactions API) with JSON schema structured output and image understanding for screenshots. Models: `gemini-3.1-flash-lite` and `gemini-3.5-flash-lite`, raced in parallel.
- **Google Cloud Run** (asia-south1, Mumbai) for hosting, built from source with Cloud Build.
- **Google Fonts** for Atkinson Hyperlegible, a typeface made for low-vision readers.

## Security and privacy

- The Gemini key stays on the server as an environment variable. It is never sent to the browser or committed.
- Prompt-injection defence: scam content is wrapped in `<content>` tags and the system instruction tells the model to treat it as data only. There is a test for this.
- Strict Content-Security-Policy (no inline scripts), `X-Frame-Options: DENY`, `nosniff`, and no referrer.
- Input limits: 6,000 characters of text, PNG/JPG/WEBP images up to 4 MB, base64 checked.
- Per-IP rate limit (60 checks per minute, so shared venue Wi-Fi still works).
- `store: false` on every Gemini call. SecondEar saves no messages or recordings. Live listening uses the browser's built-in speech service; no audio is sent to the SecondEar server. The trusted contact stays in the browser's localStorage only.

## Run it locally

```bash
npm install
cp .env.example .env   # then add your Gemini key
npm start            # http://localhost:8080
npm test             # 29 unit tests (node:test)
```

Without a key, the app still runs using the offline engine.

## Deploy

```bash
gcloud run deploy secondear --source . --region asia-south1 \
  --allow-unauthenticated --env-vars-file env.yaml
```

## Project layout

```
server.js          Express app, security headers, routes
lib/analyze.js     Gemini call, model race, fallback
lib/rules.js       Offline red-flag engine and scam playbook (India-specific)
lib/schema.js      JSON schema, output normaliser, safety floor
lib/validate.js    Input validation and rate limiter
public/            Front end (index.html, styles.css, app.js)
test/              Unit tests
```

## Tests

`npm test` runs 29 tests that cover scam detection (digital arrest, OTP requests vs genuine bank OTP SMS, jobs, a safe message), model output normalisation, the safety floor, input validation, the rate limiter, the Gemini success path, the offline fallback, and prompt-injection wrapping.
