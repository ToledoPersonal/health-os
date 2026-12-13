/* Health OS · workout planner & tracker
   Depends on globals from index.html: sb (supabase client), $, WORKOUTS (WHOOP activities), WD, fmtDay.
   Data: public.training_exercises / training_templates / training_sessions (see supabase/2026-12-09_training.sql).
   Plan (templates) and actual (sessions) are separate; a session snapshots the plan when it starts. */
(() => {
"use strict";
const db = () => sb.schema("public");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === "x" ? r : (r & 3 | 8)).toString(16); }));
const deep = (o) => JSON.parse(JSON.stringify(o));
const LB2KG = 0.45359237, MI2KM = 1.609344;
const MEDIA_BASE = "https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises/";
const SIDE_LABEL = { L: "Left", R: "Right", both: "Both", each: "Each side" };
const whoopList = () => (typeof WORKOUTS !== "undefined" && Array.isArray(WORKOUTS)) ? WORKOUTS : [];

const routineCatalogue = new Map();
const exercisePanels = new Map();
const detailPanels = new Map();
let initPromise = null, eventsBound = false;

const W = {
  ex: new Map(), templates: [], sessions: [], cur: null, view: "today", mode: "live", // mode: live | edit (history)
  units: { weight: "lb", speed: "mph", distance: "mi" }, save: { state: "idle", msg: "" }, undo: null,
  tpl: null, pick: null, timer: null, ready: false, loadError: null, historyLimit: 10,
};
try { Object.assign(W.units, JSON.parse(localStorage.getItem("hos.wunits") || "{}")); } catch {}

// ---------- units ----------
const wOut = (lb) => lb == null || lb === "" ? "" : round(W.units.weight === "kg" ? lb * LB2KG : lb, 0.5);
const wIn = (v) => v === "" || v == null ? null : (W.units.weight === "kg" ? +v / LB2KG : +v);
const sOut = (mph) => mph == null || mph === "" ? "" : round(W.units.speed === "kmh" ? mph * MI2KM : mph, 0.1);
const sIn = (v) => v === "" || v == null ? null : (W.units.speed === "kmh" ? +v / MI2KM : +v);
const dOut = (mi) => mi == null || mi === "" ? "" : round(W.units.distance === "km" ? mi * MI2KM : mi, 0.01);
const dIn = (v) => v === "" || v == null ? null : (W.units.distance === "km" ? +v / MI2KM : +v);
const round = (v, step) => Math.round(v / step) * step;
const wU = () => W.units.weight, sU = () => W.units.speed === "kmh" ? "km/h" : "mph", dU = () => W.units.distance;
const fmtW = (lb) => lb == null ? "BW" : `${+(+wOut(lb)).toFixed(1).replace(/\.0$/, "")} ${wU()}`;
const fmtS = (s) => s == null ? "" : s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : `${s} s`;

// ---------- modality field definitions ----------
// Each field: key, label, kind (int|w|s|d|num|side|secs|min)
const FIELDS = {
  sets_reps: [{ k: "reps", l: "Reps", kind: "int" }, { k: "weight_lb", l: "Weight", kind: "w" }],
  hold:      [{ k: "hold_s", l: "Hold (s)", kind: "secs" }, { k: "weight_lb", l: "Weight", kind: "w", opt: true }],
  treadmill: [{ k: "incline_pct", l: "Incline %", kind: "num" }, { k: "speed_mph", l: "Speed", kind: "s" }, { k: "duration_min", l: "Min", kind: "min" }],
  intervals: [{ k: "work_s", l: "Work (s)", kind: "secs" }, { k: "work_mi", l: "Work dist", kind: "d", opt: true }, { k: "recovery_s", l: "Recover (s)", kind: "secs" }],
  duration:  [{ k: "duration_min", l: "Min", kind: "min" }, { k: "distance_mi", l: "Dist", kind: "d", opt: true }],
};
const COUNT_KEY = { sets_reps: "sets", hold: "sets", intervals: "intervals", treadmill: null, duration: null };
const fieldLabel = (f) => f.kind === "w" ? `Weight (${wU()})` : f.kind === "s" ? `Speed (${sU()})` : f.kind === "d" ? `${f.l} (${dU()})` : f.l;
const fieldOut = (f, v) => v == null ? "" : f.kind === "w" ? wOut(v) : f.kind === "s" ? sOut(v) : f.kind === "d" ? dOut(v) : v;
const fieldIn = (f, v) => v === "" ? null : f.kind === "w" ? wIn(v) : f.kind === "s" ? sIn(v) : f.kind === "d" ? dIn(v) : +v;

function rxText(modality, p) {
  if (!p) return "";
  const side = p.side && p.side !== "both" ? ` · ${SIDE_LABEL[p.side] || p.side}` : "";
  const rest = p.rest_s ? ` · rest ${fmtS(p.rest_s)}` : "";
  if (modality === "sets_reps") return `${p.sets || 1} × ${p.reps ?? "–"}${p.weight_lb != null ? ` @ ${fmtW(p.weight_lb)}` : ""}${side}${rest}`;
  if (modality === "hold") return `${p.sets || 1} × ${fmtS(p.hold_s || 0)} hold${p.weight_lb != null ? ` @ ${fmtW(p.weight_lb)}` : ""}${side}${rest}`;
  if (modality === "treadmill") return `${p.incline_pct ?? "–"}% incline · ${sOut(p.speed_mph) || "–"} ${sU()} · ${p.duration_min ?? "–"} min`;
  if (modality === "intervals") return `${p.intervals || 1} × ${p.work_s ? fmtS(p.work_s) : p.work_mi ? `${dOut(p.work_mi)} ${dU()}` : "–"} · ${p.recovery_s ? fmtS(p.recovery_s) + " recovery" : "no rest"}`;
  if (modality === "duration") return `${p.duration_min ?? "–"} min${p.distance_mi ? ` · ${dOut(p.distance_mi)} ${dU()}` : ""}`;
  return "";
}
function setText(modality, a) {
  if (!a) return "–";
  if (modality === "sets_reps") return `${a.reps ?? "–"}${a.weight_lb != null ? ` @ ${fmtW(a.weight_lb)}` : ""}`;
  if (modality === "hold") return `${fmtS(a.hold_s || 0)}${a.weight_lb != null ? ` @ ${fmtW(a.weight_lb)}` : ""}`;
  if (modality === "treadmill") return `${a.incline_pct ?? "–"}% · ${sOut(a.speed_mph) || "–"} ${sU()} · ${a.duration_min ?? "–"} min`;
  if (modality === "intervals") return `${a.work_s ? fmtS(a.work_s) : a.work_mi ? dOut(a.work_mi) + " " + dU() : "–"} / ${a.recovery_s ? fmtS(a.recovery_s) : "–"}`;
  if (modality === "duration") return `${a.duration_min ?? "–"} min${a.distance_mi ? ` · ${dOut(a.distance_mi)} ${dU()}` : ""}`;
  return "–";
}

