import { useState } from "react";
import ServiceLogo from "./ServiceLogo.jsx";
import BrandCharacters from "./BrandCharacters.jsx";
import { ContinueRegistration } from "./AccessPortal.jsx";
import { api } from "./api.js";
export function AccountLogin({ onLogin, error, onReload, registered }) {
  const [category, setCategory] = useState("member"),
    [username, setUsername] = useState(""),
    [password, setPassword] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [invite, setInvite] = useState(false);
  return (
    <main className="access-page">
      <section className="access-brand">
        <h1>
          <ServiceLogo />
        </h1>
        <h2>
          파트너와 프로젝트의
          <br />
          모든 준비를 한곳에서.
        </h2>
        <p>담당자가 발급한 개인 계정으로 로그인하세요.</p>
        <BrandCharacters label="파트너360 캐릭터" />
      </section>
      <section className="access-panel">
        <h2>파트너360 로그인</h2>
        <div className="tabs" aria-label="로그인 유형">
          {[
            ["member", "수행사"],
            ["staff", "담당자 · 관리자"],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={category === key ? "active" : ""}
              aria-pressed={category === key}
              onClick={() => {
                setCategory(key);
                setPassword("");
                setMessage("");
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {registered && (
          <p role="status">
            본인 등록을 완료했습니다. 담당자가 발급한 계정으로 로그인해 주세요.
          </p>
        )}
        {error ? (
          <div role="alert" className="notice error">
            로그인 서버에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.
            <button className="btn" onClick={onReload}>
              다시 연결
            </button>
          </div>
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setMessage("");
              try {
                onLogin(
                  await api("/api/auth/login", {
                    method: "POST",
                    body: { category, username, password },
                  }),
                );
              } catch (e) {
                setMessage(e.message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <label className="field">
              <span>아이디</span>
              <input
                aria-label="아이디"
                autoComplete="username"
                required
                maxLength={80}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
            </label>
            <label className="field">
              <span>비밀번호</span>
              <input
                aria-label="비밀번호"
                type="password"
                autoComplete="current-password"
                required
                maxLength={128}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            {message && (
              <p role="alert" className="notice error">
                {message}
              </p>
            )}
            <button className="btn primary" disabled={busy}>
              {busy ? "로그인 중…" : "로그인"}
            </button>
          </form>
        )}
        <p>
          계정 발급·비밀번호 초기화는 프로젝트 담당자 또는 시스템 관리자에게
          문의해 주세요.
        </p>
        <button className="text-link" onClick={() => setInvite(!invite)}>
          개인 초대 링크로 본인 등록
        </button>
        {invite && <ContinueRegistration />}
      </section>
    </main>
  );
}
export function ChangePassword({ onComplete, onLogout, initial = true }) {
  const [form, setForm] = useState({
      currentPassword: "",
      password: "",
      confirm: "",
    }),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <main className="account-password-page">
      <section className="card">
        <ServiceLogo />
        <h1>{initial ? "최초 로그인 비밀번호 변경" : "비밀번호 변경"}</h1>
        <p>
          12~128자의 새 비밀번호로 변경해 주세요. 변경하면 다른 로그인 세션은
          종료됩니다.
        </p>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setError("");
            if (form.password !== form.confirm) {
              setError("새 비밀번호 확인이 일치하지 않습니다.");
              return;
            }
            setBusy(true);
            try {
              onComplete(
                await api("/api/auth/password", { method: "POST", body: form }),
              );
            } catch (e) {
              setError(e.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          {[
            ["currentPassword", "현재 비밀번호"],
            ["password", "새 비밀번호"],
            ["confirm", "새 비밀번호 확인"],
          ].map(([key, label]) => (
            <label className="field" key={key}>
              <span>{label}</span>
              <input
                type="password"
                required
                minLength={key === "currentPassword" ? 1 : 12}
                maxLength={128}
                autoComplete={
                  key === "currentPassword"
                    ? "current-password"
                    : "new-password"
                }
                value={form[key]}
                onChange={(e) => setForm({ ...form, [key]: e.target.value })}
              />
            </label>
          ))}
          {error && (
            <p className="notice error" role="alert">
              로그인 서버에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.
            </p>
          )}
          <button className="btn primary" disabled={busy}>
            비밀번호 변경
          </button>
          <button className="btn" type="button" onClick={onLogout}>
            로그아웃
          </button>
        </form>
      </section>
    </main>
  );
}
