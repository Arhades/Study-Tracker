import {
  addMilestone,
  addSubject,
  addTask,
  clearCompletedToday,
  deleteMilestone,
  deleteSubject,
  deleteTask,
  exportBackup,
  formatHeaderDate,
  getConsistencyStrip,
  getSubjectProgress,
  getTargetStatus,
  getTodayTasksSorted,
  getUnfinishedPastTasks,
  isMilestoneOnToday,
  loadState,
  localDateKey,
  parseAndValidateImport,
  reorderMilestone,
  rolloverTasksToToday,
  saveState,
  setNorthStar,
  setTheme,
  toggleMilestone,
  togglePinTask,
  toggleTask,
  updateMilestone,
  updateSubject,
  updateTask,
} from "./store.js";

const SVG_NS = "http://www.w3.org/2000/svg";

const ICON_PATHS = {
  check: ["M5 12.5 10 17.5 19 7"],
  star: [
    "M12 3.5l2.6 5.3 5.9.9-4.25 4.1 1 5.8L12 16.9 6.75 19.6l1-5.8L3.5 9.7l5.9-.9Z",
  ],
  trash: ["M3 6h18", "M8 6V4h8v2", "M6 6l1 14h10l1-14"],
  edit: ["M12 20h9", "M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"],
  plus: ["M12 5v14", "M5 12h14"],
  up: ["m18 15-6-6-6 6"],
  down: ["m6 9 6 6 6-6"],
  external: ["M15 3h6v6", "M10 14 21 3", "M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5"],
};

function icon(name) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  for (const d of ICON_PATHS[name] || []) {
    const p = document.createElementNS(SVG_NS, "path");
    p.setAttribute("d", d);
    svg.append(p);
  }
  return svg;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const $ = (id) => document.getElementById(id);

let todayKey = localDateKey();
let state = loadState(globalThis.localStorage, todayKey);
let activeView = "today";
let editingTaskId = null;
let editingMilestone = null; // { subjectId, milestoneId }
let reorderSubjectIds = new Set();
let editingSubjectId = null;
let deleteConfirmSubjectId = null;
let toastTimer = null;

function commit(nextState) {
  state = nextState;
  saveState(state);
  applyTheme();
  render();
}

function showToast(msg) {
  const toast = $("toast");
  $("toast-msg").textContent = msg;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.hidden = true;
  }, 2400);
}

function applyTheme() {
  const theme = state.theme === "dark" ? "dark" : "light";
  document.documentElement.dataset.theme = theme;
  const meta = $("meta-theme-color");
  if (meta) meta.content = theme === "dark" ? "#141513" : "#F7F6F2";
  for (const btn of document.querySelectorAll(".theme-opt")) {
    btn.setAttribute("aria-checked", String(btn.dataset.themeValue === theme));
  }
}

function switchView(view, highlightSubjectId = null) {
  activeView = view === "studying" ? "studying" : "today";
  $("view-today").hidden = activeView !== "today";
  $("view-studying").hidden = activeView !== "studying";
  $("tab-today").setAttribute("aria-selected", String(activeView === "today"));
  $("tab-studying").setAttribute("aria-selected", String(activeView === "studying"));
  $("topbar-title").textContent = activeView === "today" ? formatHeaderDate(todayKey) : "Studying";
  if (activeView === "studying" && highlightSubjectId) {
    renderStudying();
    const card = document.querySelector(`[data-subject-id="${CSS.escape(highlightSubjectId)}"]`);
    if (card) {
      card.scrollIntoView({ behavior: "smooth", block: "center" });
      card.classList.add("is-highlighted");
      setTimeout(() => card.classList.remove("is-highlighted"), 1200);
    }
  }
}

function render() {
  todayKey = localDateKey();
  $("topbar-title").textContent = activeView === "today" ? formatHeaderDate(todayKey) : "Studying";
  renderToday();
  renderStudying();
}

