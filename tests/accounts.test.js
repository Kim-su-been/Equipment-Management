import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createApplication } from "../server/app.js";
const initial = "Bootstrap-Test-12345",
  permanent = "Permanent-Test-67890";
test("real accounts enforce password change, role/person scopes, revocation, uniqueness and last administrator protection", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "partner360-accounts-"));
  const app = createApplication({
    dbPath: path.join(dir, "db.sqlite"),
    staticRoot: path.resolve("dist"),
    passwords: {},
    bootstrapPassword: initial,
    seedDemo: true,
    inviteTtlMs: 3600000,
  });
  await new Promise((r) => app.server.listen(0, "127.0.0.1", r));
  t.after(async () => {
    await app.close();
    await rm(dir, { recursive: true, force: true });
  });
  const request = async (url, body, cookie, method = body ? "POST" : "GET") => {
    const r = await fetch(
      `http://127.0.0.1:${app.server.address().port}${url}`,
      {
        method,
        headers: {
          "Content-Type": "application/json",
          ...(cookie ? { Cookie: cookie } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      },
    );
    return {
      status: r.status,
      data: await r.json(),
      cookie: r.headers.get("set-cookie")?.split(";")[0],
    };
  };
  assert.equal((await request("/api/session")).data.authMode, "accounts");
  assert.equal((await request("/api/state")).status, 401);
  assert.equal(
    (await request("/api/admin/login", { scope: "PMO", password: initial }))
      .status,
    404,
  );
  let admin = await request("/api/auth/login", {
    category: "staff",
    username: "admin",
    password: initial,
  });
  assert.equal(admin.status, 200);
  assert.equal(admin.data.state, null);
  assert.equal(
    (await request("/api/accounts", null, admin.cookie)).status,
    403,
  );
  assert.equal(
    (
      await request(
        "/api/auth/password",
        { currentPassword: initial, password: "short" },
        admin.cookie,
      )
    ).status,
    400,
  );
  const changed = await request(
    "/api/auth/password",
    { currentPassword: initial, password: permanent },
    admin.cookie,
  );
  assert.equal(changed.status, 200);
  const old = admin.cookie;
  admin = changed;
  assert.equal((await request("/api/state", null, old)).status, 401);
  let listing = await request("/api/accounts", null, admin.cookie);
  assert.equal(listing.status, 200);
  assert.ok(!JSON.stringify(listing.data.accounts).includes("password_hash"));
  const person = listing.data.people.find((p) => p.displayId === "GW-1"),
    second = listing.data.people.find((p) => p.displayId === "GW-2");
  const member = await request(
    "/api/accounts",
    {
      username: "gw_1",
      type: "member",
      personId: person.id,
      password: initial,
    },
    admin.cookie,
  );
  assert.equal(member.status, 201);
  assert.equal(
    (
      await request(
        "/api/accounts",
        {
          username: "gw_1_again",
          type: "member",
          personId: person.id,
          password: initial,
        },
        admin.cookie,
      )
    ).status,
    409,
  );
  const manager = await request(
    "/api/accounts",
    {
      username: "gw_manager",
      type: "manager",
      scope: "그룹웨어",
      password: initial,
    },
    admin.cookie,
  );
  assert.equal(manager.status, 201);
  assert.equal(
    (
      await request("/api/auth/login", {
        category: "staff",
        username: "gw_1",
        password: initial,
      })
    ).status,
    401,
  );
  let login = await request("/api/auth/login", {
    category: "member",
    username: "gw_1",
    password: initial,
  });
  login = await request(
    "/api/auth/password",
    { currentPassword: initial, password: permanent },
    login.cookie,
  );
  assert.equal(login.data.state.people.length, 1);
  assert.equal(login.data.state.people[0].id, person.id);
  assert.equal(
    (await request("/api/accounts", null, login.cookie)).status,
    403,
  );
  const forged = {
    operations: [
      {
        path: ["people", second.id, "email"],
        hadOld: true,
        oldValue: "gw_2@gmail.com",
        value: "forged@example.com",
      },
    ],
  };
  assert.equal(
    (await request("/api/state", forged, login.cookie, "PATCH")).status,
    403,
  );
  let mgr = await request("/api/auth/login", {
    category: "staff",
    username: "gw_manager",
    password: initial,
  });
  mgr = await request(
    "/api/auth/password",
    { currentPassword: initial, password: permanent },
    mgr.cookie,
  );
  assert.equal(mgr.data.state.people.length, 8);
  assert.ok(mgr.data.state.people.every((p) => p.project === "그룹웨어"));
  assert.equal((await request("/api/accounts", null, mgr.cookie)).status, 403);
  await request(
    `/api/accounts/${member.data.account.id}`,
    { active: false },
    admin.cookie,
    "PATCH",
  );
  assert.equal((await request("/api/state", null, login.cookie)).status, 401);
  await request(
    `/api/accounts/${member.data.account.id}`,
    { active: true, password: initial },
    admin.cookie,
    "PATCH",
  );
  assert.equal(
    (
      await request("/api/auth/login", {
        category: "member",
        username: "gw_1",
        password: permanent,
      })
    ).status,
    401,
  );
  assert.equal(
    (
      await request("/api/auth/login", {
        category: "member",
        username: "gw_1",
        password: initial,
      })
    ).data.actor.mustChangePassword,
    true,
  );
  assert.equal(
    (
      await request(
        `/api/accounts/${admin.data.actor.accountId}`,
        { active: false },
        admin.cookie,
        "PATCH",
      )
    ).status,
    400,
  );
  const hashes = app.store.db
    .prepare("SELECT password_hash FROM accounts")
    .all();
  assert.ok(
    hashes.every(
      (r) =>
        !r.password_hash.includes(initial) &&
        !r.password_hash.includes(permanent),
    ),
  );
});

