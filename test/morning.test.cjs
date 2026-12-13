/* Focused model regression tests; no browser, network or real health data.
   Run: node test/morning.test.cjs. Visual/interaction coverage uses the harness. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const crypto = require('node:crypto');
const base = path.join(__dirname, '..');
function environment(saved = new Map(), options = {}) {
  const nodes = new Map(), documentEvents = new Map(), windowEvents = new Map(), timers = new Map();
  let nextTimer = 0;
  const navigation = [];
  const node = id => {
    if (!nodes.has(id)) nodes.set(id, { id, innerHTML: '', value: '', dataset: {}, className: '', open: false,
      classList: { add() {}, remove() {}, toggle() {} }, addEventListener() {}, focus() {}, scrollIntoView() {},
      querySelector: selector => node(selector), querySelectorAll: () => [], contains: () => true,
      remove() { nodes.delete(this.id); } });
    return nodes.get(id);
  };
  const add = (map, name, callback) => { if (!map.has(name)) map.set(name, []); map.get(name).push(callback); };
  const storage = { get length() { return saved.size; }, key: index => [...saved.keys()][index], getItem: key => saved.get(key) ?? null,
    setItem: (key, value) => saved.set(key, String(value)), removeItem: key => saved.delete(key) };
  const context = vm.createContext({ console, Date, Math, JSON, Map, Set, Promise, crypto, localStorage: storage, navigator: { onLine: true }, booted: !!options.booted,
    setTimeout: (callback, delay) => { const id = ++nextTimer; timers.set(id, { callback, delay }); return id; }, clearTimeout: id => timers.delete(id),
    setInterval: () => ++nextTimer, clearInterval() {}, confirm: () => true, alert() {}, prompt: () => null,
    CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options?.detail; } },
    document: { visibilityState: 'visible', getElementById: node, querySelector: node, querySelectorAll: () => [],
      addEventListener: (name, callback) => add(documentEvents, name, callback), createElement: () => node(`created-${++nextTimer}`),
      body: { appendChild: element => nodes.set(element.id, element) } }
  });
  context.window = context;
  context.addEventListener = (name, callback) => add(windowEvents, name, callback);
  context.dispatchEvent = event => { if (event.type === "healthos:navigate") navigation.push(event.detail); (windowEvents.get(event.type) || []).forEach(callback => callback(event)); };
  vm.runInContext(fs.readFileSync(path.join(__dirname, 'mock_sb.js'), 'utf8'), context);
  vm.runInContext('const sb = supabase.createClient(); const WD = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"]; const $ = s => document.querySelector(s); const fmtDay = d => d; const WORKOUTS = []; const DAYS = [];', context);
  vm.runInContext(fs.readFileSync(path.join(base, 'workout.js'), 'utf8'), context);
  if (options.morning !== false) vm.runInContext(fs.readFileSync(path.join(base, 'morning.js'), 'utf8'), context);
  const click = (act, data = {}) => {
    const button = { dataset: { act, ...data }, closest(selector) { return selector === '[data-act]' ? this : node('workout'); } };
    (documentEvents.get('click') || []).forEach(callback => callback({ target: button }));
  };
  const runSave = async () => {
    const due = [...timers].filter(([, timer]) => timer.delay <= 600);
    due.forEach(([id, timer]) => { timers.delete(id); timer.callback(); });
    for (let count = 0; count < 5; count++) await Promise.resolve();
  };
  return { context, node, nodes, click, saved, runSave, documentEvents, navigation };
}
const config = mode => ({ mode, readiness: 'usual', gentle: true, sets: 1, pull: 'none', push: 'wall', legs: 'chair', core: 'heel' });
(async () => {
  const test = environment(), { context: app, click, node } = test;
  await app.Workout.init();
  await app.Workout.init();
  assert.equal(test.documentEvents.get('click').length, 1, 'init must not duplicate workout handlers');
  for (const mode of ['recovery', 'skill', 'strength']) {
    const routine = app.Morning.getRoutine(config(mode));
    assert.ok(routine.items.length >= 10);
    assert.ok(routine.items.every(item => app.Workout.state.ex.has(item.exercise_id)), 'every prescribed variation resolves');
    assert.ok(routine.items.every(item => Object.values(item.prescription).every(value => value !== undefined)));
  }
  const recovery = app.Morning.getRoutine(config('recovery'));
  assert.equal(recovery.items.reduce((minutes, item) => minutes + item.prescription.duration_min, 0), 11, 'Recovery foundation is 11 minutes plus logging');
  const routine = app.Morning.getRoutine(config('strength'));
  const started = await app.Workout.startRoutine(routine);
  assert.equal(started.ok, true);
  const current = app.Workout.state.cur;
  assert.equal(current.template_id, null, 'starter routine does not create/overwrite a user template');
  assert.ok(current.exercises.every(ex => ex.sets.every(set => set.status === 'pending')), 'starting never awards completion');
  assert.ok(current.note.includes('Morning Movement v1'));
  assert.ok(current.exercises[0].name.includes('breathing'));
  assert.ok(node('#wbody').innerHTML.includes('wex-accordion'), 'session renders collapsible exercise cards');
  const pull = current.exercises.find(ex => ex.exercise_id === 'gm_bodyweight_row');
  assert.equal(pull.deferred, true);
  const push = current.exercises.find(ex => ex.exercise_id === 'gm_wall_pushup');
  push.sets[0].actual.reps = 7;
  click('complete-all');
  assert.equal(push.sets[0].actual.reps, 7, 'bulk completion preserves an edited actual quantity');
  assert.equal(push.sets[0].status, 'done');
  assert.ok(pull.sets.every(set => set.status === 'pending'), 'deferred pull is excluded from bulk completion');
  click('undo');
  assert.ok(app.Workout.state.cur.exercises.every(ex => ex.sets.every(set => set.status === 'pending')), 'undo restores pending work');
  const countBefore = app.MOCK.tables['public.training_templates'].length;
  const duplicate = await app.Workout.startRoutine(recovery);
  assert.equal(duplicate.reason, 'active', 'an open workout blocks another routine');
  assert.equal(app.Workout.state.cur.id, current.id, 'existing workout is retained');
  const resumeNavCount = test.navigation.length;
  app.Workout.state.tpl = { name: 'Unsaved edit', weekdays: [], items: [], notes: '', position: 0 };
  assert.equal(app.Workout.resumeActive(), false, 'resume does not discard an unsaved plan editor');
  assert.equal(app.Workout.state.tpl.name, 'Unsaved edit');
  assert.equal(test.navigation.length, resumeNavCount + 1, 'blocked resume still navigates to the editor');
  assert.equal(test.navigation.at(-1).page, 'train');
  app.Workout.state.tpl = null;
  assert.equal(app.Workout.resumeActive(), true);
  assert.equal(test.navigation.length, resumeNavCount + 2, 'successful resume always emits navigation');
  assert.equal(test.navigation.at(-1).target, 'workout');
  click('complete-all');
  click('finish');
  node('wfNote').value = current.note;
  node('wfGo').onclick();
  await test.runSave();
  const stored = app.MOCK.tables['public.training_sessions'].find(session => session.id === current.id);
  assert.ok(stored);
  assert.equal(stored.status, 'partial', 'a deferred pull keeps the session partial');
  assert.ok(stored.exercises.find(ex => ex.deferred).sets.every(set => set.status === 'pending'));
  assert.equal(app.MOCK.tables['public.training_templates'].length, countBefore, 'existing plan is not changed');
  const reloaded = environment(test.saved);
  await reloaded.context.Workout.init();
  assert.ok(reloaded.context.Workout.state.ex.get('gm_bodyweight_row').cues.length, 'curated technique survives reload without catalogue DB writes');
  // A second start has its own snapshot, independent of the original config object.
  app.Workout.state.mode = 'live';
  app.Workout.state.cur = null;
  const second = await app.Workout.startRoutine(recovery);
  assert.equal(second.ok, true);
  recovery.items[0].prescription.duration_min = 99;
  assert.equal(app.Workout.state.cur.plan[0].prescription.duration_min, 1);
  // Failed saves remain local and can be retried with the same session ID.
  app.MOCK.fail = true;
  await test.runSave();
  assert.ok(test.saved.has(`hos.ws.${second.id}`));
  app.MOCK.fail = false;
  app.dispatchEvent(new app.CustomEvent('online'));
  await test.runSave();
  assert.equal(app.MOCK.tables['public.training_sessions'].filter(session => session.id === second.id).length, 1);
  // A script arriving after authenticated boot must initialize even with no WHOOP rows.
  const emptyWhoop = environment(new Map(), { booted: true });
  for (let count = 0; count < 20; count++) await Promise.resolve();
  assert.equal(emptyWhoop.context.Workout.state.ready, true, 'late script boot initializes without WHOOP data');
  // A restored session must gain its technique immediately if the catalogue
  // script loads after the tracker has already rendered it.
  const lateCatalogue = environment(new Map(), { morning: false });
  const restored = JSON.parse(JSON.stringify(app.Workout.state.cur));
  lateCatalogue.context.MOCK.tables['public.training_sessions'] = [restored];
  await lateCatalogue.context.Workout.init();
  const expectedCue = app.Morning.catalogue.find(ex => ex.id === 'gm_breathing').cues[0];
  assert.ok(!lateCatalogue.node('#wbody').innerHTML.includes(expectedCue));
  vm.runInContext(fs.readFileSync(path.join(base, 'morning.js'), 'utf8'), lateCatalogue.context);
  assert.ok(lateCatalogue.node('#wbody').innerHTML.includes(expectedCue), 'late catalogue refreshes restored session cues immediately');
  assert.equal(lateCatalogue.context.Workout.state.cur.id, restored.id, 'catalogue registration preserves the active session');
  // History starts compact and retains the expanded amount when switching tabs.
  app.Workout.state.cur = null; app.Workout.state.view = 'history';
  app.Workout.state.sessions = Array.from({ length: 25 }, (_, index) => ({
    id: `fixture-${index}`, name: `Sample activity ${index}`, status: 'completed', exercises: [],
    started_at: new Date(Date.UTC(2026, 0, index + 1)).toISOString(), finished_at: new Date(Date.UTC(2026, 0, index + 1, 1)).toISOString()
  }));
  app.Workout.render();
  const shown = () => (node('#wbody').innerHTML.match(/class="whrow"/g) || []).length;
  assert.equal(shown(), 10, 'initial history is limited to ten');
  click('history-more'); assert.equal(shown(), 20, 'show more adds ten');
  click('view', { v: 'today' }); click('view', { v: 'history' });
  assert.equal(shown(), 20, 'expanded history is preserved across tab changes');
  click('history-more'); assert.equal(shown(), 25);
  assert.ok(!node('#wbody').innerHTML.includes('data-act="history-more"'), 'show more disappears at the end');
  console.log('PASS: morning modes, snapshots, no plan mutations, navigation/resume, deferred/partial work, bulk/undo, reload/offline retry, empty-WHOOP late boot, late catalogue cues, and history pagination');
})().catch(error => { console.error(error); process.exitCode = 1; });