function renderToday() {
  // North Star line (avoid clobbering mid-edit cursor)
  const northInput = $("north-star-input");
  if (document.activeElement !== northInput) {
    northInput.value = state.northStar;
  }

  // 7-day consistency strip
  const strip = getConsistencyStrip(state, todayKey);
  const activeCount = strip.filter((d) => d.active).length;
  $("consistency-label").textContent = activeCount > 0 ? `${activeCount} of last 7 days` : "Last 7 days";
  const dotsWrap = $("consistency-dots");
  dotsWrap.replaceChildren();
  dotsWrap.setAttribute("aria-label", `Active on ${activeCount} of the last 7 days`);
  for (const day of strip) {
    const cell = el("span", "dot-cell");
    if (day.active) cell.classList.add("is-active");
    if (day.isToday) cell.classList.add("is-today");
    cell.append(el("span", "dot-mark"), el("span", "dot-day", day.shortDay));
    dotsWrap.append(cell);
  }

  // Rollover banner
  const pastUnfinished = getUnfinishedPastTasks(state, todayKey);
  const banner = $("rollover-banner");
  if (pastUnfinished.length > 0) {
    banner.hidden = false;
    $("rollover-text").textContent = `${pastUnfinished.length} unfinished ${
      pastUnfinished.length === 1 ? "task" : "tasks"
    } from earlier`;
  } else {
    banner.hidden = true;
  }

  // Quick-add subject select
  const select = $("task-subject-select");
  const prevValue = select.value;
  select.replaceChildren(new Option("No subject", ""));
  for (const sub of state.subjects) {
    select.append(new Option(sub.name, sub.id));
  }
  if (state.subjects.some((s) => s.id === prevValue)) select.value = prevValue;

  // Task list
  const tasks = getTodayTasksSorted(state, todayKey);
  const pinnedActiveCount = tasks.filter((t) => !t.done && t.pinned).length;
  const completedCount = tasks.filter((t) => t.done).length;
  const pinMeta = $("pin-count");
  if (pinnedActiveCount > 0) {
    pinMeta.hidden = false;
    pinMeta.textContent = `${pinnedActiveCount} pinned`;
  } else {
    pinMeta.hidden = true;
  }
  $("clear-done-btn").hidden = completedCount === 0;

  const list = $("task-list");
  const empty = $("task-empty");
  if (tasks.length === 0) {
    list.hidden = true;
    empty.hidden = false;
    list.replaceChildren();
  } else {
    list.hidden = false;
    empty.hidden = true;
    const subjectNames = new Map(state.subjects.map((s) => [s.id, s.name]));
    list.replaceChildren(...tasks.map((t) => buildTaskRow(t, subjectNames)));
  }

  // Study progress snapshot
  const snapList = $("snapshot-list");
  const snapEmpty = $("snapshot-empty");
  if (state.subjects.length === 0) {
    snapList.hidden = true;
    snapEmpty.hidden = false;
    snapList.replaceChildren();
  } else {
    snapList.hidden = false;
    snapEmpty.hidden = true;
    snapList.replaceChildren(...state.subjects.map((s) => buildSnapshotItem(s)));
  }
}

