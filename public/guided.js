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

// Translated advice for the 3-question check. English is the fallback.
const GUIDED_LOCALE = {
  hi: {
    stopType: "आपके जवाबों से स्कैम के संकेत",
    stopHeadline: "जो आपने बताया, ठगी ऐसे ही होती है। पैसे या कोड देने से पहले अभी रुकें।",
    stopSay: "मैं खुद आधिकारिक नंबर पर कॉल करके जाँच करूँगा। अलविदा।",
    carefulType: "आपके जवाबों से चेतावनी के संकेत",
    carefulHeadline: "इसमें चेतावनी के संकेत हैं। खुद जाँच किए बिना कुछ न करें।",
    carefulSay: "पहले मैं खुद आधिकारिक नंबर से इसकी पुष्टि करूँगा।",
    noneType: "आपके जवाबों में कोई चेतावनी संकेत नहीं",
    noneHeadline: "अभी कोई साफ़ संकेत नहीं, पर पैसे या OTP माँगें तो तुरंत रुकें।",
    doNow: ["अभी कॉल काट दें या जवाब देना बंद करें।", "आधिकारिक नंबर पर खुद कॉल करके पता करें।", "परिवार में किसी को बताएं।"]
  },
  bn: {
    stopType: "আপনার উত্তর থেকে প্রতারণার লক্ষণ",
    stopHeadline: "আপনি যা বলেছেন তা প্রতারণার ধরন। টাকা বা কোড দেওয়ার আগে এখনই থামুন।",
    stopSay: "আমি নিজেই অফিসিয়াল নম্বরে ফোন করে যাচাই করব। বিদায়।",
    carefulType: "আপনার উত্তর থেকে সতর্কবার্তা",
    carefulHeadline: "এখানে সতর্ক হওয়ার মতো লক্ষণ আছে। নিজে যাচাই না করে কিছু করবেন না।",
    carefulSay: "আগে আমি নিজে অফিসিয়াল নম্বর থেকে যাচাই করে নিই।",
    noneType: "আপনার উত্তরে কোনো সতর্কতা লক্ষণ নেই",
    noneHeadline: "এখনও স্পষ্ট লক্ষণ নেই, তবে টাকা বা কোড চাইলে থামবেন।",
    doNow: ["এখনই কল কেটে দিন বা উত্তর দেওয়া বন্ধ করুন।", "ব্যাংক বা অফিসের আসল নম্বরে নিজে কল করুন।", "পরিবারের কাউকে জানান।"]
  },
  ta: {
    stopType: "உங்கள் பதில்களில் மோசடி அறிகுறிகள்",
    stopHeadline: "நீங்கள் சொன்னது மோசடி போலவே உள்ளது. பணம் அல்லது குறியீடு தரும் முன் இப்போதே நிறுத்துங்கள்.",
    stopSay: "நானே அதிகாரப்பூர்வ எண்ணை அழைத்துச் சரிபார்க்கிறேன். வணக்கம்.",
    carefulType: "உங்கள் பதில்களில் எச்சரிக்கை அறிகுறிகள்",
    carefulHeadline: "இதில் எச்சரிக்கை அறிகுறி உள்ளது. நீங்களே சரிபார்க்காமல் எதுவும் செய்யாதீர்கள்.",
    carefulSay: "முதலில் நானே அதிகாரப்பூர்வ எண்ணில் சரிபார்க்கிறேன்.",
    noneType: "உங்கள் பதில்களில் எச்சரிக்கை அறிகுறி இல்லை",
    noneHeadline: "இப்போதைக்குத் தெளிவான அறிகுறி இல்லை, ஆனால் பணம்/OTP கேட்டால் நிறுத்துங்கள்.",
    doNow: ["இப்போதே அழைப்பைத் துண்டியுங்கள்.", "அதிகாரப்பூர்வ எண்ணுக்கு நீங்களே அழைத்துச் சரிபார்க்கவும்.", "குடும்பத்தினரிடம் சொல்லுங்கள்."]
  },
  kn: {
    stopType: "ನಿಮ್ಮ ಉತ್ತರಗಳಿಂದ ವಂಚನೆ ಲಕ್ಷಣಗಳು",
    stopHeadline: "ನೀವು ಹೇಳಿದ ರೀತಿ ವಂಚನೆಗೆ ಹೋಲುತ್ತದೆ. ಹಣ ಅಥವಾ ಕೋಡ್ ಕೊಡುವ ಮುನ್ನ ಈಗಲೇ ನಿಲ್ಲಿಸಿ.",
    stopSay: "ನಾನೇ ಅಧಿಕೃತ ಸಂಖ್ಯೆಗೆ ಕರೆ ಮಾಡಿ ಪರಿಶೀಲಿಸುತ್ತೇನೆ. ನಮಸ್ಕಾರ.",
    carefulType: "ನಿಮ್ಮ ಉತ್ತರಗಳಿಂದ ಎಚ್ಚರಿಕೆ ಲಕ್ಷಣಗಳು",
    carefulHeadline: "ಇದರಲ್ಲಿ ಎಚ್ಚರಿಕೆಯ ಸೂಚನೆ ಇದೆ. ನೀವೇ ಪರಿಶೀಲಿಸದೆ ಏನೂ ಮಾಡಬೇಡಿ.",
    carefulSay: "ಮೊದಲು ನಾನೇ ಅಧಿಕೃತ ಸಂಖ್ಯೆಯಿಂದ ಪರಿಶೀಲಿಸುತ್ತೇನೆ.",
    noneType: "ನಿಮ್ಮ ಉತ್ತರಗಳಲ್ಲಿ ಎಚ್ಚರಿಕೆ ಲಕ್ಷಣಗಳಿಲ್ಲ",
    noneHeadline: "ಈಗ ಸ್ಪಷ್ಟ ಲಕ್ಷಣಗಳಿಲ್ಲ, ಆದರೆ ಹಣ ಅಥವಾ ಕೋಡ್ ಕೇಳಿದರೆ ನಿಲ್ಲಿಸಿ.",
    doNow: ["ಈಗಲೇ ಕರೆ ಕತ್ತರಿಸಿ.", "ಅಧಿಕೃತ ಸಂಖ್ಯೆಗೆ ನೀವೇ ಕರೆ ಮಾಡಿ ಖಚಿತಪಡಿಸಿಕೊಳ್ಳಿ.", "ಕುಟುಂಬದವರಿಗೆ ತಿಳಿಸಿ."]
  },
  te: {
    stopType: "మీ సమాధానాల నుండి మోసం సంకేతాలు",
    stopHeadline: "మీరు చెప్పినది మోసంలా ఉంది. డబ్బు లేదా కోడ్ ఇచ్చే ముందు ఇప్పుడే ఆపండి.",
    stopSay: "నేనే స్వయంగా అధికారిక నంబర్‌కు కాల్ చేసి తనిఖీ చేస్తాను. నమస్కారం.",
    carefulType: "మీ సమాధానాల నుండి హెచ్చరిక సంకేతాలు",
    carefulHeadline: "ఇందులో హెచ్చరిక సంకేతం ఉంది. మీరు స్వయంగా తనిఖీ చేసే వరకు ఏమీ చేయకండి.",
    carefulSay: "ముందుగా నేనే అధికారిక నంబర్‌కు కాల్ చేసి తెలుసుకుంటాను.",
    noneType: "మీ సమాధానాల్లో హెచ్చరిక సంకేతాలు లేవు",
    noneHeadline: "ఇప్పుడైతే స్పష్టమైన సంకేతాలు లేవు, కానీ డబ్బు లేదా OTP అడిగితే ఆపండి.",
    doNow: ["ఇప్పుడే కాల్ కట్ చేయండి.", "మీరే స్వయంగా అధికారిక నంబర్‌కు కాల్ చేసి చూడండి.", "మీ కుటుంబ సభ్యులకు చెప్పండి."]
  }
};

