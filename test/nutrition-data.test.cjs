const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');
const { stripTypeScriptTypes } = require('node:module');
const model = require('../nutrition-data.js');

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const ID = '33333333-3333-4333-8333-333333333333';
const OTHER_ID = '44444444-4444-4444-8444-444444444444';
const day = '2026-12-12';
function food(patch = {}) {
  return { id: ID, day, kind: 'food', status: 'logged', meal: 'breakfast', name: 'Sample food', portion: 'One portion', calories: 210, protein_g: 11, carbs_g: 25, fat_g: 8, water_oz: null, ...patch };
}
function fakeClient() {
  const tables = { nutrition_entries: [], nutrition_meals: [], nutrition_targets: [] };
  const ctx = { owner: USER_A, failWrite: false, readError: null, operations: [], pages: [], corruptOwner: false, delay: null };
  const auth = { getUser: async () => ({ data: { user: ctx.owner ? { id: ctx.owner } : null }, error: null }) };
  function from(table) {
    const filters = [], query = { single: false, start: 0, end: Infinity };
    const api = {
      select() { return api; }, order() { return api; },
      eq(key, value) { filters.push(row => row[key] === value); return api; },
      gte(key, value) { filters.push(row => row[key] >= value); return api; },
      lte(key, value) { filters.push(row => row[key] <= value); return api; },
      range(start, end) { query.start = start; query.end = end; return api; },
      maybeSingle() { query.single = true; return api; },
      async then(resolve, reject) {
        try {
          ctx.pages.push([table, query.start, query.end]);
          if (ctx.delay) await ctx.delay(table);
          if (ctx.readError) return resolve({ data: null, error: ctx.readError });
          let rows = tables[table].filter(row => filters.every(fn => fn(row))).sort((a,b) => (a.id || '').localeCompare(b.id || '')).slice(query.start, query.end + 1).map(row => ({ ...row }));
          if (ctx.corruptOwner && rows[0]) rows[0].user_id = USER_B;
          resolve({ data: query.single ? rows[0] || null : rows, error: null });
        } catch (err) { reject(err); }
      }
    };
    return api;
  }
  const functions = {
    async invoke(name, { body }) {
      assert.equal(name, 'nutrition-save');
      ctx.operations.push(body);
      if (ctx.failWrite) return { data: null, error: { message: 'Simulated save failure' } };
      const table = body.operation.endsWith('entry') ? 'nutrition_entries' : body.operation.endsWith('meal') ? 'nutrition_meals' : 'nutrition_targets';
      if (body.operation.startsWith('delete')) {
        tables[table] = tables[table].filter(row => row.user_id !== ctx.owner || row.id !== body.id);
        return { data: { id: body.id, deleted: true }, error: null };
      }
      const row = { ...body.record, user_id: ctx.owner };
      const at = tables[table].findIndex(value => value.user_id === ctx.owner && value.id === row.id);
      if (at < 0) tables[table].push(row); else tables[table][at] = row;
      return { data: { record: { ...row } }, error: null };
    }
  };
  return { ctx, tables, client: { auth, functions, schema(schema) { assert.equal(schema, 'public'); return { from }; } } };
}

test('blank nutrients remain unknown and explicit zeros remain measured zeros', () => {
  const row = model.validateEntry(food({ calories: '', protein_g: '  ', carbs_g: 0, fat_g: '0' }));
  assert.equal(row.calories, null); assert.equal(row.protein_g, null);
  assert.equal(row.carbs_g, 0); assert.equal(row.fat_g, 0);
  const total = model.totals([row], day);
  assert.equal(total.calories, null); assert.equal(total.carbs_g, 0);
  assert.equal(total.missing.calories, 1); assert.equal(total.foodCount, 1);
  assert.equal(model.totals([], day).calories, null);
});

test('totals exclude plans and flag partial nutrient totals without inventing calories', () => {
  const rows = [food({ calories: 217 }), food({ id: OTHER_ID, calories: null, protein_g: 4 }), food({ status: 'planned', calories: 900 })];
  const total = model.totals(rows, day);
  assert.equal(total.foodCount, 2); assert.equal(total.calories, 217); assert.equal(total.missing.calories, 1); assert.equal(total.protein_g, 15);
  assert.notEqual(total.calories, total.protein_g * 4 + total.carbs_g * 4 + total.fat_g * 9);
});

