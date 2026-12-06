import { test as base, expect } from "@playwright/test";

const scamText = "Share your OTP with our executive now";
const tinyWav = Buffer.from("UklGRjQAAABXQVZFZm10IBAAAAABAAEAwF0AAIC7AAACABAAZGF0YRAAAAAAAAAAAAAAAAAAAAAAAAAA", "base64");

const test = base.extend({
  page: async ({ page }, use) => {
    const errors = [];
    page.on("console", message => {
      // Chromium reports the expected HTTP fallback response as a resource diagnostic.
      if (message.location().url.endsWith("/api/speak") &&
          message.text() === "Failed to load resource: the server responded with a status of 503 (Service Unavailable)") return;
      if (message.type() === "error") errors.push(message.text());
    });
    page.on("pageerror", error => errors.push(String(error)));

    await use(page);

    expect(errors, "Browser console and page errors").toEqual([]);
  }
});

test.beforeEach(async ({ page }) => {
  // Use the app's fallback fonts so checks also run without internet access.
  await page.route("https://fonts.googleapis.com/**", route =>
    route.fulfill({ contentType: "text/css", body: "" })
  );
  await page.goto("/");
  await page.waitForFunction(() => localStorage.getItem("secondear.lang") !== null);
});

async function trackPanicOpenings(page) {
  await page.locator("#panic").evaluate(panic => {
    window.panicOpenCount = 0;
    new MutationObserver(records => {
      // A batch can contain both an opening and a closing.
      const hiddenValues = records.map(record => record.oldValue);
      hiddenValues.push(panic.getAttribute("hidden"));
      window.panicOpenCount += records.filter((record, index) =>
        record.oldValue !== null && hiddenValues[index + 1] === null
      ).length;
    }).observe(panic, { attributeFilter: ["hidden"], attributeOldValue: true });
  });
}

test("home page fits the phone viewport", async ({ page }) => {
  await expect(page.getByRole("heading", { name: "Is this a scam?" })).toBeVisible();
  await expect(page.locator("#msg")).toBeVisible();
  const { scrollWidth, viewportWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    viewportWidth: innerWidth
  }));
  expect(viewportWidth).toBe(390);
  expect(scrollWidth).toBeLessThanOrEqual(viewportWidth);
});

test("demo opens panic once and restores verdict focus on Escape", async ({ page }) => {
  const demo = page.locator("#demo-btn");
  const panic = page.locator("#panic");
  const openings = () => page.evaluate(() => window.panicOpenCount);

  await expect(panic).toBeHidden();
  await trackPanicOpenings(page);
  await demo.click();
  await expect(panic).toBeVisible({ timeout: 15_000 });
  await expect.poll(openings).toBe(1);
  await expect(page.locator("#panic-call")).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(panic).toBeHidden();
  await expect(page.locator("#verdict")).toBeFocused();

  await expect(demo).toHaveAttribute("aria-pressed", "false", { timeout: 20_000 });
  await expect(page.locator("#result")).toHaveAttribute("aria-busy", "false");
  await expect(panic).toBeHidden();
  expect(await openings()).toBe(1);
});

test("normal message gets a non-STOP verdict without opening panic", async ({ page }) => {
  const panic = page.locator("#panic");
  await expect(panic).toBeHidden();
  await trackPanicOpenings(page);
  await page.getByRole("button", { name: "Normal message" }).click();

  await expect(page.locator("#verdict-word")).toBeVisible();
  await expect(page.locator("#result")).toHaveAttribute("aria-busy", "false");
  await expect(page.locator("#verdict")).toHaveClass(/\b(?:LOOKS_SAFE|CAREFUL)\b/);
  await expect(panic).toBeHidden();
  expect(await page.evaluate(() => window.panicOpenCount)).toBe(0);
});

test("panic offers to call the first saved contact and text the circle", async ({ page }) => {
  await page.evaluate(() => localStorage.setItem("secondear.circle", JSON.stringify({
    people: [
      { name: "Riya", phone: "9876543210" },
      { name: "Aman", phone: "9123456780" }
    ],
    codeWord: ""
  })));
  await page.reload();

  const call = page.locator("#panic-call");
  await expect(call).toHaveText("Call Riya");
  await page.locator("#msg").fill(scamText);
  await page.locator("#check-btn").click();

  const panic = page.locator("#panic");
  await expect(panic).toBeVisible();
  await expect(call).toBeVisible();
  await expect(call).toHaveAttribute("href", "tel:9876543210");
  const family = page.locator("#panic-family");
  await expect(family).toBeVisible();
  await expect(family).toHaveAttribute("href", /^sms:(?=[^?]*9876543210)(?=[^?]*9123456780)/);

  await page.locator("#panic-why").click();
  await expect(panic).toBeHidden();
});