/**
 * Turns three answers ("yes", "no" or "unsure") into an answer the result panel can show.
 * Three questions cannot prove a call is safe, so the mildest verdict is CAREFUL, never LOOKS_SAFE.
 */
export function guidedAnswer(answers = {}, lang = "en") {
  const value = key => (["yes", "no", "unsure"].includes(answers[key]) ? answers[key] : "unsure");
  const yes = QUESTIONS.filter(q => value(q.key) === "yes");
  const unsure = QUESTIONS.filter(q => value(q.key) === "unsure");
  const stop = value("money") === "yes" || yes.length >= 2;
  // The stage bar shows the furthest step the user said yes to.
  const stage = yes.length ? yes[yes.length - 1].stage : null;
  const loc = GUIDED_LOCALE[lang];

  const red_flags = [
    ...yes.map(q => ({ quote: "", meaning: FLAG[q.key] })),
    ...unsure.map(() => ({ quote: "", meaning: UNSURE })).slice(0, 1)
  ];

  if (stop) {
    return {
      verdict: "STOP",
      risk_score: 90,
      scam_type: loc?.stopType || "Scam signs from your answers",
      headline: loc?.stopHeadline || "What you describe is how scams work. Stop now, before any money or code is shared.",
      red_flags,
      next_move: value("money") === "yes"
        ? "They will push you to pay or read out the code right now, before you can check with anyone."
        : "They will keep the pressure on and then ask for money or a code to make the problem go away.",
      say_this: loc?.stopSay || "I will call the official number myself. Goodbye.",
      do_now: loc?.doNow || [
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
      scam_type: loc?.carefulType || "Warning signs from your answers",
      headline: loc?.carefulHeadline || "Something here is a warning sign. Do not act until you have checked it yourself.",
      red_flags,
      next_move: "If it is a scam, they will soon ask you to pay, share a code or keep it secret.",
      say_this: loc?.carefulSay || "Let me check this myself first. I will call the official number.",
      do_now: loc?.doNow || [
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
    scam_type: loc?.noneType || "No warning signs from your answers",
    headline: loc?.noneHeadline || "No warning signs from your answers. If they ask for money, a code or secrecy, stop.",
    red_flags: [{ quote: "", meaning: "Nothing you described is a common scam sign yet. Scams often start friendly and turn later." }],
    next_move: "If it is a scam, the next step is a request for money, a code or secrecy. Stop if that happens.",
    say_this: loc?.carefulSay || "Let me check this myself first. I will call you back.",
    do_now: loc?.doNow || [
      "Paste the message or put the call on speaker for a full check.",
      "Do not pay, share a code or install anything they ask for.",
      "If anything feels wrong, ask someone in your family."
    ],
    never_do: NEVER_DO,
    stage: null
  };
}
