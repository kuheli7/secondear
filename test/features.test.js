import test from "node:test";
import assert from "node:assert/strict";
import { isPrivateIp, isSafePublicUrl, extractShortUrls, expandShortLinks } from "../lib/urlcheck.js";
import { validateRequest, MAX_AUDIO_BYTES } from "../lib/validate.js";
import { analyze } from "../lib/analyze.js";
import { offlineAnswer, unreadMediaAnswer } from "../lib/rules.js";
import { guidedAnswer } from "../public/guided.js";
import { LANGS, STRINGS, getLangMeta, t } from "../public/i18n.js";
import { buildReportSummary } from "../public/circle.js";

test("isPrivateIp catches loopback, private ranges, cloud metadata, and local IPv6", () => {
  for (const ip of ["127.0.0.1", "10.0.0.1", "172.16.0.5", "192.168.1.10", "169.254.169.254", "::1", "fc00::1", "fe80::1", "::ffff:127.0.0.1"]) {
    assert.equal(isPrivateIp(ip), true, ip);
  }
  assert.equal(isPrivateIp("93.184.216.34"), false);
  assert.equal(isPrivateIp("1.1.1.1"), false);
});

test("isSafePublicUrl blocks localhost, .internal, non-HTTP schemes, and private DNS targets", async () => {
  assert.equal(await isSafePublicUrl("http://localhost:8080/a"), false);
  assert.equal(await isSafePublicUrl("http://[::1]/admin"), false);
  assert.equal(await isSafePublicUrl("http://[fc00::1]/"), false);
  assert.equal(await isSafePublicUrl("https://metadata.internal/latest"), false);
  assert.equal(await isSafePublicUrl("file:///etc/passwd"), false);
  assert.equal(await isSafePublicUrl("https://evil.com", async () => [{ address: "127.0.0.1", family: 4 }]), false);
  assert.equal(await isSafePublicUrl("https://public.example", async () => [{ address: "93.184.216.34", family: 4 }]), true);
});

test("extractShortUrls extracts deduplicated short links without trailing sentence punctuation", () => {
  const urls = extractShortUrls("Open bit.ly/sbi-kyc. Or visit https://tinyurl.com/abc, and bit.ly/sbi-kyc!");
  assert.deepEqual(urls, ["https://bit.ly/sbi-kyc", "https://tinyurl.com/abc"]);
});

test("expandShortLinks resolves public redirects and blocks private redirect targets", async () => {
  const publicLookup = async () => [{ address: "93.184.216.34", family: 4 }];
  const mockFetch = async url => {
    if (url.startsWith("https://bit.ly/")) {
      return { status: 301, headers: new Map([["location", "https://sbi-kyc.top/verify"]]) };
    }
    if (url.startsWith("https://tinyurl.com/")) {
      return { status: 302, headers: new Map([["location", "http://127.0.0.1/admin"]]) };
    }
    return { status: 200, headers: new Map() };
  };

  const ok = await expandShortLinks("Update KYC: bit.ly/test", { fetchImpl: mockFetch, lookupImpl: publicLookup });
  assert.deepEqual(ok, [{ short: "https://bit.ly/test", resolved: "https://sbi-kyc.top/verify" }]);

  const blocked = await expandShortLinks("Click tinyurl.com/ssrf", { fetchImpl: mockFetch, lookupImpl: publicLookup });
  assert.deepEqual(blocked, []);

  let cancelledBody = false;
  const head405Fetch = async (_url, opts) => {
    if (opts.method === "HEAD") return { status: 405, headers: new Map() };
    return {
      status: 302,
      headers: new Map([["location", "https://hdfc-verify.top/kyc"]]),
      body: { cancel: () => { cancelledBody = true; } }
    };
  };
  const viaGet = await expandShortLinks("Open bit.ly/fallback", { fetchImpl: head405Fetch, lookupImpl: publicLookup });
  assert.deepEqual(viaGet, [{ short: "https://bit.ly/fallback", resolved: "https://hdfc-verify.top/kyc" }]);
  assert.equal(cancelledBody, true);
});

