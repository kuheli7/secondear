// JSON schema sent to Gemini, and a strict normaliser for whatever comes back.
import { NEVER_DO, GENERAL_STEPS, SCAM_TYPES, PLAYBOOK, clarifierFor } from "./rules.js";
import { STAGE_KEYS } from "../public/stages.js";

export const VERDICTS = ["STOP", "CAREFUL", "LOOKS_SAFE"];
export const SCAM_KEYS = Object.keys(SCAM_TYPES);

export const RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    verdict: { type: "string", enum: VERDICTS },
    risk_score: { type: "integer", description: "0 = clearly safe, 100 = certain scam" },
    scam_type: { type: "string", description: "Short name of the scam type, or 'No clear scam signs'" },
    headline: { type: "string", description: "One calm sentence, max 14 words, telling the person what this is and what to do" },
    red_flags: {
      type: "array",
      maxItems: 4,
      items: {
        type: "object",
        properties: {
          quote: { type: "string", description: "Exact words copied from the message or call" },
          meaning: { type: "string", description: "Why this is a warning sign, in simple words, max 25 words" }
        },
        required: ["quote", "meaning"]
      }
    },
    next_move: { type: "string", description: "What the scammer will most likely ask for next, based on how this scam script usually goes" },
    say_this: { type: "string", description: "Exact words the person can say or reply to end the conversation safely" },
    do_now: { type: "array", maxItems: 3, items: { type: "string" }, description: "Up to 3 short actions, most important first" },
    never_do: { type: "string", description: "The one thing they must not do" },
    stage: { type: "string", enum: [...STAGE_KEYS, "NONE"], description: "How far the scam has gone: CONTACT, FEAR, ISOLATION or PAYMENT (the furthest reached), or NONE if safe" },
    scam_key: { type: "string", enum: SCAM_KEYS, description: "Closest scam category" },
    extracted_text: { type: "string", description: "If a screenshot or audio clip was given: its readable text or key spoken transcript copied accurately, max 800 characters. Otherwise an empty string." },
    clarifier: {
      type: "object",
      description: "Only when verdict is CAREFUL: one short Yes/No question to resolve uncertainty",
      properties: {
        question: { type: "string" },
        yes_verdict: { type: "string", enum: VERDICTS },
        yes_note: { type: "string" },
        no_verdict: { type: "string", enum: VERDICTS },
        no_note: { type: "string" }
      },
      required: ["question", "yes_verdict", "yes_note", "no_verdict", "no_note"]
    }
  },
  required: ["verdict", "risk_score", "scam_type", "headline", "red_flags", "next_move", "say_this", "do_now", "never_do"]
};

const clampStr = (v, max, fallback = "") =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, max) : fallback;

function normalizeClarifier(raw, verdict) {
  if (verdict !== "CAREFUL" || !raw || typeof raw !== "object") return null;
  const question = clampStr(raw.question, 160);
  const yesNote = clampStr(raw.yes_note, 220);
  const noNote = clampStr(raw.no_note, 220);
  if (!question || !yesNote || !noNote) return null;
  return {
    question,
    yes_verdict: VERDICTS.includes(raw.yes_verdict) ? raw.yes_verdict : "CAREFUL",
    yes_note: yesNote,
    no_verdict: VERDICTS.includes(raw.no_verdict) ? raw.no_verdict : "STOP",
    no_note: noNote
  };
}

/**
 * Turn untrusted model output into a safe, complete answer object.
 * Throws if the output is not usable JSON with a valid verdict.
 */
export function normalizeAnswer(raw) {
  const obj = typeof raw === "string" ? JSON.parse(raw) : raw;
  if (!obj || typeof obj !== "object") throw new Error("Answer is not an object");
  if (!VERDICTS.includes(obj.verdict)) throw new Error("Answer has no valid verdict");

  const score = Number.isFinite(Number(obj.risk_score)) ? Math.round(Number(obj.risk_score)) : 50;
  const flags = Array.isArray(obj.red_flags) ? obj.red_flags : [];
  const steps = (Array.isArray(obj.do_now) ? obj.do_now : []).map(s => clampStr(s, 160)).filter(Boolean).slice(0, 3);

  return {
    verdict: obj.verdict,
    risk_score: Math.max(0, Math.min(100, score)),
    scam_type: clampStr(obj.scam_type, 80, "Possible scam"),
    headline: clampStr(obj.headline, 160, "Please be careful."),
    red_flags: flags
      .filter(f => f && typeof f === "object")
      .slice(0, 4)
      .map(f => ({ quote: clampStr(f.quote, 140), meaning: clampStr(f.meaning, 220) }))
      .filter(f => f.quote || f.meaning),
    next_move: clampStr(obj.next_move, 300),
    say_this: clampStr(obj.say_this, 240),
    do_now: steps.length ? steps : GENERAL_STEPS,
    never_do: clampStr(obj.never_do, 200, NEVER_DO),
    // Optional fields: invalid values become null so analyze() can fall back to the offline engine.
    stage: STAGE_KEYS.includes(obj.stage) ? obj.stage : null,
    scam_key: SCAM_KEYS.includes(obj.scam_key) ? obj.scam_key : null,
    extracted_text: clampStr(obj.extracted_text, 800),
    clarifier: normalizeClarifier(obj.clarifier, obj.verdict)
  };
}

const RANK = { LOOKS_SAFE: 0, CAREFUL: 1, STOP: 2 };

/**
 * Safety floor: never let the model call something safe when the offline
 * engine found a hard red flag (OTP request, remote-access app, "safe account").
 */
export function applySafetyFloor(answer, scan) {
  // Only strong offline evidence overrides the model, so normal family news is not flagged.
  if (!scan || scan.verdict !== "STOP") return answer;
  const floor = scan.hard_flag ? "STOP" : "CAREFUL";
  if (RANK[answer.verdict] >= RANK[floor]) return answer;
  // The model was fooled, so none of its advice can be trusted: use the offline playbook.
  const play = PLAYBOOK[scan.scam_key] || PLAYBOOK.OTHER;
  return {
    ...answer,
    verdict: floor,
    risk_score: Math.max(answer.risk_score, scan.risk_score),
    scam_type: scan.scam_type,
    scam_key: scan.scam_key,
    headline: floor === "STOP"
      ? "This has a serious warning sign. Stop and do not share anything."
      : "Some warning signs. Do not pay or share anything yet.",
    red_flags: scan.red_flags.length ? scan.red_flags : answer.red_flags,
    next_move: play.next_move,
    say_this: play.say_this,
    do_now: GENERAL_STEPS,
    never_do: NEVER_DO,
    clarifier: floor === "CAREFUL" ? clarifierFor(scan.scam_key) : null
  };
}
