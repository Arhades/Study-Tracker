export const STORAGE_KEY = "study-tracker:v1";
export const BACKUP_VERSION = 1;

const SHORT_DAYS = ["S", "M", "T", "W", "T", "F", "S"];
const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const pad2 = (n) => String(n).padStart(2, "0");

export function makeId(prefix = "id") {
  if (globalThis.crypto?.randomUUID) return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function localDateKey(date = new Date()) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function parseLocalDate(dateKey) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateKey || ""));
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return dt;
}

export function addDays(dateKey, days) {
  const dt = parseLocalDate(dateKey) || new Date();
  const next = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + days);
  return localDateKey(next);
}

export function diffDays(fromKey, toKey) {
  const a = parseLocalDate(fromKey);
  const b = parseLocalDate(toKey);
  if (!a || !b) return 0;
  const msA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const msB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((msB - msA) / 86400000);
}

export function formatShortDate(dateKey) {
  const dt = parseLocalDate(dateKey);
  if (!dt) return "";
  return `${MONTHS_SHORT[dt.getMonth()]} ${dt.getDate()}`;
}

export function formatHeaderDate(dateKey) {
  const dt = parseLocalDate(dateKey) || new Date();
  return `${WEEKDAYS_LONG[dt.getDay()]}, ${MONTHS_SHORT[dt.getMonth()]} ${dt.getDate()}`;
}

