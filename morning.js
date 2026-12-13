/* Health OS · Morning Movement
   Generic starter content. Personal check-ins stay in the user's session record.
   No wearable score changes the selected mode or unlocks a harder exercise. */
(() => {
"use strict";
const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[char]));
const REFERENCES = {
  crawl: { title: "LeoMoves · crawling tutorial", url: "https://www.youtube.com/watch?v=i5Y170IVxdc&t=192s" },
  wrists: { title: "LeoMoves · wrist preparation", url: "https://www.youtube.com/watch?v=Ma6DqtRUZPk" },
  mobility: { title: "LeoMoves · morning mobility", url: "https://www.youtube.com/watch?v=Y0OfTlcd8Ww" },
  beginner: { title: "LeoMoves · beginner movements", url: "https://www.youtube.com/watch?v=ZI2vTZWa2Ps" },
  push: { title: "LeoMoves · push-up progressions", url: "https://www.youtube.com/watch?v=NAFJXRp16fI" },
  strength: { title: "ACSM · resistance training guidance", url: "https://acsm.org/resistance-training-guidelines-update-2026/" },
  lymph: { title: "UCLA Health · lymphatic drainage explained", url: "https://www.uclahealth.org/news/article/lymphatic-drainage-massage-separating-fact-fiction" }
};
const movement = (id, name, modality, cues, easier, reference, equipment = "No equipment") => ({
  id, name, modality, category: "calisthenics", equipment, images: [], cues,
  instructions: [...cues, ...(easier ? [`Easier option: ${easier}`] : []), "Use a comfortable range. Stop or modify if a movement causes pain or control changes."],
  variation_note: easier || "", media_source: "Health OS coaching; linked learning reference",
  source_url: REFERENCES[reference]?.url || "", is_custom: false
});
const CATALOGUE = [
  movement("gm_breathing", "Comfortable breathing", "duration", ["Sit or lie comfortably; take about five unforced breaths with gentle lower-rib movement.", "Breathe normally between them. Avoid breath holds or forced deep breathing."], "Stay seated and breathe normally.", "lymph"),
  movement("gm_arm_shoulder_sequence", "Arms and shoulders", "duration", ["Gently roll the shoulders, sweep the arms and open and close the hands.", "Keep the neck relaxed and the range comfortable."], "Make smaller arm movements while seated.", "mobility"),
  movement("gm_seated_ankle_movement", "Seated ankle movement", "duration", ["Point and flex both ankles, then make small comfortable circles.", "Keep the movement unforced."], "Use a smaller range.", "mobility", "Stable chair"),
  movement("gm_easy_walk", "Easy walking or marching", "duration", ["Use comfortable steps and relaxed arm swings.", "Keep an easy conversational pace."], "Shorten the steps or use comfortable seated marching.", "lymph"),
  movement("gm_wrist_rocks", "Light wrist rocks", "duration", ["With hands on a wall or fixed counter, shift a little weight into the palms and back.", "About 6–8 easy rocks within the minute; the rest is for settling and changing position."], "Unloaded wrist circles and hand opening.", "wrists", "Wall or fixed counter"),
  movement("gm_wrist_unloaded", "Unloaded wrist movement", "duration", ["Make small wrist circles, then open and close the hands.", "Keep the forearms relaxed and the motion comfortable."], "Reduce the range.", "wrists"),
  movement("gm_spinal_mobility", "Cat-cow and upper-back turns", "duration", ["Move through four gentle cat-cow cycles, then turn the upper back twice each side.", "Use the rest of the minute to settle and change position."], "Seated spinal movement and trunk turns.", "mobility", "Comfortable floor surface"),
  movement("gm_seated_spinal", "Seated spine and upper-back turns", "duration", ["Sit comfortably, gently round and lengthen the spine, then turn the trunk each way.", "Keep both feet supported; do not force the range."], "Make each movement smaller.", "mobility", "Stable chair"),
  movement("gm_supported_hip_switch", "Supported hip switches", "duration", ["With knees bent and hands behind for support, move the knees slowly side to side for 4–6 total switches.", "Adjust the feet and range; never force a planted knee to twist."], "Small seated hip movements.", "beginner", "Comfortable floor surface"),
  movement("gm_seated_hip", "Seated hip movement", "duration", ["Sit with feet supported and gently move one knee outward, then back, within a small comfortable range.", "Let the foot reposition; avoid twisting through a planted knee."], "Reduce the movement or leave it out if uncomfortable.", "beginner", "Stable chair"),
  movement("gm_split_stance_reach", "Split-stance reach", "duration", ["Hold a fixed support, gently tuck the pelvis and reach overhead without arching the lower back.", "Spend about 20 seconds each side, with time to change sides."], "Shorten the stance and keep the reach lower.", "mobility", "Fixed support"),
  movement("gm_lateral_shift", "Supported lateral shift", "duration", ["With feet comfortably wide, slowly shift the hips to one side and then the other.", "Use about four shifts each side within the minute."], "Keep both knees softly bent and the shift shallow.", "mobility", "Fixed support"),
  movement("gm_ankle_rocks", "Gentle ankle rocks", "duration", ["On level ground, move the knee slightly forward while keeping the heel down.", "About six comfortable rocks each side; do not force a stretch."], "Seated ankle movement.", "mobility", "Level ground and optional fixed support"),
  movement("gm_incline_pushup", "Incline push-up", "sets_reps", ["Use a fixed counter or sturdy bench and keep the body in one line.", "Lower and press smoothly, finishing with about 2–3 good repetitions left."], "Use a higher support or a wall.", "push", "Fixed counter or sturdy bench"),
  movement("gm_wall_pushup", "Wall push-up", "sets_reps", ["Place the palms on a wall, step back comfortably and keep the body aligned.", "Bend the elbows and press smoothly, leaving 2–3 good repetitions in reserve."], "Stand closer to the wall.", "push", "Wall"),
  movement("gm_bodyweight_row", "Row with a familiar setup", "sets_reps", ["Use securely installed rings or a suitable bar, or a familiar supported dumbbell or gym row.", "Pull with control and leave 2–3 good repetitions in reserve."], "Use a more upright angle or lighter resistance.", "strength", "Secure pulling setup; no improvised door or furniture anchors"),
  movement("gm_supported_split_squat", "Supported split squat", "sets_reps", ["Hold a fixed support and keep the front foot grounded.", "Lower through a comfortable range, leaving 2–3 good repetitions in reserve."], "Supported chair sit-to-stand.", "strength", "Fixed support"),
  movement("gm_chair_stand", "Supported chair sit-to-stand", "sets_reps", ["Use a stable chair and hand support as needed; plant the feet comfortably.", "Stand and sit smoothly, keeping the movement controlled."], "Use more hand support or a higher stable seat.", "strength", "Stable chair and fixed support"),
  movement("gm_dead_bug", "Dead bug", "sets_reps", ["Lying on the back, slowly reach one arm and the opposite leg away.", "Keep breathing and stop when the trunk no longer stays quiet."], "Short heel slide with arms still.", "", "Comfortable floor surface"),
  movement("gm_heel_slide", "Short heel slide", "sets_reps", ["Lie on the back with knees bent and arms resting by the sides.", "Slide one heel a short distance away, then return while keeping the trunk quiet and breathing."], "Shorten the slide.", "", "Comfortable floor surface"),
  movement("gm_knees_down_crawl", "Knees-down crawl", "intervals", ["On a padded surface, use small opposite-hand and opposite-knee steps.", "Move for 15–20 seconds, then rest for the remainder of the minute."], "Stationary quadruped weight shifts or standing cross-body reaches.", "crawl", "Padded floor surface"),
  movement("gm_standing_cross_reach", "Standing cross-body reach", "intervals", ["While standing comfortably, reach one hand gently across the body, then switch.", "Keep the trunk controlled and rest for the remainder of the minute."], "Use a smaller reach while seated.", "crawl"),
  movement("gm_supported_half_kneel_stand", "Supported half-kneel-to-stand", "sets_reps", ["Hold a fixed support, place one foot flat ahead and rise smoothly.", "Lower with control; do 1–2 each side, then rest for the remainder of the minute."], "Supported chair sit-to-stand: 2–4 total repetitions.", "beginner", "Fixed support and knee padding"),
  movement("gm_standing_movement_link", "Standing movement link", "duration", ["Link a standing reach, supported shallow squat, stand, then side step with a comfortable reach.", "Move slowly and pause as useful; smooth transitions are the goal."], "Use a chair rise or omit the squat.", "", "Fixed support")
];
const byId = new Map(CATALOGUE.map(exercise => [exercise.id, exercise]));
const MODES = {
  recovery: { name: "Recovery", time: "12 min", summary: "Breathing, circulation and comfortable mobility.", detail: "Your gentle foundation, with a minute to record how you feel." },
  skill: { name: "Skill", time: "20 min", summary: "Build control with easy movement practice.", detail: "Foundation + three easy skill rounds + a standing movement link." },
  strength: { name: "Strength", time: "25–30 min", summary: "Push, pull, legs and trunk — at a manageable dose.", detail: "Foundation + four strength movements. Count these sets within your existing training week." }
};
const state = { mode: "recovery", readiness: "usual", gentle: true, sets: 1, pull: "none", push: "wall", legs: "chair", core: "heel", message: "", starting: false };
const root = () => document.getElementById("morning");
function item(id, prescription, note = "", extra = {}) {
  const exercise = byId.get(id);
  return { exercise_id: id, name: exercise.name, modality: exercise.modality, prescription, note, ...extra };
}
function blocks(config = state) {
  const warm = [item("gm_breathing", { duration_min: 1 }), item("gm_arm_shoulder_sequence", { duration_min: 1 }), item("gm_seated_ankle_movement", { duration_min: 1 }), item("gm_easy_walk", { duration_min: 2 })];
  const mobile = [
    config.gentle ? "gm_wrist_unloaded" : "gm_wrist_rocks",
    config.gentle ? "gm_seated_spinal" : "gm_spinal_mobility",
    config.gentle ? "gm_seated_hip" : "gm_supported_hip_switch",
    "gm_split_stance_reach", "gm_lateral_shift", config.gentle ? "gm_seated_ankle_movement" : "gm_ankle_rocks"
  ].map(id => item(id, { duration_min: 1 }, "One-minute slot includes comfortable movement, rest and transitions. You can shorten or skip it."));
  const result = [{ name: "Breathe & circulate", time: "5 min", items: warm }, { name: "Move with control", time: "6 min", items: mobile }];
  if (config.mode === "skill") {
    const practice = [];
    for (let round = 1; round <= 3; round++) {
      practice.push(item(config.gentle ? "gm_standing_cross_reach" : "gm_knees_down_crawl", { intervals: 1, work_s: 15, recovery_s: 45 }, `Round ${round} of 3. Use an easy 3–5 out of 10 effort.`, { name: `${config.gentle ? "Standing cross-body reach" : "Knees-down crawl"} · round ${round}` }));
      practice.push(item(config.gentle ? "gm_chair_stand" : "gm_supported_half_kneel_stand", { sets: 1, reps: config.gentle ? 2 : 1, ...(config.gentle ? {} : { side: "each" }), rest_s: 40 }, `Round ${round} of 3. ${config.gentle ? "2–4 total reps" : "1–2 reps each side"}; rest for the remainder of the minute.`, { name: `${config.gentle ? "Chair sit-to-stand" : "Half-kneel-to-stand"} · round ${round}` }));
    }
    result.push({ name: "Practice & link", time: "8 min", items: [...practice, item("gm_standing_movement_link", { duration_min: 2 })] });
  }
  if (config.mode === "strength") {
    const rounds = config.sets === 2 ? 2 : 1;
    result.push({ name: "Strength practice", time: "12–17 min", items: [
      item(config.push === "wall" ? "gm_wall_pushup" : "gm_incline_pushup", { sets: rounds, reps: 6, rest_s: 60 }, "Start at 6 reps; work within 6–10 while keeping 2–3 good reps in reserve."),
      item("gm_bodyweight_row", { sets: rounds, reps: 8, rest_s: 90 }, config.pull === "available" ? "Use 8–12 controlled reps with a suitable familiar setup; record the setup and load." : "Deferred to a suitable gym or home pulling setup. No completion credit until performed.", { deferred: config.pull !== "available" }),
      item(config.legs === "chair" ? "gm_chair_stand" : "gm_supported_split_squat", { sets: rounds, reps: 5, ...(config.legs === "chair" ? {} : { side: "each" }), rest_s: 60 }, `${config.legs === "chair" ? "5–8 total reps" : "5–8 reps each side"}, leaving 2–3 good reps in reserve.`),
      item(config.core === "heel" ? "gm_heel_slide" : "gm_dead_bug", { sets: rounds, reps: 4, side: "each", rest_s: 90 }, "4–6 each side. Finish when breathing or trunk control changes; floor access is required.")
    ] });
    result.push({ name: "Easy finish", time: "1 min", items: [item("gm_easy_walk", { duration_min: 1 })] });
  }
  return result;
}
function dose(entry) {
  const prescription = entry.prescription;
  if (entry.deferred) return "Deferred · pull at a suitable setup";
  if (entry.modality === "duration") return `${prescription.duration_min} min`;
  if (entry.modality === "intervals") return `${prescription.work_s}s easy · ${prescription.recovery_s}s rest`;
  return `${prescription.sets} × ${prescription.reps}${prescription.side === "each" ? " each side" : ""}`;
}
function referenceLink(reference) { return `<a href="${esc(reference.url)}" target="_blank" rel="noopener noreferrer">${esc(reference.title)} <span aria-hidden="true">↗</span></a>`; }
function previewEntry(entry) {
  const exercise = byId.get(entry.exercise_id);
  return `<details class="mm-exercise"><summary><span>${esc(entry.name)}</span><small>${esc(dose(entry))}</small></summary><div class="mm-exercise-body"><ul>${exercise.cues.map(cue => `<li>${esc(cue)}</li>`).join("")}</ul>${entry.note ? `<p>${esc(entry.note)}</p>` : ""}${exercise.variation_note ? `<p><b>Easier option:</b> ${esc(exercise.variation_note)}</p>` : ""}${exercise.source_url ? `<a href="${esc(exercise.source_url)}" target="_blank" rel="noopener noreferrer">Learning reference ↗</a>` : ""}</div></details>`;
}
function keepDetails(el) { return new Set([...el.querySelectorAll("details[id][open]")].map(details => details.id)); }
function render() {
  const el = root(); if (!el) return;
  const open = keepDetails(el), mode = MODES[state.mode], routineBlocks = blocks();
  const active = window.Workout?.activeSession?.();
  el.innerHTML = `<div class="mm-heading"><div><div class="mm-eyebrow">YOUR DAILY PRACTICE</div><h2>Morning Movement</h2></div><span class="mm-badge">Start gently</span></div>
    <p class="mm-intro">Breathing · mobility · calisthenics</p>
    <div class="mm-modes" role="group" aria-label="Morning session mode">${Object.entries(MODES).map(([key, value]) => `<button type="button" data-mm-mode="${key}" aria-pressed="${state.mode === key}" class="${state.mode === key ? "selected" : ""}"><b>${value.name}</b><span>${value.time}</span></button>`).join("")}</div>
    <div class="mm-selected"><h3>${esc(mode.summary)}</h3><p>${esc(mode.detail)}</p></div>
    <div class="mm-action"><button class="mm-start" type="button" data-mm-action="${active ? "resume" : "start"}" ${state.starting ? "disabled" : ""}>${active ? "Resume current workout" : state.starting ? "Opening…" : `Start ${mode.name.toLowerCase()}`}<span aria-hidden="true">→</span></button><p>${active ? `“${esc(active.name)}” is still open. Finish or discard it before starting another.` : state.mode === "strength" && state.pull === "none" ? "Pull stays deferred. This home strength session remains partial until that work is logged." : "Log each step in your workout tracker."}</p></div>
    <p class="mm-message" role="status" aria-live="polite">${esc(state.message)}</p>
    <details class="mm-disclosure" id="mm-adjust"><summary><span>Adjust for today</span><small>${state.gentle ? "Gentle options" : "Floor options"}${state.mode === "strength" ? ` · ${state.sets} work set${state.sets > 1 ? "s" : ""}` : ""}</small></summary><div class="mm-settings">
      <label>How do you feel?<select data-mm-setting="readiness"><option value="usual" ${state.readiness === "usual" ? "selected" : ""}>Usual energy and comfortable movement</option><option value="tired" ${state.readiness === "tired" ? "selected" : ""}>Tired, sore or training hard later</option><option value="symptoms" ${state.readiness === "symptoms" ? "selected" : ""}>New or increased joint discomfort</option></select></label>
      <label>Mobility and skill version<select data-mm-setting="gentle"><option value="true" ${state.gentle ? "selected" : ""}>Gentle — seated mobility and standing skill</option><option value="false" ${!state.gentle ? "selected" : ""}>Floor — hand support and kneeling are comfortable</option></select></label>
      ${state.mode === "strength" ? `<label>Strength dose<select data-mm-setting="sets"><option value="1" ${state.sets === 1 ? "selected" : ""}>1 work set — introductory dose</option><option value="2" ${state.sets === 2 ? "selected" : ""}>2 work sets — if already well tolerated</option></select></label>
      <label>Pulling setup<select data-mm-setting="pull"><option value="none" ${state.pull === "none" ? "selected" : ""}>Defer pull — no suitable setup here</option><option value="available" ${state.pull === "available" ? "selected" : ""}>I have a secure, familiar row setup</option></select></label>
      <label>Push variation<select data-mm-setting="push"><option value="wall" ${state.push === "wall" ? "selected" : ""}>Wall push-up</option><option value="incline" ${state.push === "incline" ? "selected" : ""}>Incline push-up</option></select></label>
      <label>Leg variation<select data-mm-setting="legs"><option value="chair" ${state.legs === "chair" ? "selected" : ""}>Supported chair sit-to-stand</option><option value="split" ${state.legs === "split" ? "selected" : ""}>Supported split squat</option></select></label>
      <label>Trunk variation · floor required<select data-mm-setting="core"><option value="heel" ${state.core === "heel" ? "selected" : ""}>Short heel slide</option><option value="dead" ${state.core === "dead" ? "selected" : ""}>Dead bug</option></select></label>` : ""}
      <p class="mm-setting-note">Choose comfortable movements and follow any existing rehabilitation guidance. Check how you feel the next morning before increasing the dose.</p></div></details>
    ${state.readiness !== "usual" ? `<div class="mm-guidance" role="status">${state.readiness === "tired" ? "Recovery is a good option today. Keep the session easy and consider the rest of your training." : "Use only comfortable movement. Skip painful exercises; persistent swelling, limping or recurring pain needs a clinician's review."}${state.mode !== "recovery" ? '<button type="button" data-mm-mode="recovery">Use Recovery</button>' : ""}</div>` : ""}
    <details class="mm-disclosure" id="mm-preview"><summary><span>Preview your routine</span><small>${routineBlocks.length} blocks · tap for exercises</small></summary><div class="mm-preview">${routineBlocks.map(block => `<div class="mm-block"><div class="mm-block-heading"><h4>${esc(block.name)}</h4><span>${esc(block.time)}</span></div>${block.items.map(previewEntry).join("")}</div>`).join("")}<p class="mm-setting-note">Time estimates include rest and transitions. Record what you actually do; the listed quantities are starting targets.</p></div></details>
    <details class="mm-disclosure mm-learn" id="mm-learn"><summary><span>Learn & progress</span><small>Technique, sources and weekly rhythm</small></summary><div class="mm-learn-body"><h4>A flexible weekly rhythm</h4><p>Start with gentle daily movement. If it fits your existing training, use two nonconsecutive Strength sessions, two easy Skill sessions and Recovery on the other days. Strength work counts toward your weekly gym volume.</p><h4>Earn the next step</h4><p>Keep the first week to one strength set. Consider one small change after at least two comfortable, controlled exposures with no meaningful increase in next-morning symptoms. The calendar and a wearable score do not unlock harder skills.</p><h4>Circulation and mobility</h4><p>Gentle movement supports normal circulation. This sequence is not a treatment for lymphedema or a “detox” routine.</p><div class="mm-links">${Object.values(REFERENCES).map(referenceLink).join("")}</div><p class="mm-setting-note">Original Health OS starter routine informed by these references. LeoMoves links are learning resources, not exact demonstrations of every prescribed variation. Public descriptions and chapters informed the plan; full video technique was not assessed.</p></div></details>`;
  open.forEach(id => { const details = document.getElementById(id); if (details) details.open = true; });
}
function getRoutine(config = state) {
  const mode = MODES[config.mode] || MODES.recovery;
  return { name: `Morning Movement · ${mode.name}`, items: blocks(config).flatMap(block => block.items), note: `Morning Movement v1 · ${mode.name}. Check-in: ${config.readiness === "tired" ? "tired or other demanding training" : config.readiness === "symptoms" ? "increased discomfort" : "usual"}. ${config.gentle ? "Gentle mobility/skill options." : "Floor mobility/skill options."}${config.mode === "strength" ? ` ${config.sets} strength set(s). ${config.pull === "none" ? "Pull deferred; keep incomplete until performed." : "Suitable pulling setup available."}` : ""}` };
}
async function onClick(event) {
  const button = event.target.closest("button"); if (!button || !root()?.contains(button)) return;
  if (button.dataset.mmMode && MODES[button.dataset.mmMode]) { state.mode = button.dataset.mmMode; state.message = ""; render(); root().querySelector(`[data-mm-mode="${state.mode}"]`)?.focus({ preventScroll: true }); return; }
  if (button.dataset.mmAction === "resume") { if (!window.Workout?.resumeActive()) { state.message = "Finish editing your plan in Fitness before resuming the current workout."; render(); } return; }
  if (button.dataset.mmAction !== "start" || state.starting) return;
  state.starting = true; state.message = ""; render();
  try {
    const result = await window.Workout?.startRoutine(getRoutine());
    if (!result?.ok) state.message = result?.reason === "active" ? "A workout is already open. Resume it before starting another." : result?.reason === "editing" ? "Finish editing your plan or history entry in Fitness, then start your morning session." : "The workout tracker is unavailable. Reconnect and try again; your existing plan is unchanged.";
  } catch { state.message = "Couldn't open the tracker. Please reconnect and try again."; }
  finally { state.starting = false; render(); }
}
function onChange(event) {
  const field = event.target.closest("[data-mm-setting]"); if (!field || !root()?.contains(field)) return;
  const key = field.dataset.mmSetting;
  state[key] = key === "sets" ? (field.value === "2" ? 2 : 1) : key === "gentle" ? field.value === "true" : field.value;
  state.message = ""; render(); root().querySelector(`[data-mm-setting="${key}"]`)?.focus({ preventScroll: true });
}
let bound = false;
function init() {
  if (!root()) return;
  window.Workout?.registerExercises(CATALOGUE);
  if (!bound) { root().addEventListener("click", onClick); root().addEventListener("change", onChange); window.addEventListener("healthos:workout-ready", render); window.addEventListener("healthos:workout-change", render); bound = true; }
  render();
}
window.Morning = { init, getRoutine, catalogue: CATALOGUE };
init();
})();