test('progress averages logged metric days, includes zero, and leaves missing days null', () => {
  const rows = [food({ calories: 200 }), food({ day: '2026-12-11', calories: 0 }), food({ day: '2026-12-10', calories: null }), food({ day: '2026-12-09', status: 'planned', calories: 800 }), food({ id: OTHER_ID, calories: null })];
  const stats = model.progress(rows, { endDay: day, days: 7, metric: 'calories' });
  assert.equal(stats.average, 100); assert.equal(stats.loggedDays, 2); assert.equal(stats.totalDays, 7); assert.equal(stats.partialDays, 1);
  assert.equal(stats.points[5].value, 0); assert.equal(stats.points[4].value, null); assert.equal(stats.points[3].value, null);
  assert.equal(stats.points[6].partial, true);
});

test('water stays separate from food totals and cannot be planned', () => {
  const water = model.validateEntry({ id: OTHER_ID, day, kind: 'water', status: 'logged', water_oz: '12.5', calories: 99 });
  assert.equal(water.calories, null); assert.equal(water.meal, null);
  const total = model.totals([food(), water], day);
  assert.equal(total.water_oz, 12.5); assert.equal(total.waterCount, 1); assert.equal(total.calories, 210);
  assert.throws(() => model.validateEntry({ ...water, status: 'planned' }));
});

test('calendar helpers handle leap days, local evening, and DST without UTC date drift', () => {
  assert.equal(model.shiftDay('2024-02-28', 1), '2024-02-29');
  assert.equal(model.shiftDay('2026-03-08', 1), '2026-03-09');
  assert.equal(model.shiftDay('2026-11-01', -1), '2026-10-31');
  assert.throws(() => model.validateDay('2026-02-29'));
  const modulePath = path.resolve(__dirname, '../nutrition-data.js');
  const result = execFileSync(process.execPath, ['-e', `const m=require(${JSON.stringify(modulePath)});console.log(m.dayKey(new Date('2026-12-13T04:00:00Z')))`], { env: { ...process.env, TZ: 'America/Los_Angeles' }, encoding: 'utf8' });
  assert.equal(result.trim(), '2026-12-12');
});

test('validation rejects nonfinite, negative, tiny positive targets/water and invalid identifiers', () => {
  for (const value of [NaN, Infinity, -1, true, [], 'not a number', 100001]) assert.throws(() => model.validateEntry(food({ calories: value })));
  assert.throws(() => model.validateEntry(food({ id: 'bad' })));
  assert.throws(() => model.validateEntry(food({ name: ' '.repeat(5) })));
  assert.throws(() => model.validateEntry(food({ name: 'x'.repeat(201) })));
  assert.throws(() => model.validateTargets({ calories: 0 }));
  assert.throws(() => model.validateTargets({ protein_g: 0.001 }), /at least 0.01/);
  assert.throws(() => model.validateEntry({ id: ID, day, kind: 'water', status: 'logged', water_oz: 0.001 }), /at least 0.01/);
  assert.deepEqual(model.validateTargets({}), model.emptyTargets());
});

test('validation strips identity and authority fields before the write endpoint receives input', () => {
  const row = model.validateEntry(food({ user_id: USER_B, role: 'service_role', created_at: 'yesterday' }));
  assert.equal(row.user_id, undefined); assert.equal(row.role, undefined); assert.equal(row.created_at, undefined);
});

test('loads paginate beyond default caps and filter other users before aggregation', async () => {
  const fake = fakeClient();
  fake.tables.nutrition_entries = Array.from({ length: 501 }, (_, i) => food({ id: `55555555-5555-4555-8555-${String(i).padStart(12, '0')}`, user_id: USER_A }));
  fake.tables.nutrition_entries.push(food({ user_id: USER_B }));
  const store = model.createStore(fake.client);
  await store.load(day, day);
  assert.equal(store.state.entries.length, 501); assert.equal(store.state.ready, true);
  assert.equal(fake.ctx.pages.filter(row => row[0] === 'nutrition_entries').length, 2);
  assert.equal(model.totals(store.state.entries, day).calories, 105210);
});

test('failed writes leave stored records and caller form values intact; retries reuse ids', async () => {
  const fake = fakeClient(), store = model.createStore(fake.client);
  await store.load(day, day);
  const form = food(); fake.ctx.failWrite = true;
  await assert.rejects(store.saveEntry(form), /Simulated save failure/);
  assert.deepEqual(form, food()); assert.equal(store.state.entries.length, 0);
  fake.ctx.failWrite = false;
  await store.saveEntry(form); await store.saveEntry(form);
  assert.equal(store.state.entries.length, 1); assert.equal(fake.tables.nutrition_entries.length, 1);
  assert.equal(fake.ctx.operations[0].record.id, fake.ctx.operations[2].record.id);
  fake.ctx.failWrite = true;
  await assert.rejects(store.deleteEntry(ID)); assert.equal(store.state.entries.length, 1);
});