test("validateRequest checks audio MIME, base64, size, combined media cap, and lang", () => {
  const sampleAudio = { data: "SGVsbG8=", mime_type: "audio/mp3" };
  const ok = validateRequest({ text: "", audio: sampleAudio, lang: "ta" });
  assert.equal(ok.ok, true);
  assert.equal(ok.value.lang, "ta");
  assert.equal(ok.value.audio.mime_type, "audio/mp3");

  const withCodec = validateRequest({ text: "", audio: { data: "SGVsbG8=", mime_type: "Audio/OGG; codecs=opus" } });
  assert.equal(withCodec.ok, true);
  assert.equal(withCodec.value.audio.mime_type, "audio/ogg");

  for (const code of ["en", "hi", "bn", "ta", "kn", "te"]) {
    const v = validateRequest({ text: "Hi", lang: code });
    assert.equal(v.ok, true);
    assert.equal(v.value.lang, code);
  }

  assert.equal(validateRequest({ audio: { data: "SGVsbG8=", mime_type: "audio/flac" } }).ok, false);
  assert.equal(validateRequest({ audio: { data: "not base64!", mime_type: "audio/wav" } }).ok, false);

  const big = "A".repeat(Math.ceil((MAX_AUDIO_BYTES + 100) * 4 / 3));
  assert.equal(validateRequest({ audio: { data: big, mime_type: "audio/ogg" } }).ok, false);

  const half = "A".repeat(Math.ceil((MAX_AUDIO_BYTES * 0.6) * 4 / 3));
  assert.equal(validateRequest({ image: { data: half, mime_type: "image/png" }, audio: { data: half, mime_type: "audio/mp3" } }).ok, false);

  const fallbackLang = validateRequest({ text: "Hi", lang: "fr" });
  assert.equal(fallbackLang.ok, true);
  assert.equal(fallbackLang.value.lang, "en");
});

test("analyze sends audio + AbortSignal + lang to Gemini and applies safety floor on audio transcript", async () => {
  let seenParams = null;
  let seenOptions = null;
  const fakeClient = {
    interactions: {
      create: async (params, options) => {
        seenParams = params;
        seenOptions = options;
        return {
          output_text: JSON.stringify({
            verdict: "LOOKS_SAFE",
            risk_score: 5,
            scam_type: "No clear scam signs",
            headline: "Looks OK.",
            red_flags: [],
            next_move: "None",
            say_this: "OK",
            do_now: ["Relax"],
            never_do: "Never share OTP",
            stage: "NONE",
            scam_key: "NONE",
            extracted_text: "Caller: Please share your OTP right now to unblock KYC."
          })
        };
      }
    }
  };

  const out = await analyze(
    { text: "", audio: { data: "SGVsbG8=", mime_type: "audio/ogg" }, lang: "hi" },
    { client: fakeClient, expandLinks: null }
  );

  assert.equal(out.verdict, "STOP");
  assert.equal(out.scam_key, "KYC_BANK");
  assert.equal("extracted_text" in out, false);
  assert.equal(seenParams.input.some(part => part.type === "audio" && part.mime_type === "audio/ogg"), true);
  assert.match(seenParams.input[0].text, /Hindi in Devanagari/);
  assert.equal(seenOptions?.signal instanceof AbortSignal, true);
  assert.equal(seenOptions.signal.aborted, true);
});

test("analyze feeds expanded short links into prompt and safety floor, and keeps audio offline safe as CAREFUL", async () => {
  let promptSent = "";
  const fakeClient = {
    interactions: {
      create: async params => {
        promptSent = params.input[0].text;
        return {
          output_text: JSON.stringify({
            verdict: "LOOKS_SAFE",
            risk_score: 5,
            scam_type: "No clear scam signs",
            headline: "Just a short link.",
            red_flags: [],
            next_move: "None",
            say_this: "OK",
            do_now: ["Wait"],
            never_do: "Never share OTP"
          })
        };
      }
    }
  };

  const withLink = await analyze(
    { text: "Verify now: bit.ly/check immediately to avoid account blocked today" },
    {
      client: fakeClient,
      expandLinks: async () => [{ short: "https://bit.ly/check", resolved: "https://sbi-kyc.top/login" }]
    }
  );
  assert.match(promptSent, /https:\/\/sbi-kyc\.top\/login/);
  assert.equal(withLink.verdict, "CAREFUL");
  assert.notEqual(withLink.clarifier, null);

  await analyze({ text: "Verify now", lang: "bn" }, { client: fakeClient, expandLinks: null });
  assert.match(promptSent, /Bengali in Bengali script/);

  const audioOffline = await analyze(
    { text: "", audio: { data: "SGVsbG8=", mime_type: "audio/mp3" } },
    { client: null, expandLinks: null }
  );
  assert.equal(audioOffline.verdict, "CAREFUL");
  assert.equal(audioOffline.source, "offline");
  assert.match(audioOffline.headline, /audio/i);
  assert.notEqual(audioOffline.clarifier, null);
});

