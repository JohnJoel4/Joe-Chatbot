import { expect, test, type Page } from "@playwright/test";

async function startGuestWithMock(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Try as guest" }).click();
  await expect(page).toHaveURL(/\/chat$/);
  await page.getByTestId("connect-provider-cta").click();
  await expect(page).toHaveURL(/\/settings\/providers/);
  await page.getByTestId("key-input-mock").fill("mock-e2e-key-123");
  await page.getByTestId("key-save-mock").click();
  await expect(page.getByTestId("provider-mock").getByText("Connected")).toBeVisible();
  await page.getByTestId("back-to-chat").click();
  await expect(page).toHaveURL(/\/chat$/);
}

async function pickModel(page: Page, label: string) {
  await page.getByTestId("model-picker").click();
  await page.getByRole("option", { name: label }).click();
}

async function send(page: Page, text: string) {
  await page.getByTestId("composer").fill(text);
  await page.getByTestId("send").click();
}

test.describe.configure({ mode: "serial" });

test("guest connects a provider, streams, switches models and keeps history", async ({ page }) => {
  await startGuestWithMock(page);
  await pickModel(page, "Mock Fast");
  await send(page, "Hello from the end-to-end test");
  const first = page.getByTestId("assistant-message").first();
  await expect(first.getByTestId("model-badge")).toHaveText("Mock · Mock Fast");
  await expect(first).toContainText("received 1 message(s)");
  await expect(first.locator("pre code")).toContainText("const context = 1;");
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);

  // switch provider/model mid-conversation; context is preserved
  await pickModel(page, "Mock Slow");
  await send(page, "Second question");
  const second = page.getByTestId("assistant-message").nth(1);
  await expect(second.getByTestId("model-badge")).toHaveText("Mock · Mock Slow");
  await expect(second).toContainText("received 3 message(s)", { timeout: 15_000 });

  // auto-generated title appears in the sidebar
  await expect(page.getByTestId("conversation-item").first()).not.toHaveText("New chat");

  // persistence across reloads
  await page.reload();
  await expect(page.getByTestId("assistant-message")).toHaveCount(2);
  await expect(page.getByTestId("user-message").first()).toContainText("Hello from the end-to-end test");
});

