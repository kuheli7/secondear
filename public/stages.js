// The four steps of a scam "hook". Shared by the server (lib/) and the browser.
// No browser globals here, so Node can import it too.

export const STAGES = [
  { key: "CONTACT", label: "Contact", hint: "They reach you with a story" },
  { key: "FEAR", label: "Fear", hint: "They scare or tempt you" },
  { key: "ISOLATION", label: "Isolation", hint: "They rush you and cut you off" },
  { key: "PAYMENT", label: "Payment", hint: "They ask for money or codes" }
];

export const STAGE_KEYS = STAGES.map(s => s.key);

/** Position of a stage (0-3), or -1 if unknown or empty. */
export function stageIndex(key) {
  return STAGE_KEYS.indexOf(key);
}

/** The further of two stages. Null-safe: returns null only if neither is a stage. */
export function higherStage(a, b) {
  const ia = stageIndex(a);
  const ib = stageIndex(b);
  if (ia < 0 && ib < 0) return null;
  return ia >= ib ? a : b;
}
