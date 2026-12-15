import { expect, test } from "@playwright/test";

/** The two-minute tour, as a visitor would do it. On a live site it starts as a guest. */
test("a visitor can go from the front page to a planned campaign", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));

  await page.goto("/");
  const started = Date.now();
  await page.getByRole("link", { name: "Open the dashboard" }).click();
  await page.waitForURL(/\/(dashboard|login)/);
  if (page.url().includes("/login")) {
    await page.getByRole("button", { name: "Open the demo" }).click();
    await page.waitForURL(/\/today/, { timeout: 30_000 });
    expect(Date.now() - started, "the guest demo should open in under 10 seconds").toBeLessThan(10_000);
    await page.goto("/dashboard");
  }
  await expect(page.getByText("Demo data.")).toBeVisible();

  await test.step("the weekly summary", async () => {
    await page.getByRole("button", { name: /Write this week's summary|Write again/ }).click();
    await expect(page.getByText("Code checked every number against your records.")).toBeVisible({ timeout: 60_000 });
  });

  await test.step("a lead and why it ranks first", async () => {
    await page.goto("/leads");
    await page.locator('main a[href^="/leads/"]:visible').first().click();
    await expect(page.getByRole("heading", { name: /^Fit: \d+$/ })).toBeVisible();
    await page.getByRole("button", { name: /Explain/ }).click();
    await expect(page.getByText("Written by AI from the facts on this page.")).toBeVisible({ timeout: 60_000 });
  });

  await test.step("the Copilot answers a suggested question", async () => {
    await page.goto("/copilot");
    await page.getByRole("button", { name: "Which campaign made the most money?" }).click();
    await expect(page.getByRole("heading", { name: "Campaign results" })).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText("There is no written answer")).toHaveCount(0);
  });

  await test.step("five agents build a campaign, and launching fills the calendar", async () => {
    await page.goto("/campaigns/new");
    await page.getByRole("button", { name: /Win bulk poster orders/ }).click();
    await page.getByRole("button", { name: "Build campaign" }).click();
    await page.getByRole("link", { name: "Open the campaign" }).click({ timeout: 150_000 });
    await page.getByRole("button", { name: "Approve all and launch" }).click();
    await page.getByRole("link", { name: "See on the calendar" }).click();
    await expect(page.getByRole("heading", { name: "When to post" })).toBeVisible();
    await expect(page.locator("main").getByText("Scheduled").or(page.locator('[aria-label*="scheduled"]')).first()).toBeAttached();
  });

  expect(problems).toEqual([]);
});

test("a WhatsApp export becomes a lead with its conversation, once", async ({ page }) => {
  await page.goto("/leads");
  if (page.url().includes("/login")) {
    await page.getByRole("button", { name: "Open the demo" }).click();
    await page.waitForURL(/\/today/, { timeout: 30_000 });
    await page.goto("/leads");
  }
  const bring = async () => {
    await page.getByRole("button", { name: "Import chats" }).click();
    await page.locator("input[type=file][multiple]").setInputFiles("public/samples/WhatsApp Chat - Zoya Contractor.txt");
    await page.getByRole("button", { name: "Import 1 chat" }).click();
  };
  await bring();
  await expect(page.getByText("13 new messages, added as a lead")).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "Done" }).click();
  await bring();
  await expect(page.getByText("Nothing new, all of it was here already")).toBeVisible();
  await page.getByRole("link", { name: "Zoya Contractor" }).click();
  await expect(page.getByRole("region", { name: "WhatsApp chat with Zoya Contractor" })).toContainText("Paid 500 just now");
  await page.getByRole("button", { name: "Read the chat" }).click();
  const found = page.getByRole("region", { name: "From the chat" });
  await found.getByRole("button", { name: /^Accept: Wants/ }).click();
  await expect(page.locator("dl").first()).toContainText("Framed poster");
});

test("an answer saved once is listed, and its question stops waiting", async ({ page }) => {
  await page.goto("/profile");
  if (page.url().includes("/login")) {
    await page.getByRole("button", { name: "Open the demo" }).click();
    await page.waitForURL(/\/today/, { timeout: 30_000 });
    await page.goto("/profile");
  }
  const answers = page.getByRole("region", { name: "What you tell customers" });
  const question = "Is there a discount for ordering more?";
  // Each open question has its own form, and the live shop can have more than one waiting.
  const form = answers.locator("form").filter({ has: page.getByRole("textbox", { name: question }) });
  await form.getByRole("textbox", { name: question }).fill("50 prints are ₹4,999");
  await form.getByRole("button", { name: "Save answer" }).click();
  await expect(answers.getByRole("button", { name: `Stop using: ${question}` })).toBeVisible();
  await expect(answers.getByRole("textbox", { name: question })).toHaveCount(0);
});

