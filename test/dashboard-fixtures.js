/* Synthetic fixtures for preview_server.py only. No user records or production writes.
   Load after mock_sb.js and before the dashboard's inline script.
   ?empty=1 exercises the no-WHOOP-data state; ?offline=1 starts with failed mock saves.
   ?nutritionEmpty=1 clears sample nutrition; ?nutritionSetup=1 models a missing backend. */
(() => {
  "use strict";
  if (!window.MOCK || !window.supabase) throw new Error("Preview requires the local Supabase mock.");
  const params = new URLSearchParams(location.search);
  const sampleTables = window.MOCK.tables;
  const end = new Date(); end.setUTCHours(12, 0, 0, 0);
  const msHour = 3600000;
  const sampleDays = Array.from({ length: 190 }, (_, index) => {
    const stamp = new Date(end.getTime() - (189 - index) * 86400000);
    const day = stamp.toISOString().slice(0, 10);
    const wave = Math.sin(index * 0.59), slow = Math.sin(index * 0.17);
    const rec = Math.round(69 + wave * 19 + slow * 8);
    const sleep = 7.4 + Math.sin(index * 0.47) * 0.65;
    return {
      day, start_at: day + "T00:00:00Z", end_at: day + "T23:59:59Z", tz_offset: "-08:00",
      recovery_score: rec, strain: +(10.5 + Math.cos(index * 0.79) * 3.8).toFixed(1),
      hrv_rmssd_ms: +(58 + wave * 7 + slow * 3).toFixed(1), rhr: +(56 - wave * 3).toFixed(1),
      respiratory_rate: +(14.2 + slow * 0.3).toFixed(1), spo2_pct: +(97.4 + wave * 0.5).toFixed(1),
      skin_temp_c: +(33.4 + slow * 0.18).toFixed(2),
      asleep_ms: Math.round(sleep * msHour), light_ms: Math.round(sleep * 0.53 * msHour),
      rem_ms: Math.round(sleep * 0.25 * msHour), sws_ms: Math.round(sleep * 0.22 * msHour),
      awake_ms: 17 * 60000, in_bed_ms: Math.round(sleep * msHour) + 17 * 60000,
      efficiency_pct: 96, performance_pct: Math.round(sleep / 8 * 100), consistency_pct: 82,
      need_baseline_ms: 7.5 * msHour, need_debt_ms: 0.2 * msHour,
      need_strain_ms: 0.3 * msHour, need_nap_ms: 0,
      bedtime_min: 300 + Math.round(slow * 35), waketime_min: 420 + Math.round(wave * 25),
      workout_count: index % 7 < 4 ? 1 : 0,
      recovery_7d: 69 + slow * 6, recovery_30d: 69,
      hrv_7d: 58 + slow * 3, hrv_30d: 58, rhr_7d: 56 - slow, rhr_30d: 56,
    };
  });
  // A clearly fabricated, stable latest sample makes visual review repeatable.
  Object.assign(sampleDays[sampleDays.length - 1], { recovery_score: 78, strain: 6.2, rhr: 55, hrv_rmssd_ms: 64 });
  const sampleVitals = sampleDays.map((row, index) => ({
    ...row,
    rhr_lo: 51, rhr_hi: 62, rhr_med: 56, rhr_status: "ok",
    hrv_lo: 45, hrv_hi: 73, hrv_med: 58, hrv_status: "ok",
    rr_lo: 13.4, rr_hi: 15.1, rr_med: 14.2, rr_status: "ok",
    spo2_lo: 95.8, spo2_hi: 99, spo2_med: 97.4, spo2_status: "ok",
    st_lo: 32.8, st_hi: 34, st_med: 33.4, st_status: "ok",
    overall: index === sampleDays.length - 6 ? "watch" : "ok", deviations: index === sampleDays.length - 6 ? 1 : 0,
    ...(index === sampleDays.length - 6 ? { rhr: 63, rhr_status: "watch" } : {}),
  }));
  const sampleActivities = sampleDays.filter(row => row.workout_count).map((row, index) => ({
    id: "preview-activity-" + index,
    start_at: row.day + "T17:00:00Z", end_at: row.day + "T17:45:00Z", tz_offset: "-08:00",
    sport_name: index % 2 ? "running" : "weightlifting", strain: 9 + index % 6,
    avg_hr: 125 + index % 16, max_hr: 157 + index % 17, kilojoule: 1150,
    score_state: "SCORED", zone_one_ms: 10 * 60000, zone_two_ms: 15 * 60000,
    zone_three_ms: 10 * 60000, zone_four_ms: 8 * 60000, zone_five_ms: 2 * 60000,
  }));
  sampleTables["whoop.daily_with_baselines"] = params.has("empty") ? [] : sampleDays;
  sampleTables["whoop.health_monitor"] = params.has("empty") ? [] : sampleVitals;
  sampleTables["whoop.workouts"] = params.has("empty") ? [] : sampleActivities;
  sampleTables["whoop.sync_log"] = [{ ran_at: end.toISOString(), ok: true }];
  sampleTables["whoop.settings"] = [{ id: 1, birth_date: "1985-01-15", sex: "male", steps_per_day: 8500, lean_mass_kg: 59, goals: ["strength", "longevity"] }];
  sampleTables["whoop.profile"] = [{ max_hr: 185, height_m: 1.78, weight_kg: 75 }];
  sampleTables["whoop.notes"] = [];
  sampleTables["whoop.chat_log"] = [];

  const demoExercises = [
    { id: "preview_squat", name: "Bodyweight squat", category: "calisthenics", modality: "sets_reps", cues: ["Use a comfortable depth.", "Stand smoothly with balanced feet."] },
    { id: "preview_pushup", name: "Incline push-up", category: "calisthenics", modality: "sets_reps", cues: ["Use a secure elevated surface.", "Keep a straight line through your trunk."] },
    { id: "preview_walk", name: "Easy walk", category: "recovery", modality: "duration", cues: ["Keep a comfortable pace.", "Breathe easily."] },
  ];
  sampleTables["public.training_exercises"] = demoExercises.map(item => ({ ...item, images: [], instructions: item.cues, primary_muscles: [], equipment: "bodyweight", media_source: "Synthetic preview", is_custom: false }));
  if (!sampleTables["public.training_templates"].length) {
    sampleTables["public.training_templates"] = [{
      id: "22222222-2222-4222-8222-222222222222", user_id: "11111111-1111-4111-8111-111111111111",
      name: "Sample strength", weekdays: [0, 1, 2, 3, 4, 5, 6], position: 0, is_example: true,
      archived: false, created_at: end.toISOString(), notes: "Synthetic preview plan. Edit freely; nothing goes to the live database.",
      items: demoExercises.map(item => ({ exercise_id: item.id, name: item.name, modality: item.modality,
        prescription: item.modality === "duration" ? { duration_min: 3 } : { sets: 2, reps: 8, rest_s: 60 }, note: "Sample data" })),
    }];
  }
  // Nutrition values are fabricated examples, never copied from reference screenshots.
  // Keep this independent of WHOOP's cycle dates: a diary uses local calendar days.
  const previewUser = "11111111-1111-4111-8111-111111111111";
  const diaryDay = (offset = 0) => {
    const day = new Date(); day.setHours(12, 0, 0, 0); day.setDate(day.getDate() + offset);
    return [day.getFullYear(), String(day.getMonth() + 1).padStart(2, "0"), String(day.getDate()).padStart(2, "0")].join("-");
  };
  const sampleFood = (offset, patch = {}) => ({
    id: crypto.randomUUID(), user_id: previewUser, day: diaryDay(offset), kind: "food", status: "logged",
    meal: "breakfast", name: "Sample breakfast", portion: "1 bowl", calories: 420,
    protein_g: 24, carbs_g: 58, fat_g: 10, water_oz: null,
    created_at: end.toISOString(), updated_at: end.toISOString(), ...patch,
  });
  if (!Object.hasOwn(sampleTables, "public.nutrition_entries")) {
    const foods = [-6, -5, -3, -2, -1].map((offset, index) => sampleFood(offset, {
      name: "Sample daily log", portion: "Daily entries", calories: 1750 + index * 120,
      protein_g: index === 4 ? null : 100 + index * 9, carbs_g: 180 + index * 13, fat_g: 62 + index * 4,
    }));
    foods.push(sampleFood(0));
    foods.push(sampleFood(0, { meal: "lunch", name: "Sample grain bowl", portion: "1 bowl", calories: 610, protein_g: 32, carbs_g: 78, fat_g: 19 }));
    foods.push(sampleFood(0, { meal: "snacks", name: "Sample fruit snack", portion: "1 serving", calories: 160, protein_g: 3, carbs_g: 27, fat_g: 5 }));
    foods.push(sampleFood(0, { status: "planned", meal: "dinner", name: "Sample evening meal", portion: "1 plate", calories: 540, protein_g: 36, carbs_g: 55, fat_g: 18 }));
    foods.push(sampleFood(1, { status: "planned", meal: "lunch", name: "Sample packed lunch", portion: "1 serving", calories: 490, protein_g: 28, carbs_g: 60, fat_g: 15 }));
    const water = [-6, -5, -3, -1, 0].map((offset, index) => sampleFood(offset, {
      kind: "water", meal: null, name: "Water", portion: "", calories: null, protein_g: null, carbs_g: null, fat_g: null, water_oz: 32 + index * 8,
    }));
    sampleTables["public.nutrition_entries"] = [...foods, ...water];
  }
  if (!Object.hasOwn(sampleTables, "public.nutrition_meals")) {
    sampleTables["public.nutrition_meals"] = [
      { id: "44444444-4444-4444-8444-444444444444", user_id: previewUser, name: "Sample breakfast bowl", portion: "1 bowl", calories: 420, protein_g: 24, carbs_g: 58, fat_g: 10, created_at: end.toISOString(), updated_at: end.toISOString() },
      { id: "55555555-5555-4555-8555-555555555555", user_id: previewUser, name: "Sample lunch plate", portion: "1 plate", calories: 560, protein_g: 34, carbs_g: 64, fat_g: 17, created_at: end.toISOString(), updated_at: end.toISOString() },
    ];
  }
  if (!Object.hasOwn(sampleTables, "public.nutrition_targets")) {
    sampleTables["public.nutrition_targets"] = [{ user_id: previewUser, calories: 2300, protein_g: 150, carbs_g: 270, fat_g: 70, water_oz: 88, updated_at: end.toISOString() }];
  }
  if (params.has("nutritionEmpty")) {
    for (const table of ["nutrition_entries", "nutrition_meals", "nutrition_targets"]) sampleTables["public." + table] = [];
  }
  window.MOCK.nutritionMissing = params.has("nutritionSetup");
  window.MOCK.fail = params.has("offline");

  // The SDK is absent and the response CSP uses connect-src 'none'. This extra
  // guard makes an accidental real API request fail immediately and explicitly.
  const localFetch = window.fetch.bind(window);
  window.fetch = (resource, options) => {
    const url = new URL(typeof resource === "string" ? resource : resource.url, location.href);
    if (url.origin !== location.origin) return Promise.reject(new Error("Remote API calls are disabled in the sample-data preview."));
    return localFetch(resource, options);
  };
  const previewClientFactory = window.supabase.createClient;
  window.supabase.createClient = () => {
    const client = previewClientFactory();
    client.auth.updateUser = async () => ({ error: { message: "Account changes are disabled in preview." } });
    client.auth.signInWithOtp = client.auth.signInWithPassword = async () => ({ error: { message: "Sign-in is disabled in preview." } });
    return client;
  };

  document.addEventListener("DOMContentLoaded", () => {
    document.body.dataset.preview = "true";
    const style = document.createElement("style");
    style.textContent = ".preview-notice{display:flex;justify-content:center;align-items:center;gap:12px;flex-wrap:wrap;padding:7px 12px;background:#33280e;color:#ffe0a0;font:11px/1.4 system-ui}.preview-notice button{font:inherit;padding:5px 8px;background:transparent;border:1px solid #7c6230;color:inherit;border-radius:5px;cursor:pointer}.preview-notice strong{letter-spacing:.02em}body[data-preview] #askBtn{display:none!important}@media print{.preview-notice button{display:none}.preview-notice{display:block!important;color:#000;background:#fff;border:1px solid #000}}";
    document.head.appendChild(style);
    const notice = document.createElement("div");
    notice.className = "preview-notice";
    notice.setAttribute("role", "note");
    notice.innerHTML = '<strong>Preview · sample data</strong><span>No live account connection</span><button type="button" id="previewNetwork">Simulate offline</button><button type="button" id="previewReset">Reset preview</button><button type="button" id="previewPrint">Print layout</button>';
    document.body.prepend(notice);
    const networkButton = notice.querySelector("#previewNetwork");
    const networkLabel = () => { networkButton.textContent = window.MOCK.fail ? "Restore mock connection" : "Simulate offline"; };
    networkLabel();
    networkButton.onclick = () => { window.MOCK.fail = !window.MOCK.fail; networkLabel(); if (!window.MOCK.fail) window.dispatchEvent(new Event("online")); };
    notice.querySelector("#previewReset").onclick = () => {
      for (const key of Object.keys(localStorage)) if (key === "MOCK_DB" || key.startsWith("hos.")) localStorage.removeItem(key);
      location.reload();
    };
    // Apply the app's own print-only CSS for a deterministic visual check where
    // browser automation cannot open the native print dialog. Reload to exit.
    notice.querySelector("#previewPrint").onclick = () => {
      if (params.has("empty")) return;
      window.buildReport();
      const printRules = [];
      for (const sheet of document.styleSheets) {
        try {
          for (const rule of sheet.cssRules) {
            if (rule.media?.mediaText === "print") printRules.push([...rule.cssRules].map(child => child.cssText).join("\n"));
          }
        } catch { /* Cross-origin font CSS has no application print rules. */ }
      }
      const printStyle = document.createElement("style");
      printStyle.textContent = printRules.join("\n");
      document.head.appendChild(printStyle);
      document.body.dataset.printPreview = "true";
      window.scrollTo(0, 0);
    };
    const signout = document.getElementById("signout");
    if (signout) { signout.disabled = true; signout.title = "No live account is connected in preview."; }
    const askForm = document.getElementById("askForm");
    if (askForm) askForm.addEventListener("submit", event => { event.preventDefault(); event.stopImmediatePropagation(); }, true);
  });
})();
