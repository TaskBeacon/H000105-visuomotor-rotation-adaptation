import { describe, expect, it } from "vitest";
import { StimBank, TaskSettings, TrialBuilder, type RuntimeView, type TrialSnapshot } from "psyflow-web";

import { buildTrials } from "../main";
import { runTrial } from "../src/run_trial";
import {
  analyzeReachRow,
  generateReachSpecs,
  participantAssignment,
  summarizePhases,
  type ReachSpec,
  type SettingsView
} from "../src/utils";

function settings(): SettingsView {
  const value = TaskSettings.from_dict({
    total_blocks: 3, total_trials: 90, trial_per_block: 30,
    conditions: ["baseline", "adaptation", "aftereffect"],
    baseline_trials: 30, adaptation_trials: 54, aftereffect_trials: 6,
    target_angles_deg: [0, 45, 90, 135, 180, 225, 270, 315],
    rotation_magnitude_deg: 45, target_distance_deg: 6, marker_radius_deg: 0.25,
    search_visibility_radius_deg: 2, reaction_threshold_deg: 1,
    attention_check_after_trial: 10, analysis_window: 10, overall_seed: 105105, plan_seed: 105105,
    start_hold_duration: 0.5, movement_deadline: 0.5,
    endpoint_freeze_duration: 0.05, too_slow_duration: 0.75, check_deadline: 30
  }) as SettingsView;
  value.triggers = { map: {
    experiment_start: 1, comprehension_check: 5, baseline_start: 10,
    adaptation_start: 11, aftereffect_start: 12, homing_onset: 20,
    start_hold_onset: 21, target_baseline: 30, target_adaptation: 31,
    target_aftereffect: 32, movement_onset: 40, reach_complete: 50,
    reach_timeout: 51, cursor_hit: 52, attention_check: 60,
    aftereffect_instruction: 61, check_correct: 62, check_failed: 63,
    baseline_end: 90, adaptation_end: 91, aftereffect_end: 92, experiment_end: 99
  }};
  return value;
}

const bank = new StimBank({
  demo_instruction: { type: "text", text: "demo" }, demo_good_bye: { type: "text", text: "done" },
  check_failed: { type: "text", text: "stop" },
  blank: { type: "text", text: "" }, instruction: { type: "text", text: "instruction" },
  comprehension_check: { type: "text", text: "check" }, attention_check: { type: "text", text: "press b" },
  adaptation_instruction: { type: "text", text: "adapt" }, aftereffect_instruction: { type: "text", text: "after" },
  start_annulus: { type: "circle", radius: 0.25, pos: [0, 0] },
  target: { type: "circle", radius: 0.25, pos: [0, 6] },
  reach_cursor: { type: "circle", radius: 0.16, pos: [0, 0] },
  too_slow: { type: "text", text: "slow" }, good_bye: { type: "text", text: "{trial_count}" }
});

const rotated: ReachSpec = {
  condition_id: "adaptation", feedback_mode: "rotated", target_angle_deg: 225,
  rotation_deg: -45, block_trial_index: 0, block_trial_count: 54,
  global_trial_index: 30, analysis_phase: "adaptation", target_position: [-4.242640687, -4.242640687]
};

