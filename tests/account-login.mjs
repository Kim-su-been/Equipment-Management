import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { createApplication } from "../server/app.js";
const dir = await mkdtemp(path.join(os.tmpdir(), "partner360-login-ui-"));
const initial = "Browser-Initial-1234",
  password = "Browser-Permanent-5678";
const app = createApplication({
  dbPath: path.join(dir, "db.sqlite"),
  staticRoot: path.resolve("dist"),
  passwords: {},
  bootstrapPassword: initial,
  seedDemo: true,
  inviteTtlMs: 3600000,
});
await new Promise((r) => app.server.listen(0, "127.0.0.1", r));
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  async function login(page, name, category) {
    await page.goto(base);
    await page
      .getByRole("button", {
        name: category === "member" ? "수행사" : "담당자 · 관리자",
        exact: true,
      })
      .click();
    await page.getByLabel("아이디", { exact: true }).fill(name);
    await page.getByLabel("비밀번호", { exact: true }).fill(initial);
    await page.getByRole("button", { name: "로그인", exact: true }).click();
  }
  async function change(page) {
    await expect(
      page.getByRole("heading", { name: "최초 로그인 비밀번호 변경" }),
    ).toBeVisible();
    await page.getByLabel("현재 비밀번호", { exact: true }).fill(initial);
    await page.getByLabel("새 비밀번호", { exact: true }).fill(password);
    await page.getByLabel("새 비밀번호 확인", { exact: true }).fill(password);
    await page
      .getByRole("button", { name: "비밀번호 변경", exact: true })
      .click();
  }
  await page.goto(base);
  await expect(
    page.getByRole("heading", { name: "파트너360 로그인" }),
  ).toBeVisible();
  await page.screenshot({
    path: "artifacts/accounts-login.png",
    animations: "disabled",
  });
  await login(page, "admin", "staff");
  await change(page);
  await expect(
    page.getByRole("heading", { name: "시스템 관리자", exact: true }),
  ).toBeVisible();
  await page.getByLabel("계정 유형").selectOption("manager");
  await page.getByLabel("관리 범위").selectOption("그룹웨어");
  await page.getByLabel("아이디", { exact: true }).fill("gw.manager");
  await page.getByLabel("표시 이름").fill("그룹웨어 담당자");
  await page.getByLabel("초기 비밀번호").fill(initial);
  await page.getByRole("button", { name: "계정 생성", exact: true }).click();
  await expect(
    page.locator("tbody tr").filter({ hasText: "gw.manager" }),
  ).toBeVisible();
  await page.getByLabel("계정 유형").selectOption("member");
  await page
    .getByLabel("연결 인원")
    .selectOption({
      label: (
        await page.getByLabel("연결 인원").locator("option").allTextContents()
      ).find((t) => t.startsWith("GW-1 ·")),
    });
  await page.getByLabel("아이디", { exact: true }).fill("gw.member");
  await page.getByLabel("초기 비밀번호").fill(initial);
  await page.getByRole("button", { name: "계정 생성", exact: true }).click();
  await expect(
    page.locator("tbody tr").filter({ hasText: "gw.member" }),
  ).toBeVisible();
  await page.screenshot({
    path: "artifacts/accounts-admin.png",
    animations: "disabled",
  });
  const context = await browser.newContext(),
    member = await context.newPage();
  await login(member, "gw.member", "member");
  await change(member);
  await expect(member.locator(".member-work")).toContainText("GW-1");
  assert.equal(
    (await (await member.request.get(base + "/api/state")).json()).state.people
      .length,
    1,
  );
  await member.reload();
  await expect(member.locator(".member-work")).toContainText("GW-1");
  const mgrContext = await browser.newContext(),
    mgr = await mgrContext.newPage();
  await login(mgr, "gw.manager", "staff");
  await change(mgr);
  await expect(mgr.locator(".dashboard-work")).toBeVisible();
  const scoped = await (await mgr.request.get(base + "/api/state")).json();
  assert.equal(scoped.state.people.length, 8);
  assert.ok(scoped.state.people.every((p) => p.project === "그룹웨어"));
  assert.equal((await mgr.request.get(base + "/api/accounts")).status(), 403);
  await page
    .locator("tbody tr")
    .filter({ hasText: "gw.member" })
    .getByRole("button", { name: "사용 중지", exact: true })
    .click();
  await expect(
    page.locator("tbody tr").filter({ hasText: "gw.member" }),
  ).toContainText("중지");
  assert.equal((await member.request.get(base + "/api/state")).status(), 401);
  await member.reload();
  await expect(
    member.getByRole("heading", { name: "파트너360 로그인" }),
  ).toBeVisible();
  await member.setViewportSize({ width: 390, height: 844 });
  assert.ok(
    await member.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  );
  await member.screenshot({
    path: "artifacts/accounts-login-mobile.png",
    animations: "disabled",
  });
  assert.deepEqual(errors, []);
  console.log(
    "Accounts browser: login first, mandatory password change, admin creates staff/member, independent browser sessions, own/project scope, persisted login, account disable/session revocation, admin protection and mobile login passed.",
  );
} finally {
  await browser.close();
  await app.close();
  await rm(dir, { recursive: true, force: true });
}
