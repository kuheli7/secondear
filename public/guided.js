// "Not sure? Answer 3 questions": a check for someone with nothing to paste.
// No browser globals here, so Node can test it too.
// The three questions follow the scam stages: Fear, Cut off, Payment.

export const QUESTIONS = [
  { key: "fear", stage: "FEAR" },
  { key: "secret", stage: "ISOLATION" },
  { key: "money", stage: "PAYMENT" }
];

const FLAG = {
  fear: "They are making you scared or rushed. Fear and hurry stop you from checking.",
  secret: "They want you alone and quiet. Real police, banks and offices never ask for secrecy.",
  money: "They want money, a code or an app. A real bank, police officer or office never asks for these on a call or chat."
};
const UNSURE = "You were not sure about this. Treat it as a warning sign until you have checked.";

const NEVER_DO = "Never share an OTP, PIN or UPI PIN, and never install an app that a caller asks for.";

/**
 * Turns three answers ("yes", "no" or "unsure") into an answer the result panel can show.
 * Three questions cannot prove a call is safe, so the mildest verdict is CAREFUL, never LOOKS_SAFE.
 */
export function guidedAnswer(answers = {}) {
  const value = key => (["yes", "no", "unsure"].includes(answers[key]) ? answers[key] : "unsure");
  const yes = QUESTIONS.filter(q => value(q.key) === "yes");
  const unsure = QUESTIONS.filter(q => value(q.key) === "unsure");
  const stop = value("money") === "yes" || yes.length >= 2;
  // The stage bar shows the furthest step the user said yes to.
  const stage = yes.length ? yes[yes.length - 1].stage : null;

  const red_flags = [
    ...yes.map(q => ({ quote: "", meaning: FLAG[q.key] })),
    ...unsure.map(() => ({ quote: "", meaning: UNSURE })).slice(0, 1)
  ];

  if (stop) {
    return {
      verdict: "STOP",
      risk_score: 90,
      scam_type: "Scam signs from your answers",
      headline: "What you describe is how scams work. Stop now, before any money or code is shared.",
      red_flags,
      next_move: value("money") === "yes"
        ? "They will push you to pay or read out the code right now, before you can check with anyone."
        : "They will keep the pressure on and then ask for money or a code to make the problem go away.",
      say_this: "I will call the official number myself. Goodbye.",
      do_now: [
        "Hang up or stop replying now.",
        "Call the bank or office yourself, on the number on your card or their official website.",
        "Tell someone in your family what happened."
      ],
      never_do: NEVER_DO,
      stage
    };
  }

  if (yes.length || unsure.length) {
    return {
      verdict: "CAREFUL",
      risk_score: 45,
      scam_type: "Warning signs from your answers",
      headline: "Something here is a warning sign. Do not act until you have checked it yourself.",
      red_flags,
      next_move: "If it is a scam, they will soon ask you to pay, share a code or keep it secret.",
      say_this: "Let me check this myself first. I will call the official number.",
      do_now: [
        "Do not pay, share a code or install anything yet.",
        "Check with the official number yourself, not the one they gave you.",
        "Ask someone in your family before you act."
      ],
      never_do: NEVER_DO,
      stage
    };
  }

  // All "no": still careful, because the next message can change everything.
  return {
    verdict: "CAREFUL",
    risk_score: 20,
    scam_type: "No warning signs from your answers",
    headline: "No warning signs from your answers. If they ask for money, a code or secrecy, stop.",
    red_flags: [{ quote: "", meaning: "Nothing you described is a common scam sign yet. Scams often start friendly and turn later." }],
    next_move: "If it is a scam, the next step is a request for money, a code or secrecy. Stop if that happens.",
    say_this: "Let me check this myself first. I will call you back.",
    do_now: [
      "Paste the message or put the call on speaker for a full check.",
      "Do not pay, share a code or install anything they ask for.",
      "If anything feels wrong, ask someone in your family."
    ],
    never_do: NEVER_DO,
    stage: null
  };
}
