import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chooseDemoRole } from "./demo-controls.mjs";
import { statePatch } from "../src/state-patch.js";
const html = await readFile("preview/readyboard-offline.html");
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", (r) =>
    r.request().isNavigationRequest()
      ? r.fulfill({ body: html, contentType: "text/html" })
      : r.abort(),
  );
  await page.goto("http://localhost:5232/");
  await expect(page.locator(".dashboard-work")).toBeVisible();
  const call = (body) =>
    page.evaluate(async (body) => {
      const response = await fetch(
        "/api/state",
        body
          ? {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(body),
            }
          : {},
      );
      return { status: response.status, data: await response.json() };
    }, body);
  const state = async () => (await call()).data.state;
  const initial = await state();
  const gw = initial.people.filter((p) => p.project === "그룹웨어");
  assert.equal(gw.length, 8);
  for (let i = 1; i <= 8; i++)
    assert.equal(
      gw.find((p) => p.displayId === `GW-${i}`).email,
      `gw_${i}@gmail.com`,
    );
  const person = gw.find((p) => p.displayId === "GW-1");
  // Persist this fresh workspace, then simulate a saved pre-release demo.
  await call({ operations: [] });
  await page.evaluate(async (personId) => {
    const db = await new Promise((resolve, reject) => {
      const r = indexedDB.open("readyboard-offline-v1", 1);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    const workspace = await new Promise((resolve, reject) => {
      const r = db
        .transaction("workspace")
        .objectStore("workspace")
        .get("current");
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    workspace.state.people.find((p) => p.id === personId).email = "";
    workspace.state.people.find((p) => p.displayId === "GW-2").email =
      "custom@example.com";
    await new Promise((resolve, reject) => {
      const t = db.transaction("workspace", "readwrite");
      t.objectStore("workspace").put(workspace, "current");
      t.oncomplete = resolve;
      t.onerror = () => reject(t.error);
    });
    db.close();
  }, person.id);
  await page.reload();
  await expect(page.locator(".dashboard-work")).toBeVisible();
  let data = await state();
  assert.equal(data.people.length, 18);
  assert.equal(
    data.people.find((p) => p.id === person.id).email,
    "gw_1@gmail.com",
  );
  assert.equal(
    data.people.find((p) => p.displayId === "GW-2").email,
    "custom@example.com",
  );
  assert.deepEqual(
    data.people.find((p) => p.id === person.id).tasks,
    person.tasks,
  );
  assert.equal(
    data.notifications.filter((n) => n.kind === "profile_updated").length,
    0,
  );
  const nav = async (name) => {
    if (await page.evaluate(() => innerWidth < 751))
      await page
        .getByRole("button", { name: "메뉴 열기", exact: true })
        .click();
    await page
      .locator(".sidebar")
      .getByRole("button", { name, exact: true })
      .click();
  };
  await chooseDemoRole(page, "member", person.id);
  await nav("내 정보");
  await expect(page.locator(".profile-details")).toContainText(
    "gw_1@gmail.com",
  );
  await page.getByRole("button", { name: "내 정보 수정", exact: true }).click();
  let modal = page.getByRole("dialog", { name: "내 정보 수정", exact: true });
  await expect(
    modal.getByRole("button", {
      name: "저장하고 담당자에게 알림",
      exact: true,
    }),
  ).toBeDisabled();
  await modal.getByLabel("이메일", { exact: true }).fill("invalid");
  await modal
    .getByRole("button", { name: "저장하고 담당자에게 알림", exact: true })
    .click();
  await expect(modal).toContainText("이메일 주소 형식을 확인");
  assert.equal((await state()).people[0].email, "gw_1@gmail.com");
  await modal.getByRole("button", { name: "취소", exact: true }).click();
  await page.getByRole("button", { name: "내 정보 수정", exact: true }).click();
  modal = page.getByRole("dialog", { name: "내 정보 수정", exact: true });
  await modal.getByLabel("연락처", { exact: true }).fill("01055550001");
  await modal
    .getByLabel("이메일", { exact: true })
    .fill("gw1.updated@example.com");
  await modal
    .getByRole("button", { name: "저장하고 담당자에게 알림", exact: true })
    .click();
  await expect(modal).not.toBeVisible();
  await expect(page.locator(".profile-details")).toContainText(
    "gw1.updated@example.com",
  );
  data = await state();
  assert.equal(data.people[0].id, person.id);
  assert.deepEqual(data.people[0].tasks, person.tasks);
  assert.ok(!data.notifications.some((n) => n.kind === "profile_updated"));
  await chooseDemoRole(page, "sfa");
  await page.getByRole("button", { name: "알림 열기", exact: true }).click();
  await expect(page.locator(".notifications-popover")).not.toContainText(
    "GW-1님이 본인 정보를 수정했습니다",
  );
  await page.locator(".popover-scrim").click({ position: { x: 700, y: 500 } });
  await chooseDemoRole(page, "gw");
  data = await state();
  const notices = data.notifications.filter(
    (n) => n.kind === "profile_updated",
  );
  assert.equal(notices.length, 1);
  assert.equal(notices[0].read, false);
  await page.getByRole("button", { name: "알림 열기", exact: true }).click();
  await expect(page.locator(".notifications-popover")).toContainText(
    "gw_1@gmail.com → gw1.updated@example.com",
  );
  await page
    .getByRole("button", { name: /GW-1님이 본인 정보를 수정했습니다/ })
    .click();
  await expect(
    page.getByRole("dialog", { name: "GW-1 · 인원 상세", exact: true }),
  ).toContainText("gw1.updated@example.com");
  await expect(page.locator(".modal-tabs button.active")).toHaveText(
    "기본 정보",
  );
  await page.screenshot({
    path: "artifacts/profile-edit-staff-detail.png",
    animations: "disabled",
  });
  await page.getByRole("dialog").getByLabel("닫기", { exact: true }).click();
  await chooseDemoRole(page, "pmo");
  assert.equal(
    (await state()).notifications.filter((n) => n.kind === "profile_updated")
      .length,
    1,
  );
  await chooseDemoRole(page, "member", person.id);
  await nav("내 정보");
  await page.reload();
  await expect(page.locator(".member-work")).toBeVisible();
  await nav("내 정보");
  await expect(page.locator(".profile-details")).toContainText(
    "gw1.updated@example.com",
  );
  await page.getByRole("button", { name: "내 정보 수정", exact: true }).click();
  modal = page.getByRole("dialog", { name: "내 정보 수정", exact: true });
  await modal.getByLabel("이메일", { exact: true }).fill("stale@example.com");
  const before = await state(),
    concurrent = structuredClone(before);
  concurrent.people[0].email = "concurrent@example.com";
  assert.equal(
    (await call({ operations: statePatch(before, concurrent) })).status,
    200,
  );
  await modal
    .getByRole("button", { name: "저장하고 담당자에게 알림", exact: true })
    .click();
  await expect(
    modal.getByRole("button", { name: "최신 정보 다시 불러오기", exact: true }),
  ).toBeVisible();
  await modal
    .getByRole("button", { name: "최신 정보 다시 불러오기", exact: true })
    .click();
  await expect(modal.getByLabel("이메일", { exact: true })).toHaveValue(
    "concurrent@example.com",
  );
  await expect(
    modal.getByRole("button", {
      name: "저장하고 담당자에게 알림",
      exact: true,
    }),
  ).toBeDisabled();
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  );
  await page.screenshot({
    path: "artifacts/profile-edit-mobile.png",
    animations: "disabled",
  });
  await modal.getByRole("button", { name: "취소", exact: true }).click();
  await chooseDemoRole(page, "pmo");
  data = await state();
  assert.equal(
    data.notifications.filter((n) => n.kind === "profile_updated").length,
    2,
  );
  assert.deepEqual(
    data.people.filter((p) => p.project === "SFA"),
    initial.people.filter((p) => p.project === "SFA"),
  );
  assert.deepEqual(errors, []);
  console.log(
    "Profile editing: GW email defaults/backfill without reset, custom-address preservation, validation/cancel/save, same ID/tasks, GW/PMO-only notification and detail routing, persistence, stale-write reload and mobile passed.",
  );
} finally {
  await browser.close();
}
