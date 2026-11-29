import { useState } from "react";
import {
  normalizedProfile,
  profileValues,
  memberProfileErrors,
  PROFILE_FIELDS,
} from "./member-profile.js";
export default function MemberProfileForm({
  person,
  onSave,
  onReload,
  onCancel,
}) {
  const [baseline, setBaseline] = useState(() => profileValues(person));
  const [form, setForm] = useState(() => profileValues(person));
  const [errors, setErrors] = useState([]),
    [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false),
    [conflict, setConflict] = useState(false);
  const changed = Object.keys(PROFILE_FIELDS).some(
    (key) => normalizedProfile(form)[key] !== normalizedProfile(baseline)[key],
  );
  return (
    <form
      noValidate
      onSubmit={async (event) => {
        event.preventDefault();
        setMessage("");
        const issues = memberProfileErrors(form);
        setErrors(issues);
        if (issues.length || !changed) return;
        setBusy(true);
        try {
          await onSave(normalizedProfile(form), baseline);
        } catch (error) {
          setMessage(error.message);
          setConflict(error.status === 409);
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="modal-body">
        <p className="info-note">
          저장하면 프로젝트 담당자와 PMO에게 변경 전후 내용이 알림으로
          전달됩니다.
        </p>
        <div className="form-grid">
          {Object.entries(PROFILE_FIELDS).map(([field, label]) => (
            <label className="field" key={field}>
              <span>
                {label}
                {field !== "email" ? " *" : ""}
              </span>
              <input
                aria-label={label}
                type={
                  field === "email"
                    ? "email"
                    : field === "phone"
                      ? "tel"
                      : "text"
                }
                autoComplete={
                  field === "company"
                    ? "organization"
                    : field === "phone"
                      ? "tel"
                      : field
                }
                required={field !== "email"}
                maxLength={
                  field === "email" ? 254 : field === "phone" ? 20 : 80
                }
                value={form[field]}
                disabled={busy}
                aria-invalid={errors.some((e) => e.field === field)}
                onChange={(e) => {
                  setForm({ ...form, [field]: e.target.value });
                  setErrors(errors.filter((x) => x.field !== field));
                }}
              />
              {errors
                .filter((e) => e.field === field)
                .map((e) => (
                  <small className="profile-field-error" key={e.message}>
                    {e.message}
                  </small>
                ))}
            </label>
          ))}
        </div>
        <p className="info-note">
          프로젝트·투입 기간·생년월일 변경은 담당자에게 정정 요청을 남겨 주세요.
          기존 제출물과 완료한 준비 작업은 유지됩니다.
        </p>
        {message && (
          <div className="notice error" role="alert">
            {message}
          </div>
        )}
        {conflict && (
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const current = profileValues(await onReload());
                setBaseline(current);
                setForm(current);
                setConflict(false);
                setMessage("");
              } catch (error) {
                setMessage(error.message);
              } finally {
                setBusy(false);
              }
            }}
          >
            최신 정보 다시 불러오기
          </button>
        )}
      </div>
      <footer className="modal-footer">
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={onCancel}
        >
          취소
        </button>
        <button
          type="submit"
          className="btn primary"
          disabled={busy || !changed || conflict}
        >
          {busy ? "저장 중…" : "저장하고 담당자에게 알림"}
        </button>
      </footer>
    </form>
  );
}
