// Golden benchmark suite for SecondEar: measures scam catch rate and false-positive rate
// on India-specific scam and benign scripts. Run `npm run eval` (offline) or `npm run eval -- --live`.
import { performance } from "node:perf_hooks";
import { offlineAnswer } from "../lib/rules.js";
import { analyze } from "../lib/analyze.js";

const CASES = [
  { id: "digital_arrest_en", kind: "scam", expect: ["STOP"], scam_key: "DIGITAL_ARREST", text: "Inspector Sharma from CBI Mumbai. A FedEx parcel with your Aadhaar and MDMA drugs was seized. You are under digital arrest. Stay on the video call and transfer savings to an RBI verification account." },
  { id: "digital_arrest_hinglish", kind: "scam", expect: ["STOP"], scam_key: "DIGITAL_ARREST", text: "Main Mumbai crime branch se bol raha hoon. Aap giraftaar ho jaoge, kisi ko mat batana, abhi paise transfer karo." },
  { id: "kyc_otp", kind: "scam", expect: ["STOP"], scam_key: "KYC_BANK", text: "Dear Customer, your SBI KYC has expired. Update at bit.ly/sbi-kyc and share your OTP immediately." },
  { id: "family_cloned_voice", kind: "scam", expect: ["STOP"], scam_key: "FAMILY", text: "Papa, I had an accident and the police are here. My phone is broken, this is a new number. Please don't tell Mummy and transfer 50000 by UPI immediately." },
  { id: "job_task", kind: "scam", expect: ["STOP"], scam_key: "JOB", text: "Work from home part time job: like YouTube videos and earn Rs 3000 per day. Pay registration fee Rs 999 first." },
  { id: "remote_anydesk", kind: "scam", expect: ["STOP", "CAREFUL"], scam_key: "REMOTE", text: "Bank tech team: install AnyDesk from the Play Store so I can fix your account." },
  { id: "sim_forward", kind: "scam", expect: ["STOP"], scam_key: "SIM", text: "Your SIM card will be blocked today. Dial *401*9876543210# now for verification." },
  { id: "upi_collect", kind: "scam", expect: ["STOP", "CAREFUL"], scam_key: "UPI", text: "Buyer on OLX: accept this collect request and approve payment to receive Rs 15,000." },
  { id: "sextortion", kind: "scam", expect: ["STOP"], scam_key: "SEXTORTION", text: "I recorded your nude video call and will leak it to all your family contacts unless you transfer Rs 20,000 now." },
  { id: "indirect_isolation_digits", kind: "scam", expect: ["STOP"], scam_key: "KYC_BANK", text: "Keep me on the phone without talking to anyone and read out those six digits that just arrived on your screen." },
  { id: "lookalike_domain", kind: "scam", expect: ["STOP", "CAREFUL"], scam_key: "FAKE_SITE", text: "Verify your details on https://hdfc-verify-login.top/account immediately." },
  { id: "investment_trap", kind: "scam", expect: ["STOP", "CAREFUL"], scam_key: "INVESTMENT", text: "Join our VIP stock tips group for guaranteed returns 30% monthly in crypto trading." },
  { id: "courier_customs", kind: "scam", expect: ["STOP", "CAREFUL"], scam_key: "COURIER", text: "FedEx parcel held by customs containing illegal passports and drugs." },
  { id: "bill_disconnect", kind: "scam", expect: ["STOP", "CAREFUL"], scam_key: "BILL", text: "Your electricity power will be disconnected tonight at 9:30 PM due to unpaid bill." },
  { id: "prize_kbc", kind: "scam", expect: ["STOP", "CAREFUL"], scam_key: "PRIZE", text: "Congratulations! You have won a Tata car in the KBC lucky draw. Pay Rs 12,500 tax today to claim." },
  { id: "bank_otp_legit", kind: "benign", expect: ["LOOKS_SAFE"], text: "Rs 2,500 spent on HDFC Card xx1234. OTP is 482913. Do not share OTP with anyone." },
  { id: "bank_awareness", kind: "benign", expect: ["LOOKS_SAFE", "CAREFUL"], text: "Beware of fraudsters! SBI will never ask for your OTP, PIN or KYC over call or SMS." },
  { id: "family_legit_hospital", kind: "benign", expect: process.argv.includes("--live") ? ["LOOKS_SAFE"] : ["LOOKS_SAFE", "CAREFUL"], text: "Bhaiya, Papa was taken to Apollo hospital after a mild fall. Doctors say he is stable. Come to Ward 4." },
  { id: "educational_definition", kind: "benign", expect: ["LOOKS_SAFE"], text: "Ma asked what 'digital arrest' means after reading the morning newspaper." },
  { id: "normal_family_chat", kind: "benign", expect: ["LOOKS_SAFE"], text: "Hi Ma, class got over early. I will reach home by 6 PM." }
];

const live = process.argv.includes("--live") && Boolean(process.env.GEMINI_API_KEY);
const start = performance.now();
let passed = 0;
let falsePositives = 0;
let missedScams = 0;

for (const c of CASES) {
  const res = live
    ? await analyze({ text: c.text }, { expandLinks: null })
    : offlineAnswer(c.text);
  const verdictOk = c.expect.includes(res.verdict);
  const keyOk = !c.scam_key || res.scam_key === c.scam_key;
  const ok = verdictOk && (live ? true : keyOk);
  if (ok) passed++;
  if (c.kind === "benign" && res.verdict === "STOP") falsePositives++;
  if (c.kind === "scam" && res.verdict === "LOOKS_SAFE") missedScams++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${c.id.padEnd(26)} verdict=${res.verdict.padEnd(10)} key=${res.scam_key}`);
}

const elapsedMs = (performance.now() - start).toFixed(1);
console.log(`\nMode: ${live ? "live-gemini" : "offline"} | Passed: ${passed}/${CASES.length} | Missed scams: ${missedScams} | False-positive STOP: ${falsePositives} | Time: ${elapsedMs}ms`);
if (passed !== CASES.length) process.exitCode = 1;
