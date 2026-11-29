import { cleanPhone } from "./onboarding.js";
export const PROFILE_FIELDS = {
  name: "성명",
  company: "소속회사",
  phone: "연락처",
  email: "이메일",
};
export const profileValues = (person) =>
  Object.fromEntries(
    Object.keys(PROFILE_FIELDS).map((key) => [key, person[key] || ""]),
  );
export function normalizedProfile(input) {
  return {
    name: String(input.name || "").trim(),
    company: String(input.company || "").trim(),
    phone: cleanPhone(String(input.phone || "")),
    email: String(input.email || "")
      .trim()
      .toLowerCase(),
  };
}
export function memberProfileErrors(input, people = [], personId) {
  const form = normalizedProfile(input),
    errors = [];
  for (const field of ["name", "company"])
    if (!form[field] || form[field].length > 80)
      errors.push({
        field,
        message: `${PROFILE_FIELDS[field]}을 80자 이내로 입력해 주세요.`,
      });
  if (!/^0\d{8,10}$/.test(form.phone))
    errors.push({
      field: "phone",
      message: "연락처를 올바른 전화번호로 입력해 주세요.",
    });
  if (
    form.email &&
    (form.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email))
  )
    errors.push({
      field: "email",
      message: "이메일 주소 형식을 확인해 주세요.",
    });
  const own = people.find((p) => p.id === personId);
  if (
    own &&
    people.some(
      (p) =>
        p.id !== personId &&
        p.project === own.project &&
        p.phone &&
        cleanPhone(p.phone) === form.phone,
    )
  )
    errors.push({
      field: "phone",
      message: "같은 프로젝트의 다른 인원에게 등록된 연락처입니다.",
    });
  return errors;
}
// Runs inside the same existing state-save transaction as the personnel update.
export function recordProfileChange(state, before, person) {
  const values = normalizedProfile(person);
  const errors = memberProfileErrors(values, state.people, person.id);
  if (errors.length)
    throw Object.assign(new Error(errors.map((e) => e.message).join(" ")), {
      status: 400,
    });
  Object.assign(person, values);
  const changes = Object.entries(PROFILE_FIELDS)
    .filter(([key]) => (before[key] || "") !== person[key])
    .map(([key, label]) => ({
      field: key,
      label,
      before: before[key] || "",
      after: person[key],
    }));
  if (!changes.length) return [];
  const at = new Date().toISOString();
  const text = changes
    .map((c) => `${c.label}: ${c.before || "미등록"} → ${c.after || "미등록"}`)
    .join(" / ");
  person.profileRevision = (before.profileRevision || 1) + 1;
  person.profileUpdatedAt = at;
  person.history ||= [];
  person.history.unshift({ text: `본인 정보 수정 · ${text}`, date: at });
  state.notifications.unshift({
    id: crypto.randomUUID(),
    kind: "profile_updated",
    audience: "admin",
    personId: person.id,
    project: person.project,
    read: false,
    createdAt: at,
    title: `${person.name}님이 본인 정보를 수정했습니다`,
    body: text,
    changes,
  });
  return changes;
}
