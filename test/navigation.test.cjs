/* Navigation behavior tests, without a browser or third-party dependencies.
   Run: node --test test/navigation.test.cjs
   This models DOM routing and events; viewport/print rendering still needs a browser. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "..");
const markup = fs.readFileSync(path.join(root, "index.html"), "utf8");
const source = fs.readFileSync(path.join(root, "navigation.js"), "utf8");

function attributes(raw) {
  const result = {};
  for (const match of raw.matchAll(/([\w:-]+)(?:="([^"]*)"|='([^']*)')?/g)) result[match[1]] = match[2] ?? match[3] ?? "";
  return result;
}

function environment(fragment = "", signedIn = true) {
  const events = { document: new Map(), window: new Map() }, frames = [], scrolls = [];
  const elements = [], ids = new Map();
  let focused = null, observer = null;
  function element(tag, attrs = {}) {
    const classes = new Set((attrs.class || "").split(/\s+/).filter(Boolean));
    const node = {
      tagName: tag.toUpperCase(), id: attrs.id, dataset: {}, hidden: Object.hasOwn(attrs, "hidden"), open: Object.hasOwn(attrs, "open"),
      attributes: { ...attrs }, textContent: "", value: attrs.value || "", scrolled: 0,
      classList: {
        contains: value => classes.has(value),
        add: value => classes.add(value),
        remove: value => classes.delete(value),
        toggle(value, force) { const add = force ?? !classes.has(value); if (add) classes.add(value); else classes.delete(value); return add; },
      },
      setAttribute(name, value) { this.attributes[name] = value; },
      removeAttribute(name) { delete this.attributes[name]; },
      focus() { focused = this; },
      scrollIntoView(options) { this.scrolled++; scrolls.push({ id: this.id, options }); },
      closest(selector) { return (selector === "[data-route]" && this.dataset.route) || (selector === ".skip-link" && this.classList.contains("skip-link")) ? this : null; },
    };
    for (const [name, value] of Object.entries(attrs)) {
      if (name.startsWith("data-")) node.dataset[name.slice(5).replace(/-([a-z])/g, (_, char) => char.toUpperCase())] = value;
    }
    elements.push(node); if (node.id) ids.set(node.id, node); return node;
  }
  for (const match of markup.matchAll(/<(body|section|div|nav|a|button|h1|h2|p|span|details|select|input)\b([^>]*)>/g)) element(match[1], attributes(match[2]));
  const body = elements.find(node => node.tagName === "BODY");
  const app = ids.get("app");
  if (signedIn) app.classList.remove("hidden");
  const location = { href: "http://localhost/test/dashboard.html" + fragment };
  for (const property of ["hash", "pathname", "search"]) Object.defineProperty(location, property, {
    get() { return new URL(this.href)[property]; },
    set(value) { const url = new URL(this.href); url[property] = value; this.href = url.href; },
  });
  const stack = [location.href]; let stackIndex = 0;
  const history = {
    pushState(_state, _title, url) { location.href = new URL(url, location.href).href; stack.splice(++stackIndex); stack.push(location.href); },
    back() { if (stackIndex > 0) { location.href = stack[--stackIndex]; emit("window", "popstate"); emit("window", "hashchange"); } },
    forward() { if (stackIndex < stack.length - 1) { location.href = stack[++stackIndex]; emit("window", "popstate"); emit("window", "hashchange"); } },
  };
  function listen(scope, name, fn) { if (!events[scope].has(name)) events[scope].set(name, []); events[scope].get(name).push(fn); }
  function emit(scope, name, data = {}) { for (const listener of events[scope].get(name) || []) listener(data); }
  const canvasCounters = { recovery: 0, sleep: 0, training: 0 };
  const sleep = element("details", { id: "testSleepDetails" });
  const canvases = Object.entries({ recovery: "charts", sleep: "charts", training: "training" }).map(([key, owner]) => ({
    key,
    getClientRects: () => !ids.get(owner).hidden && (key !== "sleep" || sleep.open) ? [{}] : [],
  }));
  const document = {
    body,
    getElementById: id => ids.get(id),
    querySelector(selector) { if (selector === ".data-toolbar") return elements.find(node => node.classList.contains("data-toolbar")); throw new Error("Unmodeled selector " + selector); },
    querySelectorAll(selector) {
      if (selector === "[data-page]") return elements.filter(node => node.dataset.page);
      if (selector === "[data-page-link]") return elements.filter(node => node.dataset.pageLink);
      if (selector === ".section-nav [data-section-link]") return elements.filter(node => node.dataset.sectionLink);
      if (selector === "#app canvas") return canvases;
      throw new Error("Unmodeled selector " + selector);
    },
    addEventListener(name, fn) { listen("document", name, fn); },
  };
  app.querySelectorAll = selector => document.querySelectorAll(selector).filter(node => node !== body);
  const context = {
    document, location, history, Intl, Date, Map, console,
    MutationObserver: class { constructor(fn) { observer = fn; } observe() {} },
    requestAnimationFrame: fn => frames.push(fn),
    Chart: { getChart: canvas => ({ resize() { canvasCounters[canvas.key]++; } }) },
    scrollY: 0, scrollTo(options) { this.scrollY = options.top; scrolls.push({ top: options.top }); },
    addEventListener(name, fn) { listen("window", name, fn); },
    Workout: { state: { currentSession: "unchanged-session" } },
  };
  context.window = context;
  vm.createContext(context); vm.runInContext(source, context, { filename: "navigation.js" });
  function flush() { while (frames.length) frames.shift()(); }
  flush();
  return {
    context, ids, elements, location, history, document, canvasCounters, sleep, scrolls, flush,
    go: (...args) => { context.HealthNav.go(...args); flush(); },
    emit: (scope, name, data) => { emit(scope, name, data); flush(); },
    signIn: () => { app.classList.remove("hidden"); observer(); flush(); },
    focused: () => focused,
  };
}

test("exactly three main areas expose only their chosen panel", () => {
  const env = environment();
  const links = env.elements.filter(node => node.dataset.pageLink);
  assert.deepEqual(links.map(node => node.dataset.pageLink), ["overview", "nutrition", "fitness"]);
  const panels = ["dailySummary", "nutrition", "workout", "morning", "charts", "vitals", "healthspan", "training", "report"];
  const cases = [
    ["overview", "overview", "dailySummary"], ["nutrition", "nutrition", "nutrition"],
    ["fitness", "fitness", "workout"], ["morning", "fitness", "morning"],
    ["analytics", "overview", "charts"], ["vitals", "overview", "vitals"],
    ["healthspan", "overview", "healthspan"], ["training", "overview", "training"],
    ["planning", "overview", "report"],
  ];
  for (const [route, page, panel] of cases) {
    env.go(route);
    assert.deepEqual(panels.filter(id => !env.ids.get(id).hidden), [panel], route);
    const current = links.filter(node => node.attributes["aria-current"] === "page");
    assert.equal(current.length, 1); assert.equal(current[0].dataset.pageLink, page);
  }
  assert.equal(env.context.Workout.state.currentSession, "unchanged-session");
  assert.equal(env.ids.get("reportPrint").hidden, false);
});

test("legacy section links land in the matching area and subnavigation", () => {
  const cases = [
    ["today", "overview", "dailySummary", "today"], ["train", "fitness", "workout", "workouts"],
    ["workout", "fitness", "workout", "workouts"], ["health", "overview", "vitals", "analytics"],
    ["report", "overview", "report", "planning"], ["trends", "overview", "charts", "analytics"],
    ["charts", "overview", "charts", "analytics"], ["morning", "fitness", "morning", "morning"],
  ];
  for (const [route, page, panel, section] of cases) {
    const env = environment("#" + route);
    assert.equal(env.document.body.dataset.page, page, route);
    assert.equal(env.ids.get(panel).hidden, false, route);
    const current = env.elements.filter(node => node.dataset.sectionLink && node.attributes["aria-current"] === "page");
    assert.deepEqual(current.map(node => node.dataset.sectionLink), [section], route);
  }
});

test("analysis selector switches panels and shared range controls only appear where useful", () => {
  const env = environment();
  const picker = env.ids.get("analysisView");
  const toolbar = env.document.querySelector(".data-toolbar");
  for (const route of ["overview", "nutrition", "fitness", "morning"]) {
    env.go(route); assert.equal(toolbar.hidden, true, route);
  }
  for (const panel of ["charts", "vitals", "training", "healthspan"]) {
    env.go(panel);
    assert.equal(picker.value, panel);
    assert.equal(toolbar.hidden, panel === "healthspan");
    const current = env.elements.filter(node => node.dataset.sectionLink && node.attributes["aria-current"] === "page");
    assert.deepEqual(current.map(node => node.dataset.sectionLink), ["analytics"]);
  }
  picker.value = "training"; env.emit("document", "change", { target: picker });
  assert.equal(env.location.hash, "#training"); assert.equal(env.ids.get("training").hidden, false);
  assert.equal(env.ids.get("healthspan").hidden, true);
  env.go("planning"); assert.equal(toolbar.hidden, true);
});

test("delayed sign-in preserves destinations and unknown auth fragments stay intact", () => {
  const env = environment("#morning", false);
  assert.equal(env.ids.get("morning").scrolled, 0);
  env.signIn(); assert.equal(env.ids.get("morning").scrolled, 1);
  const workout = environment("#workout");
  assert.equal(workout.document.body.dataset.page, "fitness"); assert.equal(workout.ids.get("workout").scrolled, 1);
  const auth = environment("#access_token=opaque&type=magiclink", false);
  assert.equal(auth.location.hash, "#access_token=opaque&type=magiclink");
  assert.equal(auth.document.body.dataset.page, "overview");
});

test("back and forward restore page scroll without handling both events twice", () => {
  const env = environment("#today");
  env.context.scrollY = 480; env.go("train");
  env.context.scrollY = 230; env.go("health");
  const before = env.scrolls.length;
  env.history.back(); env.flush(); assert.equal(env.document.body.dataset.page, "fitness"); assert.equal(env.context.scrollY, 230);
  assert.equal(env.scrolls.length, before + 1);
  env.history.back(); env.flush(); assert.equal(env.context.scrollY, 480); assert.equal(env.document.body.dataset.page, "overview");
  env.history.forward(); env.flush(); assert.equal(env.document.body.dataset.page, "fitness");
  env.go("morning"); env.context.scrollY = 360; env.go("nutrition");
  const morningScrolls = env.ids.get("morning").scrolled;
  env.history.back(); env.flush(); assert.equal(env.context.scrollY, 360);
  assert.equal(env.ids.get("morning").scrolled, morningScrolls);
});

test("workout navigation and profile shortcut reveal and focus their destinations", () => {
  const env = environment();
  env.emit("window", "healthos:navigate", { detail: { page: "train", target: "workout" } });
  assert.equal(env.ids.get("workout").hidden, false); assert.equal(env.ids.get("workout").scrolled, 1);
  const profile = env.elements.find(node => node.dataset.openDetails === "profileSettings");
  let prevented = false;
  env.emit("document", "click", { target: profile, preventDefault() { prevented = true; } });
  assert(prevented); assert.equal(env.ids.get("healthspan").hidden, false); assert.equal(env.ids.get("profileSettings").open, true);
  assert.equal(env.ids.get("profileSettings").scrolled, 1); assert.equal(env.focused().id, "screenTitle");
});

test("modified links retain ordinary browser behavior", () => {
  const env = environment("#today");
  const fitness = env.elements.find(node => node.dataset.pageLink === "fitness");
  env.emit("document", "click", { target: fitness, ctrlKey: true, preventDefault() { assert.fail("Modified click intercepted"); } });
  assert.equal(env.location.hash, "#today");
});

test("skip link focuses the current screen without changing the route", () => {
  const env = environment("#train");
  const link = env.elements.find(node => node.classList.contains("skip-link"));
  let prevented = false;
  env.emit("document", "click", { target: link, preventDefault() { prevented = true; } });
  assert(prevented);
  assert.equal(env.location.hash, "#train");
  assert.equal(env.focused().id, "screenTitle");
  assert.equal(env.ids.get("screenTitle").scrolled, 1);
  assert(!env.ids.get("workout").hidden);
});

test("charts resize on visible panels and expanded disclosures", () => {
  const env = environment();
  assert.deepEqual(env.canvasCounters, { recovery: 0, sleep: 0, training: 0 });
  env.go("charts"); assert.equal(env.canvasCounters.recovery, 1); assert.equal(env.canvasCounters.sleep, 0);
  env.sleep.open = true; env.emit("document", "toggle", { target: env.sleep });
  assert.equal(env.canvasCounters.recovery, 2); assert.equal(env.canvasCounters.sleep, 1);
  env.go("training"); assert.equal(env.canvasCounters.training, 1); assert.equal(env.canvasCounters.sleep, 1);
});