test("a quote is made, sent, accepted by the customer and its advance recorded", async ({ page, context, browser }) => {
  await page.goto("/leads?status=qualified");
  if (page.url().includes("/login")) {
    await page.getByRole("button", { name: "Open the demo" }).click();
    await page.waitForURL(/\/today/, { timeout: 30_000 });
    await page.goto("/leads?status=qualified");
  }
  await page.locator('main a[href^="/leads/"]:visible').first().click();
  await page.waitForURL(/\/leads\/[0-9a-f-]{36}/);
  const lead = page.url();

  await page.getByRole("button", { name: "Make a quote" }).click();
  const builder = page.getByRole("dialog");
  await builder.getByLabel("Quantity").first().fill("4");
  await builder.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Quote saved as a draft")).toBeVisible();

  // WhatsApp only opens with the text filled in. Nothing is sent from here.
  context.on("page", (opened) => void opened.close());
  const draft = page.getByRole("article", { name: /Draft$/ }).first();
  await draft.getByRole("button", { name: /Send on WhatsApp|Mark sent and copy/ }).click();
  const sent = page.getByRole("article", { name: /Sent$/ }).first();
  const link = (await sent.locator("p.wrap-anywhere").innerText()).match(/\/q\/[A-Za-z0-9_-]{22}/)![0];

  // The customer opens it without signing in.
  const customer = await (await browser.newContext({ viewport: { width: 375, height: 800 } })).newPage();
  await customer.goto(link);
  await customer.getByRole("button", { name: /Accept the quote|मंज़ूर करें/ }).click();
  await expect(customer.getByText(/You accepted this quote|आपने यह कोटेशन मंज़ूर किया/)).toBeVisible();

  await page.goto(lead);
  const accepted = page.getByRole("article", { name: /Accepted$/ }).first();
  await accepted.getByRole("button", { name: "Record" }).click();
  await expect(page.getByText("Payment recorded")).toBeVisible();
  await expect(accepted.getByLabel("Stage")).toHaveValue("advance_paid");
  await page.goto("/orders");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("in progress");
});

test("Today is the home screen, and a card can be done", async ({ page }) => {
  await page.goto("/login");
  if (page.url().includes("/login")) {
    await page.getByRole("button", { name: "Open the demo" }).click();
  }
  await page.waitForURL(/\/today/, { timeout: 30_000 });
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/money moves? for today|Nothing waiting/);
  const cards = page.getByRole("list", { name: "Today's cards, most important first" }).getByRole("listitem");
  const first = cards.first();
  const title = await first.getByRole("heading", { level: 2 }).innerText();
  await first.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText("Marked done")).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: title })).toHaveCount(0);
  await expect(page.getByText(/^[1-9]\d* done today/)).toBeVisible();

  await page.getByRole("link", { name: "This week" }).click();
  await expect(page.getByRole("heading", { name: "Quotes at risk" })).toBeVisible();
});