function buildTaskRow(task, subjectNames) {
  const li = el("li", "task-row");
  if (task.done) li.classList.add("is-done");
  if (task.pinned && !task.done) li.classList.add("is-pinned");

  if (editingTaskId === task.id) {
    const form = el("form", "inline-edit");
    const input = el("input", "field");
    input.type = "text";
    input.maxLength = 160;
    input.value = task.title;
    input.setAttribute("aria-label", "Edit task title");

    const subSelect = el("select", "field");
    subSelect.setAttribute("aria-label", "Edit linked subject");
    subSelect.append(new Option("No subject", ""));
    for (const s of state.subjects) subSelect.append(new Option(s.name, s.id));
    subSelect.value = task.subjectId || "";

    const saveRow = el("div", "inline-save-row");
    const cancelBtn = el("button", "text-btn", "Cancel");
    cancelBtn.type = "button";
    cancelBtn.addEventListener("click", () => {
      editingTaskId = null;
      renderToday();
    });
    const saveBtn = el("button", "btn-primary btn-compact", "Save");
    saveBtn.type = "submit";
    saveRow.append(cancelBtn, saveBtn);

    form.append(input, subSelect, saveRow);
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const val = input.value.trim();
      if (!val) {
        input.focus();
        return;
      }
      editingTaskId = null;
      commit(updateTask(state, task.id, { title: val, subjectId: subSelect.value || null }));
    });
    form.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        editingTaskId = null;
        renderToday();
      }
    });

    li.append(form);
    requestAnimationFrame(() => input.focus());
    return li;
  }

  const checkBtn = el("button", "check-btn");
  checkBtn.type = "button";
  checkBtn.setAttribute("aria-label", task.done ? `Mark "${task.title}" not done` : `Complete "${task.title}"`);
  checkBtn.setAttribute("aria-pressed", String(task.done));
  const checkBox = el("span", "check-box");
  checkBox.append(icon("check"));
  checkBtn.append(checkBox);
  checkBtn.addEventListener("click", () => commit(toggleTask(state, task.id, todayKey)));

  const body = el("button", "task-body");
  body.type = "button";
  body.append(el("span", "task-title", task.title));
  const tagName = task.subjectId ? subjectNames.get(task.subjectId) : null;
  if (tagName) body.append(el("span", "task-tag", tagName));
  body.addEventListener("click", () => {
    editingTaskId = task.id;
    renderToday();
  });

  const actions = el("div", "task-actions");
  const pinBtn = el("button", "icon-btn pin-btn");
  pinBtn.type = "button";
  if (task.pinned) pinBtn.classList.add("is-active");
  pinBtn.setAttribute("aria-label", task.pinned ? "Unpin task" : "Pin as priority");
  pinBtn.setAttribute("aria-pressed", String(task.pinned));
  pinBtn.append(icon("star"));
  pinBtn.addEventListener("click", () => commit(togglePinTask(state, task.id)));

  const delBtn = el("button", "icon-btn delete-btn");
  delBtn.type = "button";
  delBtn.setAttribute("aria-label", `Delete "${task.title}"`);
  delBtn.append(icon("trash"));
  delBtn.addEventListener("click", () => {
    commit(deleteTask(state, task.id));
    showToast("Task deleted");
  });

  actions.append(pinBtn, delBtn);
  li.append(checkBtn, body, actions);
  return li;
}

function buildSnapshotItem(subject) {
  const prog = getSubjectProgress(subject);
  const target = getTargetStatus(subject.targetDate, todayKey);
  const wrap = el("div", "snapshot-item");

  const top = el("div", "snapshot-top");
  const nameBtn = el("button", "snapshot-name", subject.name);
  nameBtn.type = "button";
  nameBtn.addEventListener("click", () => switchView("studying", subject.id));
  top.append(nameBtn, el("span", "snapshot-stat num", prog.label));

  const track = el("div", "progress-track");
  track.setAttribute("role", "progressbar");
  track.setAttribute("aria-valuenow", String(prog.pct));
  track.setAttribute("aria-valuemin", "0");
  track.setAttribute("aria-valuemax", "100");
  track.setAttribute("aria-label", `${subject.name} progress`);
  const fill = el("div", "progress-fill");
  fill.style.width = `${prog.pct}%`;
  track.append(fill);

  wrap.append(top, track);

  if (target) {
    const meta = el("div", "snapshot-meta");
    const badge = el("span", "target-badge num", target.text);
    if (target.overdue) badge.classList.add("is-overdue");
    else if (target.dueToday) badge.classList.add("is-today");
    meta.append(badge);
    wrap.append(meta);
  }

  const nextRow = el("div", "next-up-row");
  if (prog.nextMilestone) {
    const text = el("span", "next-up-text");
    text.append(el("span", "next-up-label", "Next: "), document.createTextNode(prog.nextMilestone.title));
    const alreadyAdded = isMilestoneOnToday(state, prog.nextMilestone.id, todayKey);
    const bridge = el("button", "bridge-btn", alreadyAdded ? "In Today" : "+ Today");
    bridge.type = "button";
    bridge.disabled = alreadyAdded;
    bridge.setAttribute(
      "aria-label",
      alreadyAdded
        ? `${prog.nextMilestone.title} is already in Today`
        : `Add ${prog.nextMilestone.title} to Today`
    );
    bridge.addEventListener("click", () => {
      const res = addTask(
        state,
        { title: prog.nextMilestone.title, subjectId: subject.id, milestoneId: prog.nextMilestone.id },
        todayKey
      );
      if (res.added) {
        commit(res.state);
        showToast("Added to Today");
      }
    });
    nextRow.append(text, bridge);
  } else if (prog.total > 0) {
    nextRow.append(el("span", "next-up-text", "All milestones completed"));
  } else {
    nextRow.append(el("span", "next-up-text", "No milestones added yet"));
  }
  wrap.append(nextRow);

  return wrap;
}