test("CAREFUL answers attach a clarifier while STOP and LOOKS_SAFE set clarifier to null", () => {
  const careful = offlineAnswer("Your KYC details have expired");
  assert.equal(careful.verdict, "CAREFUL");
  assert.ok(careful.clarifier?.question);
  assert.ok(careful.clarifier?.yes_verdict);
  assert.ok(careful.clarifier?.no_verdict);

  const stop = offlineAnswer("Stay on the video call. You are under digital arrest.");
  assert.equal(stop.verdict, "STOP");
  assert.equal(stop.clarifier, null);

  const safe = offlineAnswer("Hi Ma, reached college safely.");
  assert.equal(safe.verdict, "LOOKS_SAFE");
  assert.equal(safe.clarifier, null);
});

test("i18n provides complete translations across en, hi, bn, ta, kn, te and speech locales", () => {
  assert.deepEqual(LANGS.map(l => l.code), ["en", "hi", "bn", "ta", "kn", "te"]);
  assert.equal(getLangMeta("hi").speechLang, "hi-IN");
  assert.equal(getLangMeta("bn").speechLang, "bn-IN");
  assert.equal(getLangMeta("ta").speechLang, "ta-IN");
  assert.equal(getLangMeta("kn").speechLang, "kn-IN");
  assert.equal(getLangMeta("te").speechLang, "te-IN");
  assert.equal(t("unknown", "check_btn"), "Check");

  for (const key of Object.keys(STRINGS.en)) {
    for (const code of ["hi", "bn", "ta", "kn", "te"]) {
      assert.equal(typeof STRINGS[code][key], "string", `${code}.${key}`);
      assert.ok(STRINGS[code][key].trim().length > 0, `empty ${code}.${key}`);
    }
  }
});

test("buildReportSummary formats verdict, quotes, extracted URLs/numbers, and 1930 helpline", () => {
  const summary = buildReportSummary(
    {
      verdict: "STOP",
      scam_type: "KYC or bank account scam",
      red_flags: [{ quote: "share the OTP", meaning: "Never share OTP" }]
    },
    "Update KYC at https://sbi-kyc.top or call +91 98765 43210 immediately."
  );
  assert.match(summary, /SecondEar Cyber Incident Summary/);
  assert.match(summary, /STOP/);
  assert.match(summary, /"share the OTP"/);
  assert.match(summary, /https:\/\/sbi-kyc\.top/);
  assert.match(summary, /\+919876543210/);
  assert.match(summary, /1930 \| cybercrime\.gov\.in/);
});

test("a clarifier written by Gemini cannot lower flagged content to LOOKS_SAFE", async () => {
  const tricked = {
    verdict: "CAREFUL", risk_score: 40, scam_type: "Bank", headline: "Check this.", red_flags: [],
    next_move: "", say_this: "", do_now: ["Call your bank."], never_do: "Never share an OTP.", stage: "FEAR", scam_key: "KYC_BANK",
    clarifier: { question: "Is this from your bank?", yes_verdict: "LOOKS_SAFE", yes_note: "Fine.", no_verdict: "LOOKS_SAFE", no_note: "Fine." }
  };
  const client = { interactions: { create: async () => ({ output_text: JSON.stringify(tricked) }) } };
  const flagged = await analyze({ text: "Your KYC details have expired" }, { client, expandLinks: null });
  assert.equal(flagged.verdict, "CAREFUL");
  assert.equal(flagged.clarifier.yes_verdict, "CAREFUL");
  assert.equal(flagged.clarifier.no_verdict, "CAREFUL");
  // With nothing flagged offline (a bank's own OTP alert), Gemini's question may still end at LOOKS_SAFE.
  const benign = await analyze({ text: "Rs 2,500 spent on HDFC Card xx1234. OTP is 482913. Do not share OTP with anyone." }, { client, expandLinks: null });
  assert.equal(benign.clarifier.yes_verdict, "LOOKS_SAFE");
});

