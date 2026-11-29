import { seed, requiredTasks, TASKS } from "./data.js";
import { DRAFT_TASK_IDS } from "./work-procedures.js";

export const STAFFING_DEMO = {
  id: "sfa10-gw8-registered-v3-email",
  title:
    "SFA 10명(투입 완료 5명·단계별 준비 5명) / 그룹웨어 8명(본인 등록 완료·준비 0%)",
};
// Preserve the existing mail-demo person's record across generated versions.
export const DEMO_KIM_ID = "554c84b6-c3f6-41e4-a9ed-180f1c457911";
const RECORDED_AT = "2026-11-23T00:00:00.000Z";
const ACCOUNT_IDS = ["O02", "O03", "O04", "O05", "O06", ...DRAFT_TASK_IDS];

export function createStaffingDemo() {
  const data = seed();
  data.people = [
    ...Array.from({ length: 10 }, (_, i) => ["SFA", i + 1]),
    ...Array.from({ length: 8 }, (_, i) => ["그룹웨어", i + 1]),
  ].map(([project, serial]) => {
    const code = `${project === "SFA" ? "SFA" : "GW"}-${serial}`;
    const kim = code === "SFA-6";
    const registered = project === "그룹웨어" || serial !== 7;
    const person = {
      id: kim ? DEMO_KIM_ID : code,
      displayId: code,
      projectId: project === "SFA" ? "project-1" : "project-2",
      companyId: kim
        ? "company-demo-sample"
        : project === "SFA"
          ? "company-demo-sfa"
          : "company-demo-gw",
      name: kim ? "김민수" : code,
      project,
      company: kim ? "샘플테크" : `${project} 수행사`,
      role: serial === 1 ? "PL" : "개발자",
      email: project === "그룹웨어" ? `gw_${serial}@gmail.com` : "",
      phone: registered
        ? `010${project === "SFA" ? "1000" : "2000"}${String(serial).padStart(4, "0")}`
        : "",
      birthDate: registered ? "1990-01-01" : null,
      birthYear: 1990,
      birthPrecision: registered ? "date" : "year",
      birthMonth: registered ? 1 : null,
      birthDay: registered ? 1 : null,
      birthReview: registered ? "정상" : "확인 필요",
      start:
        project === "그룹웨어"
          ? "2026-12-14"
          : serial <= 6
            ? "2026-11-23"
            : "2026-12-07",
      end: "2027-02-26",
      lifecycle: project === "SFA" && serial <= 5 ? "투입 중" : "투입 예정",
      registrationStatus: registered ? "registered" : "pending_registration",
      selfRegistered: registered,
      tasks: { O01: "done" },
      files: {},
      certChecks: {},
      notes: {},
      history: [],
      drafting: {},
    };
    const done = (ids) => ids.forEach((id) => (person.tasks[id] = "done"));
    if (project === "SFA") {
      if (serial <= 5 || serial === 10) {
        done(requiredTasks(person).map((t) => t.id));
        if (serial <= 5) person.tasks.O16 = "done";
      } else if (serial === 6) {
        // Education/documents are executable; no submitted request yet.
        done(ACCOUNT_IDS);
        person.tasks.O08 = "done";
      } else if (serial === 8) {
        person.tasks.O02 = "progress";
        person.tasks.O04 = "progress";
        // This example follows account access before personal document entry.
        person.taskOverrides = {
          O08: { deps: ["O06"] },
          O09: { deps: ["O06"] },
          O11: { deps: ["O06"] },
        };
      } else if (serial === 9) {
        done(ACCOUNT_IDS);
        done(["O08", "O09"]);
        person.tasks.O10 = "review";
        person.tasks.O11 = "review";
      }
      for (const id of DRAFT_TASK_IDS) {
        if (person.tasks[id] === "done") {
          person.drafting[id] = {
            done: true,
            recordedAt: RECORDED_AT,
            recordedBy: "SFA-담당자",
          };
        }
      }
    }
    for (const id of ["O08", "O09", "O10", "O11"]) {
      if (!["done", "review"].includes(person.tasks[id])) continue;
      person.files[id] = {
        name: `${code}_${TASKS.find((t) => t.id === id).title}.pdf`,
        size: "248 KB",
        date: "2026-11-23",
        demo: true,
      };
      if (["O08", "O09"].includes(id)) person.certChecks[id] = "done";
    }
    return person;
  });
  data.messages = [];
  data.notifications = [
    {
      id: "demo-sfa9-review",
      personId: "SFA-9",
      project: "SFA",
      read: false,
      title: "SFA-9님의 제출 서류 확인 요청",
      body: "보안서약서·개인정보 동의서 2건을 검토해 주세요.",
    },
  ];
  data.activity = [
    {
      id: "demo-roster",
      title: "프로젝트별 시연 명단 설정",
      type: "person",
      time: "09:00",
      desc: "SFA 10명 · 그룹웨어 8명(본인 등록 완료) / SFA 5명 투입 완료, 그룹웨어 준비 0%",
    },
  ];
  return data;
}

// Fill only empty addresses of known demo records; never replace a user's address.
export function fillMissingDemoEmails(state, defaults) {
  let changed = 0;
  const people = new Map(defaults.map((p) => [p.id, p]));
  for (const person of state.people) {
    const preset = people.get(person.id);
    if (
      person.project === "그룹웨어" &&
      preset?.project === "그룹웨어" &&
      /^GW-\d+$/.test(person.displayId || person.name || "") &&
      !String(person.email || "").trim() &&
      !person.profileUpdatedAt &&
      preset.email
    ) {
      person.email = preset.email;
      person.profileRevision = (person.profileRevision || 1) + 1;
      changed++;
    }
  }
  return changed;
}