function renderStudying() {
  const count = state.subjects.length;
  $("subjects-summary").textContent =
    count === 0 ? "" : `${count} active ${count === 1 ? "subject" : "subjects"}`;

  const container = $("subjects-list");
  const empty = $("subjects-empty");
  if (count === 0) {
    container.hidden = true;
    empty.hidden = false;
    container.replaceChildren();
    return;
  }
  container.hidden = false;
  empty.hidden = true;
  container.replaceChildren(...state.subjects.map((s) => buildSubjectCard(s)));
}

function buildSubjectCard(subject) {
  const prog = getSubjectProgress(subject);
  const target = getTargetStatus(subject.targetDate, todayKey);
  const isReordering = reorderSubjectIds.has(subject.id) && subject.milestones.length >= 2;

  const card = el("article", "subject-card");
  card.dataset.subjectId = subject.id;

  const head = el("div", "subject-head");
  const headRow = el("div", "subject-head-row");
  const titleWrap = el("div", "subject-title-wrap");
  titleWrap.append(el("h2", "subject-title", subject.name));

  const editBtn = el("button", "icon-btn");
  editBtn.type = "button";
  editBtn.setAttribute("aria-label", `Edit ${subject.name}`);
  editBtn.append(icon("edit"));
  editBtn.addEventListener("click", () => openSubjectSheet(subject));
  headRow.append(titleWrap, editBtn);

  const meta = el("div", "subject-progress-meta");
  meta.append(el("span", "snapshot-stat num", prog.label));
  if (target) {
    const badge = el("span", "target-badge num", target.text);
    if (target.overdue) badge.classList.add("is-overdue");
    else if (target.dueToday) badge.classList.add("is-today");
    meta.append(badge);
  }

  const track = el("div", "progress-track");
  track.setAttribute("role", "progressbar");
  track.setAttribute("aria-valuenow", String(prog.pct));
  track.setAttribute("aria-valuemin", "0");
  track.setAttribute("aria-valuemax", "100");
  track.setAttribute("aria-label", `${subject.name} progress`);
  const fill = el("div", "progress-fill");
  fill.style.width = `${prog.pct}%`;
  track.append(fill);

  head.append(headRow, meta, track);

  if (subject.resourceUrl || subject.note) {
    const extras = el("div", "subject-extras");
    if (subject.resourceUrl) {
      const link = el("a", "resource-link");
      link.href = subject.resourceUrl;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      let displayUrl = subject.resourceUrl;
      try {
        const u = new URL(subject.resourceUrl);
        displayUrl = u.hostname.replace(/^www\./, "") + (u.pathname === "/" ? "" : u.pathname);
      } catch {}
      link.append(icon("external"), document.createTextNode(displayUrl));
      extras.append(link);
    }
    if (subject.note) {
      extras.append(el("p", "subject-note", subject.note));
    }
    head.append(extras);
  }

  card.append(head);

  // Milestones toolbar
  const bar = el("div", "milestones-bar");
  bar.append(el("span", "milestones-bar-label", "Milestones"));
  if (subject.milestones.length >= 2) {
    const reorderBtn = el("button", "text-btn", isReordering ? "Done" : "Reorder");
    reorderBtn.type = "button";
    reorderBtn.addEventListener("click", () => {
      if (isReordering) reorderSubjectIds.delete(subject.id);
      else reorderSubjectIds.add(subject.id);
      renderStudying();
    });
    bar.append(reorderBtn);
  }
  card.append(bar);

  if (subject.milestones.length > 0) {
    const ul = el("ul", "milestone-list");
    subject.milestones.forEach((ms, idx) => {
      const isNext = prog.nextMilestone?.id === ms.id;
      ul.append(buildMilestoneRow(subject, ms, idx, isNext, isReordering));
    });
    card.append(ul);
  }

  // Add milestone quick input
  const addForm = el("form", "milestone-add-form");
  addForm.autocomplete = "off";
  const addInput = el("input", "field");
  addInput.type = "text";
  addInput.maxLength = 160;
  addInput.placeholder = "Add a milestone or chapter";
  addInput.setAttribute("aria-label", `Add milestone to ${subject.name}`);
  const addBtn = el("button", "btn-secondary add-icon-btn");
  addBtn.type = "submit";
  addBtn.setAttribute("aria-label", `Add milestone to ${subject.name}`);
  addBtn.append(icon("plus"));
  addForm.append(addInput, addBtn);
  addForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const val = addInput.value.trim();
    if (!val) return;
    commit(addMilestone(state, subject.id, val));
  });
  card.append(addForm);

  return card;
}

