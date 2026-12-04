import {
  randomBytes,
  randomUUID,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
const fail = (message, status = 400) => {
  throw Object.assign(new Error(message), { status });
};
const hash = (password, salt = randomBytes(16).toString("hex")) =>
  `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
function validPassword(password) {
  if (
    typeof password !== "string" ||
    password.length < 12 ||
    password.length > 128
  )
    fail("비밀번호는 12~128자로 입력해 주세요.");
}
const safe = ({ password_hash, ...row }) => ({
  ...row,
  active: !!row.active,
  mustChangePassword: !!row.must_change,
});
export function accounts(store, config) {
  const db = store.db;
  db.exec(`CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY, username TEXT UNIQUE NOT NULL, label TEXT NOT NULL, type TEXT NOT NULL, scope TEXT, person_id TEXT, password_hash TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, must_change INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL);
 CREATE UNIQUE INDEX IF NOT EXISTS one_member_account ON accounts(person_id) WHERE person_id IS NOT NULL;`);
  if (!db.prepare("SELECT id FROM accounts WHERE type='system'").get()) {
    const password =
      config.bootstrapPassword ||
      (config.testMode || config.allowLegacyLogin
        ? config.passwords?.PMO
        : null);
    if (!password) fail("관리자 초기 비밀번호 설정이 필요합니다.");
    insert(
      {
        username: config.bootstrapUsername || "admin",
        label: "시스템 관리자",
        type: "system",
        password,
      },
      true,
    );
  }
  function insert(input, bootstrap = false) {
    const username = String(input.username || "")
      .trim()
      .toLowerCase();
    if (!/^[a-z0-9][a-z0-9_.@-]{2,79}$/.test(username))
      fail("아이디는 영문·숫자와 _.@-를 사용해 3~80자로 입력해 주세요.");
    if (!bootstrap) validPassword(input.password);
    if (
      typeof input.password !== "string" ||
      !input.password ||
      input.password.length > 128
    )
      fail("비밀번호를 확인해 주세요.");
    if (db.prepare("SELECT id FROM accounts WHERE username=?").get(username))
      fail("이미 사용 중인 아이디입니다.", 409);
    if (!["system", "manager", "member"].includes(input.type))
      fail("계정 유형을 확인해 주세요.");
    const person =
      input.type === "member"
        ? store.load().people.find((p) => p.id === input.personId)
        : null;
    if (input.type === "member" && !person)
      fail("연결할 인원을 선택해 주세요.");
    if (
      person &&
      db.prepare("SELECT id FROM accounts WHERE person_id=?").get(person.id)
    )
      fail("이미 계정이 연결된 인원입니다.", 409);
    const scope =
      input.type === "system"
        ? "PMO"
        : input.type === "member"
          ? person.project
          : input.scope;
    if (!["PMO", "SFA", "그룹웨어"].includes(scope))
      fail("관리 프로젝트를 선택해 주세요.");
    const label = String(input.label || person?.name || username).trim();
    if (!label || label.length > 80)
      fail("표시 이름은 80자 이내로 입력해 주세요.");
    const id = randomUUID();
    db.prepare("INSERT INTO accounts VALUES(?,?,?,?,?,?,?,?,?,?)").run(
      id,
      username,
      label,
      input.type,
      scope,
      person?.id || null,
      hash(input.password),
      1,
      1,
      new Date().toISOString(),
    );
    return safe(db.prepare("SELECT * FROM accounts WHERE id=?").get(id));
  }
  function actor(row) {
    if (!row?.active) return null;
    const person =
      row.person_id && store.load().people.find((p) => p.id === row.person_id);
    if (
      row.type === "member" &&
      (!person || person.registrationStatus !== "registered")
    )
      return null;
    return {
      kind: row.type === "member" ? "member" : "admin",
      scope: row.type === "member" ? undefined : row.scope,
      personId: person?.id,
      project: person?.project,
      accountId: row.id,
      systemAdmin: row.type === "system",
      username: row.username,
      accountLabel: row.label,
      mustChangePassword: !!row.must_change,
    };
  }
  return {
    list: () =>
      db
        .prepare("SELECT * FROM accounts ORDER BY created_at,id")
        .all()
        .map(safe),
    create: insert,
    resolve: (id) =>
      actor(db.prepare("SELECT * FROM accounts WHERE id=?").get(id)),
    login: (input) => {
      const row = db.prepare("SELECT * FROM accounts WHERE username=?").get(
        String(input.username || "")
          .trim()
          .toLowerCase(),
      );
      const stored =
        row?.password_hash ||
        hash("dummy-password-never-used", "dummy-account-salt");
      const [salt, key] = stored.split(":");
      const password =
        typeof input.password === "string" && input.password.length <= 128
          ? input.password
          : "";
      const matches = timingSafeEqual(
        scryptSync(password, salt, 64),
        Buffer.from(key, "hex"),
      );
      if (
        !row ||
        !matches ||
        !row.active ||
        (input.category === "member"
          ? row.type !== "member"
          : row.type === "member")
      )
        fail("아이디·비밀번호와 로그인 유형을 확인해 주세요.", 401);
      const result = actor(row);
      if (!result)
        fail(
          "본인 등록을 먼저 완료해 주세요. 담당자에게 개인 초대 링크를 요청해 주세요.",
          409,
        );
      return result;
    },
    changePassword: (who, input) => {
      const row = db
        .prepare("SELECT * FROM accounts WHERE id=?")
        .get(who.accountId);
      const [salt, key] = row.password_hash.split(":");
      const old =
        typeof input.currentPassword === "string" &&
        input.currentPassword.length <= 128
          ? input.currentPassword
          : "";
      if (!timingSafeEqual(scryptSync(old, salt, 64), Buffer.from(key, "hex")))
        fail("현재 비밀번호가 일치하지 않습니다.", 403);
      validPassword(input.password);
      if (old === input.password) fail("새 비밀번호를 입력해 주세요.");
      db.prepare(
        "UPDATE accounts SET password_hash=?, must_change=0 WHERE id=?",
      ).run(hash(input.password), row.id);
      revoke(row.id);
    },
    update: (who, id, input) => {
      const row = db.prepare("SELECT * FROM accounts WHERE id=?").get(id);
      if (!row) fail("계정을 찾을 수 없습니다.", 404);
      if (
        row.type === "system" &&
        input.active === false &&
        db
          .prepare(
            "SELECT count(*) n FROM accounts WHERE type='system' AND active=1",
          )
          .get().n <= 1
      )
        fail("마지막 활성 관리자 계정은 비활성화할 수 없습니다.");
      if (input.active !== undefined && typeof input.active !== "boolean")
        fail("활성 상태를 확인해 주세요.");
      if (input.password !== undefined) {
        validPassword(input.password);
        db.prepare(
          "UPDATE accounts SET password_hash=?,must_change=1 WHERE id=?",
        ).run(hash(input.password), id);
      }
      if (input.active !== undefined)
        db.prepare("UPDATE accounts SET active=? WHERE id=?").run(
          input.active ? 1 : 0,
          id,
        );
      revoke(id);
      return safe(db.prepare("SELECT * FROM accounts WHERE id=?").get(id));
    },
  };
  function revoke(id) {
    for (const row of db.prepare("SELECT token_hash,actor FROM sessions").all())
      if (JSON.parse(row.actor).accountId === id)
        db.prepare("DELETE FROM sessions WHERE token_hash=?").run(
          row.token_hash,
        );
  }
}
