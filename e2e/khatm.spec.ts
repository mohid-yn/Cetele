import { test, expect, type Page } from "@playwright/test";
import { signIn } from "./helpers";

/**
 * Shared khatms (D89, migration 0048).
 *
 * The flows that carry the feature: a member starts a khatm from the Khatms
 * tab, someone with NO account opens the link, claims a juz under a nickname
 * and marks it read, and the creator frees a juz. Then a guest STARTS one with
 * no account, runs it from the same browser, and finds it on the khatm home.
 * Guest halves run in fresh browser contexts, so there is no session at all,
 * which is how a WhatsApp link arrives.
 */
const STAMP = Date.now();
const CREATOR = `e2e-khatm-${STAMP}@example.com`;
const TITLE = `For Ahmed ${STAMP}`;
const GUEST_TITLE = `For Grandad ${STAMP}`;

test.describe.configure({ mode: "serial" });

let link = "";
/** The creator's circle Today, by URL: a fresh session has no circle selected. */
let circleToday = "";

function khatmSection(page: Page, n: number) {
  return page.locator("section", {
    has: page.getByRole("heading", { name: `Khatm ${n}` }),
  });
}

test("a member starts a khatm from Today, not a tab", async ({ page }) => {
  await signIn(page, CREATOR);
  // No Khatms tab: they are occasional, so they are not in the bar.
  await expect(
    page.getByRole("navigation", { name: "Primary" }).getByRole("link", {
      name: "Khatms",
    }),
  ).toHaveCount(0);

  // Profile lists them; an empty list says so.
  await page.goto("/profile");
  await page.getByRole("link", { name: /Shared khatms/ }).click();
  await page.waitForURL("**/khatms");
  await expect(page.getByText("No khatms yet")).toBeVisible();

  // The way in to START one is the quiet link at the bottom of Today, which
  // needs a circle to exist.
  await page.goto("/groups");
  await page.click('button:has-text("New group")');
  await page.fill("#new-group-name", `Khatm Circle ${STAMP}`);
  await page.click('button:has-text("Create group")');
  await page.waitForURL("**/group/manage");
  circleToday = new URL(page.url()).pathname.replace(
    /\/group\/manage$/,
    "/today",
  );
  await page
    .getByRole("navigation", { name: "Primary" })
    .getByRole("link", { name: "Today" })
    .click();
  await page.waitForURL("**/today");
  await page.getByRole("link", { name: "Start a shared khatm" }).click();
  await page.waitForURL("**/khatms/new");
  await page.fill("#khatm-title", TITLE);
  await page.fill("#khatm-dedication", "May Allah have mercy on him");
  // A member starts as themselves: no nickname field.
  await expect(page.locator("#khatm-creator-name")).toHaveCount(0);
  await page.getByRole("button", { name: "One more khatm" }).click();
  await expect(page.getByText("60 juz to share")).toBeVisible();
  await page.getByRole("button", { name: "Create and get the link" }).click();

  await page.waitForURL(/\/k\/[a-z0-9]{8}$/);
  link = new URL(page.url()).pathname;

  await expect(page.getByRole("heading", { name: TITLE })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Khatm 2" })).toBeVisible();
  await expect(page.getByText("0 of 60 juz read")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Manage" })).toBeVisible();
});

test("someone with no account claims a juz and marks it read", async ({
  browser,
}) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(link);

  // No sign-in wall, and no creator controls for a stranger.
  await expect(page.getByRole("heading", { name: TITLE })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Manage" })).toHaveCount(0);

  const khatm1 = khatmSection(page, 1);
  await khatm1.getByRole("button", { name: "Juz 7, open" }).click();
  await page.fill("#guest-name", "Zara");
  await page.getByRole("button", { name: "I’ll read juz 7" }).click();

  await expect(
    khatm1.getByRole("button", { name: "Juz 7, yours" }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Your juz" })).toBeVisible();

  await page.getByRole("button", { name: "Mark read" }).click();
  await expect(
    khatm1.getByRole("button", { name: "Juz 7, yours, read" }),
  ).toBeVisible();
  await expect(page.getByText("1 of 60 juz read")).toBeVisible();

  // The token is kept on this browser, so a reload still knows it's theirs.
  await page.reload();
  await expect(
    khatm1.getByRole("button", { name: "Juz 7, yours, read" }),
  ).toBeVisible();

  // And the khatm home lists it under this device.
  await page.goto("/khatm");
  await expect(
    page.getByRole("heading", { name: "On this device" }),
  ).toBeVisible();
  await expect(page.getByText(TITLE)).toBeVisible();

  // A second guest (a fresh browser) sees the juz as someone else's.
  const other = await browser.newContext();
  const otherPage = await other.newPage();
  await otherPage.goto(link);
  await expect(
    khatmSection(otherPage, 1).getByRole("button", {
      name: "Juz 7, held by Zara, read",
    }),
  ).toBeVisible();
  // ...and can see who is reading without tapping anything.
  const readers = khatmSection(otherPage, 1).getByRole("listitem").filter({
    hasText: "Zara",
  });
  await expect(readers).toContainText("juz 7");

  // The second guest claims and then gives a juz back from "Your juz".
  await khatmSection(otherPage, 1)
    .getByRole("button", { name: "Juz 8, open" })
    .click();
  await otherPage.fill("#guest-name", "Musa");
  await otherPage.getByRole("button", { name: "I’ll read juz 8" }).click();
  await expect(
    khatmSection(otherPage, 1).getByRole("button", { name: "Juz 8, yours" }),
  ).toBeVisible();
  await otherPage.getByRole("button", { name: "Give back juz 8" }).click();
  await expect(
    khatmSection(otherPage, 1).getByRole("button", { name: "Juz 8, open" }),
  ).toBeVisible();

  await other.close();
  await context.close();
});

test("the creator frees a juz and finds the khatm in their tab", async ({
  page,
}) => {
  await signIn(page, CREATOR);
  await page.goto(link);

  const khatm1 = khatmSection(page, 1);
  await khatm1
    .getByRole("button", { name: "Juz 7, held by Zara, read" })
    .click();
  await page.getByRole("button", { name: "Free this juz" }).click();
  await page.getByRole("button", { name: "Free it" }).click();
  await expect(
    khatm1.getByRole("button", { name: "Juz 7, open" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Add a khatm" }).click();
  await expect(page.getByRole("heading", { name: "Khatm 3" })).toBeVisible();

  // The back link lands a member in the app, not on the public page.
  await page.getByRole("link", { name: "Khatms" }).first().click();
  await page.waitForURL("**/khatms");
  await expect(page.getByText(TITLE)).toBeVisible();
  await expect(page.getByText("Started by you")).toBeVisible();

  // Today surfaces the khatm they started while it is still going. Opened by
  // URL: this is a fresh session, so no circle is selected yet and the Today
  // tab rightly leads to the circle picker.
  await page.goto(circleToday);
  const card = page.getByRole("region", { name: "Shared khatm" });
  await expect(card).toBeVisible();
  await expect(card).toContainText(TITLE);
  await expect(card).toContainText("0 of 90 read");
});

test("anyone gives a juz to someone else and anyone marks it read (D93)", async ({
  browser,
}) => {
  // The allocator: no account, a fresh browser.
  const giver = await browser.newContext();
  const page = await giver.newPage();
  await page.goto(link);
  const khatm1 = khatmSection(page, 1);
  await khatm1.getByRole("button", { name: "Juz 9, open" }).click();
  await page.getByRole("tab", { name: "Someone else" }).click();
  await page.fill("#their-name", "Aunty Fatima");
  await page.getByRole("button", { name: "Give them juz 9" }).click();
  // Held by the name typed, and NOT the allocator's own juz.
  await expect(
    khatm1.getByRole("button", { name: "Juz 9, held by Aunty Fatima" }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Your juz" })).toHaveCount(0);

  // Someone else entirely marks it read for her.
  const marker = await browser.newContext();
  const markerPage = await marker.newPage();
  await markerPage.goto(link);
  await khatmSection(markerPage, 1)
    .getByRole("button", { name: "Juz 9, held by Aunty Fatima" })
    .click();
  await markerPage.getByRole("button", { name: "Mark read" }).click();
  await expect(
    khatmSection(markerPage, 1).getByRole("button", {
      name: "Juz 9, held by Aunty Fatima, read",
    }),
  ).toBeVisible();
  // The marker did not give it, so they cannot take it back.
  await khatmSection(markerPage, 1)
    .getByRole("button", { name: "Juz 9, held by Aunty Fatima, read" })
    .click();
  await expect(
    markerPage.getByRole("button", { name: "Take it back" }),
  ).toHaveCount(0);
  await marker.close();

  // The allocator's browser can.
  await page.reload();
  await khatmSection(page, 1)
    .getByRole("button", { name: "Juz 9, held by Aunty Fatima, read" })
    .click();
  await page.getByRole("button", { name: "Take it back" }).click();
  await expect(
    khatmSection(page, 1).getByRole("button", { name: "Juz 9, open" }),
  ).toBeVisible();
  await giver.close();
});

test("a guest starts a khatm with no account and runs it from that browser", async ({
  browser,
}) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/khatm");
  await expect(page.getByText("No khatms yet")).toBeVisible();

  await page.getByRole("link", { name: "Start a khatm" }).first().click();
  await page.waitForURL("**/khatm/new");
  await page.fill("#khatm-title", GUEST_TITLE);
  await page.fill("#khatm-creator-name", "Yusuf");
  await page.getByRole("button", { name: "Create and get the link" }).click();

  await page.waitForURL(/\/k\/[a-z0-9]{8}$/);
  const guestLink = new URL(page.url()).pathname;
  await expect(page.getByRole("heading", { name: GUEST_TITLE })).toBeVisible();
  await expect(page.getByText("Started by Yusuf")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Manage" })).toBeVisible();

  await page.getByRole("button", { name: "Add a khatm" }).click();
  await expect(page.getByRole("heading", { name: "Khatm 2" })).toBeVisible();

  // Another browser has no owner token, so it cannot manage it.
  const other = await browser.newContext();
  const otherPage = await other.newPage();
  await otherPage.goto(guestLink);
  await expect(
    otherPage.getByRole("heading", { name: GUEST_TITLE }),
  ).toBeVisible();
  await expect(otherPage.getByRole("heading", { name: "Manage" })).toHaveCount(
    0,
  );
  await other.close();

  // The creator's browser finds it on the khatm home, then deletes it.
  await page.goto("/khatm");
  await expect(page.getByText(GUEST_TITLE)).toBeVisible();
  await page.getByText(GUEST_TITLE).click();
  await page.waitForURL(`**${guestLink}`);
  await page.getByRole("button", { name: "Delete" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Delete" })
    .click();
  await page.waitForURL("**/khatm");
  await expect(page.getByText(GUEST_TITLE)).toHaveCount(0);

  await context.close();
});

test("an unknown code says so instead of erroring", async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/k/zzzzzzzz");
  await expect(page.getByText("This khatm link isn’t valid")).toBeVisible();
  await context.close();
});
