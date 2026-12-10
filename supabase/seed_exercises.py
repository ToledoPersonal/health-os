#!/usr/bin/env python3
"""Build the exercise-catalogue seed for public.training_exercises.

Sources
- free-exercise-db (https://github.com/yuhonas/free-exercise-db) — Unlicense / public domain.
  Images are hot-linked from the jsDelivr mirror of that repo (see MEDIA_BASE in workout.js).
- Curated Health OS entries below (incline walk, intervals, Achilles-friendly mobility) with linked sources.

Usage:  python3 seed_exercises.py /path/to/exercises.json > 2026-12-09_training_seed.sql
Then run the SQL (it is split into chunks so each statement stays under the API size limits).
"""
import json, sys

ex = json.load(open(sys.argv[1]))

def cat_of(e):
    c = (e.get("category") or "").lower(); eq = (e.get("equipment") or "").lower(); name = e["name"].lower()
    if e["id"] in ("Walking_Treadmill",): return "incline_walk"
    if e["id"] in ("Running_Treadmill", "Jogging_Treadmill", "Trail_Running_Walking"): return "run"
    if "sprint" in name: return "sprint"
    if c == "stretching": return "mobility"
    if c == "plyometrics": return "plyometrics"
    if c == "cardio": return "cardio"
    if c in ("strength", "powerlifting", "olympic weightlifting", "strongman"):
        return "calisthenics" if eq in ("body only", "") and c == "strength" else "strength"
    return "other"

def modality_of(e, cat):
    if e["id"] == "Walking_Treadmill": return "treadmill"
    if e["id"] in ("Running_Treadmill", "Jogging_Treadmill", "Trail_Running_Walking"): return "duration"
    if cat == "sprint": return "intervals"
    if cat == "mobility": return "hold"
    if cat == "cardio": return "duration"
    if e["id"] in ("Plank", "Side_Bridge", "Farmers_Walk", "Wall_Sit") or "plank" in e["name"].lower() or "hold" in e["name"].lower(): return "hold"
    return "sets_reps"

# concise cues for the movements used in the example plan (and a few common ones)
CUES = {
    "Goblet_Squat": ["Elbows inside the knees at the bottom; chest tall", "Drive the floor apart and stand up through the mid-foot"],
    "Romanian_Deadlift": ["Push the hips back; the bar stays glued to the thighs", "Soft knees, flat back — stop when the hamstrings load, not when the bar hits the floor"],
    "Split_Squat_with_Dumbbells": ["Long stance; front shin stays roughly vertical", "Lower straight down until the back knee hovers, then drive through the front heel"],
    "Single_Leg_Glute_Bridge": ["Ribs down, squeeze the glute at the top — don't arch the back", "Keep the hips level; the non-working leg stays still"],
    "Plank": ["Squeeze glutes and quads; push the floor away", "Straight line ear–hip–ankle; breathe"],
    "Dead_Bug": ["Low back pressed into the floor the whole time", "Move slowly; exhale as the arm and opposite leg extend"],
    "Pushups": ["Hands under shoulders, elbows ~45° from the body", "Body rigid like a plank; chest touches first, not the hips"],
    "One-Arm_Dumbbell_Row": ["Pull the elbow toward the hip, not the shoulder", "Keep the torso still — no twisting to lift the weight"],
    "Dumbbell_Shoulder_Press": ["Ribs down, glutes tight; press straight up", "Finish with biceps by the ears, no leaning back"],
    "Chin-Up": ["Start from a dead hang; pull the chest to the bar", "Control the way down — 2 seconds"],
    "Farmers_Walk": ["Stand tall, shoulders packed down and back", "Short quick steps; don't let the weights swing"],
    "Hanging_Leg_Raise": ["Tuck the pelvis first, then lift the legs", "No swinging; lower under control"],
    "Worlds_Greatest_Stretch": ["Long lunge, back knee down; elbow toward the instep", "Rotate and reach to the ceiling, following the hand with your eyes"],
    "Standing_Calf_Raises": ["Full range: pause at the top, 3 seconds down", "Knee straight for the calf, slightly bent to bias the soleus"],
    "Walking_Treadmill": ["Hands off the rails; let the arms swing", "Short, quick steps — stand tall rather than leaning into the belt"],
    "Running_Treadmill": ["Quick, light cadence; land under your hips", "Relax shoulders and hands"],
    "Wind_Sprints": ["Build to speed over the first third — smooth, not maximal", "Stay tall; drive the arms"],
    "Bodyweight_Walking_Lunge": ["Step long enough that the front shin stays vertical", "Torso upright; knee tracks over the second toe"],
    "Kneeling_Hip_Flexor": ["Tuck the pelvis under before you lean forward", "Squeeze the glute of the back leg"],
}

