import { useEffect, useState } from "react";
import { api } from "./api.js";
import ServiceLogo from "./ServiceLogo.jsx";
export default function AdminConsole({
  actor,
  onLogout,
  onWorkspace,
  onPassword,
}) {
  const [data, setData] = useState({ accounts: [], people: [] }),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [reset, setReset] = useState(null),
    [newPassword, setNewPassword] = useState("");
  const empty = {
    username: "",
    label: "",
    password: "",
    type: "manager",
    scope: "SFA",
    personId: "",
  };
  const [form, setForm] = useState(empty);
  const load = async () => setData(await api("/api/accounts"));
  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, []);
  async function run(action) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await action();
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="account-admin-page">
      <header>
        <ServiceLogo />
        <div>
          <h1>시스템 관리자</h1>
          <p>{actor.accountLabel} · 계정과 접근 권한 관리</p>
        </div>
        <nav>
          <button className="btn" onClick={onWorkspace}>
            업무 화면
          </button>
          <button className="btn" onClick={onPassword}>
            비밀번호 변경
          </button>
          <button className="btn" onClick={onLogout}>
            로그아웃
          </button>
        </nav>
      </header>
      {error && (
        <p role="alert" className="notice error">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="notice">
          {message}
        </p>
      )}
      <section className="card">
        <h2>계정 발급</h2>
        <p>
          수행사 계정은 명단의 한 인원과 연결합니다. 최초 로그인에는 비밀번호를
          반드시 변경합니다.
        </p>
        <form
          className="form-grid"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              await api("/api/accounts", { method: "POST", body: form });
              setForm(empty);
              setMessage(
                "계정을 발급했습니다. 아이디와 초기 비밀번호를 해당 사용자에게 전달해 주세요.",
              );
            });
          }}
        >
          <label className="field">
            <span>계정 유형</span>
            <select
              value={form.type}
              onChange={(e) =>
                setForm({ ...form, type: e.target.value, personId: "" })
              }
            >
              <option value="manager">담당자</option>
              <option value="member">수행사</option>
              <option value="system">시스템 관리자</option>
            </select>
          </label>
          {form.type === "manager" && (
            <label className="field">
              <span>관리 범위</span>
              <select
                value={form.scope}
                onChange={(e) => setForm({ ...form, scope: e.target.value })}
              >
                <option>PMO</option>
                <option>SFA</option>
                <option>그룹웨어</option>
              </select>
            </label>
          )}
          {form.type === "member" && (
            <label className="field">
              <span>연결 인원</span>
              <select
                required
                value={form.personId}
                onChange={(e) => setForm({ ...form, personId: e.target.value })}
              >
                <option value="">인원 선택</option>
                {data.people
                  .filter(
                    (p) => !data.accounts.some((a) => a.person_id === p.id),
                  )
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · {p.company} · {p.project} (
                      {p.registrationStatus === "registered"
                        ? "등록 완료"
                        : "본인 등록 대기"}
                      )
                    </option>
                  ))}
              </select>
            </label>
          )}
          {[
            ["username", "아이디", "text"],
            ["label", "표시 이름", "text"],
            ["password", "초기 비밀번호", "password"],
          ].map(([key, label, type]) => (
            <label className="field" key={key}>
              <span>{label}</span>
              <input
                required={key !== "label"}
                type={type}
                minLength={key === "password" ? 12 : undefined}
                maxLength={key === "password" ? 128 : 80}
                autoComplete={key === "password" ? "new-password" : "off"}
                value={form[key]}
                onChange={(e) => setForm({ ...form, [key]: e.target.value })}
              />
            </label>
          ))}
          <div>
            <button className="btn primary" disabled={busy}>
              계정 생성
            </button>
          </div>
        </form>
      </section>
      <section className="card">
        <h2>계정 목록 · {data.accounts.length}개</h2>
        <div className="account-table-scroll">
          <table>
            <thead>
              <tr>
                {["아이디 / 이름", "권한 / 범위", "상태", "관리"].map((x) => (
                  <th key={x}>{x}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.accounts.map((a) => (
                <tr key={a.id}>
                  <td>
                    <strong>{a.username}</strong>
                    <br />
                    {a.label}
                  </td>
                  <td>
                    {a.type === "system"
                      ? "시스템 관리자"
                      : a.type === "manager"
                        ? "담당자"
                        : "수행사"}{" "}
                    · {a.scope}
                  </td>
                  <td>
                    {a.active ? "사용 중" : "중지"}
                    {a.mustChangePassword && " · 비밀번호 변경 대기"}
                  </td>
                  <td>
                    <button
                      className="btn"
                      disabled={busy || a.id === actor.accountId}
                      onClick={() =>
                        run(async () => {
                          await api(`/api/accounts/${a.id}`, {
                            method: "PATCH",
                            body: { active: !a.active },
                          });
                          setMessage(
                            "계정 상태를 변경하고 기존 로그인 세션을 종료했습니다.",
                          );
                        })
                      }
                    >
                      {a.active ? "사용 중지" : "활성화"}
                    </button>
                    <button
                      className="btn"
                      onClick={() => {
                        setReset(a);
                        setNewPassword("");
                      }}
                    >
                      비밀번호 초기화
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      {reset && (
        <section className="card" role="region" aria-label="비밀번호 초기화">
          <h2>{reset.username} 비밀번호 초기화</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                await api(`/api/accounts/${reset.id}`, {
                  method: "PATCH",
                  body: { password: newPassword },
                });
                setReset(null);
                setNewPassword("");
                setMessage(
                  "초기화했습니다. 새 임시 비밀번호를 사용자에게 전달해 주세요.",
                );
              });
            }}
          >
            <label className="field">
              <span>새 임시 비밀번호</span>
              <input
                type="password"
                autoComplete="new-password"
                required
                minLength={12}
                maxLength={128}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </label>
            <button className="btn primary" disabled={busy}>
              초기화 실행
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => setReset(null)}
            >
              취소
            </button>
          </form>
        </section>
      )}
    </main>
  );
}
