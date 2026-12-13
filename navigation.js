/* Screen navigation stays separate from dashboard data and workout state. */
(() => {
  "use strict";
  const pages = {
    today: { title: "Today", lead: "Your recovery, routine, and next step." },
    train: { title: "Train", lead: "Make a plan. Move well. Keep your progress." },
    health: { title: "Health", lead: "Understand your body, one signal at a time." },
    trends: { title: "Trends", lead: "The patterns behind your daily numbers." }
  };
  const routes = {
    today: { page: "today" }, morning: { page: "today", target: "morning" },
    train: { page: "train" }, workout: { page: "train", target: "workout" },
    health: { page: "health", panel: "vitals" }, vitals: { page: "health", panel: "vitals" },
    report: { page: "health", panel: "report" }, healthspan: { page: "health", panel: "healthspan" },
    trends: { page: "trends", panel: "charts" }, charts: { page: "trends", panel: "charts" },
    training: { page: "trends", panel: "training" }
  };
  const positions = new Map();
  let current = null, currentName = "today", lastLocation = "", pendingTarget = null;
  const app = document.getElementById("app");
  if (!app) return;
  const ready = () => !app.classList.contains("hidden");
  const keyOf = route => route.page + ":" + (route.panel || "");
  const routeFromHash = () => routes[location.hash.slice(1)] ? location.hash.slice(1) : "today";
  function resizeVisibleCharts() {
    requestAnimationFrame(() => {
      if (!window.Chart) return;
      document.querySelectorAll("#app canvas").forEach(canvas => {
        if (canvas.getClientRects().length) window.Chart.getChart(canvas)?.resize();
      });
    });
  }
  function activate(name, options = {}) {
    const route = routes[name] || routes.today;
    if (current && !options.refresh) positions.set(keyOf(current), window.scrollY);
    current = route; currentName = routes[name] ? name : "today";
    document.body.dataset.page = route.page;
    document.body.classList.toggle("app-ready", ready());
    app.querySelectorAll("[data-page]").forEach(element => {
      const belongs = element.dataset.page.split(" ").includes(route.page);
      element.hidden = !belongs || (!!element.dataset.panel && element.dataset.panel !== route.panel);
    });
    const toolbar = document.querySelector(".data-toolbar");
    if (toolbar && route.panel === "healthspan") toolbar.hidden = true;
    const title = document.getElementById("screenTitle");
    title.textContent = pages[route.page].title;
    document.getElementById("screenLead").textContent = pages[route.page].lead;
    document.getElementById("screenKicker").textContent = new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric" }).format(new Date());
    document.querySelectorAll("[data-page-link]").forEach(link => {
      if (link.dataset.pageLink === route.page) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
    document.querySelectorAll(".section-nav [data-route]").forEach(link => {
      if (link.dataset.route === route.panel) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
    if (options.details) {
      const detail = document.getElementById(options.details);
      if (detail?.tagName === "DETAILS") detail.open = true;
    }
    resizeVisibleCharts();
    if (options.refresh && !pendingTarget) return;
    const target = options.details || options.target || route.target || pendingTarget;
    if (!ready()) { pendingTarget = target; return; }
    pendingTarget = null;
    if (options.focus) title.focus({ preventScroll: true });
    requestAnimationFrame(() => {
      if (target) document.getElementById(target)?.scrollIntoView({ block: "start", behavior: "auto" });
      else if (!options.refresh) window.scrollTo({ top: options.restore ? positions.get(keyOf(route)) || 0 : 0, behavior: "auto" });
    });
  }
  function go(name, target, details) {
    const routeName = routes[name] ? name : "today";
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
  function fromLocation() {
    if (lastLocation === location.href) return;
    lastLocation = location.href;
    activate(routeFromHash(), { restore: true, focus: true });
  }
  window.addEventListener("popstate", fromLocation);
  window.addEventListener("hashchange", fromLocation);
  window.addEventListener("healthos:navigate", event => {
    const detail = event.detail || {};
    go(detail.page || "train", detail.target);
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