MEDIA_SRC = "free-exercise-db"; MEDIA_LIC = "Unlicense (public domain)"
rows = []
for e in ex:
    cat = cat_of(e); mod = modality_of(e, cat)
    rows.append({
        "id": e["id"], "name": e["name"], "category": cat, "modality": mod, "equipment": e.get("equipment"), "level": e.get("level"),
        "mechanic": e.get("mechanic"), "force": e.get("force"), "primary_muscles": e.get("primaryMuscles") or [], "secondary_muscles": e.get("secondaryMuscles") or [],
        "cues": CUES.get(e["id"], []), "instructions": e.get("instructions") or [], "images": e.get("images") or [],
        "media_source": MEDIA_SRC, "media_license": MEDIA_LIC, "source_url": "https://github.com/yuhonas/free-exercise-db", "variation_note": None, "is_custom": False,
    })

# ---- curated Health OS entries ----
def custom(id, name, category, modality, cues, instructions, source_url, images=None, variation_note=None, primary=None, equipment=None):
    return {"id": id, "name": name, "category": category, "modality": modality, "equipment": equipment, "level": None, "mechanic": None, "force": None,
            "primary_muscles": primary or [], "secondary_muscles": [], "cues": cues, "instructions": instructions, "images": images or [],
            "media_source": MEDIA_SRC if images else "Health OS", "media_license": MEDIA_LIC if images else None, "source_url": source_url,
            "variation_note": variation_note, "is_custom": False}

tread = [e for e in ex if e["id"] == "Walking_Treadmill"][0]["images"]
runimg = [e for e in ex if e["id"] == "Running_Treadmill"][0]["images"]
sprintimg = [e for e in ex if e["id"] == "Wind_Sprints"][0]["images"]
trail = [e for e in ex if e["id"] == "Trail_Running_Walking"][0]["images"]

