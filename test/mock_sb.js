/* Minimal in-memory stand-in for supabase-js, used by test/harness.html to exercise workout.js
   without a database. Supports the subset of the query builder the module uses. */
(() => {
  const tables = { "public.training_exercises": [], "public.training_templates": [], "public.training_sessions": [] };
  const USER = { id: "11111111-1111-4111-8111-111111111111", email: "test@example.com" };
  try { const saved = JSON.parse(localStorage.getItem("MOCK_DB") || "{}"); for (const k in saved) if (k !== "public.training_exercises") tables[k] = saved[k]; } catch {}
  const persist = () => { try { localStorage.setItem("MOCK_DB", JSON.stringify(tables)); } catch {} };
  window.MOCK = { tables, fail: false, nutritionMissing: false, log: [], reset() { localStorage.removeItem("MOCK_DB"); } };
  const uuid = () => crypto.randomUUID();
  function builder(schema, table) {
    const key = `${schema}.${table}`; if (!tables[key]) tables[key] = [];
    const q = { op: "select", filters: [], order: null, limit: null, range: null, single: false, maybe: false, payload: null, wantSelect: false };
    const api = {
      select() { if (q.op !== "select") q.wantSelect = true; return api; },
      eq(k, v) { q.filters.push(r => r[k] === v); return api; },
      gte(k, v) { q.filters.push(r => r[k] >= v); return api; },
      lte(k, v) { q.filters.push(r => r[k] <= v); return api; },
      order(k, o) { q.order = { k, asc: !o || o.ascending !== false }; return api; },
      limit(n) { q.limit = n; return api; },
      range(from, to) { q.range = { from, to }; return api; },
      single() { q.single = true; return api; }, maybeSingle() { q.maybe = true; return api; },
      upsert(row) { q.op = "upsert"; q.payload = row; return api; },
      insert(rows) { q.op = "insert"; q.payload = rows; return api; },
      update(patch) { q.op = "update"; q.payload = patch; return api; },
      delete() { q.op = "delete"; return api; },
      then(res, rej) { return Promise.resolve().then(() => exec()).then(res, rej); },
    };
    function fill(r) { const n = { ...r }; if (!n.id) n.id = uuid(); if (!n.user_id && table !== "training_exercises") n.user_id = USER.id; if (!n.created_at) n.created_at = new Date().toISOString(); if (table === "training_templates" && n.archived == null) n.archived = false; n.updated_at = new Date().toISOString(); return n; }
    function exec() {
      window.MOCK.log.push({ key, op: q.op }); if (q.op !== "select") setTimeout(persist, 0);
      if (window.MOCK.nutritionMissing && table.startsWith("nutrition_")) return { data: null, error: { code: "PGRST205", message: "Preview nutrition setup is pending." } };
      if (window.MOCK.fail && q.op !== "select") return { data: null, error: { message: "simulated network failure" } };
      let rows = tables[key];
      if (q.op === "upsert") { const r = fill(q.payload); const i = rows.findIndex(x => x.id === r.id); if (i >= 0) rows[i] = { ...rows[i], ...r }; else rows.push(r); return { data: q.single ? rows.find(x => x.id === r.id) : [r], error: null }; }
      if (q.op === "insert") { const arr = (Array.isArray(q.payload) ? q.payload : [q.payload]).map(fill); rows.push(...arr); return { data: q.single ? arr[0] : arr, error: null }; }
      if (q.op === "update") { const hit = rows.filter(r => q.filters.every(f => f(r))); hit.forEach(r => Object.assign(r, q.payload)); return { data: hit, error: null }; }
      if (q.op === "delete") { const keep = rows.filter(r => !q.filters.every(f => f(r))); tables[key] = keep; return { data: null, error: null }; }
      let out = rows.filter(r => q.filters.every(f => f(r)));
      if (q.order) out = [...out].sort((a, b) => (a[q.order.k] > b[q.order.k] ? 1 : a[q.order.k] < b[q.order.k] ? -1 : 0) * (q.order.asc ? 1 : -1));
      if (q.limit) out = out.slice(0, q.limit);
      if (q.range) out = out.slice(q.range.from, q.range.to + 1);
      out = JSON.parse(JSON.stringify(out));
      if (q.single || q.maybe) return { data: out[0] || null, error: null };
      return { data: out, error: null };
    }
    return api;
  }
  const client = {
    auth: { getSession: async () => ({ data: { session: { user: USER } } }), getUser: async () => ({ data: { user: USER } }), onAuthStateChange: () => ({}), signOut: async () => ({}) },
    from: (t) => builder("whoop", t),
    schema: (s) => ({ from: (t) => builder(s, t) }),
    functions: { invoke: async (name, { body } = {}) => {
      if (name !== "nutrition-save") return { data: null, error: { message: "This function is not available in the local preview." } };
      window.MOCK.log.push({ key: name, op: body?.operation });
      if (window.MOCK.nutritionMissing) return { data: null, error: { code: "NOT_CONFIGURED", message: "Nutrition setup is pending." } };
      if (window.MOCK.fail) return { data: null, error: { message: "Couldn't save. Check your connection and try again." } };
      const operations = { save_entry: "nutrition_entries", delete_entry: "nutrition_entries", save_meal: "nutrition_meals", delete_meal: "nutrition_meals", save_targets: "nutrition_targets" };
      const table = operations[body?.operation];
      if (!table) return { data: null, error: { message: "Unsupported preview operation." } };
      const key = "public." + table;
      const rows = tables[key] || (tables[key] = []);
      const targets = table === "nutrition_targets";
      const id = targets ? USER.id : (body.id || body.record?.id);
      const index = rows.findIndex(row => row.user_id === USER.id && (targets || row.id === id));
      if (body.operation.startsWith("delete_")) {
        if (index >= 0) rows.splice(index, 1);
        persist();
        return { data: { id, deleted: true }, error: null };
      }
      let record = { ...body.record };
      if (window.NutritionData) {
        try {
          const validate = targets ? window.NutritionData.validateTargets : table === "nutrition_entries" ? window.NutritionData.validateEntry : window.NutritionData.validateMeal;
          record = validate(record);
        } catch (error) { return { data: null, error: { message: error.message } }; }
      }
      record = { ...record, user_id: USER.id, updated_at: new Date().toISOString() };
      if (!targets) record.created_at = index >= 0 ? rows[index].created_at : record.updated_at;
      if (index >= 0) rows[index] = record; else rows.push(record);
      persist();
      return { data: { record: JSON.parse(JSON.stringify(record)) }, error: null };
    } },
  };
  window.supabase = { createClient: () => client };
})();
