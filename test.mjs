import assert from "node:assert/strict";
import {
  addDays,
  addMilestone,
  addSubject,
  addTask,
  clearCompletedToday,
  createSeedState,
  deleteMilestone,
  deleteSubject,
  diffDays,
  exportBackup,
  getConsistencyStrip,
  getSubjectProgress,
  getTargetStatus,
  getTodayTasksSorted,
  getUnfinishedPastTasks,
  isMilestoneOnToday,
  localDateKey,
  normalizeUrl,
  parseAndValidateImport,
  reorderMilestone,
  rolloverTasksToToday,
  toggleMilestone,
  togglePinTask,
  toggleTask,
  updateSubject,
  updateTask,
} from "./store.js";

const today = "2026-12-25";

// Local date math (no UTC drift)
assert.equal(localDateKey(new Date(2026, 0, 5)), "2026-01-05");
assert.equal(addDays(today, 7), "2027-01-01");
assert.equal(addDays(today, -1), "2026-12-24");
assert.equal(diffDays(today, "2027-01-12"), 18);
assert.equal(diffDays(today, "2026-12-22"), -3);

// URL sanitization
assert.equal(normalizeUrl("docs.python.org/3/"), "https://docs.python.org/3/");
assert.equal(normalizeUrl("https://example.com/course"), "https://example.com/course");
assert.equal(normalizeUrl("javascript:alert(1)"), "");
assert.equal(normalizeUrl("   "), "");

// Seed state sanity
let state = createSeedState(today);
assert.equal(state.subjects.length, 2);
assert.equal(state.tasks.length, 3);
assert.equal(getSubjectProgress(state.subjects[0]).label, "2 / 5 · 40%");
assert.equal(getSubjectProgress(state.subjects[0]).nextMilestone.id, "ms_py_3");

// + Today deduplication
const dup = addTask(
  state,
  { title: "Lists, dicts & comprehensions", subjectId: "sub_python", milestoneId: "ms_py_3" },
  today
);
assert.equal(dup.added, false);
assert.equal(dup.duplicate, true);
assert.equal(isMilestoneOnToday(state, "ms_py_3", today), true);

// Add, pin sorting, and inline update
const added = addTask(state, { title: "Review flashcards", subjectId: null }, today);
assert.equal(added.added, true);
state = added.state;
state = togglePinTask(state, added.task.id);
let sorted = getTodayTasksSorted(state, today);
assert.equal(sorted[0].pinned, true);
assert.equal(sorted[1].id, added.task.id);

state = updateTask(state, added.task.id, { title: "Review chapter notes", subjectId: "sub_linalg" });
assert.equal(state.tasks.find((t) => t.id === added.task.id).subjectId, "sub_linalg");

// Completing a milestone-linked task marks milestone done & logs today's activity
state = toggleTask(state, "tsk_seed_1", today);
assert.equal(state.subjects[0].milestones.find((m) => m.id === "ms_py_3").done, true);
assert.equal(getSubjectProgress(state.subjects[0]).label, "3 / 5 · 60%");
assert.equal(getConsistencyStrip(state, today).at(-1).active, true);
assert.equal(getConsistencyStrip(state, today).length, 7);

// Clear completed today
state = clearCompletedToday(state, today);
assert.equal(state.tasks.some((t) => t.id === "tsk_seed_1"), false);

// Rollover unfinished past tasks
const yesterday = addDays(today, -1);
const pastAdded = addTask(state, { title: "Carry-over task" }, yesterday);
state = pastAdded.state;
assert.equal(getUnfinishedPastTasks(state, today).length, 1);
const rolled = rolloverTasksToToday(state, today);
assert.equal(rolled.moved, 1);
state = rolled.state;
assert.equal(getUnfinishedPastTasks(state, today).length, 0);
assert.equal(state.tasks.some((t) => t.id === pastAdded.task.id && t.date === today), true);

// Subject CRUD, milestone reorder/toggle/delete, target status
state = addSubject(state, { name: "Japanese", targetDate: "2026-12-22", resourceUrl: "example.com" });
const jp = state.subjects.find((s) => s.name === "Japanese");
assert.equal(jp.resourceUrl, "https://example.com/");
assert.equal(getTargetStatus(jp.targetDate, today).overdue, true);
assert.equal(getTargetStatus(jp.targetDate, today).text, "3 days past target");
assert.equal(getTargetStatus(today, today).dueToday, true);
assert.equal(getTargetStatus(addDays(today, 5), today).text, "5 days left · Dec 30");
assert.equal(getTargetStatus("", today), null);

state = addMilestone(state, jp.id, "Hiragana");
state = addMilestone(state, jp.id, "Katakana");
const jpAfter = state.subjects.find((s) => s.id === jp.id);
const [m1, m2] = jpAfter.milestones;
state = reorderMilestone(state, jp.id, m2.id, -1);
assert.equal(state.subjects.find((s) => s.id === jp.id).milestones[0].id, m2.id);

state = toggleMilestone(state, jp.id, m2.id, today);
assert.equal(getSubjectProgress(state.subjects.find((s) => s.id === jp.id)).label, "1 / 2 · 50%");

state = deleteMilestone(state, jp.id, m1.id);
assert.equal(state.subjects.find((s) => s.id === jp.id).milestones.length, 1);

state = updateSubject(state, jp.id, { targetDate: "", note: "Genki I" });
assert.equal(state.subjects.find((s) => s.id === jp.id).note, "Genki I");
assert.equal(state.subjects.find((s) => s.id === jp.id).targetDate, "");

// Deleting a subject clears dangling task references
state = deleteSubject(state, "sub_linalg");
assert.equal(state.tasks.find((t) => t.id === added.task.id).subjectId, null);

// Export & Import validation
const json = exportBackup(state);
const restored = parseAndValidateImport(json);
assert.equal(restored.subjects.length, state.subjects.length);
assert.equal(restored.tasks.length, state.tasks.length);
assert.throws(() => parseAndValidateImport("not json"));
assert.throws(() => parseAndValidateImport("{}"));
assert.throws(() =>
  parseAndValidateImport(JSON.stringify({ subjects: [{ name: "" }], tasks: [] }))
);

console.log("All store tests passed.");