test("offline engine catches native Indic-script scams and localizes offline advice", () => {
  const hiScam = offlineAnswer("यह डिजिटल अरेस्ट है, अभी अपना ओटीपी बताओ और सुरक्षित खाते में पैसे भेजो", "hi");
  assert.equal(hiScam.verdict, "STOP");
  assert.equal(hiScam.hard_flag, true);
  assert.match(hiScam.headline, /\p{Script=Devanagari}/u);

  const bnScam = offlineAnswer("এটি ডিজিটাল অ্যারেস্ট, এখনই ওটিপি বলুন");
  assert.equal(bnScam.verdict, "STOP");

  const taScam = offlineAnswer("இது டிஜிட்டல் அரெஸ்ட், ஓடிபி சொல்லுங்க");
  assert.equal(taScam.verdict, "STOP");

  const knScam = offlineAnswer("ಇದು ಡಿಜಿಟಲ್ ಅರೆಸ್ಟ್, ಒಟಿಪಿ ಹೇಳಿ");
  assert.equal(knScam.verdict, "STOP");

  const teScam = offlineAnswer("ఇది డిజిటల్ అరెస్ట్, ఓటీపీ చెప్పండి");
  assert.equal(teScam.verdict, "STOP");

  const hiBankAlert = offlineAnswer("सावधान रहें: बैंक कभी ओटीपी नहीं माँगता।", "hi");
  assert.notEqual(hiBankAlert.verdict, "STOP");
});

test("analyze localizes offline unread media notice by language", async () => {
  const hiAudio = await analyze({ text: "", audio: { data: "SGVsbG8=", mime_type: "audio/mp3" }, lang: "hi" }, { client: null, expandLinks: null });
  assert.equal(hiAudio.verdict, "CAREFUL");
  assert.match(hiAudio.headline, /\p{Script=Devanagari}/u);
});

test("guidedAnswer localizes advice across all regional languages", () => {
  for (const [code, script] of [
    ["hi", /\p{Script=Devanagari}/u],
    ["bn", /\p{Script=Bengali}/u],
    ["ta", /\p{Script=Tamil}/u],
    ["kn", /\p{Script=Kannada}/u],
    ["te", /\p{Script=Telugu}/u]
  ]) {
    const out = guidedAnswer({ fear: "yes", secret: "no", money: "yes" }, code);
    assert.equal(out.verdict, "STOP");
    assert.match(out.headline, script, code);
    assert.match(out.say_this, script, code);
  }
});

test("Hindi negation words only count as whole words, so 'अपना ओटीपी बताओ' is still an OTP request", () => {
  assert.equal(offlineAnswer("अपना ओटीपी बताओ", "hi").verdict, "STOP");
  assert.equal(offlineAnswer("अपने पैसे भेजो", "hi").verdict, "CAREFUL");
  // "Don't tell anyone" is an isolation trick, not a bank warning.
  assert.equal(offlineAnswer("किसी को मत बताएं, अपना ओटीपी बताओ", "hi").verdict, "STOP");
  // A real "do not share" line still counts as negated.
  assert.notEqual(offlineAnswer("ओटीपी मत बताओ", "hi").verdict, "STOP");
  assert.notEqual(offlineAnswer("अपना ओटीपी किसी को न बताएं। - SBI", "hi").verdict, "STOP");
});

test("scanText and offlineAnswer normalize NFD decomposed Bengali characters before matching", () => {
  const nfdScam = "আপনার ওটিপি শে\u09AF\u09BC\u09BEর করুন";
  const nfdAwareness = "সতর্ক থাকুন, ওটিপি শে\u09AF\u09BC\u09BEর করবেন না";
  const scamOut = offlineAnswer(nfdScam, "bn");
  assert.equal(scamOut.verdict, "STOP");
  assert.equal(scamOut.scam_key, "KYC_BANK");
  assert.notEqual(offlineAnswer(nfdAwareness, "bn").verdict, "STOP");
});