rows += [
    custom("incline_walk_12_3_30", "Incline treadmill walk (12-3-30)", "incline_walk", "treadmill",
           ["Hands off the rails — holding on removes most of the work", "Short quick steps, chest tall; slow the belt before you grab a rail"],
           ["Set the treadmill to 12% incline and 3 mph (your saved reference; adjust in the plan if needed).", "Walk for 30 minutes without holding the rails.", "If calves or Achilles complain, drop the incline to 6–8% first, then the duration.", "Cool down 2–3 minutes flat and easy."],
           "https://health.clevelandclinic.org/12-3-30-workout", images=tread, variation_note="Steady incline walk; not a hill-repeat workout", primary=["calves", "glutes", "hamstrings"], equipment="treadmill"),
    custom("easy_run", "Easy run", "run", "duration",
           ["Conversational pace — you could speak full sentences", "Land under your hips with a quick, light cadence"],
           ["Warm up with 3–5 minutes of brisk walking.", "Run at an easy, conversational effort for the prescribed minutes.", "Log distance if your watch has it; otherwise leave it blank.", "Walk 2–3 minutes to finish."],
           "https://github.com/yuhonas/free-exercise-db", images=trail, primary=["quadriceps", "hamstrings", "calves"]),
    custom("run_intervals", "Run intervals", "run", "intervals",
           ["Even effort across every rep — the last should feel like the first", "Recovery is easy jogging or walking, not standing still"],
           ["Warm up 10 minutes easy, plus a few 10-second pick-ups.", "Run each work interval at a hard-but-repeatable effort.", "Recover for the prescribed time at an easy jog or walk.", "Cool down 5–10 minutes easy."],
           "https://github.com/yuhonas/free-exercise-db", images=runimg, primary=["quadriceps", "hamstrings", "calves"]),
    custom("strides", "Strides", "sprint", "intervals",
           ["Build to ~85–90% speed over the first third; smooth, never straining", "Tall posture, quick arms; walk back as recovery"],
           ["After an easy run or warm-up, find 80–100 m of flat ground or a treadmill at 0–1%.", "Accelerate gradually over the first third, hold a fast-but-relaxed speed through the middle, ease off over the last third.", "Walk back slowly as recovery (about 60–90 s).", "Achilles check: if there is any pull in the tendon during the acceleration, stop the set."],
           "https://github.com/yuhonas/free-exercise-db", images=sprintimg, variation_note="Controlled accelerations, not all-out sprints", primary=["hamstrings", "glutes", "calves"]),
    custom("hill_sprints", "Hill sprints", "sprint", "intervals",
           ["Short and steep: 8–12 seconds, full recovery between", "Drive the knees and arms; stay tall rather than bending at the waist"],
           ["Warm up thoroughly (10+ minutes easy running and a few strides).", "Sprint uphill for the prescribed seconds at a hard effort.", "Walk down and rest until fully recovered (2–3 minutes).", "Hills load the calf–Achilles more than flat running; start with 4 reps and add one per week at most."],
           "https://github.com/yuhonas/free-exercise-db", images=sprintimg, primary=["glutes", "hamstrings", "calves"]),
    custom("eccentric_heel_drops", "Eccentric heel drops (straight knee)", "strength", "sets_reps",
           ["Rise onto both toes, then lower on one leg — 3 seconds down", "Lower until the heel is just below the step edge; rise with both feet again"],
           ["Stand on the edge of a step on the balls of your feet, holding a rail for balance.", "Rise onto your toes using both legs.", "Shift your weight to one leg and lower that heel slowly (about 3 seconds) until it is just below the step.", "Return to the top using both legs. That is one repetition.", "Mild tendon discomfort during the set is expected in rehab protocols; sharp or worsening pain is the signal to stop and check with your physio."],
           "https://pmc.ncbi.nlm.nih.gov/articles/PMC7739229", variation_note="Straight-knee version loads the gastrocnemius; see the bent-knee version for the soleus", primary=["calves"], equipment="step"),
    custom("eccentric_heel_drops_bent", "Eccentric heel drops (bent knee)", "strength", "sets_reps",
           ["Same slow 3-second lowering, with the knee bent about 30°", "Keep the bend constant through the whole rep"],
           ["Same setup as the straight-knee heel drop.", "Bend the working knee about 30° and keep it there.", "Lower slowly on one leg over about 3 seconds until the heel is just below the step.", "Rise using both legs. One repetition."],
           "https://pmc.ncbi.nlm.nih.gov/articles/PMC7739229", variation_note="Bent-knee version biases the soleus", primary=["calves"], equipment="step"),
    custom("knee_to_wall_rocks", "Knee-to-wall ankle rocks", "mobility", "sets_reps",
           ["Heel stays glued to the floor the whole time", "Drive the knee straight over the second toe toward the wall"],
           ["Stand facing a wall with one foot a hand-width away from it.", "Keeping the heel down, drive the knee forward to touch the wall, then back. That is one rep.", "If the knee touches easily, move the foot back an inch; if the heel lifts, move it closer.", "This is the mobility drill version of the knee-to-wall test — note the distance you can reach to track ankle mobility over time."],
           "https://www.physio-pedia.com/Weight-bearing_Lunge_Test", primary=["calves"]),
    custom("ninety_ninety_switch", "90/90 hip switch", "mobility", "sets_reps",
           ["Sit tall; both knees bent to about 90°", "Switch sides by rotating through the hips, keeping the feet on the floor"],
           ["Sit on the floor with the front leg bent 90° in front of you and the back leg bent 90° out to the side.", "Keeping your chest tall, hinge forward over the front shin and hold a breath.", "Lift both knees and rotate them to the other side without using your hands if you can. That is one rep.", "Move slowly; stop at the range where you can still sit tall."],
           "https://health.clevelandclinic.org/90-90-stretch/", primary=["glutes", "adductors"]),
    custom("couch_stretch", "Couch stretch", "mobility", "hold",
           ["Tuck the pelvis under and squeeze the back-leg glute before you lift the chest", "Back knee in the corner, shin up the wall or couch"],
           ["Kneel facing away from a wall or couch; place one shin up against it with the knee on the floor in the corner.", "Step the other foot forward into a half-kneeling position.", "Tuck the pelvis, squeeze the glute of the back leg and gradually bring the torso upright.", "Hold for the prescribed time, breathing slowly, then switch sides."],
           "https://www.healthline.com/health/couch-stretch", primary=["quadriceps", "hip flexors"]),
    custom("foam_roll_calves", "Foam roll calves", "fascia", "duration",
           ["Slow passes from above the heel to below the knee; pause on tender spots", "Rotate the leg to reach the inside and outside of the calf"],
           ["Sit with a foam roller under one calf; stack the other leg on top for more pressure if you want it.", "Lift the hips and roll slowly from just above the Achilles to just below the knee.", "Pause 20–30 seconds on tender spots and let the muscle relax.", "Never roll directly on the Achilles tendon or behind the knee. Repeat on the other side."],
           "https://www.nasm.org/resource-center/exercise-library/foam-roll-calves", primary=["calves"], equipment="foam roller"),
    custom("fascia_flow", "Fascia flow (whole body)", "fascia", "duration",
           ["Slow, continuous, breathing-led movement; nothing sharp", "Explore range rather than forcing it"],
           ["Move gently through hips, spine, shoulders and ankles for the prescribed minutes.", "Combine slow rolling (calves, quads, glutes, upper back) with reaching, rotating and rocking movements.", "Keep every movement pain-free and breathe out as you lengthen."],
           "https://health.clevelandclinic.org/foam-rolling", equipment="foam roller"),
]

