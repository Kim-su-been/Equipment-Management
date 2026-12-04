import { fileURLToPath } from "node:url";
import path from "node:path";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { createApplication } from "./app.js";
const root = fileURLToPath(new URL("../", import.meta.url));
if (existsSync(path.join(root, ".env")))
  process.loadEnvFile(path.join(root, ".env"));
const passwords = {};
if (process.env.ADMIN_PASSWORD) passwords.PMO = process.env.ADMIN_PASSWORD;
if (process.env.SFA_MANAGER_PASSWORD)
  passwords.SFA = process.env.SFA_MANAGER_PASSWORD;
if (process.env.GW_MANAGER_PASSWORD)
  passwords["그룹웨어"] = process.env.GW_MANAGER_PASSWORD;
const dbPath = process.env.DB_PATH || path.join(root, "data/readyboard.sqlite");
const bootstrapFile = path.join(
  path.dirname(path.resolve(dbPath)),
  "bootstrap-admin.json",
);
let bootstrapPassword = process.env.BOOTSTRAP_ADMIN_PASSWORD;
let bootstrapUsername = process.env.BOOTSTRAP_ADMIN_USERNAME || "admin";
let existingAdmin = false;
if (existsSync(dbPath)) {
  const existing = new DatabaseSync(dbPath, { readOnly: true });
  try {
    existingAdmin = !!(
      existing
        .prepare(
          "SELECT name FROM sqlite_master WHERE type='table' AND name='accounts'",
        )
        .get() &&
      existing
        .prepare("SELECT id FROM accounts WHERE type='system' LIMIT 1")
        .get()
    );
  } finally {
    existing.close();
  }
}
if (!bootstrapPassword && !existingAdmin) {
  if (existsSync(bootstrapFile)) {
    const saved = JSON.parse(readFileSync(bootstrapFile, "utf8"));
    bootstrapUsername = saved.username;
    bootstrapPassword = saved.password;
  } else {
    mkdirSync(path.dirname(bootstrapFile), { recursive: true });
    bootstrapPassword = randomBytes(24).toString("base64url");
    writeFileSync(
      bootstrapFile,
      JSON.stringify(
        { username: bootstrapUsername, password: bootstrapPassword },
        null,
        2,
      ),
      { mode: 0o600 },
    );
    console.log(
      `최초 관리자 로그인 정보: ${bootstrapFile} (첫 로그인 후 비밀번호 변경)`,
    );
  }
}
const port = Number(process.env.API_PORT || 3001),
  host = process.env.API_HOST || "127.0.0.1";
const inviteHours = Number(process.env.INVITE_TTL_HOURS || 72);
if (!Number.isFinite(inviteHours) || inviteHours <= 0 || inviteHours > 720) {
  console.error("INVITE_TTL_HOURS는 0 초과 720 이하로 설정해 주세요.");
  process.exit(1);
}
const publicBase = process.env.PUBLIC_BASE_URL
  ? new URL(process.env.PUBLIC_BASE_URL).origin
  : "";
const app = createApplication({
  dbPath,
  bootstrapPassword,
  bootstrapUsername,
  allowLegacyLogin: process.env.ENABLE_LEGACY_ROLE_LOGIN === "true",
  staticRoot: path.join(root, "dist"),
  passwords,
  seedDemo: process.env.SEED_DEMO === "true",
  inviteKey: process.env.INVITE_ENCRYPTION_KEY,
  inviteTtlMs: inviteHours * 3600000,
  publicBaseUrl: publicBase,
  secureCookies: process.env.SECURE_COOKIES === "true",
  aiKey: process.env.OPENAI_API_KEY || "",
  aiBase: process.env.AI_BASE_URL || "https://api.openai.com/v1",
  aiModel: process.env.AI_MODEL || "gpt-4.1-mini",
  mailProvider: process.env.MAIL_PROVIDER || "mock",
  mailHost: process.env.MAIL_IMAP_HOST || "",
  mailPort: Number(process.env.MAIL_IMAP_PORT || 993),
  mailUser: process.env.MAIL_IMAP_USER || "",
  mailPassword: process.env.MAIL_IMAP_PASSWORD || "",
  mailAccessToken: process.env.MAIL_IMAP_ACCESS_TOKEN || "",
  mailFolder: process.env.MAIL_FOLDER || "",
  mailSearch: process.env.MAIL_SEARCH || "",
  mailSince: process.env.MAIL_SINCE || "",
});
app.server.listen(port, host, () =>
  console.log(
    `Partner360 server: http://${host}:${port} · SQLite persistence enabled`,
  ),
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => app.close().then(() => process.exit(0)));