test("a customer's referral link credits the enquiry it brings, and their groups show in Settings", async ({ page, browser }) => {
  await page.goto("/login");
  if (page.url().includes("/login")) {
    await page.getByRole("button", { name: "Open the demo" }).click();
  }
  await page.waitForURL(/\/today/, { timeout: 30_000 });
  // A past customer: occasion cards also go to people who haven't ordered yet, so look among the won leads.
  await page.goto("/leads?status=won");
  const rows = page.locator('main a[href^="/leads/"]');
  await expect(rows.first()).toBeAttached();
  const won = [...new Set(await rows.evaluateAll((links) => links.map((l) => l.getAttribute("href")!.split("#")[0])))];
  const panel = page.getByRole("region", { name: "After the sale" });
  for (const href of won.slice(0, 15)) {
    await page.goto(href);
    if (/Champions|Loyal|At risk/.test(await panel.innerText())) break;
  }
  await expect(panel).toContainText(/Champions|Loyal|At risk/);
  const lead = page.url().split("/leads/")[1].split("#")[0];
  const before = Number((await panel.innerText()).match(/Brought (\d+) enquir/)?.[1] ?? 0);
  const { link } = await page.evaluate(async (id) => (await fetch(`/api/leads/${id}/referral`, { method: "POST" })).json(), lead);

  // A friend opens the link in their own browser, with no sign-in.
  const friend = await (await browser.newContext()).newPage();
  await friend.goto(new URL(link).pathname + new URL(link).search);
  await friend.getByLabel("What do you want?").selectOption({ index: 1 });
  await friend.getByLabel("Your name").fill("Smoke Friend");
  await friend.getByLabel("Phone or WhatsApp").fill("9000077777");
  await friend.getByLabel("How did you find us?").selectOption("referral");
  await friend.getByRole("checkbox", { name: /offers and reminders/ }).check();
  await friend.getByRole("button", { name: "Send enquiry" }).click();
  await expect(friend.getByRole("status")).toContainText("Thanks, Smoke");

  await page.reload();
  await expect(panel).toContainText(`Brought ${before + 1} enquir`);
  await expect(panel.getByRole("link", { name: "Smoke Friend" })).toBeVisible();

  await page.goto("/settings");
  await expect(page.getByRole("table", { name: "Customer groups with counts" })).toContainText("At risk");
});

test("a festival on the radar opens the campaign builder with last year's buyers chosen", async ({ page }) => {
  await page.goto("/login");
  if (page.url().includes("/login")) {
    await page.getByRole("button", { name: "Open the demo" }).click();
  }
  await page.waitForURL(/\/today/, { timeout: 30_000 });
  // The line under the radar, so the radar has arrived before it is counted.
  await expect(page.getByText(/done today/)).toBeVisible();
  const plan = page.getByRole("button", { name: /^Plan a campaign for / });
  // The radar shows festivals three to six weeks away, and some weeks of the year have none.
  test.skip((await plan.count()) === 0, "No festival is three to six weeks away today");
  const festival = (await plan.first().getAttribute("aria-label"))!.replace("Plan a campaign for ", "");
  await plan.first().click();
  await page.waitForURL(/\/campaigns\/new\?segment=/);
  await expect(page.getByRole("radio", { name: new RegExp(`Bought around ${festival}`) })).toBeChecked();
  await expect(page.getByLabel("What should it achieve?")).toHaveValue(new RegExp(festival));
});

test("the leak report counts money lost from records, and this week names one fix", async ({ page }) => {
  await page.goto("/login");
  if (page.url().includes("/login")) await page.getByRole("button", { name: "Open the demo" }).click();
  await page.waitForURL(/\/today/, { timeout: 30_000 });
  await page.goto("/insights/leaks");
  await expect(page.getByRole("heading", { level: 1, name: "Money leaks" })).toBeVisible();
  const first = page.getByRole("listitem").filter({ has: page.getByRole("heading", { level: 2 }) }).first();
  await first.getByText(/behind it$/).click();
  await expect(first.getByRole("link").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Orders by first-reply time" })).toBeVisible();
  await expect(page.getByText("Under 1 hour")).toBeVisible();
  await page.goto("/today?tab=week");
  await expect(page.getByRole("heading", { name: "Fix this week" })).toBeVisible();
  await page.getByRole("link", { name: "See every leak" }).click();
  await page.waitForURL(/\/insights\/leaks/);
});

test("a recorded WhatsApp webhook brings a new customer's chat, with their card on Today", async ({ page }) => {
  test.skip(Boolean(process.env.SMOKE_URL), "The sample message plays in the keyless demo only");
  await page.goto("/login");
  if (page.url().includes("/login")) await page.getByRole("button", { name: "Open the demo" }).click();
  await page.waitForURL(/\/today/, { timeout: 30_000 });
  await page.getByRole("button", { name: "Play a sample WhatsApp message" }).click();
  await page.waitForURL(/\/leads\/[^/]+#chat$/);
  await expect(page.getByRole("region", { name: "WhatsApp chat with Ritika Sood" })).toContainText("about 6 pieces in A2");
  await page.goto("/today");
  // On top, unless fresher or bigger enquiries are waiting: then among the rest.
  const card = page.getByRole("link", { name: "Reply to Ritika Sood" });
  if (!(await card.isVisible())) await page.getByText(/more cards?, most rupees first/).click();
  await expect(card).toBeVisible();
});