def lit(v):
    if v is None: return "null"
    if isinstance(v, bool): return "true" if v else "false"
    if isinstance(v, list): return "array[" + ",".join(lit(x) for x in v) + "]::text[]" if v else "'{}'::text[]"
    return "'" + str(v).replace("'", "''") + "'"

cols = ["id", "name", "category", "modality", "equipment", "level", "mechanic", "force", "primary_muscles", "secondary_muscles", "cues", "instructions", "images", "media_source", "media_license", "source_url", "variation_note", "is_custom"]
out = ["-- Generated by seed_exercises.py — do not edit by hand. Re-runnable (upsert)."]
CHUNK = 150
for i in range(0, len(rows), CHUNK):
    vals = ",\n".join("(" + ",".join(lit(r[c]) for c in cols) + ")" for r in rows[i:i + CHUNK])
    out.append(f"insert into public.training_exercises ({','.join(cols)}) values\n{vals}\non conflict (id) do update set name=excluded.name, category=excluded.category, modality=excluded.modality, equipment=excluded.equipment, level=excluded.level, mechanic=excluded.mechanic, force=excluded.force, primary_muscles=excluded.primary_muscles, secondary_muscles=excluded.secondary_muscles, cues=excluded.cues, instructions=excluded.instructions, images=excluded.images, media_source=excluded.media_source, media_license=excluded.media_license, source_url=excluded.source_url, variation_note=excluded.variation_note;\n")
print("\n".join(out))
print(f"-- {len(rows)} exercises", file=sys.stderr)
