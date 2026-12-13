/* Nutrition data contract. Calendar dates describe the user's chosen diary day;
   label calories are independent from macros, and unknown quantities stay null. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.NutritionData = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  const MEALS = ["breakfast", "lunch", "dinner", "snacks"];
  const NUTRIENTS = ["calories", "protein_g", "carbs_g", "fat_g"];
  const METRICS = [...NUTRIENTS, "water_oz"];
  const LIMITS = { calories: 100000, protein_g: 10000, carbs_g: 10000, fat_g: 10000, water_oz: 2048 };
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const emptyTargets = () => Object.fromEntries(METRICS.map(key => [key, null]));
  function error(message, code = "VALIDATION") { return Object.assign(new Error(message), { code }); }
  function object(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw error("A valid record is required.");
    return value;
  }
  function validateId(id) {
    if (typeof id !== "string" || !UUID.test(id)) throw error("The record identifier is invalid. Please reopen the form.");
    return id.toLowerCase();
  }
  function validateDay(day) {
    if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) throw error("Choose a valid date.");
    const date = new Date(day + "T12:00:00Z");
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== day || day < "1900-01-01" || day > "2200-12-31") throw error("Choose a valid date between 1900 and 2200.");
    return day;
  }
  function dayKey(date = new Date()) {
    if (!(date instanceof Date) || !Number.isFinite(date.getTime())) throw error("Choose a valid date.");
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  }
  function shiftDay(day, delta) {
    validateDay(day);
    if (!Number.isInteger(delta)) throw error("The date offset must be a whole number.");
    // UTC arithmetic on a date-only value avoids 23/25-hour DST days.
    const date = new Date(day + "T12:00:00Z");
    date.setUTCDate(date.getUTCDate() + delta);
    return validateDay(date.toISOString().slice(0, 10));
  }
  function textValue(value, label, max, required = false) {
    if (value == null) value = "";
    if (typeof value !== "string") throw error(`${label} must be text.`);
    const result = value.trim();
    if ((required && !result) || result.length > max) throw error(`${label} must be ${required ? "1–" : "at most "}${max} characters.`);
    return result;
  }
  function numberValue(value, key, positive = false) {
    if (value == null || (typeof value === "string" && !value.trim())) return null;
    if (typeof value !== "number" && typeof value !== "string") throw error(`Enter a valid ${key.replace(/_/g, " ")} amount.`);
    const result = Number(value);
    if (!Number.isFinite(result) || result < 0 || (positive && result === 0) || result > LIMITS[key]) throw error(`Enter ${key.replace(/_/g, " ")} ${positive ? "above zero" : "at or above zero"} and no more than ${LIMITS[key]}.`);
    const rounded = Math.round(result * 100) / 100;
    if (positive && rounded === 0) throw error(`Enter ${key.replace(/_/g, " ")} of at least 0.01.`);
    return rounded;
  }
  function validateMeal(input) {
    object(input);
    const row = { id: validateId(input.id), name: textValue(input.name, "Name", 200, true), portion: textValue(input.portion, "Portion", 120) };
    NUTRIENTS.forEach(key => { row[key] = numberValue(input[key], key); });
    return row;
  }
  function validateEntry(input) {
    object(input);
    const row = { id: validateId(input.id), day: validateDay(input.day), kind: input.kind, status: input.status };
    if (!["food", "water"].includes(row.kind)) throw error("Choose food or water.");
    if (!["logged", "planned"].includes(row.status)) throw error("Choose a logged or planned entry.");
    if (row.kind === "water") {
      if (row.status !== "logged") throw error("Water entries must be logged.");
      row.meal = null; row.name = "Water"; row.portion = "";
      NUTRIENTS.forEach(key => { row[key] = null; });
      row.water_oz = numberValue(input.water_oz, "water_oz", true);
      if (row.water_oz == null) throw error("Enter the water amount in fluid ounces.");
    } else {
      if (!MEALS.includes(input.meal)) throw error("Choose a meal.");
      Object.assign(row, validateMeal(input), { meal: input.meal, water_oz: null });
    }
    return row;
  }
  function validateTargets(input) {
    object(input);
    return Object.fromEntries(METRICS.map(key => [key, numberValue(input[key], key, true)]));
  }
  const isNumber = value => typeof value === "number" && Number.isFinite(value);
  const round = value => Math.round(value * 100) / 100;
  function metricSum(rows, key) {
    const known = rows.filter(row => isNumber(row[key]));
    return { value: known.length ? round(known.reduce((sum, row) => sum + row[key], 0)) : null, missing: rows.length - known.length, count: known.length };
  }
  function totals(entries, day) {
    validateDay(day);
    const logged = entries.filter(row => row.day === day && row.status === "logged");
    const foods = logged.filter(row => row.kind === "food"), water = logged.filter(row => row.kind === "water");
    const result = { foodCount: foods.length, waterCount: water.length, missing: {} };
    METRICS.forEach(key => {
      const sum = metricSum(key === "water_oz" ? water : foods, key);
      result[key] = sum.value; result.missing[key] = sum.missing;
    });
    return result;
  }
  function progress(entries, { endDay, days = 7, metric = "calories" }) {
    validateDay(endDay);
    if (!Number.isInteger(days) || days < 1 || days > 366 || !METRICS.includes(metric)) throw error("Choose a valid progress range and metric.");
    const points = [];
    for (let offset = days - 1; offset >= 0; offset--) {
      const day = shiftDay(endDay, -offset);
      const rows = entries.filter(row => row.day === day && row.status === "logged" && row.kind === (metric === "water_oz" ? "water" : "food"));
      const sum = metricSum(rows, metric);
      points.push({ day, value: sum.value, partial: sum.missing > 0, count: sum.count });
    }
    const known = points.filter(point => point.value != null);
    return { points, average: known.length ? round(known.reduce((sum, point) => sum + point.value, 0) / known.length) : null, loggedDays: known.length, totalDays: days, partialDays: known.filter(point => point.partial).length };
  }
  function friendlyError(cause) {
    if (cause?.code === "NOT_CONFIGURED" || ["42P01", "PGRST205"].includes(cause?.code) || cause?.context?.status === 404) return error("Nutrition storage is not connected yet. Your form is still here; try again after setup is complete.", "NOT_CONFIGURED");
    if (cause?.code === "AUTH_REQUIRED") return error(cause.message || "Please sign in again to use Nutrition.", "AUTH_REQUIRED");
    return error(cause?.message || "The save could not finish. Your form is still here. Please try again.", cause?.code || "SAVE_FAILED");
  }
  function createStore(client) {
    const state = { entries: [], meals: [], targets: emptyTargets(), ready: false, userId: null };
    let epoch = 0, loadVersion = 0;
    function clear(userId) {
      state.entries = []; state.meals = []; state.targets = emptyTargets(); state.ready = false; state.userId = userId;
      epoch++; loadVersion++;
    }
    async function user() {
      const { data, error: authError } = await client.auth.getUser();
      const id = data?.user?.id;
      if (authError || !id) { clear(null); throw error("Please sign in again to use Nutrition.", "AUTH_REQUIRED"); }
      if (state.userId !== id) clear(id);
      return id;
    }
    async function allRows(table, owner, startDay, endDay) {
      const rows = [], batch = 500;
      // Explicit pagination avoids PostgREST's default row cap silently changing totals.
      for (let page = 0; page < 200; page++) {
        let query = client.schema("public").from(table).select("*").eq("user_id", owner).order("id", { ascending: true });
        if (startDay) query = query.gte("day", startDay).lte("day", endDay);
        const { data, error: readError } = await query.range(page * batch, (page + 1) * batch - 1);
        if (readError) throw friendlyError(readError);
        if (!Array.isArray(data)) throw error("Nutrition returned an unreadable response. Please reload.", "READ_FAILED");
        if (data.some(row => row.user_id !== owner)) throw error("Nutrition could not verify the account for these records.", "ACCOUNT_MISMATCH");
        rows.push(...data);
        if (data.length < batch) return rows;
      }
      throw error("This date range contains too many records. Choose a shorter range.", "TOO_MANY_ROWS");
    }
    async function load(startDay, endDay) {
      validateDay(startDay); validateDay(endDay);
      if (startDay > endDay) throw error("Choose an end date after the start date.");
      const owner = await user(), version = ++loadVersion, accountEpoch = epoch;
      const [entries, meals, targetResult] = await Promise.all([
        allRows("nutrition_entries", owner, startDay, endDay),
        allRows("nutrition_meals", owner),
        client.schema("public").from("nutrition_targets").select("*").eq("user_id", owner).maybeSingle()
      ]);
      if (targetResult.error) throw friendlyError(targetResult.error);
      if (targetResult.data && targetResult.data.user_id !== owner) throw error("Nutrition could not verify your target settings.", "ACCOUNT_MISMATCH");
      if (version !== loadVersion || accountEpoch !== epoch) return state;
      // Check again after requests so an account switch cannot paint the old account.
      if (await user() !== owner || version !== loadVersion || accountEpoch !== epoch) return state;
      state.entries = entries; state.meals = meals; state.targets = targetResult.data ? { ...emptyTargets(), ...targetResult.data } : emptyTargets(); state.ready = true;
      return state;
    }
    async function write(operation, record, id, expectedUserId = state.userId) {
      if (!state.ready) throw error("Reload Nutrition before saving so your account and diary are up to date.", "NOT_READY");
      const owner = await user(), accountEpoch = epoch;
      if (owner !== expectedUserId || !state.ready) throw error("The signed-in account changed. Reload Nutrition and reopen this form before saving.", "ACCOUNT_MISMATCH");
      const payload = record ? { operation, record } : { operation, id: validateId(id) };
      let result;
      try { result = await client.functions.invoke("nutrition-save", { body: payload }); }
      catch (cause) { throw friendlyError(cause); }
      if (result.error) {
        // Supabase FunctionsHttpError carries the response; preserve structured setup/auth errors.
        if (result.error.context?.status === 404) throw friendlyError(result.error);
        let detail;
        try { detail = await result.error.context?.clone?.().json(); } catch {}
        throw friendlyError(detail || result.error);
      }
      if (result.data?.error || !result.data) throw friendlyError(result.data || {});
      if (await user() !== owner || epoch !== accountEpoch) throw error("The signed-in account changed. Reload Nutrition before continuing.", "ACCOUNT_MISMATCH");
      if (record && result.data.record?.user_id !== owner) throw error("Nutrition could not verify that this record was saved to your account.", "ACCOUNT_MISMATCH");
      if (record && operation !== "save_targets" && result.data.record?.id !== record.id) throw error("Nutrition returned an unexpected saved record. Reload before retrying.", "SAVE_FAILED");
      if (!record && (result.data.id !== id || result.data.deleted !== true)) throw error("The deletion could not be confirmed. Please try again.", "SAVE_FAILED");
      loadVersion++;
      return result.data.record || result.data;
    }
    function replace(list, row) { const at = list.findIndex(item => item.id === row.id); if (at < 0) list.push(row); else list[at] = row; }
    return {
      state, load,
      async saveEntry(input, expectedUserId) { const record = validateEntry(input); const row = await write("save_entry", record, null, expectedUserId); replace(state.entries, row); return row; },
      async deleteEntry(input, expectedUserId) { const id = validateId(input); await write("delete_entry", null, id, expectedUserId); state.entries = state.entries.filter(row => row.id !== id); },
      async saveMeal(input, expectedUserId) { const record = validateMeal(input); const row = await write("save_meal", record, null, expectedUserId); replace(state.meals, row); return row; },
      async deleteMeal(input, expectedUserId) { const id = validateId(input); await write("delete_meal", null, id, expectedUserId); state.meals = state.meals.filter(row => row.id !== id); },
      async saveTargets(input, expectedUserId) { const record = validateTargets(input); const row = await write("save_targets", record, null, expectedUserId); state.targets = { ...emptyTargets(), ...row }; return row; },
      clear() { clear(null); }
    };
  }
  return { MEALS, NUTRIENTS, METRICS, LIMITS, emptyTargets, validateId, validateDay, dayKey, shiftDay, validateEntry, validateMeal, validateTargets, totals, progress, createStore };
});