describe("H000105 visuomotor rotation adaptation", () => {
  it("limits demo reaches and stops all later reaches when a check fails", () => {
    const trials = buildTrials(settings(), bank, { subject_id: 123, preview_mode: "demo" });
    const rows = trials.filter((trial) => !trial.exclude_from_reduced);
    expect(rows.map((trial) => trial.condition)).toEqual(
      ["baseline", "baseline", "adaptation", "adaptation", "aftereffect", "aftereffect"]);
    expect(rows[0].trial_state).toMatchObject({
      subject_id: "123", run_mode: "demo", synthetic_fixture: true, schedule_seed: 105105
    });
    const check = trials.find((trial) => trial.condition === "attention_check")!;
    const runtime = { getReducedRows: () => [], sumReducedField: () => 0 };
    const snapshot = { ...check, units: { attention_check: { response: "a" } } };
    const gate = rows[1].units[0].when;
    if (typeof gate !== "function") throw new Error("Missing check gate");
    expect(gate(snapshot, runtime)).toBe(true);
    check.finalizers[0](snapshot, runtime, { setTrialState: () => {}, getUnitState: () => null });
    expect(gate(snapshot, runtime)).toBe(false);
    expect(rows.every((trial) => trial.omit_if_empty)).toBe(true);
    expect(buildTrials(settings(), bank, { subject_id: 123 }).filter((trial) => !trial.exclude_from_reduced)[0]
      .trial_state).toMatchObject({ run_mode: "human", synthetic_fixture: false });
  });

  it("keeps missing baseline null and excludes outliers within fixed trial windows", () => {
    const current = { ...rotated, completed: true, hand_angle_deg: 250 };
    expect(analyzeReachRow(current, [])).toMatchObject({ baseline_bias_deg: null, baseline_corrected_angle_deg: null });
    const rows = [null, 8, 28, null].map((value) => ({
      analysis_phase: "adaptation", baseline_corrected_angle_deg: value, outlier: value === null
    }));
    expect(summarizePhases(rows, 2)).toMatchObject({ early_adaptation_deg: 8, late_adaptation_deg: 28 });
    expect(summarizePhases(rows, 1).early_adaptation_deg).toBeNull();
  });

  it("matches Python participant assignments exactly", () => {
    expect(participantAssignment("123", 105105, [0, 45, 90, 135, 180, 225, 270, 315], 45))
      .toEqual({ target_angle_deg: 225, rotation_deg: -45 });
    expect(participantAssignment("999", 105105, [0, 45, 90, 135, 180, 225, 270, 315], 45))
      .toEqual({ target_angle_deg: 0, rotation_deg: 45 });
  });

  it("preserves the canonical 30 / 54 / 6 schedule", () => {
    const plans = generateReachSpecs({ target_angle_deg: 0, rotation_deg: 45, target_distance: 6,
      baseline_trials: 30, adaptation_trials: 54, aftereffect_trials: 6 });
    expect([plans.baseline.length, plans.adaptation.length, plans.aftereffect.length]).toEqual([30, 54, 6]);
    expect([plans.baseline[0].feedback_mode, plans.adaptation[0].feedback_mode, plans.aftereffect[0].feedback_mode])
      .toEqual(["veridical", "rotated", "none"]);
    expect(buildTrials(settings(), bank, { subject_id: 123 }).filter((trial) => !trial.exclude_from_reduced)).toHaveLength(90);
  });

  it("compiles only the shared pointer-reach primitive plus conditional timeout feedback", () => {
    const trial = new TrialBuilder({ trial_id: 1, block_id: "adaptation", trial_index: 0, condition: "adaptation" });
    runTrial(trial, rotated, { settings: settings(), stimBank: bank, block_id: "adaptation", block_idx: 1 });
    const compiled = trial.build();
    expect(compiled.units.map((unit) => unit.op)).toEqual(["capture_pointer_reach", "show"]);
    expect(compiled.units[0].pointer_reach_cfg).toMatchObject({
      feedback_mode: "rotated", rotation_deg: -45, start_hold_duration: 0.5,
      movement_deadline: 0.5, endpoint_freeze_duration: 0.05
    });
  });

  it("reduces complete and timeout branches and summarizes early/late/aftereffect", () => {
    const current = { ...rotated, completed: true, movement_time: 0.2, hand_angle_deg: 180 };
    expect(analyzeReachRow(current, [])).toMatchObject({ hand_error_deg: -45, compensation_angle_deg: -45, outlier: false });
    expect(analyzeReachRow({ ...current, completed: false }, [])).toMatchObject({ outlier: true });
    const rows = [
      ...Array.from({ length: 10 }, (_, index) => ({ analysis_phase: "adaptation", baseline_corrected_angle_deg: index, outlier: false })),
      ...Array.from({ length: 10 }, (_, index) => ({ analysis_phase: "adaptation", baseline_corrected_angle_deg: 20 + index, outlier: false })),
      ...Array.from({ length: 6 }, () => ({ analysis_phase: "aftereffect", baseline_corrected_angle_deg: 12, outlier: false }))
    ];
    const summary = summarizePhases(rows, 10);
    expect(summary.early_adaptation_deg).toBe(4.5);
    expect(summary.late_adaptation_deg).toBe(24.5);
    expect(summary.aftereffect_deg).toBe(12);
  });

  it("finalizes reach metrics and raw trajectories", () => {
    const trial = new TrialBuilder({ trial_id: 1, block_id: "adaptation", trial_index: 0, condition: "adaptation" });
    runTrial(trial, rotated, { settings: settings(), stimBank: bank, block_id: "adaptation", block_idx: 1 });
    const compiled = trial.build();
    const output = { ...compiled.trial_state };
    const reachState = { completed: true, timed_out: false, movement_time: 0.2, hand_angle_deg: 180,
      cursor_angle_deg: 135, cursor_error_deg: -90, cursor_hit: false, sample_count: 3,
      physical_positions: [[0, 0], [-4, 0]], display_positions: [[0, 0], [-3, -3]], sample_times: [0, 0.1] };
    const snapshot = { trial_id: 1, block_id: "adaptation", trial_index: 0, condition: "adaptation",
      units: { reach: reachState }, trial_state: output } satisfies TrialSnapshot;
    compiled.finalizers[0](snapshot, { getReducedRows: () => [], sumReducedField: () => 0 } satisfies RuntimeView,
      { setTrialState: (key, value) => { output[key] = value; }, getUnitState: (_label, key) => reachState[key as keyof typeof reachState] });
    expect(output).toMatchObject({ outcome: "complete", completed: true, sample_count: 3, outlier: false });
    expect(output.trajectory_physical).toEqual(reachState.physical_positions);
  });
});