function buildMilestoneRow(subject, ms, idx, isNext, isReordering) {
  const li = el("li", "milestone-row");
  if (ms.done) li.classList.add("is-done");

  if (
    editingMilestone &&
    editingMilestone.subjectId === subject.id &&
    editingMilestone.milestoneId === ms.id
  ) {
    const form = el("form", "inline-edit");
    const input = el("input", "field");
    input.type = "text";
    input.maxLength = 160;
    input.value = ms.title;
    input.setAttribute("aria-label", "Edit milestone title");

    const saveRow = el("div", "inline-save-row");
    const delBtn = el("button", "btn-danger-ghost btn-compact", "Delete");
    delBtn.type = "button";
    delBtn.addEventListener("click", () => {
      editingMilestone = null;
      commit(deleteMilestone(state, subject.id, ms.id));
      showToast("Milestone deleted");
    });
    const cancelBtn = el("button", "text-btn", "Cancel");
    cancelBtn.type = "button";
    cancelBtn.addEventListener("click", () => {
      editingMilestone = null;
      renderStudying();
    });
    const saveBtn = el("button", "btn-primary btn-compact", "Save");
    saveBtn.type = "submit";
    saveRow.append(delBtn, cancelBtn, saveBtn);

    form.append(input, saveRow);
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const val = input.value.trim();
      if (!val) {
        input.focus();
        return;
      }
      editingMilestone = null;
      commit(updateMilestone(state, subject.id, ms.id, val));
    });
    form.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        editingMilestone = null;
        renderStudying();
      }
    });
    li.append(form);
    requestAnimationFrame(() => input.focus());
    return li;
  }

  const checkBtn = el("button", "check-btn");
  checkBtn.type = "button";
  checkBtn.setAttribute("aria-label", ms.done ? `Mark "${ms.title}" not done` : `Complete "${ms.title}"`);
  checkBtn.setAttribute("aria-pressed", String(ms.done));
  const checkBox = el("span", "check-box");
  checkBox.append(icon("check"));
  checkBtn.append(checkBox);
  checkBtn.addEventListener("click", () => commit(toggleMilestone(state, subject.id, ms.id, todayKey)));

  const body = el("button", "milestone-body", ms.title);
  body.type = "button";
  body.addEventListener("click", () => {
    editingMilestone = { subjectId: subject.id, milestoneId: ms.id };
    renderStudying();
  });

  const actions = el("div", "milestone-actions");
  if (isReordering) {
    const upBtn = el("button", "icon-btn");
    upBtn.type = "button";
    upBtn.disabled = idx === 0;
    upBtn.setAttribute("aria-label", `Move "${ms.title}" up`);
    upBtn.append(icon("up"));
    upBtn.addEventListener("click", () => commit(reorderMilestone(state, subject.id, ms.id, -1)));

    const downBtn = el("button", "icon-btn");
    downBtn.type = "button";
    downBtn.disabled = idx === subject.milestones.length - 1;
    downBtn.setAttribute("aria-label", `Move "${ms.title}" down`);
    downBtn.append(icon("down"));
    downBtn.addEventListener("click", () => commit(reorderMilestone(state, subject.id, ms.id, 1)));

    actions.append(upBtn, downBtn);
  } else {
    if (isNext) {
      const alreadyAdded = isMilestoneOnToday(state, ms.id, todayKey);
      const bridge = el("button", "bridge-btn", alreadyAdded ? "In Today" : "+ Today");
      bridge.type = "button";
      bridge.disabled = alreadyAdded;
      bridge.setAttribute(
        "aria-label",
        alreadyAdded ? `${ms.title} is already in Today` : `Add ${ms.title} to Today`
      );
      bridge.addEventListener("click", () => {
        const res = addTask(
          state,
          { title: ms.title, subjectId: subject.id, milestoneId: ms.id },
          todayKey
        );
        if (res.added) {
          commit(res.state);
          showToast("Added to Today");
        }
      });
      actions.append(bridge);
    }
    const delBtn = el("button", "icon-btn delete-btn");
    delBtn.type = "button";
    delBtn.setAttribute("aria-label", `Delete "${ms.title}"`);
    delBtn.append(icon("trash"));
    delBtn.addEventListener("click", () => {
      commit(deleteMilestone(state, subject.id, ms.id));
      showToast("Milestone deleted");
    });
    actions.append(delBtn);
  }

  li.append(checkBtn, body, actions);
  return li;
}

