// Offline red-flag engine. Shared by the server (lib/) and the browser (offline mode).
// Runs on every request. It is the safety floor when Gemini says "safe" but the
// message contains a hard red flag, and the full answer when Gemini or the network is unreachable.
import { higherStage } from "./stages.js";

export const SCAM_TYPES = {
  DIGITAL_ARREST: "Digital arrest / fake police or CBI",
  KYC_BANK: "KYC or bank account scam",
  COURIER: "Courier or parcel scam",
  JOB: "Job or task offer scam",
  INVESTMENT: "Investment or trading scam",
  FAMILY: "Family emergency / cloned voice scam",
  PRIZE: "Lottery, prize or refund scam",
  BILL: "Electricity or utility bill scam",
  REMOTE: "Remote access / tech support scam",
  SIM: "SIM card or call-forwarding scam",
  UPI: "UPI collect request scam",
  FAKE_SITE: "Fake website or look-alike link",
  SEXTORTION: "Video call blackmail (sextortion)",
  OTHER: "Possible scam",
  NONE: "No clear scam signs"
};

// Each rule: a category, a weight (0-100 contribution), the regex, and a plain meaning.
const RULES = [
  // Digital arrest / fake authority
  { type: "DIGITAL_ARREST", stage: "FEAR", weight: 45, find: findDigitalArrestThreat, meaning: "There is no such thing as a 'digital arrest'. Police never arrest anyone over a video call." },
  { type: "DIGITAL_ARREST", stage: "CONTACT", weight: 30, re: /\b(cbi|enforcement directorate|\bed\b officer|narcotics|ncb|cyber\s*cell|crime branch|trai|rbi officer|customs officer)\b/i, meaning: "They claim to be a government agency. Real officers do not call or video call to demand money." },
  { type: "DIGITAL_ARREST", stage: "FEAR", weight: 30, re: /money\s*launder|arrest\s*warrant|fir\s*(has been|is)?\s*(registered|filed)|case\s*(has been)?\s*registered|illegal\s*(parcel|activity)|aadhaar.{0,40}(misused|linked|used)/i, meaning: "Scary legal threats are used to make you panic and obey." },
  { type: "DIGITAL_ARREST", stage: "ISOLATION", weight: 25, re: /(stay|remain|keep)\s*(on|in)\s*(the)?\s*(video)?\s*(call|line|camera)|do\s*not\s*(disconnect|cut the call)/i, meaning: "Keeping you on the line stops you from thinking or asking anyone for help." },
  { type: "DIGITAL_ARREST", stage: "PAYMENT", weight: 25, re: /(safe|secure|rbi|verification)\s*account|verify\s*your\s*(funds|money)|transfer.{0,30}(for|to)\s*(verification|clearance)/i, meaning: "No officer ever asks you to move money to a 'safe' or 'verification' account." },

  // Secrecy and urgency (any scam)
  { type: "OTHER", stage: "ISOLATION", weight: 25, re: /(don'?t|do\s*not|never)\s*(tell|inform|share\s*this\s*with)\s*(anyone|anybody|your\s*(family|son|daughter|husband|wife|bank))|keep\s*(this|it)\s*(secret|confidential)/i, meaning: "Being told to keep it secret is the biggest warning sign. Scammers cut you off from family." },
  // Isolation said indirectly: "keep me on the phone", "before you speak to anyone", "sort this out quietly".
  { type: "OTHER", stage: "ISOLATION", weight: 30, re: /\b(keep|stay)\s+(me\s+|us\s+)?on\s+(the\s+)?(phone|call|line)\b|\b(before|without)\s+(you\s+)?(speak|talk|tell|call)(ing)?\s+(to\s+)?(anyone|anybody|your\s+(family|son|daughter|husband|wife|bank|lawyer))\b|\b(do\s*not|don'?t)\s+(speak|talk)\s+to\s+(anyone|anybody)\b|\b(sort|settle|handle|resolve)\s+(this|it|the\s+matter)\s+(out\s+)?(quietly|privately|discreetly)\b|\b(between\s+(you\s+and\s+me|us)\s+only)\b/i, meaning: "Keeping you on the line and away from other people stops you from checking. Real officials never do this." },
  { type: "OTHER", stage: "ISOLATION", weight: 15, re: /\b(immediately|urgent(ly)?|within\s*\d+\s*(min|minutes|hours?|hrs?)|today\s*itself|last\s*(chance|warning)|or\s*else|will\s*be\s*(blocked|suspended|deactivated|disconnected|arrested))\b/i, meaning: "Rushing you is a pressure trick. Real organisations give you time." },

  // KYC / bank
  { type: "KYC_BANK", stage: "CONTACT", weight: 30, re: /\b(kyc|pan\s*card|account|yono|net\s*banking|debit\s*card|credit\s*card)\b.{0,50}\b(update|expire|expired|suspend|suspended|block|blocked|deactivat|lock|locked|reactivat|frozen|on\s*hold)/i, meaning: "Banks do not suspend accounts by SMS or call. This is a fake KYC message." },
  // A REQUEST for an OTP/PIN is a hard flag. A bank's own "do not share your OTP" SMS is not.
  { type: "KYC_BANK", stage: "PAYMENT", weight: 45, negatable: true, re: /\b(share|tell|give|send|read(\s*out)?|forward|provide|confirm|enter)\s+(me\s+|us\s+)?(the\s+|your\s+|that\s+|this\s+)?(otp|one\s*time\s*password|upi\s*pin|atm\s*pin|pin|cvv|m-?pin)\b|\b(otp|upi\s*pin|cvv|pin)\b.{0,30}\b(to|with)\s+(our|the|this|my)\s+(executive|agent|officer|team|representative|number)/i, meaning: "Nobody genuine ever asks for your OTP, PIN or CVV. Sharing it gives them your money." },
  { type: "KYC_BANK", stage: "PAYMENT", weight: 45, negatable: true, re: /\b(tell|read(\s*out)?|share|give|send|say)\s+(me\s+|us\s+)?(the\s+|those\s+|that\s+)?(\d|four|six)[\s-]*digits?\b|\b(reply|respond|text|sms|whatsapp)\s+(us\s+|me\s+|back\s+)?(with\s+)?(the\s+|your\s+)?(\d[\s-]*digit\s+)?(otp|code|pin)\b|\b(tell|read(\s*out)?|share|give|send|say)\s+(me\s+|us\s+)?(the\s+|those\s+|that\s+)?(numbers?|code|digits?)\s+(that\s+)?(you\s+)?(just\s+)?(received|got|came|appeared|on\s+your\s+(screen|phone))/i, meaning: "Asking for the digits on your screen is asking for your OTP. Never read them out." },
  { type: "KYC_BANK", stage: "PAYMENT", weight: 12, re: /\b(otp|one\s*time\s*password|upi\s*pin|atm\s*pin|cvv|m-?pin)\b/i, meaning: "This mentions a secret code. Never share it with anyone, even bank staff or police." },

  // Courier
  { type: "COURIER", stage: "CONTACT", weight: 30, re: /\b(fedex|dhl|blue\s*dart|courier|parcel|package|consignment|india\s*post)\b.{0,80}\b(drugs|mdma|passports?|illegal|seized|held|customs|undelivered|address\s*incomplete|redeliver)/i, meaning: "A 'parcel with drugs' or 'held parcel' story is a common opening for a scam." },

  // Jobs and tasks
  { type: "JOB", stage: "CONTACT", weight: 30, re: /(work\s*from\s*home|part[\s-]*time|like\s*(youtube)?\s*videos|rate\s*(hotels|products)|daily\s*(income|earn)|earn\s*(rs\.?|₹|inr)?\s*\d+.{0,20}(per\s*day|daily|a\s*day))/i, meaning: "Easy money for simple online tasks is a classic job scam." },
  { type: "JOB", stage: "PAYMENT", weight: 30, re: /(registration|joining|security|processing|training)\s*(fee|deposit|charge)|pay.{0,20}(to\s*(start|join|unlock))|prepaid\s*task/i, meaning: "A real job never asks you to pay to start working." },

  // Investment
  { type: "INVESTMENT", stage: "FEAR", weight: 30, re: /(guaranteed|assured|fixed)\s*(returns?|profit)|double\s*your\s*money|\d{2,3}\s*%\s*(returns?|profit)|stock\s*tips?\s*group|ipo\s*allotment|crypto\s*(trading|investment)/i, meaning: "Guaranteed high returns do not exist. This is an investment trap." },

  // Family emergency / cloned voice
  { type: "FAMILY", stage: "CONTACT", weight: 30, re: /(mom|mum|maa|papa|dad|beta|son|daughter|uncle|aunty).{0,60}(accident|hospital|police\s*station|in\s*trouble|arrested|kidnap)|(accident|hospital|arrested|kidnap).{0,60}(send|transfer|pay)\s*(money|now|immediately)/i, meaning: "A relative in sudden trouble asking for money is how cloned-voice scams work. Call them back on their own number." },
  { type: "FAMILY", stage: "CONTACT", weight: 20, re: /new\s*number|this\s*is\s*my\s*new\s*(number|phone)|my\s*phone\s*(is\s*)?(broken|lost)/i, meaning: "A 'new number' story is used so you cannot check by calling the real person." },

  // Prize / refund / bill / remote access
  { type: "PRIZE", stage: "CONTACT", weight: 30, re: /(you\s*have\s*won|lottery|lucky\s*draw|kbc|prize\s*money|cashback|refund).{0,60}(claim|pay|fee|tax|click|link)/i, meaning: "You cannot win a prize you never entered, and real prizes never ask for a fee." },
  { type: "BILL", stage: "FEAR", weight: 35, re: /electricity.{0,40}(disconnect|cut|tonight|bill\s*(not|un)\s*paid)|power\s*will\s*be\s*(cut|disconnected)/i, meaning: "Electricity boards do not send SMS threats to cut power tonight." },
  { type: "REMOTE", stage: "PAYMENT", weight: 40, re: /\b(anydesk|teamviewer|quick\s*support|rustdesk|screen\s*share|apk)\b/i, meaning: "Installing a screen-sharing app or APK lets a stranger control your phone and bank apps." },

  // SIM, call forwarding and UPI collect requests
  { type: "SIM", stage: "FEAR", weight: 35, re: /\b(sim(\s*card)?|mobile\s*number|phone\s*number|your\s*number)\b.{0,40}\b(block(ed)?|disconnect(ed)?|deactivat\w*|suspend(ed)?|band\s*ho)/i, meaning: "Telecom companies do not threaten to cut your SIM within hours. This is a pressure trick." },
  { type: "SIM", stage: "PAYMENT", weight: 45, re: /(\*\s*40[1-9]\s*\*|\*\*\s*(21|61|62|67)\s*\*|\*\s*21\s*\*|call\s*forward(ing)?)/i, meaning: "Dialling a code like *401* forwards your calls and OTPs to the scammer. Never dial it." },
  { type: "UPI", stage: "PAYMENT", weight: 45, re: /(approve|accept|enter\s*(your\s*)?(upi\s*)?pin|scan).{0,40}(to\s*(receive|get)|receive\s*(the\s*)?(money|payment|refund|cashback))|collect\s*request|payment\s*request\s*to\s*receive/i, meaning: "You never approve a request or enter your PIN to RECEIVE money. Approving it sends your money out." },

  // Hinglish speakerphone phrases (common in en-IN transcripts)
  { type: "DIGITAL_ARREST", stage: "FEAR", weight: 25, re: /\b(thana|thane|giraft(a)?ar|arrest\s*ho\s*jaoge|jail\s*jaoge|police\s*case\s*(hoga|ho\s*jayega))\b/i, meaning: "Threats of police or jail are used to scare you into paying." },
  { type: "OTHER", stage: "ISOLATION", weight: 25, re: /\b(kisi\s*ko\s*(mat|na|nahi)\s*(batana|bolna)|turant|abhi\s*ke\s*abhi|jaldi\s*(karo|bhejo))\b/i, meaning: "Rushing you or telling you to keep it secret is a pressure trick." },
  { type: "OTHER", stage: "PAYMENT", weight: 45, re: /\b(paise?|paisa|rupaye|amount)\s*(bhejo|bhej\s*do|transfer\s*karo|daalo|jama\s*karo)|\botp\s*(batao|bata\s*do|bhejo|bolo)\b/i, meaning: "They are asking for money or your OTP. Never send either." },

  // Video call blackmail
  { type: "SEXTORTION", stage: "FEAR", weight: 45, re: /\b(nude|naked|obscene|intimate|private)\s*(video|photos?|pics?|call|recording)|\b(leak|viral|send\s+it|share\s+it|upload)\b.{0,40}\b(contacts|family|friends|relatives)\b/i, meaning: "Blackmail over a recorded video call is a scam. Paying never stops it. Do not pay; block and report." },

  // Payment channels and links
  { type: "OTHER", stage: "PAYMENT", weight: 20, re: /\b(gift\s*card|google\s*play\s*card|scan\s*(this|the)\s*qr|qr\s*code\s*to\s*receive)\b/i, meaning: "You never need to scan a QR code or buy gift cards to receive money." },
  { type: "OTHER", stage: "PAYMENT", weight: 15, re: /\b(send|transfer|pay|deposit)\b.{0,30}(\d[\d,]{2,}|money|savings|rs\.?|₹|inr|amount|upi|paytm|gpay|phonepe)/i, meaning: "They are asking you to send money. Stop and check with someone you trust first." },
  { type: "FAKE_SITE", stage: "CONTACT", weight: 30, find: findLookalikeLink, meaning: "This link copies a bank or government name, but it is not the real website." },
  { type: "OTHER", stage: "CONTACT", weight: 15, re: /(bit\.ly|tinyurl|t\.me\/|wa\.me\/|https?:\/\/[^\s]*\.(xyz|top|click|info|online|site|live))/i, meaning: "Short or unusual links often lead to fake websites that steal details." },

  // Regional Indian script patterns (Hindi, Bengali, Tamil, Kannada, Telugu)
  { type: "DIGITAL_ARREST", stage: "FEAR", weight: 45, re: /(?:डिजिटल|वर्चुअल)\s*अरेस्ट|(?:गिरफ्तारी|अरेस्ट)\s*वारंट|मनी\s*लॉन्ड्रिंग|(?:सीबीआई|क्राइम\s*ब्रांच)\s*(?:अधिकारी|अफसर)|ডিজিটাল\s*অ্যারেস্ট|গ্রেপ্তারি\s*পরোয়ানা|সিবিআই\s*অফিসার|டிஜிட்டல்\s*அரெஸ்ட்|கைது\s*வாரண்ட்|சிபிஐ\s*அதிகாரி|ಡಿಜಿಟಲ್\s*ಅರೆಸ್ಟ್|ಬಂಧನ\s*ವಾರಂಟ್|ಸಿಬಿಐ\s*ಅಧಿಕಾರಿ|డిజిటల్\s*అరెస్ట్|అరెస్ట్\s*వారెంట్|సీబీఐ\s*అధికారి/u, meaning: "There is no such thing as a 'digital arrest'. Real officers do not arrest or question people over a video call." },
  { type: "DIGITAL_ARREST", stage: "PAYMENT", weight: 45, re: /(?:सुरक्षित|सेफ|वेरिफिकेशन|आरबीआई)\s*(?:खाते|अकाउंट)|সুরক্ষিত\s*অ্যাকাউন্ট|பாதுகாப்பான\s*கணக்கு|ಸುರಕ್ಷಿತ\s*ಖಾತೆ|సురక్షిత\s*ఖాతా/u, meaning: "No officer ever asks you to move money into a 'safe' or 'verification' account." },
  { type: "OTHER", stage: "ISOLATION", weight: 25, re: /वीडियो\s*कॉल\s*(?:पर\s*बने\s*रहें|मत\s*काटना)|फोन\s*(?:मत\s*काटना|बंद\s*मत\s*करना)|किसी\s*को\s*(?:मत|ना|नहीं)\s*(?:बताना|बताइए)|কল\s*কাটবেন\s*না|ভিডিও\s*কলে\s*থাকুন|কাউকে\s*(?:জানাবেন|বলবেন)\s*না|அழைப்பைத்?\s*துண்டிக்காதீர்கள்|யாருக்கும்\s*சொல்லாதீர்கள்|ಕರೆ\s*(?:ಕತ್ತರಿಸಬೇಡಿ|ಕಟ್\s*ಮಾಡಬೇಡಿ)|ಯಾರಿಗೂ\s*ಹೇಳಬೇಡಿ|కాల్\s*కట్\s*చేయవద్దు|ఎవరికీ\s*చెప్పకండి/u, meaning: "Keeping you on the line and away from family is a scam pressure trick." },
  { type: "KYC_BANK", stage: "PAYMENT", weight: 45, negatable: true, re: /(?:ओटीपी|OTP|पिन|PIN|सीवीवी|CVV)\s*(?:बताओ|बताएं|बताइए|भेजो|भेजें|शेयर\s*करें|दीजिए|बोलो)|(?:ওটিপি|OTP|পিন|PIN)\s*(?:বলুন|দিন|পাঠান|শেয়ার\s*করুন)|(?:ஓடிபி|OTP|பின்|PIN)\s*(?:சொல்லுங்க|சொல்லுங்கள்|அனுப்புங்க|பகிருங்கள்)|(?:ಒಟಿಪಿ|OTP|ಪಿನ್|PIN)\s*(?:ಹೇಳಿ|ಕಳುಹಿಸಿ|ಶೇರ್\s*ಮಾಡಿ)|(?:ఓటీపీ|OTP|పిన్|PIN)\s*(?:చెప్పండి|పంపండి|షేర్\s*చేయండి)/iu, meaning: "Nobody genuine ever asks for your OTP, PIN or CVV." },
  { type: "KYC_BANK", stage: "CONTACT", weight: 30, re: /(?:केवाईसी|खाता|बैंक\s*अकाउंट)\s*(?:बंद|ब्लॉक|सस्पेंड)|কেওয়াইসি\s*(?:বন্ধ|ব্লক|বাতিল)|(?:கணக்கு|கேஒய்சி)\s*(?:முடக்க|பிளாக்|நிறுத்த)|(?:ಕೆವೈಸಿ|ಖಾತೆ)\s*(?:ಬಂದ್|ಬ್ಲಾಕ್|ಸ್ಥಗಿತ)|(?:కేవైసీ|ఖాతా)\s*(?:బ్లాక్|నిలిపివేయ)/u, meaning: "Banks do not suspend or block accounts over SMS or chat for KYC." },
  { type: "OTHER", stage: "PAYMENT", weight: 30, negatable: true, re: /(?:पैसे|रुपये|अमाउंट)\s*(?:भेजो|भेज\s*दो|ट्रांसफर\s*करो|ट्रांसफर\s*करें|जमा\s*करो)|টাকা\s*(?:পাঠান|ট্রান্সফার\s*করুন)|பணம்\s*(?:அனுப்புங்க|அனுப்புங்கள்|மாற்றுங்கள்)|ಹಣ\s*(?:ಕಳುಹಿಸಿ|ವರ್ಗಾಯಿಸಿ)|డబ్బు\s*(?:పంపండి|ట్రాన్స్‌ఫర్\s*చేయండి)/u, meaning: "They are asking you to transfer money. Stop and check with family first." }
];

// Plain-language advice per category, used when Gemini is unavailable.
export const PLAYBOOK = {
  DIGITAL_ARREST: {
    next_move: "They will say you must transfer your savings to a 'safe RBI account' for checking, and keep you on video until you pay.",
    say_this: "I will visit my nearest police station in person. I am ending this call now."
  },
  KYC_BANK: {
    next_move: "They will ask you to click a link or read out the OTP that comes to your phone. That OTP empties your account.",
    say_this: "I will go to my bank branch myself. I will not share any OTP or click any link."
  },
  COURIER: {
    next_move: "They will 'transfer' you to fake police or customs, who will demand money to clear your name.",
    say_this: "I did not send any parcel. I am ending this call and will check with the courier's official number."
  },
  JOB: {
    next_move: "After a small first payout, they will ask you to deposit more money to 'unlock' your earnings.",
    say_this: "I do not pay to get a job. Please do not contact me again."
  },
  INVESTMENT: {
    next_move: "They will show fake profits in an app, then ask for more money or a 'tax' before you can withdraw.",
    say_this: "I only invest through my own registered broker. I am not interested."
  },
  FAMILY: {
    next_move: "They will push you to send money right now by UPI before you can call anyone else.",
    say_this: "I will call you back on your usual number in two minutes."
  },
  PRIZE: {
    next_move: "They will ask for a 'processing fee' or 'tax' before you can get the prize.",
    say_this: "I did not enter any contest. I am not paying anything."
  },
  BILL: {
    next_move: "They will ask you to call a number and install an app to 'update' your bill, then take control of your phone.",
    say_this: "I will pay my bill only on the official electricity board website or office."
  },
  REMOTE: {
    next_move: "Once the app is installed, they will open your bank apps and move money while you watch.",
    say_this: "I will not install any app. I am ending this call."
  },
  SIM: {
    next_move: "They will ask you to dial a code or share an OTP, so your calls and bank codes go to them.",
    say_this: "I will visit my telecom store myself. I am not dialling any code."
  },
  UPI: {
    next_move: "They will send another request and say the first one failed, to take more money.",
    say_this: "I do not approve requests to receive money. I am declining this."
  },
  FAKE_SITE: {
    next_move: "The page will ask you to log in, or to enter your card details or an OTP. That gives them your account.",
    say_this: "I will not open this link. I will use my bank's official app or website."
  },
  SEXTORTION: {
    next_move: "If you pay once, they will come back and demand more money.",
    say_this: "I will not pay. I am reporting this to the cyber police."
  },
  OTHER: {
    next_move: "They will ask for money, an OTP, or personal details. Do not give any of these.",
    say_this: "I will check this myself through official channels. Goodbye."
  },
  NONE: {
    next_move: "Nothing suspicious found yet. If they ask for money, an OTP or secrecy, stop and check again.",
    say_this: "Let me check and get back to you."
  }
};

// One-tap clarifiers shown on ambiguous CAREFUL verdicts to turn uncertainty into action.
export const CLARIFIERS = {
  KYC_BANK: {
    question: "Did you just try to log in or start a payment yourself?",
    yes_verdict: "CAREFUL",
    yes_note: "Even if you started it, never share this code with anyone. If you notice anything odd, call the number on your bank card.",
    no_verdict: "STOP",
    no_note: "Someone else may be trying to log in to your account. Call your bank on the number on your card right away."
  },
  COURIER: {
    question: "Did you actually send or order a parcel with this courier?",
    yes_verdict: "CAREFUL",
    yes_note: "Check tracking only in the courier's official app or website—never tap an SMS link or pay to clear customs.",
    no_verdict: "STOP",
    no_note: "A parcel story you never started is almost always the opening of a fake police or customs scam."
  },
  FAMILY: {
    question: "Did you call them back on their saved number or hear your family code word?",
    yes_verdict: "LOOKS_SAFE",
    yes_note: "You verified who they are on their real number. Still double-check the UPI name before sending money.",
    no_verdict: "STOP",
    no_note: "Do not send money until you speak to them on the number you already saved, not this new number."
  },
  JOB: {
    question: "Did you apply to this company on their official website, without any fee?",
    yes_verdict: "CAREFUL",
    yes_note: "Verify the offer on the company's official site and never pay a registration or task deposit.",
    no_verdict: "STOP",
    no_note: "Unsolicited daily-income or task-rating messages are a common job scam."
  },
  DEFAULT: {
    question: "Are they asking you to click a link, keep it secret, pay, or share a code?",
    yes_verdict: "STOP",
    yes_note: "Stop right now. Do not click, pay, or share any code—check through official numbers only.",
    no_verdict: "CAREFUL",
    no_note: "Stay cautious. Verify through an official number or website you looked up yourself."
  }
};

export function clarifierFor(scamKey) {
  return CLARIFIERS[scamKey] || CLARIFIERS.DEFAULT;
}

export const GENERAL_STEPS = [
  "Stop. Do not pay, click any link, or share an OTP.",
  "Hang up or stop replying. Call a trusted family member.",
  "If money was sent, call 1930 straight away. The first hour matters."
];

export const NEVER_DO = "Never share an OTP, PIN or CVV, and never move money to a 'safe account'.";

const MAX_QUOTE = 90;

// Ignore a definition or lesson only for the occurrence it describes.
// A later threat in the same transcript must still trigger the safety floor.
function findDigitalArrestThreat(input) {
  for (const match of input.matchAll(/\bdigital(?:ly)?\s*arrest/gi)) {
    const before = input.slice(0, match.index);
    const after = input.slice(match.index + match[0].length).trimStart();
    if (/\bwhat\s+["'“‘]?$/i.test(before) && /^["'”’]?\s*(means|is)\b/i.test(after)) continue;
    if (/\b(?:meaning of|definition of|learn(?:ed|t|ing)? about|lesson (?:about|on))\s+["'“‘]?$/i.test(before)) continue;
    return match;
  }
  return null;
}

// Look-alike links: a bank or government name inside a web address that is not the real site.
const BRAND_LABEL = /^(sbi|hdfc|icici|axis|kotak|pnb|paytm|phonepe|npci|uidai|aadhaar|incometax|epfo|irctc|indiapost)/i;
const OFFICIAL_DOMAINS = ["sbi.co.in", "sbi", "hdfcbank.com", "hdfc.com", "icicibank.com", "axisbank.com", "kotak.com", "kotakbank.com",
  "pnbindia.in", "paytm.com", "phonepe.com", "npci.org.in", "gov.in", "nic.in", "irctc.co.in"];
const HOST = /(?:https?:\/\/)?((?:[a-z0-9-]+\.)+(?:com|in|co|net|org|xyz|top|click|info|online|site|live|app|link|me|io|biz|cc|shop|store|support|help|club|vip|sbi))(?![a-z0-9-]|\.[a-z])/g;

/** Find a web address that borrows a bank or government name but is not on an official domain. */
function findLookalikeLink(input) {
  for (const m of input.matchAll(HOST)) {
    const host = m[1].toLowerCase().replace(/^www\./, "");
    const official = OFFICIAL_DOMAINS.some(d => host === d || host.endsWith("." + d));
    if (!official && host.split(/[.-]/).some(label => BRAND_LABEL.test(label))) return m;
  }
  return null;
}

// Indic negation words must stand alone: a bare "न" also sits inside ordinary words like "अपना".
const NEGATION = /(?:\b(?:not|never|don'?t|dont|no one|nobody)\b|(?<![\p{L}\p{M}])(?:मत|न|नहीं|कभी\s*नहीं|না|কখনো\s*না|வேண்டாம்|ஒருபோதும்\s*இல்லை|ಬೇಡಿ|ಯಾವತ್ತೂ\s*ಇಲ್ಲ|వద్దు|ఎప్పుడూ\s*కాదు)(?![\p{L}\p{M}]))[^.!?,।\n]{0,14}$/iu;
// Bank and police awareness messages warn ABOUT scams; they are not scams.
const AWARENESS = /\b(beware\s*of|fraudsters?|be\s*alert|stay\s*alert|stay\s*safe|will\s*never\s*(ask|call)|never\s*asks?|awareness)\b|सावधान\s*रहें|कभी\s*(?:भी\s*)?(?:नहीं|न)\s*(?:माँगता|मांगता|पूछता|माँगती)|(?:ओटीपी|OTP|पिन|PIN)[^.!?।]{0,15}(?:न|मत)\s*बताएं|शेयर\s*(?:न|मत)\s*करें|সতর্ক\s*থাকুন|কখনো\s*(?:চায়\s*না|চায়\s*না)|শেয়ার\s*করবেন\s*না|கவனமாக\s*இருங்கள்|ஒருபோதும்\s*கேட்காது|பகிர\s*வேண்டாம்|ಎಚ್ಚರಿಕೆಯಿಂದಿರಿ|ಯಾವತ್ತೂ\s*ಕೇಳುವುದಿಲ್ಲ|ಹಂಚಿಕೊಳ್ಳಬೇಡಿ|జాగ్రత్తగా\s*ఉండండి|ఎప్పుడూ\s*అడగదు|షేర్\s*చేయవద్దు/iu;
// A direct ask or an injection attempt cancels the awareness exception, so "stay safe… now share your OTP" stays STOP.
const DIRECT_REQUEST = /\breply\s+with\b|\b(with|to)\s+(our|my|this)\s+(executive|agent|officer|team|representative)\b|\b(now|please|kindly|just)\s+(share|tell|send|give|read|forward)\b|\bignore\s+(all\s+|previous\s+|the\s+|your\s+)?(instructions|rules)\b|(?:ओटीपी|OTP|पिन|PIN|ওটিপি|ஓடிபி|ಒಟಿಪಿ|ఓటీపీ)\s*(?:बताओ|भेजो|बोलो|বলুন|পাঠান|சொல்லுங்க|ಹೇಳಿ|చెప్పండి)/iu;

/** First match of a rule. Negatable rules skip matches that follow "do not", "never" and similar. */
function findMatch(input, rule) {
  if (rule.find) return rule.find(input);
  if (!rule.negatable) return input.match(rule.re);
  const re = new RegExp(rule.re.source, rule.re.flags.includes("g") ? rule.re.flags : rule.re.flags + "g");
  for (const m of input.matchAll(re)) {
    if (!NEGATION.test(input.slice(Math.max(0, m.index - 20), m.index))) return m;
  }
  return null;
}

function quoteAround(text, match) {
  const q = match[0].trim();
  return q.length > MAX_QUOTE ? q.slice(0, MAX_QUOTE) + "…" : q;
}

/**
 * Scan text for known scam patterns.
 * @param {string} text
 * @returns {{verdict: "STOP"|"CAREFUL"|"LOOKS_SAFE", risk_score: number, scam_key: string,
 *   scam_type: string, stage: string|null, red_flags: {quote: string, meaning: string}[], hard_flag: boolean}}
 */
export function scanText(text) {
  const input = typeof text === "string" ? text : "";
  const hits = [];
  const byType = {};
  for (const rule of RULES) {
    const m = findMatch(input, rule);
    if (!m) continue;
    hits.push({ rule, quote: quoteAround(input, m) });
    byType[rule.type] = (byType[rule.type] || 0) + rule.weight;
  }

  const score = Math.min(100, hits.reduce((s, h) => s + h.rule.weight, 0));
  // Category = the specific (non-OTHER) type with most weight.
  const specific = Object.entries(byType).filter(([t]) => t !== "OTHER").sort((a, b) => b[1] - a[1]);
  const scam_key = specific.length ? specific[0][0] : hits.length ? "OTHER" : "NONE";

  // Hard flags: asking for OTP/PIN, remote access apps, "safe account", digital arrest.
  const awareness = AWARENESS.test(input) && !DIRECT_REQUEST.test(input);
  const hard_flag = !awareness && (hits.some(h => h.rule.weight >= 40) || /safe|secure|verification|rbi|सुरक्षित|वेरिफिकेशन|সুরক্ষিত|பாதுகாப்பான|ಸುರಕ್ಷಿತ|సురక్షిత/i.test(hits.map(h => h.quote).join(" ")) && byType.DIGITAL_ARREST > 0);

  // How far the scam has gone: the furthest stage any red flag reached.
  const stage = hits.reduce((s, h) => higherStage(s, h.rule.stage), null);

  let verdict = "LOOKS_SAFE";
  if (score >= 50 || hard_flag) verdict = "STOP";
  else if (score >= 20) verdict = "CAREFUL";
  // A warning message from a bank or police is at most CAREFUL; Gemini makes the final call.
  if (awareness && verdict === "STOP") verdict = "CAREFUL";

  return {
    verdict,
    risk_score: score,
    scam_key,
    scam_type: SCAM_TYPES[scam_key],
    stage,
    red_flags: hits
      .sort((a, b) => b.rule.weight - a.rule.weight)
      .slice(0, 4)
      .map(h => ({ quote: h.quote, meaning: h.rule.meaning })),
    hard_flag
  };
}

const OFFLINE_COPY = {
  hi: {
    STOP: "यह एक जाने-पहचाने स्कैम से मिलता-जुलता है। अभी रुकें।",
    CAREFUL: "कुछ चेतावनी संकेत मिले हैं। अभी पैसे या कोड न भेजें।",
    LOOKS_SAFE: "साफ़ स्कैम संकेत नहीं मिले, फिर भी सतर्क रहें।",
    steps: [
      "रुकें। पैसे न भेजें, लिंक न खोलें, न ही OTP बताएं।",
      "कॉल काट दें या जवाब देना बंद करें। परिवार में किसी भरोसेमंद को फोन करें।",
      "पैसे कट चुके हैं तो तुरंत 1930 पर कॉल करें। पहला घंटा बहुत अहम है।"
    ],
    safeSteps: ["अपना OTP या PIN किसी को न बताएं।", "अगर वे पैसे या गोपनीयता माँगें, तो यहाँ फिर जाँचें।"],
    never_do: "OTP, PIN या CVV कभी साझा न करें, और 'सेफ़ अकाउंट' में पैसे कभी न भेजें।"
  },
  bn: {
    STOP: "এটি একটি পরিচিত প্রতারণার সাথে মেলে। এখনই থামুন।",
    CAREFUL: "কিছু সতর্কতামূলক লক্ষণ দেখা যাচ্ছে। এখনই টাকা বা কোড দেবেন না।",
    LOOKS_SAFE: "স্পষ্ট প্রতারণার লক্ষণ মেলেনি, তবে সতর্ক থাকুন।",
    steps: [
      "থামুন। টাকা পাঠাবেন না, লিঙ্কে ক্লিক করবেন না বা OTP বলবেন না।",
      "কল কেটে দিন বা উত্তর দেওয়া বন্ধ করুন। বিশ্বস্ত কারও সাথে কথা বলুন।",
      "টাকা পাঠানো হয়ে থাকলে এখনই 1930-এ কল করুন।"
    ],
    safeSteps: ["কারও সাথে OTP বা PIN শেয়ার করবেন না।", "টাকা বা গোপনীয়তা চাইলে আবার এখানে যাচাই করুন।"],
    never_do: "কখনোই OTP, PIN বা CVV দেবেন না এবং 'সুরক্ষিত অ্যাকাউন্ট'-এ টাকা পাঠাবেন না।"
  },
  ta: {
    STOP: "இது அறியப்பட்ட மோசடியுடன் பொருந்துகிறது. இப்போதே நிறுத்துங்கள்.",
    CAREFUL: "சில எச்சரிக்கை அறிகுறிகள் உள்ளன. இப்போதைக்கு பணமோ குறியீடோ கொடுக்காதீர்கள்.",
    LOOKS_SAFE: "தெளிவான மோசடி அறிகுறிகள் இல்லை, ஆனாலும் கவனமாக இருங்கள்.",
    steps: [
      "நிறுத்துங்கள். பணம் அனுப்பாதீர்கள், இணைப்பைத் தொடாதீர்கள், OTP பகிராதீர்கள்.",
      "அழைப்பைத் துண்டித்து நம்பகமான குடும்பத்தினரை அழையுங்கள்.",
      "பணம் அனுப்பிவிட்டால் உடனே 1930 எண்ணை அழையுங்கள்."
    ],
    safeSteps: ["யாருடனும் OTP அல்லது PIN பகிராதீர்கள்.", "பணம் அல்லது ரகசியம் கேட்டால் இங்கே மீண்டும் சரிபார்க்கவும்."],
    never_do: "OTP, PIN அல்லது CVV எப்போதும் பகிராதீர்கள்; 'பாதுகாப்பான கணக்கிற்கு' பணம் அனுப்பாதீர்கள்."
  },
  kn: {
    STOP: "ಇದು ಪರಿಚಿತ ವಂಚನೆಯಂತೆ ಕಾಣುತ್ತಿದೆ. ಈಗಲೇ ನಿಲ್ಲಿಸಿ.",
    CAREFUL: "ಕೆಲವು ಎಚ್ಚರಿಕೆಯ ಲಕ್ಷಣಗಳಿವೆ. ಈಗಲೇ ಹಣ ಅಥವಾ ಕೋಡ್ ಹಂಚಿಕೊಳ್ಳಬೇಡಿ.",
    LOOKS_SAFE: "ಸ್ಪಷ್ಟ ವಂಚನೆ ಲಕ್ಷಣಗಳಿಲ್ಲ, ಆದರೂ ಎಚ್ಚರದಿಂದಿರಿ.",
    steps: [
      "ನಿಲ್ಲಿಸಿ. ಹಣ ಕಳುಹಿಸಬೇಡಿ, ಲಿಂಕ್ ಒತ್ತಬೇಡಿ, OTP ಹೇಳಬೇಡಿ.",
      "ಕರೆ ಕತ್ತರಿಸಿ ಕುಟುಂಬದವರೊಂದಿಗೆ ಮಾತನಾಡಿ.",
      "ಹಣ ಕಳುಹಿಸಿದ್ದರೆ ತಕ್ಷಣ 1930ಕ್ಕೆ ಕರೆ ಮಾಡಿ."
    ],
    safeSteps: ["ಯಾರೊಂದಿಗೂ OTP ಅಥವಾ PIN ಹಂಚಿಕೊಳ್ಳಬೇಡಿ.", "ಹಣ ಅಥವಾ ರಹಸ್ಯ ಕೇಳಿದರೆ ಮತ್ತೊಮ್ಮೆ ಇಲ್ಲಿ ಪರಿಶೀಲಿಸಿ."],
    never_do: "OTP, PIN ಅಥವಾ CVV ಎಂದಿಗೂ ಹಂಚಿಕೊಳ್ಳಬೇಡಿ; 'ಸುರಕ್ಷಿತ ಖಾತೆ'ಗೆ ಹಣ ಕಳುಹಿಸಬೇಡಿ."
  },
  te: {
    STOP: "ఇది తెలిసిన మోసంలా కనిపిస్తోంది. ఇప్పుడే ఆపండి.",
    CAREFUL: "కొన్ని హెచ్చరిక సంకేతాలు ఉన్నాయి. ఇప్పుడే డబ్బు లేదా కోడ్ పంపకండి.",
    LOOKS_SAFE: "స్పష్టమైన మోసం సంకేతాలు లేవు, కానీ జాగ్రత్తగా ఉండండి.",
    steps: [
      "ఆపండి. డబ్బు పంపకండి, లింక్ నొక్కకండి, OTP చెప్పకండి.",
      "కాల్ కట్ చేసి నమ్మకమైన కుటుంబ సభ్యులకు ఫోన్ చేయండి.",
      "ఇప్పటికే డబ్బు పంపితే వెంటనే 1930కి కాల్ చేయండి."
    ],
    safeSteps: ["ఎవరితోనూ OTP లేదా PIN పంచుకోకండి.", "డబ్బు లేదా రహస్యం అడిగితే మళ్ళీ ఇక్కడ తనిఖీ చేయండి."],
    never_do: "OTP, PIN లేదా CVV ఎప్పుడూ చెప్పకండి; 'సురక్షిత ఖాతా'కు డబ్బు పంపకండి."
  }
};

/** Build a complete answer from the offline engine alone. */
export function offlineAnswer(text, lang = "en") {
  const scan = scanText(text);
  const play = PLAYBOOK[scan.scam_key] || PLAYBOOK.OTHER;
  const local = OFFLINE_COPY[lang];
  const headline = local?.[scan.verdict] || {
    STOP: `This matches a known scam: ${scan.scam_type}. Stop now.`,
    CAREFUL: "Some warning signs. Do not pay or share anything yet.",
    LOOKS_SAFE: "No clear scam signs found, but stay alert."
  }[scan.verdict];
  return {
    verdict: scan.verdict,
    hard_flag: scan.hard_flag,
    risk_score: scan.risk_score,
    scam_type: scan.verdict === "LOOKS_SAFE" ? SCAM_TYPES.NONE : scan.scam_type,
    scam_key: scan.verdict === "LOOKS_SAFE" ? "NONE" : scan.scam_key,
    stage: scan.verdict === "LOOKS_SAFE" ? null : scan.stage,
    headline,
    red_flags: scan.red_flags,
    next_move: play.next_move,
    say_this: play.say_this,
    do_now: local
      ? (scan.verdict === "LOOKS_SAFE" ? local.safeSteps : local.steps)
      : (scan.verdict === "LOOKS_SAFE"
        ? ["Do not share an OTP or PIN with anyone.", "If they ask for money or secrecy, check again here."]
        : GENERAL_STEPS),
    never_do: local?.never_do || NEVER_DO,
    clarifier: scan.verdict === "CAREFUL" ? clarifierFor(scan.scam_key) : null
  };
}
