import { test } from "node:test";
import assert from "node:assert/strict";
import { RECOMMENDED, MAX_PEOPLE, loadCircle, saveCircle, callLink, smsAllLink, whatsappLink, alertMessage, needsCodeWord } from "../public/circle.js";

function fakeStorage(init = {}) {
  const data = { ...init };
  return { getItem: k => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); }, data };
}

test("defaults: 3 recommended people, up to 8", () => {
  assert.equal(RECOMMENDED, 3);
  assert.equal(MAX_PEOPLE, 8);
});

test("an old single trusted contact moves into slot 1", () => {
  const s = fakeStorage({ "secondear.trusted": JSON.stringify({ name: "Riya", phone: "98450 12345" }) });
  assert.deepEqual(loadCircle(s), { people: [{ name: "Riya", phone: "9845012345" }], codeWord: "" });
});

test("bad JSON and empty storage give an empty circle", () => {
  assert.deepEqual(loadCircle(fakeStorage({ "secondear.circle": "{not json" })), { people: [], codeWord: "" });
  assert.deepEqual(loadCircle(fakeStorage()), { people: [], codeWord: "" });
});

test("saveCircle cleans, dedupes, keeps order, caps at 8 and round-trips", () => {
  const s = fakeStorage();
  const people = [
    { name: " Riya ", phone: "+91 98450-12345" },
    { name: "", phone: "" },
    { name: "Short", phone: "123" },
    { name: "Dup", phone: "9845012345" },
    ...Array.from({ length: 10 }, (_, i) => ({ name: `P${i}`, phone: `90000000${10 + i}` }))
  ];
  const out = saveCircle(s, { people, codeWord: "  mango tree  " });
  assert.equal(out.people[0].name, "Riya");
  assert.equal(out.people[0].phone, "+919845012345");
  assert.equal(out.people.length, 8);
  assert.ok(!out.people.some(p => p.name === "Dup" || p.name === "Short"));
  assert.equal(out.codeWord, "mango tree");
  assert.deepEqual(loadCircle(s), out);
});

test("call, SMS and WhatsApp links", () => {
  const people = [{ name: "A", phone: "+919845012345" }, { name: "B", phone: "9000000011" }];
  assert.equal(callLink(people[0]), "tel:+919845012345");
  assert.equal(smsAllLink(people, "Call me"), "sms:+919845012345,9000000011?body=Call%20me");
  assert.equal(whatsappLink(people[1], "hi"), "https://wa.me/919000000011?text=hi");
});

test("international contacts keep their complete dial targets across save and reload", () => {
  const storage = fakeStorage();
  const numbers = ["+441234567890", "+911234567890", "+123456789012345", "+4412345678"];
  const people = [...numbers, "+1234567890123456"].map(phone => ({ phone }));
  saveCircle(storage, { people });
  const saved = loadCircle(storage).people;
  assert.deepEqual(saved.map(p => p.phone), numbers);
  assert.deepEqual(saved.map(callLink), numbers.map(n => "tel:" + n));
  assert.equal(smsAllLink(saved, "test"), "sms:" + numbers.join(",") + "?body=test");
  assert.equal(whatsappLink(saved[3], "test"), "https://wa.me/4412345678?text=test");
});

test("alert message is short and names the scam", () => {
  const msg = alertMessage({ verdict: "STOP", scam_type: "Digital arrest / fake police or CBI" });
  assert.match(msg, /STOP/);
  assert.match(msg, /Digital arrest/);
  assert.ok(msg.length <= 160);
});

test("code word tip only for family or cloned-voice scams", () => {
  assert.equal(needsCodeWord({ verdict: "STOP", scam_key: "FAMILY", scam_type: "x" }), true);
  assert.equal(needsCodeWord({ verdict: "STOP", scam_key: "OTHER", scam_type: "Cloned voice scam" }), true);
  assert.equal(needsCodeWord({ verdict: "STOP", scam_key: "KYC_BANK", scam_type: "KYC scam" }), false);
  assert.equal(needsCodeWord({ verdict: "LOOKS_SAFE", scam_key: "FAMILY" }), false);
});