// Subject dialog
function openSubjectSheet(subject = null) {
  editingSubjectId = subject ? subject.id : null;
  deleteConfirmSubjectId = null;
  $("subject-sheet-title").textContent = subject ? "Edit subject" : "New subject";
  $("subject-name-input").value = subject ? subject.name : "";
  $("subject-date-input").value = subject ? subject.targetDate : "";
  $("subject-url-input").value = subject ? subject.resourceUrl : "";
  $("subject-note-input").value = subject ? subject.note : "";
  $("subject-save-btn").textContent = subject ? "Save changes" : "Add subject";
  const delBtn = $("subject-delete-btn");
  delBtn.hidden = !subject;
  delBtn.textContent = "Delete subject";
  delBtn.classList.remove("is-confirming");
  $("subject-sheet").showModal();
  requestAnimationFrame(() => $("subject-name-input").focus());
}

function wireDialogBackdrop(dialog) {
  dialog.addEventListener("click", (e) => {
    if (e.target === dialog) dialog.close();
  });
  for (const closeBtn of dialog.querySelectorAll("[data-close]")) {
    closeBtn.addEventListener("click", () => dialog.close());
  }
}

// Event listeners
$("tab-today").addEventListener("click", () => switchView("today"));
$("tab-studying").addEventListener("click", () => switchView("studying"));
$("go-studying-btn").addEventListener("click", () => switchView("studying"));
$("empty-add-subject-btn").addEventListener("click", () => openSubjectSheet());
$("new-subject-btn").addEventListener("click", () => openSubjectSheet());
$("empty-create-subject-btn").addEventListener("click", () => openSubjectSheet());
$("open-settings").addEventListener("click", () => {
  applyTheme();
  $("settings-sheet").showModal();
});

