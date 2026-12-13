/* Nutrition: focused daily logging, reusable meals, and recorded-data trends. */
(() => {
  "use strict";
  const Data = window.NutritionData;
  if (!Data) return;
  const MEALS = [ ["breakfast", "Breakfast"], ["lunch", "Lunch"], ["dinner", "Dinner"], ["snacks", "Snacks"] ];
  const METRICS = {
    calories: { label: "Calories", unit: "cal", tone: "energy" },
    protein_g: { label: "Protein", unit: "g", tone: "protein" },
    carbs_g: { label: "Carbs", unit: "g", tone: "carbs" },
    fat_g: { label: "Fat", unit: "g", tone: "fat" },
    water_oz: { label: "Water", unit: "fl oz", tone: "water" }
  };
  const nutritionState = { view: "today", day: Data.dayKey(), days: 7, metric: "calories", loading: false, error: null, notice: "", allMeals: false };
  let store, dialog, dialogContext = null, lastFocus = null, bound = false, initPromise = null, loadVersion = 0, loadChain = Promise.resolve();
  const root = () => document.getElementById("nutrition");
  const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
  const number = value => value == null ? "—" : new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(value);
  const dateLabel = (day, options = { month: "short", day: "numeric" }) => new Intl.DateTimeFormat(undefined, options).format(new Date(day + "T12:00:00"));
  const icon = (name, extra = "") => `<svg viewBox="0 0 24 24" aria-hidden="true" class="nt-icon ${extra}">${{
    plus: '<path d="M12 5v14M5 12h14"/>',
    left: '<path d="m14 5-7 7 7 7"/>',
    right: '<path d="m10 5 7 7-7 7"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    water: '<path d="M12 3C9 8 5 11 5 15a7 7 0 0 0 14 0c0-4-4-7-7-12Z"/>',
    meal: '<path d="M4 4v6c0 3 4 3 4 0V4M6 4v17M18 4c-3 3-4 8-1 9h2M19 4v17"/>',
    bookmark: '<path d="M6 4h12v17l-6-4-6 4Z"/>',
    check: '<path d="m5 12 4 4 10-10"/>',
    trend: '<path d="M4 19V5M4 19h16M7 14l4-4 4 2 5-7"/>'
  }[name] || ""}</svg>`;
  const action = (label, act, extra = "", className = "nt-button") => `<button type="button" class="${className}" data-nt-action="${act}" ${extra}>${label}</button>`;
  const nutritionRows = () => store?.state.entries || [];
  const targets = () => store?.state.targets || {};
  const blankFood = () => ({ id: crypto.randomUUID(), day: nutritionState.day, kind: "food", status: "logged", meal: "breakfast", name: "", portion: "", calories: null, protein_g: null, carbs_g: null, fat_g: null, water_oz: null });
  const selectedRows = status => nutritionRows().filter(row => row.day === nutritionState.day && row.kind === "food" && row.status === status);
  const nutrientText = row => row.calories == null ? "Calories not entered" : `${number(row.calories)} cal`;
  const setupError = error => error?.code === "NOT_CONFIGURED";
  const accountError = error => ["AUTH_REQUIRED", "ACCOUNT_MISMATCH"].includes(error?.code);
  function errorText(error, task) {
    if (setupError(error)) return "Nutrition setup is pending. Your information has not been saved yet.";
    if (accountError(error)) return "Your session changed. Reload the app and sign in again before entering nutrition.";
    if (error?.code && /VALID/i.test(error.code)) return error.message;
    return `Couldn't ${task}. Check your connection and try again.`;
  }
  function dateControls() {
    const today = Data.dayKey(), future = nutritionState.view === "plan";
    return `<div class="nt-date"><button class="nt-icon-button" type="button" data-nt-action="prev-day" aria-label="Previous day" ${nutritionState.day <= "1900-01-01" ? "disabled" : ""}>${icon("left")}</button><label class="nt-date-field"><span>${nutritionState.day === today ? "Today" : dateLabel(nutritionState.day, { weekday: "short", month: "short", day: "numeric" })}</span><input type="date" id="nt-date" aria-label="Nutrition date" value="${nutritionState.day}" min="1900-01-01" ${future ? 'max="2200-12-31"' : `max="${today}"`}></label><button class="nt-icon-button" type="button" data-nt-action="next-day" aria-label="Next day" ${nutritionState.day >= (future ? "2200-12-31" : today) ? "disabled" : ""}>${icon("right")}</button>${nutritionState.day !== today ? action("Today", "today-date", "", "nt-text-button") : ""}</div>`;
  }
  function meter(value, target, label, tone) {
    if (!(target > 0)) return "";
    const percent = value == null ? 0 : Math.max(0, Math.min(100, value / target * 100));
    return `<div class="nt-meter nt-tone-${tone}" role="meter" aria-label="${esc(label)} compared with your target" aria-valuemin="0" aria-valuemax="${target}" aria-valuenow="${value == null ? 0 : Math.min(target, value)}" aria-valuetext="${value == null ? "Nothing recorded" : `${number(value)} of ${number(target)}`}"><span style="width:${percent}%"></span></div>`;
  }
  function summary() {
    const sum = Data.totals(nutritionRows(), nutritionState.day), goal = targets(), partial = ["calories", "protein_g", "carbs_g", "fat_g"].some(key => sum.foodCount && sum.missing[key] > 0);
    return `<section class="nt-card nt-summary" aria-label="Daily nutrition summary"><div class="nt-card-top"><span class="nt-eyebrow">${sum.foodCount ? "Logged so far" : "Your daily nutrition"}</span>${action(Object.values(goal).some(v => typeof v === "number" && v > 0) ? "Targets" : "Set targets", "targets", "", "nt-text-button")}</div><div class="nt-energy"><div><strong>${number(sum.calories)}</strong><span>cal logged${sum.missing.calories && sum.foodCount ? " · partial" : ""}</span></div>${goal.calories ? `<span class="nt-goal">of ${number(goal.calories)} cal</span>` : ""}</div>${meter(sum.calories, goal.calories, "Calories", "energy")}${!sum.foodCount ? '<p class="nt-empty-hint">Nothing logged yet.</p>' : ""}<div class="nt-macros">${["protein_g", "carbs_g", "fat_g"].map(key => `<div class="nt-macro nt-tone-${METRICS[key].tone}"><span class="nt-macro-label"><i></i>${METRICS[key].label}</span><div><strong>${number(sum[key])}</strong><span> g${sum.missing[key] && sum[key] != null ? "*" : ""}</span></div>${goal[key] ? `<small>of ${number(goal[key])} g</small>` : ""}${meter(sum[key], goal[key], METRICS[key].label, METRICS[key].tone)}</div>`).join("")}</div>${partial ? '<p class="nt-footnote">Some nutrient amounts are missing. Totals include known amounts only.</p>' : ""}</section>`;
  }
  function entryRow(row, planned = false) {
    return `<div class="nt-food-row"><button type="button" class="nt-food-main" data-nt-action="edit-entry" data-id="${row.id}"><strong>${esc(row.name)}</strong><span>${esc(row.portion) ? `${esc(row.portion)} · ` : ""}${nutrientText(row)}</span></button>${planned ? action("Log meal", "log-plan", `data-id="${row.id}" ${row.day > Data.dayKey() ? 'disabled title="Log this meal on its planned day or edit the date."' : ""}`, "nt-small-button") : action(icon("bookmark"), "save-reusable", `data-id="${row.id}" aria-label="Save ${esc(row.name)} as a reusable meal"`, "nt-icon-button")}</div>`;
  }
  function mealGroups(status) {
    const rows = selectedRows(status), planned = status === "planned";
    return `<div class="nt-meal-list">${MEALS.map(([key, label]) => {
      const meals = rows.filter(row => row.meal === key), cal = meals.filter(row => row.calories != null).reduce((total, row) => total + row.calories, 0), known = meals.some(row => row.calories != null), partial = meals.some(row => row.calories == null);
      return `<div class="nt-meal-group"><details id="nt-${status}-${key}" class="nt-meal-detail"><summary><span class="nt-meal-name">${label}<small>${meals.length ? `${meals.length} ${meals.length === 1 ? "item" : "items"}${known ? ` · ${number(cal)} cal${partial ? "*" : ""}` : " · amounts not entered"}` : planned ? "No meal planned" : "Nothing logged"}</small></span><span class="nt-chevron" aria-hidden="true"></span></summary><div class="nt-meal-body">${meals.length ? meals.map(row => entryRow(row, planned)).join("") : `<p class="nt-empty-hint">${planned ? "Plan a meal for this part of your day." : "Add a food or meal when you're ready."}</p>`}</div></details>${action(icon("plus"), planned ? "add-plan" : "add-food", `data-meal="${key}" aria-label="${planned ? "Plan" : "Log"} ${label.toLowerCase()}"`, "nt-meal-add")}</div>`;
    }).join("")}</div>`;
  }
  function waterCard() {
    const rows = nutritionRows().filter(row => row.day === nutritionState.day && row.kind === "water" && row.status === "logged"), sum = Data.totals(rows, nutritionState.day), goal = targets().water_oz;
    return `<section class="nt-card nt-water"><div class="nt-water-line"><span class="nt-water-mark">${icon("water")}</span><div><h3>Water</h3><span>${sum.waterCount ? `${number(sum.water_oz)} fl oz${goal ? ` of ${number(goal)}` : ""}` : "Nothing logged"}</span></div>${action(icon("plus"), "add-water", 'aria-label="Add water"', "nt-icon-button")}</div>${meter(sum.water_oz, goal, "Water", "water")}${rows.length ? `<details class="nt-water-history" id="nt-water-history"><summary>View ${rows.length} ${rows.length === 1 ? "entry" : "entries"}</summary><div>${rows.map(row => `<button class="nt-water-entry" type="button" data-nt-action="edit-entry" data-id="${row.id}"><span>${number(row.water_oz)} fl oz</span><span>Edit</span></button>`).join("")}</div></details>` : ""}</section>`;
  }
  function todayView() {
    return `<div class="nt-today-grid"><div class="nt-daily-column">${summary()}${waterCard()}</div><section class="nt-card nt-diary"><div class="nt-card-top"><h2>Meals</h2><span class="nt-muted">Tap a meal to expand</span></div>${mealGroups("logged")}${action(`${icon("plus")}Log food`, "add-food", "", "nt-primary nt-log-button")}</section></div>`;
  }
  function planView() {
    const saved = store.state.meals || [], shown = nutritionState.allMeals ? saved : saved.slice(0, 3);
    return `<div class="nt-plan-grid"><section class="nt-card nt-diary"><div class="nt-card-top"><h2>Meal plan</h2><span class="nt-pill">Planned</span></div><p class="nt-section-copy">Choose ahead. Log each meal after you eat it.</p>${mealGroups("planned")}${action(`${icon("plus")}Plan a meal`, "add-plan", "", "nt-primary nt-log-button")}</section><section class="nt-card nt-saved"><div class="nt-card-top"><h2>Saved meals</h2>${action(icon("plus"), "new-meal", 'aria-label="Create saved meal"', "nt-icon-button")}</div>${saved.length ? shown.map(meal => `<div class="nt-saved-row"><button class="nt-food-main" type="button" data-nt-action="edit-meal" data-id="${meal.id}"><strong>${esc(meal.name)}</strong><span>${nutrientText(meal)}</span></button>${action("Use", "use-meal", `data-id="${meal.id}" aria-label="Plan ${esc(meal.name)}"`, "nt-small-button")}</div>`).join("") : `<div class="nt-empty-saved">${icon("bookmark")}<h3>Your regulars, ready to reuse.</h3><p>Save a meal with its portion and nutrition amounts, then add it to any day.</p>${action("Create a saved meal", "new-meal", "", "nt-button")}</div>`}${saved.length > 3 ? action(nutritionState.allMeals ? "Show less" : `View all ${saved.length}`, "toggle-saved", "", "nt-text-button nt-all-meals") : ""}</section></div>`;
  }
  function progressView() {
    const availableDays = Math.floor((Date.parse(nutritionState.day + "T12:00:00Z") - Date.parse("1900-01-01T12:00:00Z")) / 86400000) + 1;
    const metric = METRICS[nutritionState.metric], info = Data.progress(nutritionRows(), { endDay: nutritionState.day, days: Math.min(nutritionState.days, availableDays), metric: nutritionState.metric });
    const maxValue = Math.max(1, ...info.points.map(point => point.value || 0)), width = 560, step = width / info.points.length, barWidth = Math.max(4, Math.min(38, step * .58));
    const chart = `<svg class="nt-chart nt-tone-${metric.tone}" viewBox="0 0 600 206" role="img" aria-labelledby="nt-chart-title nt-chart-desc"><title id="nt-chart-title">${metric.label}, last ${info.totalDays} days</title><desc id="nt-chart-desc">${info.loggedDays} days with ${metric.label.toLowerCase()} amounts recorded. Average ${number(info.average)} ${metric.unit} across those days. Missing days are gaps. Daily values are listed below.</desc><text x="0" y="15" class="nt-chart-label">${number(Math.max(...info.points.map(point => point.value || 0)))} ${metric.unit}</text><line x1="20" y1="170" x2="580" y2="170" class="nt-chart-baseline"/>${info.points.map((point, index) => {
      const x = 20 + step * index + (step - barWidth) / 2, height = point.value == null ? 0 : point.value / maxValue * 132;
      return point.value == null ? `<path d="M${x + barWidth / 2 - 2} 170h4" class="nt-chart-gap"/>` : `<rect x="${x}" y="${170 - Math.max(2, height)}" width="${barWidth}" height="${Math.max(2, height)}" rx="${Math.min(5, barWidth / 2)}" class="nt-chart-bar${point.partial ? " nt-chart-partial" : ""}"><title>${dateLabel(point.day)}: ${number(point.value)} ${metric.unit}${point.partial ? " (partial)" : ""}</title></rect>`;
    }).join("")}<text x="20" y="196" class="nt-chart-label">${dateLabel(info.points[0].day)}</text><text x="580" y="196" text-anchor="end" class="nt-chart-label">${dateLabel(nutritionState.day)}</text></svg>`;
    return `<section class="nt-card nt-progress"><div class="nt-progress-controls"><label class="nt-metric-picker"><span class="nt-sr-only">Progress metric</span><select id="nt-metric">${Object.entries(METRICS).map(([key, value]) => `<option value="${key}" ${nutritionState.metric === key ? "selected" : ""}>${value.label}</option>`).join("")}</select></label><div class="nt-range" aria-label="Nutrition progress range">${[7, 30].map(days => `<button type="button" data-nt-action="range" data-days="${days}" aria-pressed="${nutritionState.days === days}">${days} days</button>`).join("")}</div></div><div class="nt-progress-stat"><strong>${number(info.average)}<small>${metric.unit}</small></strong><span>Average on days with amounts logged</span></div><p class="nt-coverage">${info.loggedDays} of ${info.totalDays} days with ${metric.label.toLowerCase()} amounts logged${info.partialDays ? ` · ${info.partialDays} partial` : ""}</p>${info.loggedDays ? chart : `<div class="nt-chart-empty">${icon("trend")}<p>Your trend will appear as you log ${metric.label.toLowerCase()}.</p></div>`}<p class="nt-footnote">Missing days stay blank.${info.partialDays ? " Lighter bars and averages include only the known amounts on partial days." : " These are logged amounts, not a record of everything consumed."}</p><details id="nt-daily-values" class="nt-daily-values"><summary>Daily details</summary><div class="nt-table-wrap"><table><thead><tr><th>Day</th><th>${metric.label}</th><th>Coverage</th></tr></thead><tbody>${[...info.points].reverse().map(point => `<tr><th scope="row">${dateLabel(point.day)}</th><td>${point.value == null ? "—" : `${number(point.value)} ${metric.unit}`}</td><td>${point.value == null ? "No amounts" : point.partial ? "Partial" : "Logged"}</td></tr>`).join("")}</tbody></table></div></details></section>`;
  }
  function render() {
    const el = root(); if (!el) return;
    const openDetails = [...el.querySelectorAll("details[open]")].map(detail => detail.id);
    el.innerHTML = `<div class="nt-topline"><div class="nt-tabs" role="tablist" aria-label="Nutrition sections">${[["today", "Today"], ["plan", "Plan"], ["progress", "Progress"]].map(([key, label]) => `<button id="nt-tab-${key}" type="button" role="tab" aria-controls="nt-panel" aria-selected="${nutritionState.view === key}" tabindex="${nutritionState.view === key ? "0" : "-1"}" data-nt-action="view" data-view="${key}">${label}</button>`).join("")}</div>${dateControls()}</div><div id="nt-panel" role="tabpanel" aria-labelledby="nt-tab-${nutritionState.view}" tabindex="0" aria-busy="${nutritionState.loading}">${nutritionState.loading ? '<div class="nt-loading" role="status">Loading your nutrition…</div>' : nutritionState.error ? `<section class="nt-card nt-setup"><span class="nt-empty-icon">${icon("meal")}</span><h2>${setupError(nutritionState.error) ? "Nutrition setup is pending" : accountError(nutritionState.error) ? "Sign in again" : "Your nutrition couldn't load"}</h2><p>${setupError(nutritionState.error) ? "Your diary, saved meals, and targets will be available when the nutrition connection is ready." : accountError(nutritionState.error) ? "Your session changed. Reload the app and sign in again before reopening your diary." : "Try again when your connection is available. Your saved records have not been changed."}</p>${action(accountError(nutritionState.error) ? "Reload app" : "Try again", accountError(nutritionState.error) ? "reload" : "retry", "", "nt-button")}</section>` : store?.state.ready ? (nutritionState.view === "today" ? todayView() : nutritionState.view === "plan" ? planView() : progressView()) : ""}</div><p class="nt-status" id="nt-status" role="status" aria-live="polite">${esc(nutritionState.notice)}</p>`;
    openDetails.forEach(id => { const detail = document.getElementById(id); if (detail && el.contains(detail)) detail.open = true; });
  }
  function load() {
    const request = ++loadVersion, selectedDay = nutritionState.day;
    nutritionState.loading = true; nutritionState.error = null; nutritionState.notice = ""; render();
    loadChain = loadChain.catch(() => {}).then(async () => {
      if (request !== loadVersion) return;
      try { await store.load(selectedDay < "1900-01-30" ? "1900-01-01" : Data.shiftDay(selectedDay, -29), selectedDay); }
      catch (error) { if (request === loadVersion) nutritionState.error = error; }
      finally { if (request === loadVersion) { nutritionState.loading = false; render(); } }
    });
    return loadChain;
  }
  function handleAccountError(error) {
    if (!accountError(error)) return false;
    loadVersion++; store.clear(); nutritionState.error = error; nutritionState.loading = false; nutritionState.notice = "";
    if (dialog?.open) { if (dialogContext) dialogContext.busy = false; dialog.close(); }
    render(); return true;
  }
  function restoreFocus() {
    if (lastFocus?.isConnected) { lastFocus.focus({ preventScroll: true }); return; }
    const fallback = root()?.querySelector(`[data-nt-action="view"][data-view="${nutritionState.view}"]`); fallback?.focus({ preventScroll: true });
  }
  function closeDialog() { if (!dialogContext?.busy) dialog.close(); }
  function mountDialog(html, context) {
    if (!dialog.open) lastFocus = document.activeElement; dialogContext = { busy: false, userId: store.state.userId, ...context };
    dialog.innerHTML = html;
    if (!dialog.open) dialog.showModal();
    dialog.querySelector("[autofocus]")?.focus({ preventScroll: true });
  }
  function dialogHead(title) { return `<div class="nt-dialog-head"><h2 id="nt-dialog-title">${title}</h2>${action(icon("close"), "close-dialog", 'aria-label="Close"', "nt-icon-button")}</div>`; }
  function footer(submit, editing = false) { return `<p class="nt-form-error" role="alert" id="nt-form-error"></p><div class="nt-dialog-actions">${editing ? action("Remove", "remove-current", "", "nt-danger-button") : action("Cancel", "close-dialog", "", "nt-button")}<button type="submit" class="nt-primary" id="nt-submit">${submit}</button></div>`; }
  function foodFields(row) {
    return `<label class="nt-field">Name<input name="name" required maxlength="200" value="${esc(row.name)}" placeholder="Food or meal name" autocomplete="off" autofocus></label><label class="nt-field">Portion <span class="nt-optional">optional</span><input name="portion" maxlength="120" value="${esc(row.portion)}" placeholder="For example, 1 cup or 6 oz" autocomplete="off"></label><div class="nt-nutrient-fields">${["calories", "protein_g", "carbs_g", "fat_g"].map(key => `<label class="nt-field">${METRICS[key].label} <span class="nt-optional">${METRICS[key].unit}</span><input type="number" name="${key}" inputmode="decimal" min="0" step="any" value="${row[key] == null ? "" : row[key]}" placeholder="Not entered"></label>`).join("")}</div><p class="nt-form-note">Enter amounts for this portion. Leave unknown amounts blank; zero means none.</p>`;
  }
  function chooser() {
    return `<details class="nt-reuse-picker"><summary>Use a recent food or saved meal</summary><div class="nt-picker-body"><label class="nt-field"><span class="nt-sr-only">Search your foods</span><input type="search" id="nt-food-search" placeholder="Search your foods" autocomplete="off"></label><div class="nt-picker-tabs"><button type="button" data-nt-action="picker-mode" data-mode="recent" aria-pressed="true">Recent</button><button type="button" data-nt-action="picker-mode" data-mode="saved" aria-pressed="false">Saved</button></div><div id="nt-picker-results"></div><p class="nt-form-note">From your entries in the selected 30-day window and your saved meals.</p></div></details>`;
  }
  function openFood(options = {}) {
    const isSaved = options.type === "meal", editing = !!options.row && !options.copy;
    const row = { ...blankFood(), ...(options.row || {}), ...(options.copy ? { id: crypto.randomUUID(), day: nutritionState.day } : {}), ...(options.status ? { status: options.status } : {}), ...(options.meal ? { meal: options.meal } : {}) };
    const planned = row.status === "planned", title = isSaved ? editing ? "Edit saved meal" : "Save a reusable meal" : editing ? planned ? "Edit planned meal" : "Edit food" : planned ? "Plan a meal" : "Log food";
    const dayFields = isSaved ? "" : `<div class="nt-form-pair"><label class="nt-field">Date<input name="day" type="date" required min="1900-01-01" ${planned ? 'max="2200-12-31"' : `max="${Data.dayKey()}"`} value="${row.day}"></label><label class="nt-field">Meal<select name="meal">${MEALS.map(([key, label]) => `<option value="${key}" ${row.meal === key ? "selected" : ""}>${label}</option>`).join("")}</select></label></div>`;
    mountDialog(`${dialogHead(title)}<form id="nt-food-form" class="nt-form">${!isSaved && !editing ? chooser() : ""}${dayFields}${foodFields(row)}${footer(isSaved ? "Save meal" : editing ? "Save changes" : planned ? "Add to plan" : "Log food", editing)}</form>`, { type: isSaved ? "meal" : "food", row, editing, pickerMode: "recent" });
    if (!isSaved && !editing) renderPicker();
  }
  function openWater(row) {
    const editing = !!row, entry = row || { id: crypto.randomUUID(), day: nutritionState.day, kind: "water", status: "logged", meal: null, name: "Water", portion: "", water_oz: null, calories: null, protein_g: null, carbs_g: null, fat_g: null };
    mountDialog(`${dialogHead(editing ? "Edit water" : "Add water")}<form id="nt-water-form" class="nt-form"><label class="nt-field">Date<input type="date" required name="day" value="${entry.day}" min="1900-01-01" max="${Data.dayKey()}"></label><label class="nt-field">Water <span class="nt-optional">fl oz</span><input type="number" name="water_oz" min="0.1" step="any" inputmode="decimal" required value="${entry.water_oz ?? ""}" placeholder="Amount in fluid ounces" autofocus></label><div class="nt-water-presets" aria-label="Water amount shortcuts">${[8, 12, 16, 24].map(amount => action(`${amount} oz`, "water-amount", `data-amount="${amount}"`, "nt-button")).join("")}</div>${footer(editing ? "Save changes" : "Log water", editing)}</form>`, { type: "water", row: entry, editing });
  }
  function openTargets() {
    const goal = targets();
    mountDialog(`${dialogHead("Your daily targets")}<form id="nt-targets-form" class="nt-form"><p class="nt-form-intro">Use targets you've chosen. Leave a field blank to keep it unset.</p><div class="nt-nutrient-fields">${Object.entries(METRICS).map(([key, metric]) => `<label class="nt-field">${metric.label} <span class="nt-optional">${metric.unit}</span><input name="${key}" type="number" inputmode="decimal" min="0.1" step="any" value="${goal[key] ?? ""}" placeholder="No target" ${key === "calories" ? "autofocus" : ""}></label>`).join("")}</div><p class="nt-form-note">Targets are not adjusted automatically by workouts or wearable calorie estimates.</p>${footer("Save targets")}</form>`, { type: "targets" });
  }
  function renderPicker() {
    const el = dialog.querySelector("#nt-picker-results"); if (!el || !dialogContext) return;
    const search = (dialog.querySelector("#nt-food-search")?.value || "").trim().toLowerCase(), isSaved = dialogContext.pickerMode === "saved", seen = new Set();
    const rows = isSaved ? store.state.meals : [...nutritionRows()].filter(row => row.kind === "food" && row.status === "logged").sort((a, b) => b.day.localeCompare(a.day) || String(b.created_at).localeCompare(String(a.created_at)));
    const results = rows.filter(row => { const key = `${row.name.toLowerCase()}|${row.portion || ""}`; if (seen.has(key)) return false; seen.add(key); return !search || `${row.name} ${row.portion || ""}`.toLowerCase().includes(search); }).slice(0, 8);
    el.innerHTML = results.length ? results.map(row => `<button class="nt-picker-result" type="button" data-nt-action="pick-food" data-id="${row.id}" data-source="${isSaved ? "meal" : "entry"}"><span>${esc(row.name)}<small>${esc(row.portion) ? `${esc(row.portion)} · ` : ""}${nutrientText(row)}</small></span>${icon("plus")}</button>`).join("") : `<p class="nt-empty-hint">${search ? "No matching foods." : isSaved ? "No saved meals yet." : "No recent foods in this window."} You can enter a meal below.</p>`;
  }
  function setDialogBusy(value) {
    if (!dialogContext) return;
    dialogContext.busy = value;
    dialog.querySelectorAll("button, input, select").forEach(element => { element.disabled = value; });
    dialog.setAttribute("aria-busy", String(value));
    const submit = dialog.querySelector("#nt-submit");
    if (submit) { if (value) { submit.dataset.idleLabel = submit.textContent; submit.textContent = "Saving…"; } else submit.textContent = submit.dataset.idleLabel || submit.textContent; }
  }
  function optionalValue(value) { return String(value ?? "").trim() === "" ? null : Number(value); }
  async function submitForm(event) {
    const form = event.target; if (!dialog.contains(form) || !dialogContext || dialogContext.busy) return;
    event.preventDefault(); if (!form.reportValidity()) return;
    const values = new FormData(form), context = dialogContext;
    let record = { ...(context.row || {}) }, notice = "";
    if (context.type === "targets") { Object.keys(METRICS).forEach(key => { record[key] = optionalValue(values.get(key)); }); notice = "Targets saved."; }
    else if (context.type === "water") { record.day = values.get("day"); record.water_oz = optionalValue(values.get("water_oz")); notice = "Water saved."; }
    else {
      record.name = String(values.get("name") || "").trim(); record.portion = String(values.get("portion") || "").trim();
      ["calories", "protein_g", "carbs_g", "fat_g"].forEach(key => { record[key] = optionalValue(values.get(key)); });
      if (context.type !== "meal") { record.day = values.get("day"); record.meal = values.get("meal"); }
      notice = context.type === "meal" ? "Reusable meal saved." : record.status === "planned" ? "Meal added to your plan." : "Food saved to your diary.";
    }
    const formError = dialog.querySelector("#nt-form-error"); formError.textContent = ""; setDialogBusy(true);
    try {
      if (context.type === "targets") await store.saveTargets(record, context.userId);
      else if (context.type === "meal") await store.saveMeal(record, context.userId);
      else { if (record.status === "logged" && record.day > Data.dayKey()) throw Object.assign(new Error("Choose today or a past date for food or water you've consumed."), { code: "VALIDATION" }); await store.saveEntry(record, context.userId); }
      if (dialogContext !== context) return;
      nutritionState.notice = notice; setDialogBusy(false); dialog.close(); render();
    } catch (error) { if (handleAccountError(error) || dialogContext !== context) return; setDialogBusy(false); formError.textContent = `${errorText(error, "save this")} Your entries are still here.`; }
  }
  function removeCurrent() {
    if (!dialogContext?.editing || dialogContext.busy) return;
    const context = dialogContext, title = context.type === "meal" ? "Remove saved meal?" : context.type === "water" ? "Remove water entry?" : "Remove this meal?";
    const original = { ...context, previousNodes: [...dialog.childNodes] };
    mountDialog(`${dialogHead(title)}<div class="nt-form"><p class="nt-form-intro">${context.type === "meal" ? "This removes the reusable meal. Foods already logged or planned stay in place." : "This entry will be removed from this day."}</p><p class="nt-form-error" id="nt-form-error" role="alert"></p><div class="nt-dialog-actions">${action("Keep it", "cancel-remove", "", "nt-button")}${action("Remove", "confirm-remove", "", "nt-danger-button")}</div></div>`, { ...context, original });
  }
  async function confirmRemove() {
    if (!dialogContext || dialogContext.busy) return;
    const context = dialogContext; setDialogBusy(true);
    try {
      if (context.type === "meal") await store.deleteMeal(context.row.id, context.userId); else await store.deleteEntry(context.row.id, context.userId);
      if (dialogContext !== context) return;
      setDialogBusy(false); dialog.close(); nutritionState.notice = "Entry removed."; render();
    } catch (error) { if (handleAccountError(error) || dialogContext !== context) return; setDialogBusy(false); dialog.querySelector("#nt-form-error").textContent = errorText(error, "remove this entry"); }
  }
  async function logPlan(row, button) {
    if (!row || row.status !== "planned" || row.day > Data.dayKey()) return;
    button.disabled = true; button.textContent = "Saving…";
    try { await store.saveEntry({ ...row, status: "logged" }); nutritionState.notice = `${row.name} logged. It's now in Today.`; render(); }
    catch (error) { if (handleAccountError(error)) return; button.disabled = false; button.textContent = "Log meal"; nutritionState.notice = errorText(error, "log this meal"); const status = root().querySelector("#nt-status"); status.textContent = nutritionState.notice; }
  }
  async function onClick(event) {
    const button = event.target.closest("[data-nt-action]"); if (!button || !root()?.contains(button) && !dialog.contains(button)) return;
    const act = button.dataset.ntAction, row = nutritionRows().find(entry => entry.id === button.dataset.id), meal = store?.state.meals.find(entry => entry.id === button.dataset.id);
    if (dialog.contains(button) && dialogContext?.busy) return;
    if (act === "view") {
      nutritionState.view = button.dataset.view; nutritionState.notice = "";
      if (nutritionState.view !== "plan" && nutritionState.day > Data.dayKey()) { nutritionState.day = Data.dayKey(); load(); } else render();
      root().querySelector(`[data-view="${nutritionState.view}"]`)?.focus({ preventScroll: true });
    } else if (act === "prev-day" || act === "next-day" || act === "today-date") {
      nutritionState.day = act === "today-date" ? Data.dayKey() : Data.shiftDay(nutritionState.day, act === "prev-day" ? -1 : 1); load();
    } else if (act === "retry") load();
    else if (act === "reload") location.reload();
    else if (act === "add-food" || act === "add-plan") openFood({ status: act === "add-plan" ? "planned" : "logged", meal: button.dataset.meal || "breakfast" });
    else if (act === "edit-entry" && row) row.kind === "water" ? openWater(row) : openFood({ row });
    else if (act === "save-reusable" && row) openFood({ type: "meal", row, copy: true });
    else if (act === "new-meal") openFood({ type: "meal" });
    else if (act === "edit-meal" && meal) openFood({ type: "meal", row: meal });
    else if (act === "use-meal" && meal) openFood({ row: meal, copy: true, status: "planned" });
    else if (act === "targets") openTargets();
    else if (act === "add-water") openWater();
    else if (act === "water-amount") dialog.querySelector('[name="water_oz"]').value = button.dataset.amount;
    else if (act === "close-dialog") closeDialog();
    else if (act === "range") { nutritionState.days = Number(button.dataset.days); render(); root().querySelector(`[data-days="${nutritionState.days}"]`)?.focus({ preventScroll: true }); }
    else if (act === "toggle-saved") { nutritionState.allMeals = !nutritionState.allMeals; render(); root().querySelector('[data-nt-action="toggle-saved"]')?.focus({ preventScroll: true }); }
    else if (act === "picker-mode") { dialogContext.pickerMode = button.dataset.mode; dialog.querySelectorAll('[data-nt-action="picker-mode"]').forEach(control => control.setAttribute("aria-pressed", String(control === button))); renderPicker(); }
    else if (act === "pick-food") {
      const selected = button.dataset.source === "meal" ? meal : row;
      if (selected) { ["name", "portion", "calories", "protein_g", "carbs_g", "fat_g"].forEach(key => { dialog.querySelector(`[name="${key}"]`).value = selected[key] ?? ""; }); dialog.querySelector(".nt-reuse-picker").open = false; dialog.querySelector('[name="name"]').focus(); }
    } else if (act === "remove-current") removeCurrent();
    else if (act === "confirm-remove") confirmRemove();
    else if (act === "cancel-remove") { const context = dialogContext.original; dialog.replaceChildren(...context.previousNodes); delete context.previousNodes; dialogContext = context; dialog.querySelector('[data-nt-action="remove-current"]')?.focus({ preventScroll: true }); }
    else if (act === "log-plan") logPlan(row, button);
  }
  function onChange(event) {
    if (event.target.id === "nt-date" && event.target.value && event.target.validity.valid) { nutritionState.day = event.target.value; load(); }
    else if (event.target.id === "nt-metric" && METRICS[event.target.value]) { nutritionState.metric = event.target.value; render(); root().querySelector("#nt-metric")?.focus({ preventScroll: true }); }
  }
  function onKeydown(event) {
    const tab = event.target.closest('[role="tab"][data-view]'); if (!tab || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault(); const tabs = [...root().querySelectorAll('[role="tab"]')], index = tabs.indexOf(tab), next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length; tabs[next].click();
  }
  async function init() {
    if (!root()) return;
    if (initPromise) return initPromise;
    if (!bound) {
      store = Data.createStore(sb);
      dialog = document.createElement("dialog"); dialog.id = "nt-dialog"; dialog.className = "nt-dialog"; dialog.setAttribute("aria-labelledby", "nt-dialog-title"); document.body.appendChild(dialog);
      root().addEventListener("click", onClick); root().addEventListener("change", onChange); root().addEventListener("keydown", onKeydown);
      dialog.addEventListener("click", onClick); dialog.addEventListener("submit", submitForm); dialog.addEventListener("input", event => { if (event.target.id === "nt-food-search") renderPicker(); });
      dialog.addEventListener("cancel", event => { if (dialogContext?.busy) event.preventDefault(); });
      dialog.addEventListener("close", () => { dialogContext = null; dialog.removeAttribute("aria-busy"); restoreFocus(); });
      sb.auth.onAuthStateChange((_event, session) => {
        if (store.state.userId && session?.user?.id !== store.state.userId) handleAccountError({ code: "ACCOUNT_MISMATCH" });
      });
      bound = true;
    }
    if (store.state.ready) { render(); return; }
    initPromise = load(); try { await initPromise; } finally { initPromise = null; }
  }
  window.Nutrition = { init, render };
  if (typeof booted !== "undefined" && booted) init();
})();