test('saving a planned meal as logged counts once and saved meal edits do not rewrite entries', async () => {
  const fake = fakeClient(), store = model.createStore(fake.client);
  await store.load(day, day);
  await store.saveMeal(food());
  await store.saveEntry(food({ status: 'planned' }));
  assert.equal(model.totals(store.state.entries, day).foodCount, 0);
  await store.saveEntry({ ...store.state.entries[0], status: 'logged' });
  await store.saveEntry({ ...store.state.entries[0], status: 'logged' });
  assert.equal(model.totals(store.state.entries, day).foodCount, 1);
  await store.saveMeal(food({ calories: 400 }));
  assert.equal(store.state.entries[0].calories, 210);
  await store.deleteMeal(ID); assert.equal(store.state.meals.length, 0); assert.equal(store.state.entries.length, 1);
});

test('account changes clear prior data and do not overwrite another owner on UUID collision', async () => {
  const fake = fakeClient(), store = model.createStore(fake.client);
  await store.load(day, day); await store.saveEntry(food());
  fake.ctx.owner = USER_B;
  await store.load(day, day); assert.equal(store.state.entries.length, 0);
  await store.saveEntry(food({ name: 'Second account food' }));
  assert.equal(fake.tables.nutrition_entries.length, 2);
  await store.deleteEntry(ID);
  assert.equal(fake.tables.nutrition_entries.length, 1); assert.equal(fake.tables.nutrition_entries[0].user_id, USER_A);
  fake.ctx.owner = null; await assert.rejects(store.load(day, day), { code: 'AUTH_REQUIRED' });
  assert.equal(store.state.entries.length, 0); assert.equal(store.state.userId, null);
});

test('missing storage and unexpected ownership fail closed with explicit errors', async () => {
  const fake = fakeClient(), store = model.createStore(fake.client);
  fake.ctx.readError = { code: '42P01', message: 'private schema message' };
  await assert.rejects(store.load(day, day), { code: 'NOT_CONFIGURED' });
  assert.equal(store.state.ready, false);
  fake.ctx.readError = null; fake.tables.nutrition_entries = [food({ user_id: USER_A })]; fake.ctx.corruptOwner = true;
  await assert.rejects(store.load(day, day), { code: 'ACCOUNT_MISMATCH' });
  assert.equal(store.state.entries.length, 0);
});

test('an old-account form cannot write into a newly signed-in account', async () => {
  const fake = fakeClient(), store = model.createStore(fake.client);
  await store.load(day, day);
  fake.ctx.owner = USER_B;
  await assert.rejects(store.saveEntry(food()), { code: 'ACCOUNT_MISMATCH' });
  assert.equal(fake.ctx.operations.length, 0);
  assert.equal(store.state.ready, false);
  await assert.rejects(store.saveEntry(food()), { code: 'NOT_READY' });
  await store.load(day, day);
  await assert.rejects(store.saveEntry(food(), USER_A), { code: 'ACCOUNT_MISMATCH' });
  assert.equal(fake.ctx.operations.length, 0);
});

test('a missing deployed function is setup-required even when the gateway provides its own JSON error', async () => {
  const fake = fakeClient(), store = model.createStore(fake.client);
  await store.load(day, day);
  fake.client.functions.invoke = async () => ({ data: null, error: { message: 'Edge function returned an error', context: new Response(JSON.stringify({ code: 'NOT_FOUND', message: 'Requested function was not found' }), { status: 404 }) } });
  await assert.rejects(store.saveEntry(food()), { code: 'NOT_CONFIGURED' });
  assert.equal(store.state.entries.length, 0);
});

test('out-of-order loads cannot replace the newest selected date', async () => {
  const fake = fakeClient(), store = model.createStore(fake.client);
  await store.load(day, day);
  let release;
  const hold = new Promise(resolve => { release = resolve; });
  let calls = 0;
  fake.ctx.delay = async table => { if (table === 'nutrition_entries' && calls++ === 0) await hold; };
  fake.tables.nutrition_entries = [food({ user_id: USER_A }), food({ user_id: USER_A, id: OTHER_ID, day: '2026-12-11' })];
  const oldLoad = store.load('2026-12-11', '2026-12-11');
  await new Promise(resolve => setImmediate(resolve));
  await store.load(day, day); release(); await oldLoad;
  assert.equal(store.state.entries.length, 1); assert.equal(store.state.entries[0].day, day);
});