// ---------- example plan (shown with an "Example" label until edited) ----------
const EXAMPLES = [
  { name: "Lower body + calisthenics", weekdays: [1], notes: "Example. Loads are placeholders — set them to what you actually lift. Calf work is slow and controlled (Achilles history).", items: [
    { exercise_id: "Goblet_Squat", prescription: { sets: 3, reps: 8, weight_lb: 50, rest_s: 90 } },
    { exercise_id: "Romanian_Deadlift", prescription: { sets: 3, reps: 8, weight_lb: 95, rest_s: 120 } },
    { exercise_id: "Split_Squat_with_Dumbbells", prescription: { sets: 3, reps: 8, weight_lb: 25, side: "each", rest_s: 90 } },
    { exercise_id: "Single_Leg_Glute_Bridge", prescription: { sets: 3, reps: 10, side: "each", rest_s: 60 } },
    { exercise_id: "eccentric_heel_drops", prescription: { sets: 3, reps: 12, side: "each", rest_s: 60 } },
    { exercise_id: "Plank", prescription: { sets: 3, hold_s: 45, rest_s: 45 } },
    { exercise_id: "Dead_Bug", prescription: { sets: 3, reps: 10, rest_s: 45 } },
  ] },
  { name: "Incline walk + mobility", weekdays: [2, 5], notes: "Example. The 12-3-30 walk, then hips and ankles.", items: [
    { exercise_id: "incline_walk_12_3_30", prescription: { incline_pct: 12, speed_mph: 3, duration_min: 30 } },
    { exercise_id: "knee_to_wall_rocks", prescription: { sets: 2, reps: 10, side: "each", rest_s: 0 } },
    { exercise_id: "ninety_ninety_switch", prescription: { sets: 2, reps: 8, rest_s: 0 } },
    { exercise_id: "couch_stretch", prescription: { sets: 1, hold_s: 60, side: "each", rest_s: 0 } },
    { exercise_id: "Worlds_Greatest_Stretch", prescription: { sets: 2, reps: 5, side: "each", rest_s: 0 } },
    { exercise_id: "foam_roll_calves", prescription: { duration_min: 2 } },
  ] },
  { name: "Upper body + core", weekdays: [4], notes: "Example. Swap chin-ups for band-assisted or lat pulldown if needed.", items: [
    { exercise_id: "Pushups", prescription: { sets: 3, reps: 12, rest_s: 75 } },
    { exercise_id: "One-Arm_Dumbbell_Row", prescription: { sets: 3, reps: 10, weight_lb: 40, side: "each", rest_s: 75 } },
    { exercise_id: "Dumbbell_Shoulder_Press", prescription: { sets: 3, reps: 8, weight_lb: 30, rest_s: 90 } },
    { exercise_id: "Chin-Up", prescription: { sets: 3, reps: 6, rest_s: 120 } },
    { exercise_id: "Farmers_Walk", prescription: { sets: 3, hold_s: 45, weight_lb: 50, rest_s: 60 } },
    { exercise_id: "Hanging_Leg_Raise", prescription: { sets: 3, reps: 10, rest_s: 60 } },
  ] },
  { name: "Run + strides", weekdays: [6], notes: "Example. Strides are smooth, not maximal — build speed over the first third. Skip them if the Achilles is talking.", items: [
    { exercise_id: "easy_run", prescription: { duration_min: 25, distance_mi: null } },
    { exercise_id: "strides", prescription: { intervals: 6, work_s: 20, recovery_s: 90 } },
    { exercise_id: "knee_to_wall_rocks", prescription: { sets: 2, reps: 10, side: "each", rest_s: 0 } },
    { exercise_id: "couch_stretch", prescription: { sets: 1, hold_s: 60, side: "each", rest_s: 0 } },
  ] },
];

// ---------- persistence ----------
const LS_SESSION = (id) => `hos.ws.${id}`;
const lsGet = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const lsDel = (k) => { try { localStorage.removeItem(k); } catch {} };
const lsSessions = () => { const out = []; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith("hos.ws.")) { const v = lsGet(k); if (v && v.id) out.push(v); } } } catch {} return out; };

let saveTimer = null, retryTimer = null, retryN = 0;
function setSave(state, msg) { W.save = { state, msg }; const el = document.getElementById("wsave"); if (el) { el.className = "wsave " + state; el.innerHTML = msg ? `<i></i>${esc(msg)}` : ""; } }
function queueSave(s, immediate) {
  if (!s) return; s.client_rev = (s.client_rev || 0) + 1; s.updated_local = Date.now();
  lsSet(LS_SESSION(s.id), s);                       // local mirror first — never lose a tap
  setSave("busy", "Saving…");
  clearTimeout(saveTimer); saveTimer = setTimeout(() => flush(s), immediate ? 0 : 600);
}
async function flush(s) {
  const row = sessionRow(s);
  const { error } = await db().from("training_sessions").upsert(row, { onConflict: "id" });
  if (error) {
    retryN++; const wait = Math.min(60000, 1500 * 2 ** Math.min(retryN - 1, 5));
    setSave("err", navigator.onLine === false ? "Offline — will sync when back online" : `Not saved yet — retrying (${error.message.slice(0, 40)})`);
    clearTimeout(retryTimer); retryTimer = setTimeout(() => flush(s), wait); return;
  }
  retryN = 0; s.synced_rev = s.client_rev; lsSet(LS_SESSION(s.id), s);
  if (s.status !== "in_progress") lsDel(LS_SESSION(s.id));
  const i = W.sessions.findIndex(x => x.id === s.id); if (i >= 0) W.sessions[i] = s; else W.sessions.unshift(s);
  setSave("ok", "Saved " + new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }));
}
function sessionRow(s) {
  const { updated_local, synced_rev, ...rest } = s; return rest;
}
window.addEventListener("online", () => { if (W.cur && W.cur.client_rev !== W.cur.synced_rev) flush(W.cur); });

async function loadAll() {
  W.loadError = null;
  const [ex, tp, ss] = await Promise.all([
    db().from("training_exercises").select("id,name,category,modality,equipment,level,primary_muscles,cues,instructions,images,media_source,media_license,source_url,variation_note,is_custom").limit(2000),
    db().from("training_templates").select("*").eq("archived", false).order("position").order("created_at"),
    db().from("training_sessions").select("*").order("started_at", { ascending: false }).limit(120),
  ]);
  if (ex.error || tp.error || ss.error) { W.loadError = (ex.error || tp.error || ss.error).message; return; }
  W.ex = new Map([...routineCatalogue, ...(ex.data || []).map(e => [e.id, e])]); W.templates = tp.data || []; W.sessions = ss.data || [];
  // resume: DB in-progress vs local mirrors (take the higher revision)
  const dbOpen = W.sessions.find(s => s.status === "in_progress");
  const local = lsSessions().filter(s => s.status === "in_progress").sort((a, b) => (b.updated_local || 0) - (a.updated_local || 0))[0];
  let cur = dbOpen || null;
  if (local && (!cur || local.id !== cur.id || (local.client_rev || 0) > (cur.client_rev || 0))) cur = local;
  if (cur) { W.cur = cur; W.mode = "live"; if (!dbOpen || cur !== dbOpen) queueSave(cur, true); }
  // push any finished-but-unsynced local sessions
  lsSessions().filter(s => s.status !== "in_progress").forEach(s => flush(s));
  W.ready = true;
}

// ---------- session construction ----------
function exOf(id) { return W.ex.get(id) || { id, name: id, modality: "sets_reps", images: [], cues: [], instructions: [] }; }
function buildSets(modality, p) {
  const sets = []; const n = COUNT_KEY[modality] ? Math.max(1, +p[COUNT_KEY[modality]] || 1) : 1;
  const sides = p.side === "each" ? ["L", "R"] : [p.side || null];
  const base = {}; (FIELDS[modality] || []).forEach(f => { if (p[f.k] != null) base[f.k] = p[f.k]; });
  let i = 0;
  for (let k = 0; k < n; k++) for (const side of sides) { const prescribed = { ...base }; if (side) prescribed.side = side; sets.push({ i: i++, prescribed, actual: { ...prescribed }, status: "pending", done_at: null, note: null }); }
  return sets;
}
function startSession(tpl, options = {}) {
  const items = deep(tpl ? tpl.items : []);
  const s = { id: uuid(), template_id: tpl?.id || null, name: tpl?.name || "Workout", started_at: new Date().toISOString(), finished_at: null, status: "in_progress",
    plan: items, exercises: items.map(it => { const e = exOf(it.exercise_id); return { exercise_id: it.exercise_id, name: it.name || e.name, modality: it.modality || e.modality, prescription: it.prescription || {}, note: it.note || null, ...(it.deferred ? { deferred: true } : {}), sets: buildSets(it.modality || e.modality, it.prescription || {}) }; }),
    discomfort: null, note: options.note || null, units: { ...W.units }, whoop_workout_id: null, client_rev: 0 };
  W.cur = s; W.mode = "live"; W.view = "today"; queueSave(s, true); render(); scrollTo();
  return s;
}
const counts = (s) => { let t = 0, d = 0, k = 0; (s?.exercises || []).forEach(e => e.sets.forEach(x => { t++; if (x.status === "done") d++; if (x.status === "skipped") k++; })); return { t, d, k }; };
const exDone = (e) => e.sets.length && e.sets.every(x => x.status !== "pending");

// quick completion ---------------------------------------------------------
function snapshot(label) { W.undo = { label, data: deep(W.cur.exercises), at: Date.now() }; }
function completeSet(e, x) { if (x.status === "done") { x.status = "pending"; x.done_at = null; } else { x.status = "done"; x.done_at = new Date().toISOString(); if (!x.actual || !Object.keys(x.actual).length) x.actual = { ...x.prescribed }; } }
function completeExercise(e) { if (e.deferred) return 0; const pend = e.sets.filter(x => x.status === "pending"); if (!pend.length) return 0; snapshot(`Marked ${pend.length} set${pend.length > 1 ? "s" : ""} done`); pend.forEach(x => { x.status = "done"; x.done_at = new Date().toISOString(); }); return pend.length; }
function completeWorkout() { let n = 0; const all = []; W.cur.exercises.filter(e => !e.deferred).forEach(e => e.sets.forEach(x => { if (x.status === "pending") all.push(x); })); if (!all.length) return 0; snapshot(`Marked ${all.length} sets done`); all.forEach(x => { x.status = "done"; x.done_at = new Date().toISOString(); n++; }); return n; }
function undo() { if (!W.undo || !W.cur) return; W.cur.exercises = W.undo.data; W.undo = null; hideToast(); queueSave(W.cur); render(); }

