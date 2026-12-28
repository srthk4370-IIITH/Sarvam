import { test } from "@playwright/test";

/** Screenshots for a visual check, not assertions: E2E_SHOTS=<dir> pnpm e2e shots --project=phone */
const DIR = process.env.E2E_SHOTS;
test.skip(!DIR, "set E2E_SHOTS to a folder to take screenshots");

test("sign-in, reader in each theme, Ask", async ({ page }, info) => {
  const at = (name: string) => page.screenshot({ path: `${DIR}/${info.project.name}-${name}.png` });
  await page.goto("/");
  await page.getByRole("button", { name: /Five sisters/ }).waitFor();
  await at("signin");
  await page.getByRole("button", { name: /Five sisters/ }).click({ force: true }); // force: it turns slowly, never "stable"
  await page.getByRole("button", { name: "Listen", exact: true }).waitFor({ timeout: 30_000 });
  for (const mode of ["dark", "light", "sepia"]) {
    await page.evaluate((m) => { localStorage.setItem("bb:mode", JSON.stringify(m)); dispatchEvent(new StorageEvent("storage")); }, mode);
    await page.reload();
    await page.getByRole("button", { name: "Listen", exact: true }).waitFor({ timeout: 30_000 });
    await page.waitForTimeout(1200);
    await at(`reader-${mode}`);
  }
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await page.getByPlaceholder(/Ask the book anything/).fill("Does Elizabeth marry Darcy?");
  await page.getByPlaceholder(/Ask the book anything/).press("Enter");
  await page.waitForTimeout(4000);
  await at("ask-sepia");
});