// Execute the actual endpoint body with a fake SDK. This checks its authorization
// and allowlist behavior without loading a remote dependency or using real secrets.
function endpointHarness() {
  let handler;
  const state = { tables: { nutrition_entries: [], nutrition_meals: [], nutrition_targets: [] }, operations: [], error: null };
  const admin = {
    auth: { async getUser(token) { return { data: { user: token === 'A' ? { id: USER_A } : token === 'B' ? { id: USER_B } : null }, error: null }; } },
    from(table) {
      const filters = [];
      let operation, record;
      const api = {
        upsert(row, options) {
          operation = 'upsert'; record = row;
          assert.equal(options.onConflict, table === 'nutrition_targets' ? 'user_id' : 'user_id,id');
          return api;
        },
        delete() { operation = 'delete'; return api; },
        select() { return api; },
        eq(key, value) { filters.push(row => row[key] === value); return api; },
        single() { return api; },
        then(resolve, reject) {
          try {
            state.operations.push({ table, operation, record });
            if (state.error) return resolve({ data: null, error: state.error });
            const rows = state.tables[table];
            if (operation === 'delete') {
              state.tables[table] = rows.filter(row => !filters.every(filter => filter(row)));
              return resolve({ data: null, error: null });
            }
            const at = rows.findIndex(row => row.user_id === record.user_id && row.id === record.id);
            if (at < 0) rows.push(record); else rows[at] = record;
            return resolve({ data: record, error: null });
          } catch (err) { reject(err); }
        }
      };
      return api;
    }
  };
  const code = stripTypeScriptTypes(fs.readFileSync(path.resolve(__dirname, '../supabase/functions/nutrition-save/index.ts'), 'utf8'), { mode: 'strip' }).replace(/^import[^\n]+\n/gm, '');
  vm.runInNewContext(code, {
    NutritionData: model, createClient: () => admin,
    Request, Response, TextDecoder, Uint8Array,
    Deno: { env: { get: () => 'synthetic-test-value' }, serve(fn) { handler = fn; } }
  });
  const request = async (body, token = 'A', origin = 'https://toledopersonal.github.io') => {
    const response = await handler(new Request('https://example.test/nutrition-save', { method: 'POST', headers: { authorization: `Bearer ${token}`, origin, 'content-type': 'application/json' }, body: JSON.stringify(body) }));
    return { status: response.status, body: await response.json(), headers: response.headers };
  };
  return { state, request, handler };
}

test('endpoint rejects invalid auth, origin and operation before any database write', async () => {
  const endpoint = endpointHarness();
  assert.equal((await endpoint.request({ operation: 'save_entry', record: food() }, 'bad')).status, 401);
  assert.equal((await endpoint.request({ operation: 'save_entry', record: food() }, 'A', 'https://unexpected.example')).status, 403);
  assert.equal((await endpoint.request({ operation: 'arbitrary_sql', record: food() })).status, 400);
  assert.equal((await endpoint.request({ operation: '__proto__', record: food() })).status, 400);
  assert.equal(endpoint.state.operations.length, 0);
});

test('endpoint derives ownership from verified token, isolates same-id upserts and scoped deletes', async () => {
  const endpoint = endpointHarness();
  const a = await endpoint.request({ operation: 'save_entry', record: food({ user_id: USER_B }) });
  assert.equal(a.status, 200); assert.equal(a.body.record.user_id, USER_A);
  await endpoint.request({ operation: 'save_entry', record: food({ name: 'Other account sample' }) }, 'B');
  assert.equal(endpoint.state.tables.nutrition_entries.length, 2);
  await endpoint.request({ operation: 'save_entry', record: food({ calories: 320 }) });
  assert.equal(endpoint.state.tables.nutrition_entries.length, 2);
  const deletion = await endpoint.request({ operation: 'delete_entry', id: ID });
  assert.equal(deletion.status, 200); assert.equal(deletion.body.deleted, true);
  assert.equal(endpoint.state.tables.nutrition_entries.length, 1);
  assert.equal(endpoint.state.tables.nutrition_entries[0].user_id, USER_B);
  assert.equal((await endpoint.request({ operation: 'delete_entry', id: ID })).status, 200);
});

test('endpoint shares validation, bounds request size and keeps setup errors explicit', async () => {
  const endpoint = endpointHarness();
  assert.equal((await endpoint.request({ operation: 'save_entry', record: food({ calories: -1 }) })).status, 400);
  assert.equal((await endpoint.request({ operation: 'save_targets', record: { water_oz: 0.001 } })).status, 400);
  assert.equal((await endpoint.request({ operation: 'save_entry', record: food({ name: 'x'.repeat(20000) }) })).status, 400);
  assert.equal(endpoint.state.operations.length, 0);
  endpoint.state.error = { code: '42P01', message: 'Never return database internals' };
  const result = await endpoint.request({ operation: 'save_entry', record: food() });
  assert.equal(result.status, 503); assert.equal(result.body.code, 'NOT_CONFIGURED');
  assert.ok(!JSON.stringify(result.body).includes('internals'));
});