test("switching to Hindi shows the panic title in Devanagari", async ({ page }) => {
  const hindi = page.getByRole("button", { name: "हिन्दी" });
  await hindi.click();
  await expect(hindi).toHaveAttribute("aria-pressed", "true");
  await page.locator("#msg").fill(scamText);
  await page.locator("#check-btn").click();

  const title = page.locator("#panic-title");
  await expect(title).toBeVisible();
  await expect(title).toHaveText(/^\p{Script=Devanagari}[\p{Script_Extensions=Devanagari}\s.!]*$/u);
});

test("guided check returns STOP when asked for money or a code", async ({ page }) => {
  await page.getByRole("button", { name: "Not sure? Answer 3 questions" }).click();
  const form = page.locator("#guided-form");
  await form.getByRole("group", { name: /Are they scaring or rushing you/ })
    .getByText("No", { exact: true }).click();
  await form.getByRole("group", { name: /Did they tell you to keep it secret/ })
    .getByText("No", { exact: true }).click();
  await form.getByRole("group", { name: /Are they asking you to pay/ })
    .getByText("Yes", { exact: true }).click();
  await form.getByRole("button", { name: "See what to do" }).click();

  await expect(page.locator("#verdict")).toHaveClass(/\bSTOP\b/);
  await expect(page.locator("#verdict-word")).toHaveText("Stop now.");
});

test("Hear it uses browser speech when Gemini voice is unavailable", async ({ page, request }) => {
  const response = await request.post("/api/speak", { data: { text: "Looks OK.", lang: "en", tone: "calm" } });
  expect(response.status()).toBe(503);
  expect(await response.json()).toEqual({ error: "voice_unavailable" });

  await page.addInitScript(() => {
    window.spoken = [];
    window.speechSynthesis.speak = utterance => window.spoken.push(utterance.text);
  });
  await page.reload();
  const spokenCount = () => page.evaluate(() => window.spoken.length);
  await page.getByRole("button", { name: "Normal message" }).click();
  await expect.poll(spokenCount).toBeGreaterThan(0);

  const automaticCount = await spokenCount();
  await page.locator("#speak-btn").click();
  await expect.poll(spokenCount).toBeGreaterThan(automaticCount);
  await expect(page.locator("#speak-btn")).not.toHaveAttribute("aria-busy", "true");
});

test("Hear it plays the Gemini WAV and replays it from memory", async ({ page }) => {
  await page.addInitScript(() => {
    window.played = [];
    window.spoken = [];
    HTMLMediaElement.prototype.play = function () {
      window.played.push(this.src);
      return Promise.resolve();
    };
    window.speechSynthesis.speak = utterance => window.spoken.push(utterance.text);
  });
  let requests = 0;
  await page.route("**/api/speak", async route => {
    requests++;
    await route.fulfill({ contentType: "audio/wav", body: tinyWav });
  });
  await page.reload();

  await page.getByRole("button", { name: "Normal message" }).click();
  const hear = page.locator("#speak-btn");
  const playedCount = () => page.evaluate(() => window.played.length);
  await expect.poll(playedCount).toBe(2); // Silent tap unlock, then the result.
  await expect(hear).not.toHaveAttribute("aria-busy", "true");

  await hear.click();
  await expect.poll(playedCount).toBe(3);
  const { played, spoken } = await page.evaluate(() => ({ played: window.played, spoken: window.spoken }));
  expect(played[2]).toMatch(/^blob:/);
  expect(spoken).toEqual([]);
  expect(requests).toBe(1);
});

test("switching to Bengali localizes scam advice, static sections, and family dialog without overflow", async ({ page }) => {
  await page.getByRole("button", { name: "বাংলা" }).click();
  await expect(page.locator("#how-title")).toHaveText(/[\p{Script=Bengali}]/u);

  await page.locator("#home-family-btn").click();
  await expect(page.locator("#family-title")).toHaveText(/[\p{Script=Bengali}]/u);
  await expect(page.locator("#family-dialog button[type='submit']")).toHaveText(/[\p{Script=Bengali}]/u);
  await page.locator("#family-cancel").click();

  await page.locator("#msg").fill("আপনার কেওয়াইসি বন্ধ হয়ে গেছে। অ্যাকাউন্ট বাঁচাতে এখনই ওটিপি বলুন।");
  await page.locator("#check-btn").click();
  await page.locator("#panic-why").click();

  await expect(page.locator("#scam-type")).toHaveText(/[\p{Script=Bengali}]/u);
  await expect(page.locator("#next-move")).toHaveText(/[\p{Script=Bengali}]/u);
  await expect(page.locator("#say-this")).toHaveText(/[\p{Script=Bengali}]/u);
  await expect(page.locator("#report-title")).toHaveText(/[\p{Script=Bengali}]/u);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