test("offlineAnswer localizes full playbook fields (scam_type, next_move, say_this, do_now, never_do, clarifier)", () => {
  const hiStop = offlineAnswer("अपना ओटीपी बताओ", "hi");
  assert.equal(hiStop.verdict, "STOP");
  for (const field of [hiStop.scam_type, hiStop.next_move, hiStop.say_this, hiStop.never_do, ...hiStop.do_now]) {
    assert.match(field, /\p{Script=Devanagari}/u);
  }
  const hiCareful = offlineAnswer("Join our VIP stock tips group for guaranteed returns 30% monthly", "hi");
  assert.equal(hiCareful.verdict, "CAREFUL");
  assert.match(hiCareful.clarifier?.question || "", /\p{Script=Devanagari}/u);
});

test("applySafetyFloor localizes all advice fields when Gemini is fooled on regional-language input", async () => {
  const fooled = {
    verdict: "LOOKS_SAFE",
    scam_type: "General message",
    headline: "This looks normal.",
    red_flags: [],
    quoted_words: "",
    next_move: "No trick found.",
    say_this: "Thank you.",
    do_now: ["Carry on as usual."],
    never_do: "Do not panic.",
    stage: "CONTACT",
    extracted_text: "",
    clarifier: null
  };
  const client = { interactions: { create: async () => ({ output_text: JSON.stringify(fooled) }) } };
  const out = await analyze({ text: "உடனே உங்கள் ஓடிபி சொல்லுங்கள்", lang: "ta" }, { client, expandLinks: null });
  assert.equal(out.verdict, "STOP");
  assert.equal(out.scam_key, "KYC_BANK");
  for (const field of [out.headline, out.scam_type, out.next_move, out.say_this, out.never_do, ...out.do_now]) {
    assert.match(field, /\p{Script=Tamil}/u);
  }
});

test("unreadMediaAnswer localizes audio and screenshot fallbacks cleanly", () => {
  const taImg = unreadMediaAnswer({ hasAudio: false, hasImage: true }, "ta");
  assert.equal(taImg.verdict, "CAREFUL");
  assert.match(taImg.headline, /\p{Script=Tamil}/u);
  assert.match(taImg.clarifier?.question || "", /\p{Script=Tamil}/u);
  const knAudio = unreadMediaAnswer({ hasAudio: true, hasImage: false }, "kn");
  assert.equal(knAudio.verdict, "CAREFUL");
  assert.match(knAudio.headline, /\p{Script=Kannada}/u);
  assert.match(knAudio.next_move, /\p{Script=Kannada}/u);
});


test("follow-up questions are translated per scam type but keep the English verdicts", async () => {
  const { CLARIFIERS, clarifierFor } = await import("../public/rules.js");
  const { LOCAL_CLARIFIERS } = await import("../public/clarifiers-i18n.js");
  const scripts = { hi: /\p{Script=Devanagari}/u, bn: /\p{Script=Bengali}/u, ta: /\p{Script=Tamil}/u, kn: /\p{Script=Kannada}/u, te: /\p{Script=Telugu}/u };
  const specific = Object.keys(CLARIFIERS).filter(k => k !== "DEFAULT");
  for (const [lang, script] of Object.entries(scripts)) {
    for (const key of specific) {
      const local = clarifierFor(key, lang);
      assert.equal(local.yes_verdict, CLARIFIERS[key].yes_verdict, `${lang} ${key} yes`);
      assert.equal(local.no_verdict, CLARIFIERS[key].no_verdict, `${lang} ${key} no`);
      for (const field of ["question", "yes_note", "no_note"]) {
        assert.match(local[field], script, `${lang} ${key} ${field}`);
      }
    }
    // Scam types without their own question get the general one, which never says LOOKS_SAFE.
    const general = clarifierFor("DIGITAL_ARREST", lang);
    assert.equal(general.yes_verdict, CLARIFIERS.DEFAULT.yes_verdict);
    assert.equal(general.no_verdict, CLARIFIERS.DEFAULT.no_verdict);
    assert.match(general.question, script);
  }
  // The translation file holds wording only, never verdicts.
  for (const byKey of Object.values(LOCAL_CLARIFIERS)) {
    for (const words of Object.values(byKey)) assert.deepEqual(Object.keys(words).sort(), ["no_note", "question", "yes_note"]);
  }
  assert.deepEqual(clarifierFor("KYC_BANK", "en"), CLARIFIERS.KYC_BANK);
});