export function normalizeUrl(raw) {
  const s = String(raw ?? "").trim();
  if (!s) return "";
  const candidate = /^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(s) ? s : `https://${s}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
    return parsed.href;
  } catch {
    return "";
  }
}

export function createSeedState(todayKey = localDateKey()) {
  const subPy = "sub_python";
  const subLa = "sub_linalg";
  return {
    version: BACKUP_VERSION,
    northStar: "Finish core study tracks & ship 2 projects",
    theme: "light",
    subjects: [
      {
        id: subPy,
        name: "Python Foundations",
        targetDate: addDays(todayKey, 18),
        resourceUrl: "https://docs.python.org/3/tutorial/",
        note: "Paused halfway through list comprehensions",
        milestones: [
          { id: "ms_py_1", title: "Variables, types & control flow", done: true },
          { id: "ms_py_2", title: "Functions & modules", done: true },
          { id: "ms_py_3", title: "Lists, dicts & comprehensions", done: false },
          { id: "ms_py_4", title: "File I/O & error handling", done: false },
          { id: "ms_py_5", title: "Build a small CLI script", done: false },
        ],
      },
      {
        id: subLa,
        name: "Linear Algebra",
        targetDate: addDays(todayKey, 30),
        resourceUrl: "",
        note: "Watch 3Blue1Brown Essence Ch. 4 next",
        milestones: [
          { id: "ms_la_1", title: "Vectors & linear combinations", done: true },
          { id: "ms_la_2", title: "Matrix multiplication as transforms", done: false },
          { id: "ms_la_3", title: "Determinants & inverses", done: false },
          { id: "ms_la_4", title: "Eigenvalues & eigenvectors", done: false },
        ],
      },
    ],
    tasks: [
      {
        id: "tsk_seed_1",
        title: "Lists, dicts & comprehensions",
        date: todayKey,
        done: false,
        pinned: true,
        subjectId: subPy,
        milestoneId: "ms_py_3",
        createdAt: 1,
      },
      {
        id: "tsk_seed_2",
        title: "Review notes from chapter 2",
        date: todayKey,
        done: false,
        pinned: false,
        subjectId: subLa,
        milestoneId: null,
        createdAt: 2,
      },
      {
        id: "tsk_seed_3",
        title: "Tidy desk & queue tomorrow's topic",
        date: todayKey,
        done: false,
        pinned: false,
        subjectId: null,
        milestoneId: null,
        createdAt: 3,
      },
    ],
    activityDates: [addDays(todayKey, -3), addDays(todayKey, -1)],
  };
}

function recordActivity(state, dateKey) {
  if (!parseLocalDate(dateKey)) return state;
  if (state.activityDates.includes(dateKey)) return state;
  const nextDates = [...state.activityDates, dateKey].sort().slice(-365);
  return { ...state, activityDates: nextDates };
}

export function loadState(storage = globalThis.localStorage, todayKey = localDateKey()) {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (!raw) {
      const seed = createSeedState(todayKey);
      saveState(seed, storage);
      return seed;
    }
    const parsed = JSON.parse(raw);
    return normalizeState(parsed);
  } catch {
    return createSeedState(todayKey);
  }
}

export function saveState(state, storage = globalThis.localStorage) {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

function normalizeState(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Backup file must contain a JSON object.");
  }
  if (!Array.isArray(raw.subjects) || !Array.isArray(raw.tasks)) {
    throw new Error("Backup is missing required subjects or tasks lists.");
  }

  const seenSubjects = new Set();
  const subjects = raw.subjects.map((s) => {
    if (!s || typeof s !== "object") throw new Error("Invalid subject entry in backup.");
    const name = String(s.name ?? "").trim();
    if (!name) throw new Error("A subject in the backup is missing its name.");
    let id = String(s.id ?? "").trim() || makeId("sub");
    if (seenSubjects.has(id)) id = makeId("sub");
    seenSubjects.add(id);

    const targetDate = parseLocalDate(s.targetDate) ? String(s.targetDate) : "";
    const resourceUrl = normalizeUrl(s.resourceUrl);
    const note = String(s.note ?? "").trim().slice(0, 140);

    const rawMilestones = Array.isArray(s.milestones) ? s.milestones : [];
    const seenMs = new Set();
    const milestones = rawMilestones.map((m) => {
      if (!m || typeof m !== "object") throw new Error("Invalid milestone entry in backup.");
      const title = String(m.title ?? "").trim();
      if (!title) throw new Error(`A milestone in "${name}" is missing its title.`);
      let mId = String(m.id ?? "").trim() || makeId("ms");
      if (seenMs.has(mId)) mId = makeId("ms");
      seenMs.add(mId);
      return { id: mId, title: title.slice(0, 160), done: Boolean(m.done) };
    });

    return { id, name: name.slice(0, 80), targetDate, resourceUrl, note, milestones };
  });

  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const seenTasks = new Set();
  const fallbackDate = localDateKey();
  const tasks = raw.tasks.map((t, i) => {
    if (!t || typeof t !== "object") throw new Error("Invalid task entry in backup.");
    const title = String(t.title ?? "").trim();
    if (!title) throw new Error("A task in the backup is missing its title.");
    let id = String(t.id ?? "").trim() || makeId("tsk");
    if (seenTasks.has(id)) id = makeId("tsk");
    seenTasks.add(id);

    const date = parseLocalDate(t.date) ? String(t.date) : fallbackDate;
    const rawSubId = t.subjectId ? String(t.subjectId) : null;
    const subject = rawSubId ? subjectMap.get(rawSubId) : null;
    const subjectId = subject ? subject.id : null;

    let milestoneId = null;
    if (subject && t.milestoneId) {
      const mId = String(t.milestoneId);
      if (subject.milestones.some((m) => m.id === mId)) milestoneId = mId;
    }

    return {
      id,
      title: title.slice(0, 160),
      date,
      done: Boolean(t.done),
      pinned: Boolean(t.pinned),
      subjectId,
      milestoneId,
      createdAt: Number.isFinite(t.createdAt) ? t.createdAt : i + 1,
    };
  });

  const rawActivity = Array.isArray(raw.activityDates) ? raw.activityDates : [];
  const activityDates = [...new Set(rawActivity.filter((d) => parseLocalDate(d)).map(String))].sort().slice(-365);

  const theme = raw.theme === "dark" ? "dark" : "light";
  const northStar = String(raw.northStar ?? "").trim().slice(0, 140);

  return {
    version: BACKUP_VERSION,
    northStar,
    theme,
    subjects,
    tasks,
    activityDates,
  };
}

export function setNorthStar(state, text) {
  return { ...state, northStar: String(text ?? "").trim().slice(0, 140) };
}

export function setTheme(state, theme) {
  return { ...state, theme: theme === "dark" ? "dark" : "light" };
}

export function isMilestoneOnToday(state, milestoneId, todayKey = localDateKey()) {
  if (!milestoneId) return false;
  return state.tasks.some((t) => t.date === todayKey && !t.done && t.milestoneId === milestoneId);
}

export function addTask(state, { title, subjectId = null, milestoneId = null }, todayKey = localDateKey()) {
  const cleanTitle = String(title ?? "").trim().slice(0, 160);
  if (!cleanTitle) return { state, added: false, duplicate: false };

  const validSubject = subjectId ? state.subjects.find((s) => s.id === subjectId) : null;
  const resolvedSubjectId = validSubject ? validSubject.id : null;
  const resolvedMilestoneId =
    validSubject && milestoneId && validSubject.milestones.some((m) => m.id === milestoneId)
      ? milestoneId
      : null;

  if (resolvedMilestoneId && isMilestoneOnToday(state, resolvedMilestoneId, todayKey)) {
    return { state, added: false, duplicate: true };
  }

  const maxOrder = state.tasks.reduce((acc, t) => Math.max(acc, t.createdAt || 0), 0);
  const task = {
    id: makeId("tsk"),
    title: cleanTitle,
    date: todayKey,
    done: false,
    pinned: false,
    subjectId: resolvedSubjectId,
    milestoneId: resolvedMilestoneId,
    createdAt: maxOrder + 1,
  };
  return { state: { ...state, tasks: [...state.tasks, task] }, added: true, duplicate: false, task };
}

export function getTodayTasksSorted(state, todayKey = localDateKey()) {
  return state.tasks
    .filter((t) => t.date === todayKey)
    .slice()
    .sort((a, b) => {
      if (a.done !== b.done) return a.done ? 1 : -1;
      if (!a.done && a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return (a.createdAt || 0) - (b.createdAt || 0);
    });
}

export function toggleTask(state, taskId, todayKey = localDateKey()) {
  const target = state.tasks.find((t) => t.id === taskId);
  if (!target) return state;
  const nextDone = !target.done;
  const tasks = state.tasks.map((t) => (t.id === taskId ? { ...t, done: nextDone } : t));

  let subjects = state.subjects;
  if (nextDone && target.subjectId && target.milestoneId) {
    subjects = state.subjects.map((s) =>
      s.id === target.subjectId
        ? {
            ...s,
            milestones: s.milestones.map((m) => (m.id === target.milestoneId ? { ...m, done: true } : m)),
          }
        : s
    );
  }

  let next = { ...state, tasks, subjects };
  if (nextDone) next = recordActivity(next, todayKey);
  return next;
}

export function updateTask(state, taskId, patch) {
  const target = state.tasks.find((t) => t.id === taskId);
  if (!target) return state;
  const title = patch.title !== undefined ? String(patch.title).trim().slice(0, 160) : target.title;
  if (!title) return state;

  let subjectId = target.subjectId;
  let milestoneId = target.milestoneId;
  if (patch.subjectId !== undefined) {
    const valid = patch.subjectId ? state.subjects.find((s) => s.id === patch.subjectId) : null;
    subjectId = valid ? valid.id : null;
    if (subjectId !== target.subjectId) milestoneId = null;
  }

  return {
    ...state,
    tasks: state.tasks.map((t) => (t.id === taskId ? { ...t, title, subjectId, milestoneId } : t)),
  };
}

export function togglePinTask(state, taskId) {
  return {
    ...state,
    tasks: state.tasks.map((t) => (t.id === taskId ? { ...t, pinned: !t.pinned } : t)),
  };
}

export function deleteTask(state, taskId) {
  return {
    ...state,
    tasks: state.tasks.filter((t) => t.id !== taskId),
  };
}

export function clearCompletedToday(state, todayKey = localDateKey()) {
  const tasks = state.tasks.filter((t) => !(t.date === todayKey && t.done));
  return { ...state, tasks };
}

export function getUnfinishedPastTasks(state, todayKey = localDateKey()) {
  return state.tasks.filter((t) => !t.done && t.date < todayKey);
}

export function rolloverTasksToToday(state, todayKey = localDateKey()) {
  let moved = 0;
  const tasks = state.tasks.map((t) => {
    if (!t.done && t.date < todayKey) {
      moved += 1;
      return { ...t, date: todayKey };
    }
    return t;
  });
  return { state: { ...state, tasks }, moved };
}

export function addSubject(state, { name, targetDate = "", resourceUrl = "", note = "" }) {
  const cleanName = String(name ?? "").trim().slice(0, 80);
  if (!cleanName) return state;
  const subject = {
    id: makeId("sub"),
    name: cleanName,
    targetDate: parseLocalDate(targetDate) ? targetDate : "",
    resourceUrl: normalizeUrl(resourceUrl),
    note: String(note ?? "").trim().slice(0, 140),
    milestones: [],
  };
  return { ...state, subjects: [...state.subjects, subject] };
}

export function updateSubject(state, subjectId, patch) {
  return {
    ...state,
    subjects: state.subjects.map((s) => {
      if (s.id !== subjectId) return s;
      const name = patch.name !== undefined ? String(patch.name).trim().slice(0, 80) : s.name;
      if (!name) return s;
      const targetDate =
        patch.targetDate !== undefined
          ? parseLocalDate(patch.targetDate)
            ? patch.targetDate
            : ""
          : s.targetDate;
      const resourceUrl = patch.resourceUrl !== undefined ? normalizeUrl(patch.resourceUrl) : s.resourceUrl;
      const note = patch.note !== undefined ? String(patch.note).trim().slice(0, 140) : s.note;
      return { ...s, name, targetDate, resourceUrl, note };
    }),
  };
}

export function deleteSubject(state, subjectId) {
  const subjects = state.subjects.filter((s) => s.id !== subjectId);
  const tasks = state.tasks.map((t) =>
    t.subjectId === subjectId ? { ...t, subjectId: null, milestoneId: null } : t
  );
  return { ...state, subjects, tasks };
}

export function addMilestone(state, subjectId, title) {
  const cleanTitle = String(title ?? "").trim().slice(0, 160);
  if (!cleanTitle) return state;
  return {
    ...state,
    subjects: state.subjects.map((s) =>
      s.id === subjectId
        ? { ...s, milestones: [...s.milestones, { id: makeId("ms"), title: cleanTitle, done: false }] }
        : s
    ),
  };
}

export function updateMilestone(state, subjectId, milestoneId, title) {
  const cleanTitle = String(title ?? "").trim().slice(0, 160);
  if (!cleanTitle) return state;
  return {
    ...state,
    subjects: state.subjects.map((s) =>
      s.id === subjectId
        ? {
            ...s,
            milestones: s.milestones.map((m) => (m.id === milestoneId ? { ...m, title: cleanTitle } : m)),
          }
        : s
    ),
  };
}

export function toggleMilestone(state, subjectId, milestoneId, todayKey = localDateKey()) {
  let completedNow = false;
  const subjects = state.subjects.map((s) => {
    if (s.id !== subjectId) return s;
    return {
      ...s,
      milestones: s.milestones.map((m) => {
        if (m.id !== milestoneId) return m;
        completedNow = !m.done;
        return { ...m, done: !m.done };
      }),
    };
  });
  let next = { ...state, subjects };
  if (completedNow) next = recordActivity(next, todayKey);
  return next;
}

export function reorderMilestone(state, subjectId, milestoneId, direction) {
  const delta = direction < 0 ? -1 : 1;
  return {
    ...state,
    subjects: state.subjects.map((s) => {
      if (s.id !== subjectId) return s;
      const idx = s.milestones.findIndex((m) => m.id === milestoneId);
      const swapIdx = idx + delta;
      if (idx < 0 || swapIdx < 0 || swapIdx >= s.milestones.length) return s;
      const copy = s.milestones.slice();
      const [item] = copy.splice(idx, 1);
      copy.splice(swapIdx, 0, item);
      return { ...s, milestones: copy };
    }),
  };
}

export function deleteMilestone(state, subjectId, milestoneId) {
  const subjects = state.subjects.map((s) =>
    s.id === subjectId ? { ...s, milestones: s.milestones.filter((m) => m.id !== milestoneId) } : s
  );
  const tasks = state.tasks.map((t) =>
    t.milestoneId === milestoneId ? { ...t, milestoneId: null } : t
  );
  return { ...state, subjects, tasks };
}

export function getSubjectProgress(subject) {
  const total = subject.milestones.length;
  const completed = subject.milestones.filter((m) => m.done).length;
  const pct = total === 0 ? 0 : Math.round((completed / total) * 100);
  const nextMilestone = subject.milestones.find((m) => !m.done) || null;
  return {
    completed,
    total,
    pct,
    label: total === 0 ? "0 / 0 · 0%" : `${completed} / ${total} · ${pct}%`,
    nextMilestone,
  };
}

export function getTargetStatus(targetDate, todayKey = localDateKey()) {
  if (!targetDate || !parseLocalDate(targetDate)) return null;
  const delta = diffDays(todayKey, targetDate);
  const short = formatShortDate(targetDate);
  if (delta < 0) {
    const overdueDays = Math.abs(delta);
    return {
      text: `${overdueDays} ${overdueDays === 1 ? "day" : "days"} past target`,
      shortDate: short,
      overdue: true,
      dueToday: false,
      days: delta,
    };
  }
  if (delta === 0) {
    return { text: "Due today", shortDate: short, overdue: false, dueToday: true, days: 0 };
  }
  return {
    text: `${delta} ${delta === 1 ? "day" : "days"} left · ${short}`,
    shortDate: short,
    overdue: false,
    dueToday: false,
    days: delta,
  };
}

export function getConsistencyStrip(state, todayKey = localDateKey()) {
  const activeSet = new Set(state.activityDates);
  const items = [];
  for (let offset = -6; offset <= 0; offset += 1) {
    const key = addDays(todayKey, offset);
    const dt = parseLocalDate(key);
    items.push({
      dateKey: key,
      shortDay: SHORT_DAYS[dt.getDay()],
      active: activeSet.has(key),
      isToday: offset === 0,
    });
  }
  return items;
}

export function exportBackup(state) {
  return JSON.stringify(
    {
      version: BACKUP_VERSION,
      exportedAt: new Date().toISOString(),
      data: state,
    },
    null,
    2
  );
}

export function parseAndValidateImport(jsonString) {
  let parsed;
  try {
    parsed = JSON.parse(String(jsonString ?? ""));
  } catch {
    throw new Error("Could not read JSON file. Please choose a valid backup.");
  }
  const payload = parsed && typeof parsed === "object" && "data" in parsed ? parsed.data : parsed;
  return normalizeState(payload);
}