test("account password and authenticated session persist through server restart without reapplying bootstrap", async () => {
  const dir = await mkdtemp(
    path.join(os.tmpdir(), "partner360-account-restart-"),
  );
  const config = {
    dbPath: path.join(dir, "db.sqlite"),
    staticRoot: path.resolve("dist"),
    passwords: {},
    bootstrapPassword: initial,
    seedDemo: false,
  };
  let app;
  const request = async (route, body, cookie) => {
    const response = await fetch(
      `http://127.0.0.1:${app.server.address().port}${route}`,
      {
        method: body ? "POST" : "GET",
        headers: {
          "Content-Type": "application/json",
          ...(cookie ? { Cookie: cookie } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      },
    );
    return {
      status: response.status,
      data: await response.json(),
      cookie: response.headers.get("set-cookie")?.split(";")[0],
    };
  };
  try {
    app = createApplication(config);
    await new Promise((r) => app.server.listen(0, "127.0.0.1", r));
    const login = await request("/api/auth/login", {
      category: "staff",
      username: "admin",
      password: initial,
    });
    const changed = await request(
      "/api/auth/password",
      { currentPassword: initial, password: permanent },
      login.cookie,
    );
    assert.equal(changed.status, 200);
    await app.close();
    app = null;
    app = createApplication({
      ...config,
      bootstrapPassword: "Different-Bootstrap-123456",
    });
    await new Promise((r) => app.server.listen(0, "127.0.0.1", r));
    const session = await request("/api/session", null, changed.cookie);
    assert.equal(session.data.actor.username, "admin");
    assert.equal(session.data.actor.mustChangePassword, false);
    assert.equal(
      (
        await request("/api/auth/login", {
          category: "staff",
          username: "admin",
          password: permanent,
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await request("/api/auth/login", {
          category: "staff",
          username: "admin",
          password: "Different-Bootstrap-123456",
        })
      ).status,
      401,
    );
    assert.equal(
      app.store.db.prepare("SELECT count(*) n FROM accounts").get().n,
      1,
    );
  } finally {
    if (app) await app.close();
    await rm(dir, { recursive: true, force: true });
  }
});