// ---------- previous results ----------
function prevFor(exId, excludeId) {
  for (const s of W.sessions) { if (s.id === excludeId || s.status === "in_progress" || s.status === "discarded") continue; const e = (s.exercises || []).find(x => x.exercise_id === exId); if (!e) continue; const done = e.sets.filter(x => x.status === "done"); if (!done.length) continue; return { when: s.started_at, e, done }; }
  return null;
}
function prevText(exId, modality, excludeId) {
  const p = prevFor(exId, excludeId); if (!p) return "";
  const d = new Date(p.when).toLocaleDateString([], { month: "short", day: "numeric" });
  if (modality === "sets_reps" || modality === "hold") { const groups = {}; p.done.forEach(x => { const k = setText(modality, x.actual); groups[k] = (groups[k] || 0) + 1; }); return `Last (${d}): ` + Object.entries(groups).map(([k, n]) => `${n}×${k}`).join(", "); }
  return `Last (${d}): ` + p.done.map(x => setText(modality, x.actual)).slice(0, 3).join(" · ");
}

// ---------- rendering ----------
const root = () => document.getElementById("workout");
function render() {
  const el = root(); if (!el) return;
  el.querySelectorAll(".wex-accordion").forEach(panel => {
    if (panel.dataset.sessionId) exercisePanels.set(`${panel.dataset.sessionId}:${panel.dataset.exerciseIndex}`, panel.open);
  });
  el.querySelectorAll(".wdisclosure[id]").forEach(panel => detailPanels.set(panel.id, panel.open));
  if (W.loadError) { el.innerHTML = `<div class="head"><h2>Workout</h2></div><div class="wempty"><b>Workout tracker isn't set up yet</b>${esc(W.loadError)}</div>`; renderBanner(); return; }
  const tabs = ["today", "plan", "history"].map(v => `<button data-act="view" data-v="${v}" class="${W.view === v ? "on" : ""}">${v === "today" ? "Today" : v === "plan" ? "Plan" : "History"}</button>`).join("");
  el.innerHTML = `<div class="head" style="align-items:center"><h2>Workout</h2><div class="wtabs">${tabs}</div><span class="spacer"></span>
    <span class="wsave ${W.save.state}" id="wsave">${W.save.msg ? `<i></i>${esc(W.save.msg)}` : ""}</span>
    <details class="wdisclosure wunits-disclosure" id="wUnits" ${detailPanels.get("wUnits") ? "open" : ""}><summary>Units <span>${esc(wU())} · ${esc(sU())}</span></summary><div class="wunits"><div class="seg" role="group" aria-label="Weight units"><button data-act="unit" data-k="weight" data-v="lb" aria-pressed="${wU() === "lb"}" class="${wU() === "lb" ? "on" : ""}">lb</button><button data-act="unit" data-k="weight" data-v="kg" aria-pressed="${wU() === "kg"}" class="${wU() === "kg" ? "on" : ""}">kg</button></div>
    <div class="seg" role="group" aria-label="Speed units"><button data-act="unit" data-k="speed" data-v="mph" aria-pressed="${W.units.speed === "mph"}" class="${W.units.speed === "mph" ? "on" : ""}">mph</button><button data-act="unit" data-k="speed" data-v="kmh" aria-pressed="${W.units.speed === "kmh"}" class="${W.units.speed === "kmh" ? "on" : ""}">km/h</button></div></div></details></div>
    <div id="wbody"></div>
    <details class="wdisclosure wattrib" id="wAbout" ${detailPanels.get("wAbout") ? "open" : ""}><summary>About this tracker</summary><p>Exercise photos and instructions from <a href="https://github.com/yuhonas/free-exercise-db" target="_blank" rel="noopener">free-exercise-db</a> (public domain), plus Health OS entries with linked sources. Logged sessions are stored in your own database; WHOOP activities are imported read-only and shown separately.</p></details>`;
  const body = el.querySelector("#wbody");
  if (W.view === "today") renderToday(body); else if (W.view === "plan") renderPlan(body); else renderHistory(body);
  renderBanner();
  window.dispatchEvent(new CustomEvent("healthos:workout-change"));
}
function scrollTo() {
  window.dispatchEvent(new CustomEvent("healthos:navigate", { detail: { page: "train", target: "workout" } }));
  const el = root(); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
}

function todaysTemplates() { const wd = new Date().getDay(); return W.templates.filter(t => (t.weekdays || []).includes(wd)); }
function renderBanner() {
  const b = document.getElementById("wkBanner"); if (!b) return;
  if (W.loadError) { b.classList.add("hidden"); return; } b.classList.remove("hidden");
  if (W.cur && W.cur.status === "in_progress") { const c = counts(W.cur); b.innerHTML = `<div class="ic">🏋️</div><div><div class="t">${esc(W.cur.name)} — in progress</div><div class="s">${c.d} of ${c.t} sets done · started ${new Date(W.cur.started_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</div><div class="prog"><i style="width:${c.t ? c.d / c.t * 100 : 0}%"></i></div></div><button class="go" data-act="open-today">Resume</button>`; return; }
  const tt = todaysTemplates(); const doneToday = W.sessions.filter(s => s.status !== "in_progress" && s.status !== "discarded" && s.started_at.slice(0, 10) === new Date().toISOString().slice(0, 10));
  if (doneToday.length) { const c = counts(doneToday[0]); b.innerHTML = `<div class="ic">✅</div><div><div class="t">${esc(doneToday[0].name)} — logged today</div><div class="s">${c.d} of ${c.t} sets done${doneToday[0].status === "partial" ? " · partial" : ""}</div></div><button class="go" data-act="open-history">History</button>`; return; }
  if (tt.length) b.innerHTML = `<div class="ic">🏋️</div><div><div class="t">Today: ${esc(tt.map(t => t.name).join(" · "))}${tt[0].is_example ? '<span class="wex-badge ex">Example</span>' : ""}</div><div class="s">${tt[0].items.length} exercises · tap to start</div></div><button class="go" data-act="open-today">Start</button>`;
  else b.innerHTML = `<div class="ic">🗓️</div><div><div class="t">No workout planned today</div><div class="s">${W.templates.length ? "Start any session from your plan" : "Set up your plan to get started"}</div></div><button class="go" data-act="open-today">Open</button>`;
}

// --- Today ---
function renderToday(body) {
  if (W.cur) { renderSession(body, W.cur); return; }
  const tt = todaysTemplates();
  const other = W.templates.filter(t => !tt.includes(t));
  const card = (t) => `<div class="wtpl" data-act="start" data-id="${t.id}"><div class="nm">${esc(t.name)}${t.is_example ? '<span class="wex-badge ex">Example</span>' : ""}</div><div class="days">${WD.map((d, i) => `<span class="${(t.weekdays || []).includes(i) ? "on" : ""}">${d[0]}</span>`).join("")}</div><div class="sub">${t.items.length} exercises · ${esc(t.items.slice(0, 3).map(i => exOf(i.exercise_id).name).join(", "))}${t.items.length > 3 ? "…" : ""}</div><div style="margin-top:10px"><button class="wbtn pri" style="width:100%">Start</button></div></div>`;
  if (!W.templates.length) { body.innerHTML = `<div class="wempty"><b>No workout plan yet</b>Load the example week to see how it works, then edit it — or build your own in the Plan tab.<div style="margin-top:14px"><button class="wbtn pri" data-act="load-examples">Load example plan</button> <button class="wbtn" data-act="view" data-v="plan">Build my plan</button></div></div>`; return; }
  body.innerHTML = `${tt.length ? `<div class="sub" style="margin-bottom:8px">Planned for ${WD[new Date().getDay()]}</div><div class="wlist">${tt.map(card).join("")}</div>` : `<div class="sub" style="margin-bottom:8px">Nothing planned for ${WD[new Date().getDay()]} — start any session</div>`}
    ${other.length ? `<details class="wdisclosure wother" id="wOther" ${detailPanels.get("wOther") ? "open" : ""}><summary>Other sessions <span>${other.length}</span></summary><div class="wlist">${other.map(card).join("")}</div></details>` : ""}`;
}