test("stop, regenerate, edit, copy and error retry", async ({ page }) => {
  await startGuestWithMock(page);
  await pickModel(page, "Mock Slow");
  await send(page, "Please write a long answer");
  await expect(page.getByTestId("stop")).toBeVisible();
  await page.waitForTimeout(500);
  await page.getByTestId("stop").click();
  await expect(page.getByTestId("assistant-message").first()).toContainText("Stopped");
  await page.reload();
  await expect(page.getByTestId("assistant-message").first()).toContainText("Stopped");

  await pickModel(page, "Mock Fast");
  await page.getByRole("button", { name: "Regenerate response" }).click();
  await expect(page.getByTestId("assistant-message").first().getByTestId("model-badge")).toHaveText("Mock · Mock Fast");
  await expect(page.getByTestId("assistant-message").first()).toContainText("received 1 message(s)");

  // copy the reply to the clipboard
  await page.getByTestId("assistant-message").first().hover();
  await page.getByTestId("assistant-message").first().getByRole("button", { name: "Copy message" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("received 1 message(s)");

  // edit and resend the user message
  await page.getByTestId("user-message").first().hover();
  await page.getByRole("button", { name: "Edit message" }).click();
  await page.getByRole("textbox", { name: "Edit message" }).fill("An edited question");
  await page.getByRole("button", { name: "Save & resend" }).click();
  await expect(page.getByTestId("assistant-message").first()).toContainText('You said: "An edited question"');
  await expect(page.getByTestId("user-message")).toHaveCount(1);

  // provider error shows a clear message with retry
  await pickModel(page, "Mock Error");
  await send(page, "this will fail");
  await expect(page.getByTestId("message-error")).toContainText("temporarily unavailable");
  await pickModel(page, "Mock Fast");
  await page.getByTestId("message-error").getByRole("button", { name: "Retry" }).click();
  await expect(page.getByTestId("message-error")).toHaveCount(0);
  await expect(page.getByTestId("assistant-message").last()).toContainText("received 3 message(s)");
});

test("sidebar search, rename, archive, export and delete", async ({ page }) => {
  await startGuestWithMock(page);
  await send(page, "Quantum computing basics");
  await expect(page.getByTestId("assistant-message")).toHaveCount(1);
  await page.getByTestId("new-chat").click();
  await send(page, "Sourdough bread recipe");
  await expect(page.getByTestId("assistant-message")).toHaveCount(1);
  await expect(page.getByTestId("conversation-item")).toHaveCount(2);

  await page.getByTestId("search").fill("sourdough");
  await expect(page.getByTestId("conversation-item")).toHaveCount(1);
  await page.getByTestId("search").fill("");

  const item = page.getByTestId("conversation-item").first();
  await item.hover();
  await page.getByRole("button", { name: /^Actions for/ }).first().click();
  await page.getByRole("menuitem", { name: "Rename" }).click();
  await page.getByLabel("Title").fill("Bread notes");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByTestId("conversation-item").first()).toContainText("Bread notes");

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: /^Actions for Bread notes/ }).click();
  await page.getByRole("menuitem", { name: "Export Markdown" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("Bread-notes.md");

  await page.getByRole("button", { name: /^Actions for Bread notes/ }).click();
  await page.getByRole("menuitem", { name: "Archive" }).click();
  await expect(page.getByTestId("conversation-item")).toHaveCount(1);
  await page.getByRole("button", { name: "View archived" }).click();
  await expect(page.getByTestId("conversation-item")).toHaveCount(1);
  await expect(page.getByTestId("conversation-item")).toContainText("Bread notes");
  await page.getByRole("button", { name: "Back to recent chats" }).click();

  await page.getByRole("button", { name: /^Actions for/ }).first().click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await page.getByTestId("confirm-delete").click();
  await expect(page.getByText("No conversations yet")).toBeVisible();
});

test("guest upgrades to an account, signs out, signs back in and keeps data", async ({ page }) => {
  await startGuestWithMock(page);
  await send(page, "Remember this conversation");
  await expect(page.getByTestId("assistant-message")).toHaveCount(1);
  const email = `e2e-${Date.now()}@example.com`;
  await page.goto("/register");
  await expect(page.getByText("Your guest conversations and keys will move")).toBeVisible();
  await page.getByLabel("Name").fill("Taylor Tester");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("e2e-password-123");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/chat$/);
  await expect(page.getByText("Taylor Tester")).toBeVisible();
  await expect(page.getByTestId("conversation-item")).toHaveCount(1);

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("wrong-password-1");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Incorrect email or password")).toBeVisible();
  await page.getByLabel("Password").fill("e2e-password-123");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/chat$/);
  await expect(page.getByTestId("conversation-item")).toContainText("Remember this");
  await page.getByTestId("conversation-item").first().click();
  await expect(page.getByTestId("assistant-message")).toHaveCount(1);
});

test("theme toggle and settings pages", async ({ page }) => {
  await startGuestWithMock(page);
  await page.goto("/settings/preferences");
  await page.getByRole("radio", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.getByRole("radio", { name: "Light" }).click();
  await expect(page.locator("html")).not.toHaveClass(/dark/);

  await page.goto("/settings/memory");
  await page.getByLabel("New memory").fill("I prefer metric units");
  await page.getByRole("button", { name: "Remember" }).click();
  await expect(page.getByText("I prefer metric units")).toBeVisible();

  await page.goto("/settings/usage");
  await expect(page.getByText("estimates", { exact: false }).first()).toBeVisible();
  await page.goto("/settings/account");
  await expect(page.getByText("You are using a guest session")).toBeVisible();
});

test("@mobile sidebar works as a drawer on small screens", async ({ page }) => {
  await startGuestWithMock(page);
  await send(page, "Mobile message");
  await expect(page.getByTestId("assistant-message")).toHaveCount(1);
  await page.getByRole("button", { name: "Open sidebar" }).click();
  await expect(page.getByTestId("conversation-item").filter({ visible: true })).toHaveCount(1);
  await page.getByRole("button", { name: "Close sidebar" }).click();
  await expect(page.getByTestId("composer")).toBeVisible();
});