wireDialogBackdrop($("subject-sheet"));
wireDialogBackdrop($("settings-sheet"));

// North Star auto-save
const northStarInput = $("north-star-input");
northStarInput.addEventListener("blur", () => {
  if (northStarInput.value.trim() !== state.northStar) {
    commit(setNorthStar(state, northStarInput.value));
  }
});
northStarInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    northStarInput.blur();
  }
});

// Quick-add Today task
$("task-add-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const titleInput = $("task-title-input");
  const val = titleInput.value.trim();
  if (!val) {
    titleInput.focus();
    return;
  }
  const subjectId = $("task-subject-select").value || null;
  const res = addTask(state, { title: val, subjectId }, todayKey);
  if (res.added) {
    titleInput.value = "";
    commit(res.state);
  }
});

$("clear-done-btn").addEventListener("click", () => {
  commit(clearCompletedToday(state, todayKey));
  showToast("Cleared completed tasks");
});

$("rollover-btn").addEventListener("click", () => {
  const res = rolloverTasksToToday(state, todayKey);
  if (res.moved > 0) {
    commit(res.state);
    showToast(`Rolled over ${res.moved} ${res.moved === 1 ? "task" : "tasks"}`);
  }
});

// Subject form
$("clear-target-date-btn").addEventListener("click", () => {
  $("subject-date-input").value = "";
});

$("subject-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const name = $("subject-name-input").value.trim();
  if (!name) {
    $("subject-name-input").focus();
    return;
  }
  const payload = {
    name,
    targetDate: $("subject-date-input").value,
    resourceUrl: $("subject-url-input").value,
    note: $("subject-note-input").value,
  };
  if (editingSubjectId) {
    commit(updateSubject(state, editingSubjectId, payload));
    showToast("Subject updated");
  } else {
    commit(addSubject(state, payload));
    switchView("studying");
    showToast("Subject added");
  }
  $("subject-sheet").close();
});

$("subject-delete-btn").addEventListener("click", () => {
  if (!editingSubjectId) return;
  const delBtn = $("subject-delete-btn");
  if (deleteConfirmSubjectId !== editingSubjectId) {
    deleteConfirmSubjectId = editingSubjectId;
    delBtn.textContent = "Tap again to delete";
    delBtn.classList.add("is-confirming");
    return;
  }
  const targetId = editingSubjectId;
  editingSubjectId = null;
  deleteConfirmSubjectId = null;
  reorderSubjectIds.delete(targetId);
  $("subject-sheet").close();
  commit(deleteSubject(state, targetId));
  showToast("Subject deleted");
});

// Theme toggle
for (const btn of document.querySelectorAll(".theme-opt")) {
  btn.addEventListener("click", () => {
    commit(setTheme(state, btn.dataset.themeValue));
  });
}

// Export / Import JSON backup
$("export-json-btn").addEventListener("click", () => {
  const json = exportBackup(state);
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `study-tracker-${todayKey}.json`;
  document.body.append(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast("Backup exported");
});

$("import-json-btn").addEventListener("click", () => {
  $("import-file-input").click();
});

$("import-file-input").addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  e.target.value = "";
  if (!file) return;
  try {
    const text = await file.text();
    const imported = parseAndValidateImport(text);
    editingTaskId = null;
    editingMilestone = null;
    reorderSubjectIds.clear();
    commit(imported);
    $("settings-sheet").close();
    showToast("Backup restored");
  } catch (err) {
    showToast(err instanceof Error ? err.message : "Invalid backup file");
  }
});

// Keep date current if app stays open across midnight
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && localDateKey() !== todayKey) {
    render();
  }
});

// Boot
applyTheme();
render();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}
