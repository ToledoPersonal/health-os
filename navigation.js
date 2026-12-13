/* Screen navigation stays separate from dashboard data and workout state. */
(() => {
  "use strict";
  const pages = {
    overview: { title: "Overview", lead: "Your health at a glance, with a plan for what comes next." },
    nutrition: { title: "Nutrition", lead: "Food, fuel, and everyday habits." },
    fitness: { title: "Fitness", lead: "Your workouts and morning movement, in one place." }
  };
  const routes = {
    overview: { page: "overview", panel: "today", section: "today" },
    today: { page: "overview", panel: "today", section: "today" },
    analytics: { page: "overview", panel: "charts", section: "analytics" },
    charts: { page: "overview", panel: "charts", section: "analytics" },
    trends: { page: "overview", panel: "charts", section: "analytics" },
    health: { page: "overview", panel: "vitals", section: "analytics" },
    vitals: { page: "overview", panel: "vitals", section: "analytics" },
    healthspan: { page: "overview", panel: "healthspan", section: "analytics" },
    training: { page: "overview", panel: "training", section: "analytics" },
    planning: { page: "overview", panel: "report", section: "planning" },
    report: { page: "overview", panel: "report", section: "planning" },
    fitness: { page: "fitness", panel: "workout", section: "workouts" },
    train: { page: "fitness", panel: "workout", section: "workouts" },
    workout: { page: "fitness", panel: "workout", section: "workouts", target: "workout" },
    morning: { page: "fitness", panel: "morning", section: "morning", target: "morning" },
    nutrition: { page: "nutrition", panel: "nutrition", section: "nutrition" }
  };
  const positions = new Map();
  let current = null, currentName = "overview", lastLocation = "", pendingTarget = null;
  const app = document.getElementById("app");
  if (!app) return;
  const ready = () => !app.classList.contains("hidden");
  const keyOf = route => route.page + ":" + (route.panel || "");
  const routeFromHash = () => routes[location.hash.slice(1)] ? location.hash.slice(1) : "overview";
  function resizeVisibleCharts() {
    requestAnimationFrame(() => {
      if (!window.Chart) return;
      document.querySelectorAll("#app canvas").forEach(canvas => {
        if (canvas.getClientRects().length) window.Chart.getChart(canvas)?.resize();
      });
    });
  }
  function activate(name, options = {}) {
    const route = routes[name] || routes.overview;
    if (current && !options.refresh) positions.set(keyOf(current), window.scrollY);
    current = route; currentName = routes[name] ? name : "overview";
    document.body.dataset.page = route.page;
    document.body.classList.toggle("app-ready", ready());
    app.querySelectorAll("[data-page]").forEach(element => {
      const belongs = element.dataset.page.split(/\s+/).includes(route.page);
      const panelMatches = !element.dataset.panel || element.dataset.panel.split(/\s+/).includes(route.panel);
      element.hidden = !belongs || !panelMatches;
    });
    const title = document.getElementById("screenTitle");
    title.textContent = pages[route.page].title;
    document.getElementById("screenLead").textContent = pages[route.page].lead;
    document.getElementById("screenKicker").textContent = new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric" }).format(new Date());
    document.querySelectorAll("[data-page-link]").forEach(link => {
      if (link.dataset.pageLink === route.page) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
    document.querySelectorAll(".section-nav [data-section-link]").forEach(link => {
      if (link.dataset.sectionLink === route.section) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
    const analysisView = document.getElementById("analysisView");
    if (analysisView && route.section === "analytics") analysisView.value = route.panel;
    if (options.details) {
      const detail = document.getElementById(options.details);
      if (detail?.tagName === "DETAILS") detail.open = true;
    }
    resizeVisibleCharts();
    if (options.refresh && !pendingTarget) return;
    const target = options.details || options.target || pendingTarget || (!options.restore && route.target);
    if (!ready()) { pendingTarget = target; return; }
    pendingTarget = null;
    if (options.focus) title.focus({ preventScroll: true });
    requestAnimationFrame(() => {
      if (target) document.getElementById(target)?.scrollIntoView({ block: "start", behavior: "auto" });
      else if (!options.refresh) window.scrollTo({ top: options.restore ? positions.get(keyOf(route)) || 0 : 0, behavior: "auto" });
    });
  }
  function go(name, target, details) {
    const routeName = routes[name] ? name : "overview";
    const url = location.pathname + location.search + "#" + routeName;
    if (location.hash !== "#" + routeName) history.pushState(null, "", url);
    lastLocation = location.href;
    activate(routeName, { target, details, focus: true });
  }
  document.addEventListener("click", event => {
    if (event.defaultPrevented || event.button > 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (event.target.closest(".skip-link")) {
      event.preventDefault();
      const heading = document.getElementById(ready() ? "screenTitle" : "email");
      heading.focus({ preventScroll: true });
      heading.scrollIntoView({ block: "start", behavior: "auto" });
      return;
    }
    const link = event.target.closest("[data-route]");
    if (!link) return;
    event.preventDefault();
    go(link.dataset.route, null, link.dataset.openDetails);
  });
  document.addEventListener("change", event => {
    if (event.target.id === "analysisView" && routes[event.target.value]?.section === "analytics") go(event.target.value);
  });
  function fromLocation() {
    if (lastLocation === location.href) return;
    lastLocation = location.href;
    activate(routeFromHash(), { restore: true, focus: true });
  }
  window.addEventListener("popstate", fromLocation);
  window.addEventListener("hashchange", fromLocation);
  window.addEventListener("healthos:navigate", event => {
    const detail = event.detail || {};
    go(detail.page || "fitness", detail.target);
  });
  document.addEventListener("toggle", event => {
    if (event.target.tagName === "DETAILS" && event.target.open) resizeVisibleCharts();
  }, true);
  new MutationObserver(() => {
    document.body.classList.toggle("app-ready", ready());
    if (ready()) activate(currentName, { refresh: true });
  }).observe(app, { attributes: true, attributeFilter: ["class"] });
  window.HealthNav = { go, refresh: () => activate(currentName, { refresh: true }), resizeCharts: resizeVisibleCharts };
  lastLocation = location.href;
  // Unknown fragments may be Supabase sign-in tokens. Never rewrite them here.
  activate(routeFromHash());
})();
