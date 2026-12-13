// Owner-scoped manual Nutrition writes. The browser has SELECT only; service-role
// credentials stay in this function. A verified caller identity supplies every user_id.
import { createClient } from "npm:@supabase/supabase-js@2";
// Use the exact client validator on the server as well. This dependency has no I/O
// at import time; Supabase bundles the local file with this function on deployment.
import "../../../nutrition-data.js";

type RecordInput = Record<string, unknown>;
const model = (globalThis as unknown as { NutritionData: {
  validateId: (value: unknown) => string;
  validateEntry: (value: unknown) => RecordInput;
  validateMeal: (value: unknown) => RecordInput;
  validateTargets: (value: unknown) => RecordInput;
} }).NutritionData;
const ALLOWED_ORIGINS = ["https://toledopersonal.github.io"];
const MAX_BYTES = 16384;
const env = (key: string) => {
  const value = Deno.env.get(key);
  if (!value) throw new Error("Nutrition backend configuration is missing.");
  return value;
};
const admin = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
  db: { schema: "public" }, auth: { persistSession: false, autoRefreshToken: false }
});

async function limitedJson(req: Request) {
  if (!req.body) throw new Error("A request body is required.");
  const reader = req.body.getReader(), chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const next = await reader.read();
    if (next.done) break;
    length += next.value.byteLength;
    if (length > MAX_BYTES) { await reader.cancel(); throw new Error("The nutrition entry is too large."); }
    chunks.push(next.value);
  }
  const joined = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { joined.set(chunk, offset); offset += chunk.byteLength; }
  return JSON.parse(new TextDecoder().decode(joined));
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin") || "";
  const headers: Record<string, string> = {
    "Content-Type": "application/json", "Cache-Control": "no-store", "Vary": "Origin",
    "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS"
  };
  if (ALLOWED_ORIGINS.includes(origin)) headers["Access-Control-Allow-Origin"] = origin;
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
  if (origin && !ALLOWED_ORIGINS.includes(origin)) return reply({ error: "FORBIDDEN", message: "This origin is not allowed." }, 403);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return reply({ error: "METHOD", message: "Use POST." }, 405);
  const auth = req.headers.get("authorization") || "";
  if (!/^Bearer\s+\S+$/i.test(auth)) return reply({ error: "AUTH_REQUIRED", code: "AUTH_REQUIRED", message: "Please sign in again to use Nutrition." }, 401);
  const token = auth.replace(/^Bearer\s+/i, "");
  let caller;
  try {
    const { data, error: authError } = await admin.auth.getUser(token);
    if (authError || !data.user) return reply({ error: "AUTH_REQUIRED", code: "AUTH_REQUIRED", message: "Please sign in again to use Nutrition." }, 401);
    caller = data.user.id;
  } catch { return reply({ error: "AUTH_REQUIRED", code: "AUTH_REQUIRED", message: "Please sign in again to use Nutrition." }, 401); }

  let body: { operation?: string; record?: unknown; id?: unknown };
  try {
    body = await limitedJson(req);
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("A valid request is required.");
  } catch { return reply({ error: "VALIDATION", code: "VALIDATION", message: "Send a valid nutrition entry smaller than 16 KB." }, 400); }

  const save = {
    save_entry: { table: "nutrition_entries", validate: model.validateEntry, conflict: "user_id,id" },
    save_meal: { table: "nutrition_meals", validate: model.validateMeal, conflict: "user_id,id" },
    save_targets: { table: "nutrition_targets", validate: model.validateTargets, conflict: "user_id" }
  };
  const remove = { delete_entry: "nutrition_entries", delete_meal: "nutrition_meals" };
  const op = body.operation;
  try {
    let result;
    if (op && Object.hasOwn(save, op)) {
      const spec = save[op as keyof typeof save];
      const record = spec.validate(body.record);
      // Composite ownership keys prevent a client UUID collision from moving or
      // overwriting another user's row, including during concurrent requests.
      result = await admin.from(spec.table).upsert({ ...record, user_id: caller }, { onConflict: spec.conflict }).select("*").single();
      if (!result.error) return reply({ record: result.data });
    } else if (op && Object.hasOwn(remove, op)) {
      const id = model.validateId(body.id);
      result = await admin.from(remove[op as keyof typeof remove]).delete().eq("user_id", caller).eq("id", id);
      if (!result.error) return reply({ id, deleted: true }); // Repeated deletes are idempotent.
    } else return reply({ error: "VALIDATION", code: "VALIDATION", message: "Choose a supported nutrition action." }, 400);
    if (["42P01", "PGRST205"].includes(String(result.error?.code || ""))) return reply({ error: "NOT_CONFIGURED", code: "NOT_CONFIGURED", message: "Nutrition storage is not connected yet." }, 503);
    // Do not echo database details or personal input into logs or responses.
    return reply({ error: "SAVE_FAILED", code: "SAVE_FAILED", message: "The change could not be saved. Your form is still here; please try again." }, 503);
  } catch (cause) {
    if ((cause as { code?: string })?.code === "VALIDATION") return reply({ error: "VALIDATION", code: "VALIDATION", message: (cause as Error).message }, 400);
    return reply({ error: "SAVE_FAILED", code: "SAVE_FAILED", message: "The change could not be saved. Your form is still here; please try again." }, 503);
  }
});