function mediaHtml(e, size) {
  const imgs = (e.images || []).map(src => src.startsWith("http") ? src : MEDIA_BASE + src);
  if (!imgs.length) return `<div class="media" data-act="detail" data-ex="${esc(e.id)}"><div class="ph">How to<br>(text)</div></div>`;
  return `<figure class="media" style="margin:0" data-act="detail" data-ex="${esc(e.id)}">${imgs.slice(0, 2).map((u, i) => `<div><img src="${esc(u)}" alt="" loading="lazy"><figcaption>${i === 0 ? "Start" : "Finish"}</figcaption></div>`).join("")}</figure>`;
}
function cuesHtml(e) {
  const cues = (e.cues && e.cues.length ? e.cues : (e.instructions || []).slice(0, 2).map(s => s.length > 120 ? s.slice(0, 117).replace(/\s+\S*$/, "") + "…" : s)).slice(0, 2);
  return cues.length ? `<div class="cue">${cues.map((c, i) => `<div><b>${i + 1}.</b> ${esc(c)}</div>`).join("")}</div>` : "";
}
function setRow(e, x, ei, si, editable) {
  const fields = (FIELDS[e.modality] || []).filter(f => !f.opt || x.prescribed[f.k] != null || x.actual[f.k] != null);
  const side = x.prescribed.side ? `<div class="f side"><label>Side</label><select data-act="side" data-ei="${ei}" data-si="${si}">${["L", "R", "both"].map(s => `<option value="${s}" ${x.actual.side === s ? "selected" : ""}>${SIDE_LABEL[s]}</option>`).join("")}</select></div>` : "";
  const inputs = fields.map(f => `<div class="f"><label>${esc(fieldLabel(f))}</label><input type="number" inputmode="decimal" step="${f.kind === "w" ? "0.5" : f.kind === "s" || f.kind === "d" ? "0.1" : "1"}" value="${fieldOut(f, x.actual[f.k])}" placeholder="${f.kind === "w" && x.prescribed[f.k] == null ? "BW" : fieldOut(f, x.prescribed[f.k])}" data-act="field" data-ei="${ei}" data-si="${si}" data-k="${f.k}" class="${f.kind === "s" || f.kind === "d" ? "wide" : ""}"></div>`).join("");
  const chk = x.status === "done" ? "✓" : x.status === "skipped" ? "skip" : "";
  return `<div class="wset ${x.status}"><div><button class="chk" data-act="check" data-ei="${ei}" data-si="${si}" aria-label="Set ${si + 1} ${x.status}">${chk}</button><div class="idx">Set ${si + 1}</div></div><div class="fields">${inputs}${side}</div>
    <div class="more"><button data-act="skip" data-ei="${ei}" data-si="${si}">${x.status === "skipped" ? "Unskip" : "Skip"}</button>${editable ? `<button data-act="del-set" data-ei="${ei}" data-si="${si}">Remove</button>` : ""}</div></div>`;
}
function exCard(e, ei, s) {
  const ex = exOf(e.exercise_id); const prev = prevText(e.exercise_id, e.modality, s.id);
  const panelKey = `${s.id}:${ei}`;
  const firstPending = s.exercises.findIndex(item => !item.deferred && !exDone(item));
  const open = exercisePanels.has(panelKey) ? exercisePanels.get(panelKey) : ei === (firstPending < 0 ? 0 : firstPending);
  const done = e.sets.filter(x => x.status === "done").length;
  const skipped = e.sets.filter(x => x.status === "skipped").length;
  const state = e.deferred ? "Deferred" : `${done}/${e.sets.length}${skipped ? ` · ${skipped} skipped` : ""}`;
  return `<details class="wex wex-accordion ${exDone(e) ? "done" : ""}" id="wex${ei}" data-session-id="${esc(s.id)}" data-exercise-index="${ei}" ${open ? "open" : ""}>
    <summary class="wex-summary"><span class="wex-step">${ei + 1}</span><span class="wex-summary-copy"><span class="nm">${esc(e.name || ex.name)}</span><span class="rx">${esc(rxText(e.modality, e.prescription)) || "—"}</span></span><span class="wex-state">${esc(state)}</span><span class="wex-chevron" aria-hidden="true">⌄</span></summary>
    <div class="wex-content"><div class="top">${mediaHtml(ex)}<div style="min-width:0;flex:1">
      ${cuesHtml(ex)}${prev ? `<div class="prev">${esc(prev)}</div>` : ""}${e.note ? `<div class="prev">Note: <b>${esc(e.note)}</b></div>` : ""}</div></div>
    ${e.deferred ? `<div class="wdeferred"><p>Pull deferred to a suitable setup. It stays incomplete until you actually log it.</p><button class="wbtn" data-act="resume-deferred" data-ei="${ei}">I have a suitable setup — log this pull</button></div>` : `<div class="wsets">${e.sets.map((x, si) => setRow(e, x, ei, si, true)).join("")}</div>
    <div class="acts">${e.sets.some(x => x.status === "pending") ? `<button class="wbtn good" data-act="complete-ex" data-ei="${ei}">Complete exercise as planned</button>` : `<span class="chip ${done === e.sets.length ? "good" : ""}">${done === e.sets.length ? "Done" : `${done} done · ${skipped} skipped`}</span>`}<button class="wbtn ghost" data-act="add-set" data-ei="${ei}">+ Add set</button><button class="wbtn ghost" data-act="ex-note" data-ei="${ei}">${e.note ? "Edit note" : "Note"}</button></div>`}
    <button class="wbtn ghost" data-act="detail" data-ex="${esc(ex.id)}" style="margin-top:10px">Technique & options</button></div></details>`;
}
function renderSession(body, s) {
  const c = counts(s); const live = s.status === "in_progress";
  const started = new Date(s.started_at); const mins = Math.max(0, Math.round(((live ? Date.now() : new Date(s.finished_at || s.started_at)) - started) / 60000));
  body.innerHTML = `<div class="whead"><div><h3>${esc(s.name)}${s.template_id && W.templates.find(t => t.id === s.template_id)?.is_example ? '<span class="wex-badge ex">Example</span>' : ""}</h3><div class="meta">${started.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })} · ${started.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} · ${mins} min${live ? "" : ` · ${s.status}`}${s.whoop_workout_id ? ' · <span class="wex-badge whoop">WHOOP linked</span>' : ""}</div></div>
      <div class="wprog"><div class="bar2"><i style="width:${c.t ? c.d / c.t * 100 : 0}%"></i></div><div class="lbl"><span>${c.d} of ${c.t} sets done${c.k ? ` · ${c.k} skipped` : ""}</span><span>${c.t ? Math.round(c.d / c.t * 100) : 0}%</span></div></div>
      ${W.mode === "edit" ? `<button class="wbtn" data-act="close-edit">Done editing</button>` : ""}</div>
    ${s.exercises.map((e, ei) => exCard(e, ei, s)).join("")}
    ${!s.exercises.length ? `<div class="wempty">No exercises in this session.</div>` : ""}
    <div class="wex" style="padding:12px 14px"><div class="sub" style="margin-bottom:8px">How did it feel? (optional)</div><div class="row" style="display:flex;gap:8px;flex-wrap:wrap">${["none", "mild", "notable"].map(v => `<button class="wchip ${s.discomfort === v ? "on" : ""}" data-act="discomfort" data-v="${v}">${v === "none" ? "No discomfort" : v === "mild" ? "Mild" : "Notable"}</button>`).join("")}<input type="text" placeholder="Short note (optional)" value="${esc(s.note || "")}" data-act="session-note" style="flex:1;min-width:180px;padding:10px 12px;font:inherit;font-size:14px;border-radius:999px;border:1px solid var(--line2);background:var(--panel);color:var(--ink)"></div></div>
    <div class="wbar"><button class="wbtn pri" data-act="${live ? "finish" : "close-edit"}">${live ? "Finish workout" : "Done editing"}</button>
      <details class="wdisclosure wactions" id="wActions"><summary class="wbtn">More</summary><div class="wactions-popup" role="group" aria-label="More workout actions">
        ${live ? `<button class="wbtn good" data-act="complete-all" ${c.d + c.k === c.t ? "disabled" : ""}>Complete workout as planned</button><button class="wbtn ghost" data-act="add-ex">+ Exercise</button><button class="wbtn ghost danger" data-act="discard">Discard</button>`
          : `<button class="wbtn ghost" data-act="add-ex">+ Exercise</button><button class="wbtn ghost" data-act="link-whoop">${s.whoop_workout_id ? "Change WHOOP link" : "Link to WHOOP activity"}</button><button class="wbtn" data-act="reopen">Reopen</button><button class="wbtn ghost danger" data-act="delete-session">Delete</button>`}
      </div></details></div>`;
  if (live) { clearInterval(W.timer); W.timer = setInterval(() => { if (W.cur && W.view === "today" && document.visibilityState === "visible") { const m = body.querySelector(".whead .meta"); if (m) m.innerHTML = m.innerHTML.replace(/\d+ min/, Math.round((Date.now() - started) / 60000) + " min"); } }, 30000); }
}

