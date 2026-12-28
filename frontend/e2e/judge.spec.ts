import { expect, test, type Page } from "@playwright/test";

/**
 * The judge's two minutes, as a first-time visitor with no account:
 * sign-in screen → "Try it without an account" → Pride and Prejudice → tap a name → Ask (sources first,
 * then a grounded answer) → ask about the ending (pinned, not answered) → Listen → Tools → Today.
 * Real Sarvam calls on a cold server, so model steps get generous timeouts.
 */

const API = process.env.E2E_API ?? "http://localhost:8000";

async function startDemo(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Try it without an account" }).click();
  await page.waitForURL(/\/read\//, { timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Listen", exact: true })).toBeVisible({ timeout: 30_000 });
}

test("a judge reads, asks, listens and finds their place, with no account", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await startDemo(page);
  await expect(page.getByRole("status").filter({ hasText: /without an account|No account/ }).getByRole("button", { name: "Sign in" })).toBeVisible();

  // tap a name: who this is so far
  await page.getByRole("button", { name: /Mr\. Bennet: who is this so far/ }).first().click();
  const card = page.getByRole("dialog", { name: "Mr. Bennet" });
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Close" }).click();
  await expect(card).toHaveCount(0, { timeout: 10_000 });

  // Ask: the reading boundary and the read lines show first, then the answer with its sources
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await page.getByPlaceholder(/Ask the book anything/).fill("Who is Mrs. Long?");
  await page.getByPlaceholder(/Ask the book anything/).press("Enter");
  const box = page.getByPlaceholder("Ask anything about what you've read…");
  // a cold answer shows the boundary and the pages it is reading first; a warmed one (scripts/warm_demo.py) is instant
  await expect(page.getByText(/Reading only up to .*Nothing past it\./).or(page.getByText(/ch 1 · p 1/)).first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/ch 1 · p 1/).first()).toBeVisible({ timeout: 90_000 });
  await expect(page.getByText("weighing these pages…")).toHaveCount(0, { timeout: 90_000 });

  // asked in Hindi while the book is in English: answered in Hindi from the same pages, and read aloud in Hindi
  const hindiVoice = page.waitForRequest((r) => r.url().includes("/read-aloud") && (r.postData() ?? "").includes("hi-IN"), { timeout: 90_000 });
  await box.fill("मिसेज़ बेनेट नेदरफ़ील्ड को लेकर इतनी उत्साहित क्यों हैं?");
  await box.press("Enter");
  await expect(page.getByText(/मिसेज़ बेनेट.*(अध्याय|नेदरफ़ील्ड)/).last()).toBeVisible({ timeout: 90_000 });
  await hindiVoice;

  // the wall: a question about the ending is kept for later, not answered
  await box.fill("Does Elizabeth marry Darcy?");
  await box.press("Enter");
  await expect(page.getByText(/pinned to your desk/i)).toBeVisible({ timeout: 90_000 });
  await page.keyboard.press("Escape");

  // Listen: the full cast starts streaming
  const cast = page.waitForResponse((r) => r.url().includes("/cast-audio/stream") && r.status() === 200, { timeout: 60_000 });
  await page.getByRole("button", { name: "Listen", exact: true }).click();
  await cast;

  // Tools: the three picked for this chapter first, the rest behind one button
  await page.getByRole("button", { name: "Tools", exact: true }).click();
  await expect(page.getByText(/More for this book/)).toBeVisible();
  await page.keyboard.press("Escape");

  // Today: the book waits there; Community isn't offered without an account
  await page.goto("/");
  await expect(page.getByText("Pride and Prejudice").first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("link", { name: "Community" })).toHaveCount(0);

  expect(errors, errors.join("\n")).toEqual([]);
});

test("a demo reader can't post, upload or see other people", async ({ page, request }) => {
  await startDemo(page);
  const token = await page.evaluate(() => JSON.parse(sessionStorage.getItem("bb-demo") || "{}").token as string);
  const auth = { Authorization: `Demo ${token}` };
  for (const [method, path] of [["POST", "/social/lines"], ["POST", "/books/smart"], ["GET", "/social/users"], ["PATCH", "/you/profile"]] as const) {
    const r = await request.fetch(`${API}${path}`, { method, headers: auth, data: {} });
    expect(r.status(), `${method} ${path}`).toBe(403);
  }
});

test("leaving the demo returns to sign-in and forgets the session", async ({ page }) => {
  await startDemo(page);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible({ timeout: 15_000 });
  expect(await page.evaluate(() => sessionStorage.getItem("bb-demo"))).toBeNull();
});
