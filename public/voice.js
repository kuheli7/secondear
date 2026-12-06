// Read-aloud player for SecondEar: tries Gemini TTS (/api/speak) and falls back
// to browser speechSynthesis while maintaining a live-mic echo guard.

/**
 * Create the verdict read-aloud controller.
 * @param {{
 *   button: HTMLButtonElement | null,
 *   isPanicHidden: () => boolean,
 *   getVerdictWord: () => string,
 *   getPanicTexts: () => { title: string, line: string },
 *   getDeviceId: () => string,
 *   getSessionToken?: () => Promise<string>,
 *   getLang: () => string,
 *   getLocale: () => string,
 *   tr: (key: string, fallback?: string) => string,
 *   onSpeakingChange: (speaking: boolean) => void
 * }} deps
 */
export function createVoicePlayer({
  button,
  isPanicHidden,
  getVerdictWord,
  getPanicTexts,
  getDeviceId,
  getSessionToken = async () => "",
  getLang,
  getLocale,
  tr,
  onSpeakingChange
}) {
  const voiceAudio = typeof Audio === "function" ? new Audio() : null;
  const voiceBlobs = new Map();
  let voiceUrl = null;
  let voiceRequest = null;
  let echoTimer = null;
  let voicesReady = null;
  let isSpeaking = false;

  function setVoiceLoading(loading) {
    if (!button) return;
    button.classList.toggle("loading", loading);
    if (loading) button.setAttribute("aria-busy", "true");
    else button.removeAttribute("aria-busy");
  }

  function startVoiceEchoGuard() {
    clearTimeout(echoTimer);
    isSpeaking = true;
    onSpeakingChange(true);
  }

  function endVoiceEchoGuard() {
    clearTimeout(echoTimer);
    echoTimer = setTimeout(() => {
      isSpeaking = false;
      onSpeakingChange(false);
    }, 400);
  }

  function stopVoiceAudio() {
    if (!voiceUrl || !voiceAudio) return;
    URL.revokeObjectURL(voiceUrl);
    voiceUrl = null;
    voiceAudio.pause();
    voiceAudio.removeAttribute("src");
  }

  if (voiceAudio) {
    voiceAudio.addEventListener("play", () => {
      if (!voiceUrl || voiceAudio.paused) return;
      startVoiceEchoGuard();
      setVoiceLoading(false);
    });
    for (const event of ["ended", "pause", "error"]) {
      voiceAudio.addEventListener(event, () => {
        if (voiceUrl && (voiceAudio.paused || voiceAudio.ended || voiceAudio.error)) endVoiceEchoGuard();
      });
    }

    const unlockVoiceAudio = () => {
      if (voiceUrl) return;
      // Play silence on the first gesture to unlock the shared player (allowed by CSP blob media).
      const wav = atob("UklGRjQAAABXQVZFZm10IBAAAAABAAEAwF0AAIC7AAACABAAZGF0YRAAAAAAAAAAAAAAAAAAAAAAAAAA");
      const silentUrl = URL.createObjectURL(new Blob([Uint8Array.from(wav, c => c.charCodeAt(0))], { type: "audio/wav" }));
      voiceAudio.src = silentUrl;
      const release = () => {
        if (voiceAudio.src === silentUrl) {
          voiceAudio.pause();
          voiceAudio.removeAttribute("src");
        }
        URL.revokeObjectURL(silentUrl);
      };
      voiceAudio.play().then(release, release);
    };

    document.addEventListener("pointerdown", event => {
      if (event.pointerType === "mouse") unlockVoiceAudio();
      else document.addEventListener("click", unlockVoiceAudio, { capture: true, once: true });
    }, { once: true });
  }

  async function fetchVoice(body, request) {
    const token = await getSessionToken().catch(() => "");
    const timer = setTimeout(() => request.abort(), 7000);
    try {
      const headers = { "Content-Type": "application/json", "X-Device-Id": getDeviceId() };
      if (token) headers["X-Session-Token"] = token;
      const res = await fetch("/api/speak", {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: request.signal
      });
      if (!res.ok) throw new Error("Voice unavailable");
      return await res.blob();
    } finally {
      clearTimeout(timer);
    }
  }

  async function speakWithBrowser(text, locale, request) {
    const synth = window.speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance !== "function") return;
    try {
      let voices = synth.getVoices();
      if (!voices.length) {
        voicesReady ||= new Promise(resolve => {
          const ready = () => {
            clearTimeout(timer);
            synth.removeEventListener("voiceschanged", ready);
            resolve();
          };
          const timer = setTimeout(ready, 500);
          synth.addEventListener("voiceschanged", ready, { once: true });
        });
        await voicesReady;
        voices = synth.getVoices();
      }
      if (voiceRequest !== request) return;

      const lang = locale.toLowerCase();
      const prefix = lang.split("-")[0];
      const matching = voices.filter(v => v.lang.toLowerCase().split("-")[0] === prefix);
      const preferred = matching.filter(v => /natural|neural|google|online|premium/i.test(v.name));
      const candidates = preferred.length ? preferred : matching;
      const voice = candidates.find(v => v.lang.toLowerCase() === lang) || candidates[0];
      const sentences = text.match(/[^.!?।]*[.!?।]+["'”’)]*|[^.!?।]+/gu) || [];
      for (const sentence of sentences) {
        if (!sentence.trim()) continue;
        const utterance = new SpeechSynthesisUtterance(sentence.trim());
        if (voice) utterance.voice = voice;
        utterance.lang = locale;
        utterance.rate = 0.95;
        utterance.pitch = 1;
        utterance.onstart = () => { if (voiceRequest === request) startVoiceEchoGuard(); };
        utterance.onend = utterance.onerror = () => { if (voiceRequest === request) endVoiceEchoGuard(); };
        synth.speak(utterance);
      }
    } catch {
      // Speech synthesis may be unavailable even when its API is present.
    }
  }

  return async function speak(a) {
    if (!a) return;
    voiceRequest?.abort();
    const request = new AbortController();
    voiceRequest = request;
    stopVoiceAudio();
    window.speechSynthesis?.cancel();
    if (isSpeaking) endVoiceEchoGuard();
    setVoiceLoading(false);

    const panicHidden = isPanicHidden();
    const panicTexts = panicHidden ? null : getPanicTexts();
    const parts = panicHidden
      ? [getVerdictWord(), a.headline]
      : [panicTexts.title, panicTexts.line];
    if (panicHidden && a.verdict !== "LOOKS_SAFE") {
      if (a.say_this) parts.push(`${tr("say_hangup_label", "Say this, then hang up")}: ${a.say_this}`);
      if (a.next_move) parts.push(`${tr("next_ask_label", "What they will ask next")}: ${a.next_move}`);
    }
    const rawText = parts.filter(Boolean).join(" ").trim();
    const text = rawText.length > 700 ? rawText.slice(0, 699).replace(/\s+\S*$/, "").trim() || rawText.slice(0, 700) : rawText;
    if (!text) return;
    const lang = getLang();
    const locale = getLocale();
    const tone = a.verdict === "STOP" ? "urgent" : "calm";

    if (voiceAudio && navigator.onLine) {
      const key = `${lang}|${tone}|${text}`;
      setVoiceLoading(true);
      try {
        const blob = voiceBlobs.get(key) || await fetchVoice({ text, lang, tone }, request);
        if (voiceRequest !== request) return;
        voiceUrl = URL.createObjectURL(blob);
        voiceAudio.src = voiceUrl;
        await voiceAudio.play();
        if (voiceRequest !== request) return;
        voiceBlobs.delete(key);
        voiceBlobs.set(key, blob);
        if (voiceBlobs.size > 5) voiceBlobs.delete(voiceBlobs.keys().next().value);
        return;
      } catch {
        if (voiceRequest !== request) return;
        stopVoiceAudio();
        if (isSpeaking) endVoiceEchoGuard();
      } finally {
        if (voiceRequest === request) setVoiceLoading(false);
      }
    }
    await speakWithBrowser(text, locale, request);
  };
}