// --- Plan ---
function renderPlan(body) {
  if (W.tpl) { renderEditor(body); return; }
  const cards = W.templates.map(t => `<div class="wtpl" data-act="edit-tpl" data-id="${t.id}"><div class="nm">${esc(t.name)}${t.is_example ? '<span class="wex-badge ex">Example</span>' : ""}</div><div class="days">${WD.map((d, i) => `<span class="${(t.weekdays || []).includes(i) ? "on" : ""}">${d[0]}</span>`).join("")}</div><div class="sub">${t.items.length} exercises · ${esc(t.items.map(i => exOf(i.exercise_id).name).slice(0, 4).join(", "))}${t.items.length > 4 ? "…" : ""}</div>${t.notes ? `<div class="sub" style="margin-top:6px">${esc(t.notes)}</div>` : ""}</div>`).join("");
  body.innerHTML = `<div class="sub" style="margin-bottom:10px">Templates are the prescription. Editing one changes future sessions only — history keeps what was prescribed and done at the time.</div>
    <div class="wlist">${cards}<div class="wtpl" data-act="new-tpl" style="display:grid;place-items:center;min-height:120px;border-style:dashed"><div style="text-align:center"><div class="nm">+ New session</div><div class="sub">Build from the exercise library</div></div></div></div>
    ${!W.templates.length ? `<div style="margin-top:12px"><button class="wbtn" data-act="load-examples">Load example plan</button></div>` : ""}`;
}
function newTpl() { return { id: null, name: "", weekdays: [], notes: "", is_example: false, items: [], position: W.templates.length }; }
function itemFields(it, ii) {
  const m = it.modality; const ck = COUNT_KEY[m]; const p = it.prescription || (it.prescription = {});
  const fs = [];
  if (ck) fs.push({ k: ck, l: ck === "sets" ? "Sets" : "Intervals", kind: "int" });
  (FIELDS[m] || []).forEach(f => fs.push(f));
  if (m === "sets_reps" || m === "hold") fs.push({ k: "rest_s", l: "Rest (s)", kind: "secs" });
  const inputs = fs.map(f => `<label>${esc(fieldLabel(f))}<input type="number" inputmode="decimal" step="${f.kind === "w" ? "0.5" : f.kind === "s" || f.kind === "d" ? "0.1" : "1"}" value="${fieldOut(f, p[f.k])}" data-act="tpl-field" data-ii="${ii}" data-k="${f.k}"></label>`).join("");
  const side = (m === "sets_reps" || m === "hold") ? `<label>Side<select data-act="tpl-side" data-ii="${ii}"><option value="" ${!p.side ? "selected" : ""}>Both / n/a</option><option value="each" ${p.side === "each" ? "selected" : ""}>Each side</option><option value="L" ${p.side === "L" ? "selected" : ""}>Left</option><option value="R" ${p.side === "R" ? "selected" : ""}>Right</option></select></label>` : "";
  return inputs + side;
}
function renderEditor(body) {
  const t = W.tpl; const ex = (id) => exOf(id);
  body.innerHTML = `<div class="wedit"><div class="field"><label>Session name</label><input type="text" value="${esc(t.name)}" placeholder="e.g. Lower body" data-act="tpl-name"></div>
    <div class="field"><label>Days</label><div class="days">${WD.map((d, i) => `<button data-act="tpl-day" data-d="${i}" class="${t.weekdays.includes(i) ? "on" : ""}">${d}</button>`).join("")}</div></div>
    <div class="field"><label>Notes</label><textarea data-act="tpl-notes" placeholder="Anything to remember for this session">${esc(t.notes || "")}</textarea></div>
    <div class="field"><label>Exercises (in order)</label></div>
    ${t.items.map((it, ii) => { const e = ex(it.exercise_id); const img = (e.images || [])[0]; return `<div class="witem"><div class="hd">${img ? `<img src="${esc(img.startsWith("http") ? img : MEDIA_BASE + img)}" alt="">` : `<div style="width:44px;height:44px;border-radius:9px;border:1px dashed var(--line2)"></div>`}<div class="nm">${esc(e.name)}<small>${esc(e.category)} · ${esc(it.modality)}</small></div></div>
        <div class="rxf">${itemFields(it, ii)}</div>
        <div class="ib"><button data-act="tpl-up" data-ii="${ii}" ${ii === 0 ? "disabled" : ""}>↑</button><button data-act="tpl-down" data-ii="${ii}" ${ii === t.items.length - 1 ? "disabled" : ""}>↓</button><button data-act="tpl-note" data-ii="${ii}">${it.note ? "Note ✎" : "Note"}</button><button data-act="tpl-remove" data-ii="${ii}">Remove</button></div></div>`; }).join("")}
    <button class="wbtn" data-act="tpl-add">+ Add exercise</button>
    <div class="row" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:18px"><button class="wbtn pri" data-act="tpl-save">Save template</button><button class="wbtn ghost" data-act="tpl-cancel">Cancel</button>${t.id ? `<button class="wbtn ghost" data-act="tpl-dup">Duplicate</button><button class="wbtn ghost danger" data-act="tpl-archive">Archive</button>` : ""}</div></div>`;
}
async function saveTpl() {
  const t = W.tpl; if (!t.name.trim()) { alert("Give the session a name."); return; }
  t.items.forEach(it => { const e = exOf(it.exercise_id); it.name = e.name; it.modality = it.modality || e.modality; });
  const row = { name: t.name.trim(), weekdays: t.weekdays, notes: t.notes || null, is_example: false, items: t.items, position: t.position || 0 };
  if (t.id) row.id = t.id;
  setSave("busy", "Saving…");
  const { data, error } = await db().from("training_templates").upsert(row, { onConflict: "id" }).select().single();
  if (error) { setSave("err", "Template not saved: " + error.message); alert("Could not save: " + error.message); return; }
  const i = W.templates.findIndex(x => x.id === data.id); if (i >= 0) W.templates[i] = data; else W.templates.push(data);
  W.templates.sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at));
  W.tpl = null; setSave("ok", "Template saved"); render();
}
async function loadExamples() {
  setSave("busy", "Loading example plan…");
  const rows = EXAMPLES.map((t, i) => ({ name: t.name, weekdays: t.weekdays, notes: t.notes, is_example: true, position: i, items: t.items.map(it => { const e = exOf(it.exercise_id); return { exercise_id: it.exercise_id, name: e.name, modality: e.modality, prescription: it.prescription }; }) }));
  const { data, error } = await db().from("training_templates").insert(rows).select();
  if (error) { setSave("err", error.message); alert("Could not load examples: " + error.message); return; }
  W.templates = W.templates.concat(data); setSave("ok", "Example plan loaded"); render();
}

// --- exercise picker ---
function openPicker(onPick) {
  W.pick = { q: "", cat: "", onPick };
  sheet(`<h3>Add exercise</h3><input type="text" id="wpq" placeholder="Search 880+ exercises…" autofocus><div class="row" id="wpcats">${["", "strength", "calisthenics", "mobility", "fascia", "incline_walk", "run", "sprint", "plyometrics", "cardio"].map(c => `<button class="wchip sm ${c === "" ? "on" : ""}" data-pcat="${c}">${c === "" ? "All" : c.replace("_", " ")}</button>`).join("")}</div><div class="wpick" id="wplist"></div>
    <div class="row" style="margin-top:14px"><button class="wbtn ghost" data-act="custom-ex">+ Create custom exercise</button></div>`);
  const list = () => { const q = W.pick.q.toLowerCase(); const items = [...W.ex.values()].filter(e => (!W.pick.cat || e.category === W.pick.cat) && (!q || e.name.toLowerCase().includes(q) || (e.primary_muscles || []).join(" ").includes(q))).sort((a, b) => (b.is_custom ? 1 : 0) - (a.is_custom ? 1 : 0) || a.name.localeCompare(b.name)).slice(0, 60);
    document.getElementById("wplist").innerHTML = items.map(e => { const img = (e.images || [])[0]; return `<div class="p" data-pick="${esc(e.id)}">${img ? `<img src="${esc(img.startsWith("http") ? img : MEDIA_BASE + img)}" alt="" loading="lazy">` : `<div style="width:40px;height:40px;border-radius:8px;border:1px dashed var(--line2);flex:none"></div>`}<div class="nm">${esc(e.name)}<small>${esc(e.category)}${e.equipment ? " · " + esc(e.equipment) : ""}${e.is_custom ? " · custom" : ""}</small></div></div>`; }).join("") || `<div class="wempty">No matches</div>`; };
  list();
  document.getElementById("wpq").addEventListener("input", (e) => { W.pick.q = e.target.value; list(); });
  document.getElementById("wpcats").addEventListener("click", (e) => { const b = e.target.closest("[data-pcat]"); if (!b) return; W.pick.cat = b.dataset.pcat; [...e.currentTarget.children].forEach(x => x.classList.toggle("on", x === b)); list(); });
  document.getElementById("wplist").addEventListener("click", (e) => { const p = e.target.closest("[data-pick]"); if (!p) return; closeSheet(); onPick(exOf(p.dataset.pick)); });
}
async function createCustom(onPick) {
  sheet(`<h3>Custom exercise</h3><div class="row"><input type="text" id="wcName" placeholder="Name (e.g. Sled push)"></div>
    <div class="row"><select id="wcCat">${["strength", "calisthenics", "mobility", "fascia", "incline_walk", "run", "sprint", "plyometrics", "cardio", "other"].map(c => `<option value="${c}">${c.replace("_", " ")}</option>`).join("")}</select>
    <select id="wcMod"><option value="sets_reps">Sets × reps (+ weight)</option><option value="hold">Hold / time per set</option><option value="treadmill">Treadmill (incline · speed · minutes)</option><option value="intervals">Intervals (work / recovery)</option><option value="duration">Duration (+ distance)</option></select></div>
    <div class="row"><textarea id="wcCues" placeholder="One or two technique cues (one per line)"></textarea></div>
    <div class="row"><input type="text" id="wcSrc" placeholder="Source link (optional)"></div>
    <div class="row"><button class="wbtn pri" id="wcSave">Save exercise</button><button class="wbtn ghost" data-act="sheet-close">Cancel</button></div>`);
  document.getElementById("wcSave").onclick = async () => {
    const name = document.getElementById("wcName").value.trim(); if (!name) return;
    const { data: { user } } = await sb.auth.getUser();
    const row = { id: "custom_" + name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") + "_" + Date.now().toString(36), name, category: document.getElementById("wcCat").value, modality: document.getElementById("wcMod").value, cues: document.getElementById("wcCues").value.split("\n").map(s => s.trim()).filter(Boolean).slice(0, 2), source_url: document.getElementById("wcSrc").value.trim() || null, is_custom: true, user_id: user.id, images: [], instructions: [] };
    const { data, error } = await db().from("training_exercises").insert(row).select().single();
    if (error) { alert("Could not save: " + error.message); return; }
    W.ex.set(data.id, data); closeSheet(); onPick(data);
  };
}
function defaultRx(e) { return e.modality === "treadmill" ? { incline_pct: 12, speed_mph: 3, duration_min: 30 } : e.modality === "intervals" ? { intervals: 6, work_s: 30, recovery_s: 90 } : e.modality === "duration" ? { duration_min: 20 } : e.modality === "hold" ? { sets: 2, hold_s: 45, rest_s: 30 } : { sets: 3, reps: 10, rest_s: 90 }; }

// --- History ---
function renderHistory(body) {
  if (W.cur && W.mode === "edit") { renderSession(body, W.cur); return; }
  const logged = W.sessions.filter(s => s.status !== "discarded" && s.status !== "in_progress");
  const linked = new Set(logged.map(s => s.whoop_workout_id).filter(Boolean));
  const whoop = whoopList().filter(w => w.id && !linked.has(w.id)).slice(-60).map(w => ({ kind: "whoop", id: w.id, when: w.start_at, name: (w.sport_name || "activity").replace(/_/g, " "), strain: w.strain, mins: w.end_at ? Math.round((new Date(w.end_at) - new Date(w.start_at)) / 60000) : null }));
  const rows = logged.map(s => ({ kind: "log", id: s.id, when: s.started_at, s })).concat(whoop).sort((a, b) => b.when.localeCompare(a.when)).slice(0, 80);
  if (!rows.length) { body.innerHTML = `<div class="wempty"><b>No history yet</b>Finished workouts (and your WHOOP activities) show up here.</div>`; return; }
  const visibleRows = rows.slice(0, W.historyLimit);
  body.innerHTML = `<div class="sub" style="margin-bottom:10px"><span class="wex-badge log">Logged</span> = sets you recorded here · <span class="wex-badge whoop">WHOOP</span> = imported activity (heart-rate based, read-only). Link a logged session to its WHOOP activity so it appears once.</div><div class="whist">${visibleRows.map(r => {
    const d = new Date(r.when); const ds = d.toLocaleDateString([], { month: "short", day: "numeric" }) + "<br><span style=\"font-weight:500\">" + d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) + "</span>";
    if (r.kind === "whoop") return `<div class="whrow whoop"><div class="d">${ds}</div><div><div class="n">${esc(r.name)} <span class="wex-badge whoop">WHOOP</span></div><div class="s">${r.mins ? r.mins + " min · " : ""}strain ${r.strain != null ? (+r.strain).toFixed(1) : "–"}</div></div><div class="r"></div></div>`;
    const s = r.s, c = counts(s); const wh = s.whoop_workout_id ? whoopList().find(w => w.id === s.whoop_workout_id) : null;
    return `<div class="whrow" data-act="open-session" data-id="${s.id}"><div class="d">${ds}</div><div><div class="n">${esc(s.name)} <span class="wex-badge log">Logged</span>${wh ? '<span class="wex-badge whoop">WHOOP</span>' : ""}${s.status === "partial" ? '<span class="wex-badge">Partial</span>' : ""}</div><div class="s">${c.d}/${c.t} sets${c.k ? ` · ${c.k} skipped` : ""}${s.discomfort && s.discomfort !== "none" ? ` · ${s.discomfort} discomfort` : ""}${wh ? ` · strain ${(+wh.strain).toFixed(1)}` : ""}</div></div><div class="r">${s.finished_at ? Math.round((new Date(s.finished_at) - new Date(s.started_at)) / 60000) + " min" : ""}</div></div>`; }).join("")}</div><div class="whistory-more" style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:14px"><span class="sub" role="status">Showing ${visibleRows.length} of ${rows.length} recent activities</span>${visibleRows.length < rows.length ? `<button class="wbtn" data-act="history-more">Show 10 more</button>` : ""}</div>`;
}

// ---------- sheets / toasts ----------
function sheet(html) { closeSheet(); const bg = document.createElement("div"); bg.className = "wsheet-bg"; bg.id = "wsheet"; bg.innerHTML = `<div class="wsheet">${html}</div>`; bg.addEventListener("click", (e) => { if (e.target === bg) closeSheet(); }); document.body.appendChild(bg); }
function closeSheet() { const s = document.getElementById("wsheet"); if (s) s.remove(); }
let toastT = null;
function toast(msg, undoable) { hideToast(); const t = document.createElement("div"); t.className = "wtoast"; t.id = "wtoast"; t.innerHTML = `<span>${esc(msg)}</span>${undoable ? `<button data-act="undo">Undo</button>` : ""}`; document.body.appendChild(t); toastT = setTimeout(hideToast, 9000); }
function hideToast() { clearTimeout(toastT); const t = document.getElementById("wtoast"); if (t) t.remove(); }
function detailSheet(e) {
  const imgs = (e.images || []).map(src => src.startsWith("http") ? src : MEDIA_BASE + src);
  sheet(`<h3>${esc(e.name)}</h3><div class="src">${esc(e.category)}${e.equipment ? " · " + esc(e.equipment) : ""}${e.level ? " · " + esc(e.level) : ""}${(e.primary_muscles || []).length ? " · " + esc(e.primary_muscles.join(", ")) : ""}</div>
    ${imgs.length ? `<div class="imgs">${imgs.slice(0, 2).map((u, i) => `<div style="width:50%"><img src="${esc(u)}" alt="" style="width:100%"><div class="src" style="text-align:center">${i === 0 ? "Start" : "Finish"}</div></div>`).join("")}</div>` : `<div class="wnote" style="margin:10px 0">No photo for this movement — follow the written steps${e.source_url ? " and the source link" : ""}.</div>`}
    ${e.variation_note ? `<div class="wnote" style="margin-bottom:8px"><b>Variation:</b> ${esc(e.variation_note)}</div>` : ""}
    ${(e.cues || []).length ? `<div class="wnote"><b>Cues</b><ul style="margin:4px 0 8px;padding-left:18px">${e.cues.map(c => `<li>${esc(c)}</li>`).join("")}</ul></div>` : ""}
    ${(e.instructions || []).length ? `<ol>${e.instructions.map(s => `<li>${esc(s)}</li>`).join("")}</ol>` : ""}
    <div class="src">${e.media_source ? `Media & text: ${esc(e.media_source)}${e.media_license ? ` (${esc(e.media_license)})` : ""}. ` : ""}${e.source_url ? `<a href="${esc(e.source_url)}" target="_blank" rel="noopener">Source ↗</a>` : ""}</div>
    <div class="row" style="margin-top:14px"><button class="wbtn" data-act="sheet-close">Close</button></div>`);
}
function finishSheet() {
  const s = W.cur, c = counts(s); const pend = c.t - c.d - c.k;
  const near = whoopList().filter(w => w.id && Math.abs(new Date(w.start_at) - new Date(s.started_at)) < 36e5 * 18).slice(-6).reverse();
  sheet(`<h3>Finish workout</h3><div class="wnote">${c.d} of ${c.t} sets done${c.k ? `, ${c.k} skipped` : ""}${pend ? `, <b>${pend} not done</b>. Unchecked sets stay incomplete — the session will be saved as <b>partial</b>.` : ". Nice — full session."}</div>
    <div class="row">${["none", "mild", "notable"].map(v => `<button class="wchip ${s.discomfort === v ? "on" : ""}" data-fin-disc="${v}">${v === "none" ? "No discomfort" : v === "mild" ? "Mild discomfort" : "Notable discomfort"}</button>`).join("")}</div>
    <div class="row"><textarea id="wfNote" placeholder="Note (optional) — effort, variation, or anything to adjust next time">${esc(s.note || "")}</textarea></div>
    ${near.length ? `<div class="wnote">Link to a WHOOP activity (so it's counted once):</div><div class="row"><select id="wfLink"><option value="">Don't link</option>${near.map(w => `<option value="${w.id}" ${s.whoop_workout_id === w.id ? "selected" : ""}>${esc((w.sport_name || "activity").replace(/_/g, " "))} · ${new Date(w.start_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} · strain ${(+w.strain).toFixed(1)}</option>`).join("")}</select></div>` : `<div class="wnote">No WHOOP activity near this time yet — WHOOP usually syncs within a few hours; you can link it later from History.</div>`}
    <div class="row" style="margin-top:14px"><button class="wbtn pri" id="wfGo">${pend ? "Finish as partial" : "Finish"}</button><button class="wbtn ghost" data-act="sheet-close">Keep going</button></div>`);
  document.querySelectorAll("[data-fin-disc]").forEach(b => b.onclick = () => { s.discomfort = b.dataset.finDisc; document.querySelectorAll("[data-fin-disc]").forEach(x => x.classList.toggle("on", x === b)); });
  document.getElementById("wfGo").onclick = () => {
    s.note = document.getElementById("wfNote").value.trim() || null; const sel = document.getElementById("wfLink"); if (sel) s.whoop_workout_id = sel.value || null;
    s.finished_at = new Date().toISOString(); s.status = pend ? "partial" : "completed";
    queueSave(s, true); closeSheet(); const done = s; W.cur = null; W.undo = null; clearInterval(W.timer);
    toast(`${done.status === "partial" ? "Saved as partial" : "Workout complete"} — ${c.d}/${c.t} sets`); W.view = "history"; render();
  };
}
function linkSheet(s) {
  const near = whoopList().filter(w => w.id && Math.abs(new Date(w.start_at) - new Date(s.started_at)) < 36e5 * 36).slice(-10).reverse();
  sheet(`<h3>Link to WHOOP activity</h3><div class="wnote">Pick the WHOOP activity that was this session. Linking only affects how History counts it — WHOOP itself never changes.</div>
    <div class="row"><select id="wlSel"><option value="">Not linked</option>${near.map(w => `<option value="${w.id}" ${s.whoop_workout_id === w.id ? "selected" : ""}>${new Date(w.start_at).toLocaleDateString([], { month: "short", day: "numeric" })} · ${esc((w.sport_name || "activity").replace(/_/g, " "))} · ${new Date(w.start_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} · strain ${(+w.strain).toFixed(1)}</option>`).join("")}</select></div>
    ${!near.length ? `<div class="wnote">No WHOOP activities within 36 hours of this session.</div>` : ""}
    <div class="row" style="margin-top:14px"><button class="wbtn pri" id="wlGo">Save</button><button class="wbtn ghost" data-act="sheet-close">Cancel</button></div>`);
  document.getElementById("wlGo").onclick = () => { s.whoop_workout_id = document.getElementById("wlSel").value || null; queueSave(s, true); closeSheet(); render(); };
}

// ---------- events ----------
function onClick(e) {
  const b = e.target.closest("[data-act]"); if (!b) return; const act = b.dataset.act; const s = W.cur;
  const ei = +b.dataset.ei, si = +b.dataset.si; const ex = s && !isNaN(ei) ? s.exercises[ei] : null; const x = ex && !isNaN(si) ? ex.sets[si] : null;
  switch (act) {
    case "view": W.view = b.dataset.v; if (W.mode === "edit") { W.cur = null; W.mode = "live"; restoreOpen(); } render(); break;
    case "open-today": W.view = "today"; render(); scrollTo(); break;
    case "open-history": W.view = "history"; render(); scrollTo(); break;
    case "history-more": W.historyLimit += 10; render(); document.querySelector('[data-act="history-more"]')?.focus({ preventScroll: true }); break;
    case "unit": W.units[b.dataset.k] = b.dataset.v; if (b.dataset.k === "speed") W.units.distance = b.dataset.v === "kmh" ? "km" : "mi"; lsSet("hos.wunits", W.units); render(); document.querySelector(`[data-act="unit"][data-k="${b.dataset.k}"][data-v="${b.dataset.v}"]`)?.focus({ preventScroll: true }); break;
    case "start": { const t = W.templates.find(t => t.id === b.dataset.id); if (W.cur) { if (!confirm("A workout is already in progress. Start another one anyway?")) return; } startSession(t); break; }
    case "load-examples": loadExamples(); break;
    case "resume-deferred": if (!ex) return; ex.deferred = false; ex.note = "Deferred pull resumed with a suitable setup. Record the version and actual work."; queueSave(s); render(); break;
    case "check": if (!x || ex.deferred) return; completeSet(ex, x); queueSave(s); render(); break;
    case "skip": if (!x || ex.deferred) return; x.status = x.status === "skipped" ? "pending" : "skipped"; if (x.status === "skipped") x.done_at = null; queueSave(s); render(); break;
    case "del-set": if (!x) return; if (!confirm(`Remove set ${si + 1}?`)) return; ex.sets.splice(si, 1); ex.sets.forEach((y, i) => y.i = i); queueSave(s); render(); break;
    case "add-set": { if (!ex) return; const last = ex.sets[ex.sets.length - 1]; const prescribed = last ? { ...last.prescribed } : {}; ex.sets.push({ i: ex.sets.length, prescribed, actual: last ? { ...last.actual } : { ...prescribed }, status: "pending", done_at: null, note: null }); queueSave(s); render(); break; }
    case "complete-ex": { if (!ex) return; const n = completeExercise(ex); if (n) { queueSave(s); render(); toast(`${ex.name}: ${n} set${n > 1 ? "s" : ""} marked done`, true); } break; }
    case "complete-all": { const n = completeWorkout(); if (n) { queueSave(s); render(); toast(`${n} remaining sets marked done`, true); } break; }
    case "undo": undo(); break;
    case "ex-note": { if (!ex) return; const v = prompt(`Note for ${ex.name}`, ex.note || ""); if (v === null) return; ex.note = v.trim() || null; queueSave(s); render(); break; }
    case "discomfort": s.discomfort = s.discomfort === b.dataset.v ? null : b.dataset.v; queueSave(s); render(); break;
    case "finish": finishSheet(); break;
    case "discard": if (!confirm("Discard this workout? Nothing will be kept.")) return; s.status = "discarded"; s.finished_at = new Date().toISOString(); queueSave(s, true); W.cur = null; clearInterval(W.timer); render(); break;
    case "add-ex": openPicker((e2) => { const p = defaultRx(e2); s.exercises.push({ exercise_id: e2.id, name: e2.name, modality: e2.modality, prescription: p, note: null, sets: buildSets(e2.modality, p) }); queueSave(s); render(); }); break;
    case "custom-ex": createCustom((e2) => { if (W.pick?.onPick) W.pick.onPick(e2); }); break;
    case "detail": detailSheet(exOf(b.dataset.ex)); break;
    case "sheet-close": closeSheet(); break;
    // history
    case "open-session": { const sess = W.sessions.find(z => z.id === b.dataset.id); if (!sess) return; if (W.cur && W.cur.status === "in_progress") W.liveStash = W.cur; W.cur = deep(sess); W.cur.synced_rev = W.cur.client_rev; W.mode = "edit"; render(); scrollTo(); break; }
    case "close-edit": W.cur = null; W.mode = "live"; restoreOpen(); render(); break;
    case "reopen": if (!confirm("Reopen this session as in progress?")) return; s.status = "in_progress"; s.finished_at = null; W.mode = "live"; W.view = "today"; queueSave(s, true); render(); break;
    case "delete-session": if (!confirm("Delete this session permanently?")) return; db().from("training_sessions").delete().eq("id", s.id).then(({ error }) => { if (error) { alert(error.message); return; } W.sessions = W.sessions.filter(z => z.id !== s.id); lsDel(LS_SESSION(s.id)); W.cur = null; W.mode = "live"; restoreOpen(); render(); }); break;
    case "link-whoop": linkSheet(s); break;
    // plan editor
    case "edit-tpl": W.tpl = deep(W.templates.find(t => t.id === b.dataset.id)); render(); break;
    case "new-tpl": W.tpl = newTpl(); render(); break;
    case "tpl-day": { const d = +b.dataset.d; const i = W.tpl.weekdays.indexOf(d); if (i >= 0) W.tpl.weekdays.splice(i, 1); else W.tpl.weekdays.push(d); W.tpl.weekdays.sort(); b.classList.toggle("on"); break; }
    case "tpl-up": { const ii = +b.dataset.ii; [W.tpl.items[ii - 1], W.tpl.items[ii]] = [W.tpl.items[ii], W.tpl.items[ii - 1]]; render(); break; }
    case "tpl-down": { const ii = +b.dataset.ii; [W.tpl.items[ii + 1], W.tpl.items[ii]] = [W.tpl.items[ii], W.tpl.items[ii + 1]]; render(); break; }
    case "tpl-remove": W.tpl.items.splice(+b.dataset.ii, 1); render(); break;
    case "tpl-note": { const it = W.tpl.items[+b.dataset.ii]; const v = prompt("Note for this exercise", it.note || ""); if (v === null) return; it.note = v.trim() || null; render(); break; }
    case "tpl-add": openPicker((e2) => { W.tpl.items.push({ exercise_id: e2.id, name: e2.name, modality: e2.modality, prescription: defaultRx(e2), note: null }); render(); }); break;
    case "tpl-save": saveTpl(); break;
    case "tpl-cancel": W.tpl = null; render(); break;
    case "tpl-dup": { const t = deep(W.tpl); t.id = null; t.name += " (copy)"; t.is_example = false; t.position = W.templates.length; W.tpl = t; saveTpl(); break; }
    case "tpl-archive": if (!confirm("Archive this template? Past sessions keep their own copy.")) return; db().from("training_templates").update({ archived: true }).eq("id", W.tpl.id).then(({ error }) => { if (error) { alert(error.message); return; } W.templates = W.templates.filter(t => t.id !== W.tpl.id); W.tpl = null; render(); }); break;
  }
}
function restoreOpen() { const open = (W.liveStash && W.liveStash.status === "in_progress") ? W.liveStash : W.sessions.find(z => z.status === "in_progress"); W.liveStash = null; if (open) { W.cur = open; W.mode = "live"; } }
function onInput(e) {
  const t = e.target.closest("[data-act]"); if (!t) return; const s = W.cur;
  if (t.dataset.act === "field") { const ex = s.exercises[+t.dataset.ei], x = ex.sets[+t.dataset.si]; const f = (FIELDS[ex.modality] || []).find(f => f.k === t.dataset.k); x.actual[t.dataset.k] = fieldIn(f, t.value); queueSave(s); }
  else if (t.dataset.act === "side") { const ex = s.exercises[+t.dataset.ei], x = ex.sets[+t.dataset.si]; x.actual.side = t.value; queueSave(s); }
  else if (t.dataset.act === "session-note") { s.note = t.value.trim() || null; queueSave(s); }
  else if (t.dataset.act === "tpl-name") W.tpl.name = t.value;
  else if (t.dataset.act === "tpl-notes") W.tpl.notes = t.value;
  else if (t.dataset.act === "tpl-field") { const it = W.tpl.items[+t.dataset.ii]; const k = t.dataset.k; const f = [...(FIELDS[it.modality] || []), { k: "rest_s", kind: "secs" }, { k: "sets", kind: "int" }, { k: "intervals", kind: "int" }].find(f => f.k === k); it.prescription[k] = fieldIn(f, t.value); }
  else if (t.dataset.act === "tpl-side") { const it = W.tpl.items[+t.dataset.ii]; it.prescription.side = t.value || null; }
}

// ---------- public routine integration ----------
// Routine exercise IDs are stored inside session JSON, not as foreign keys. The
// curated catalogue is merged on every load, so saved routines retain their cues.
function registerExercises(exercises) {
  let added = false;
  exercises.forEach(e => { if (e.id && e.name && FIELDS[e.modality]) { routineCatalogue.set(e.id, deep(e)); if (!W.ex.has(e.id)) { W.ex.set(e.id, deep(e)); added = true; } } });
  // The tracker can restore a session before the Morning script arrives. Refresh
  // that existing session once its catalogue is available so cues appear at once.
  if (added && W.ready) render();
}
function activeSession() {
  return (W.cur?.status === "in_progress" ? W.cur : null) ||
    (W.liveStash?.status === "in_progress" ? W.liveStash : null) || W.sessions.find(s => s.status === "in_progress") || null;
}
function resumeActive() {
  const active = activeSession(); if (!active) return false;
  // Navigate before render() refreshes the Morning card containing the clicked
  // button. Also bring an unsaved plan editor into view without discarding it.
  if (W.tpl) { W.view = "plan"; scrollTo(); render(); return false; }
  W.cur = active; W.liveStash = null; W.mode = "live"; W.view = "today";
  scrollTo(); render(); return true;
}
async function startRoutine(routine) {
  if (!W.ready) await init();
  if (!W.ready || W.loadError) return { ok: false, reason: "unavailable" };
  if (activeSession()) return { ok: false, reason: "active", name: activeSession().name };
  if (W.mode === "edit" || W.tpl) return { ok: false, reason: "editing" };
  if (!routine || !Array.isArray(routine.items) || !routine.items.length || routine.items.some(it => !routineCatalogue.has(it.exercise_id) || !FIELDS[it.modality])) return { ok: false, reason: "invalid" };
  const session = startSession({ name: routine.name || "Morning Movement", items: routine.items }, { note: routine.note });
  return { ok: true, id: session.id };
}

// ---------- init ----------
async function init() {
  if (W.ready) { render(); return; }
  if (initPromise) return initPromise;
  const el = root(); if (!el) return;
  initPromise = (async () => {
    el.innerHTML = `<div class="head"><h2>Workout</h2><span class="sub">Loading…</span></div>`;
    await loadAll(); render();
    if (!eventsBound) {
      document.addEventListener("click", (e) => { if (e.target.closest("#workout, #wkBanner, #wtoast, #wsheet")) onClick(e); });
      document.addEventListener("input", (e) => { if (e.target.closest("#workout")) onInput(e); });
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && W.cur && W.cur.client_rev !== W.cur.synced_rev) flush(W.cur); });
      window.addEventListener("beforeunload", () => { if (W.cur) lsSet(LS_SESSION(W.cur.id), W.cur); });
      eventsBound = true;
    }
    window.dispatchEvent(new CustomEvent("healthos:workout-ready"));
  })();
  try { await initPromise; } finally { initPromise = null; }
}
window.Workout = { init, state: W, render, registerExercises, startRoutine, resumeActive, activeSession };
// If the dashboard already booted before this file loaded, start now.
if (!W.ready && ((typeof booted !== "undefined" && booted) || (typeof DAYS !== "undefined" && Array.isArray(DAYS) && DAYS.length))) init();
})();
