import {
  set_trial_context,
  type StimBank,
  type TaskSettings,
  type TrialBuilder,
  type TrialSnapshot
} from "psyflow-web";

import { analyzeReachRow, type ReachSpec, type SettingsView } from "./utils";

function triggerMap(settings: SettingsView) {
  const triggers = settings.triggers as Record<string, unknown>;
  return ((triggers?.map && typeof triggers.map === "object") ? triggers.map : triggers) as Record<string, number>;
}

function stateNumber(snapshot: TrialSnapshot, key: string): number | null {
  const value = snapshot.units.reach?.[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function runTrial(
  trial: TrialBuilder,
  condition: ReachSpec,
  options: { settings: TaskSettings & Record<string, unknown>; stimBank: StimBank; block_id: string; block_idx: number }
) {
  const { settings, stimBank, block_id, block_idx } = options;
  const config = settings as SettingsView;
  const triggers = triggerMap(config);
  Object.entries({ ...condition, block_id, block_idx }).forEach(([key, value]) => trial.setTrialState(key, value));

  const target = stimBank.rebuild("target", { pos: [...condition.target_position] as [number, number] });
  const reach = trial.unit("reach");
  set_trial_context(reach, {
    trial_id: trial.trial_id,
    phase: "reach",
    deadline_s: Number(config.movement_deadline),
    valid_keys: ["pointer_reach"],
    block_id,
    condition_id: condition.condition_id,
    task_factors: { ...condition, stage: "reach" },
    stim_id: `${condition.condition_id}_reach`
  });
  reach.capturePointerReach({
    start: stimBank.get("start_annulus"),
    target,
    cursor: stimBank.get("reach_cursor"),
    target_position: [...condition.target_position] as [number, number],
    target_distance: Number(config.target_distance_deg),
    start_radius: Number(config.marker_radius_deg),
    target_radius: Number(config.marker_radius_deg),
    search_visibility_radius: Number(config.search_visibility_radius_deg),
    start_hold_duration: Number(config.start_hold_duration),
    movement_deadline: Number(config.movement_deadline),
    reaction_threshold: Number(config.reaction_threshold_deg),
    feedback_mode: condition.feedback_mode,
    rotation_deg: condition.feedback_mode === "rotated" ? condition.rotation_deg : 0,
    endpoint_freeze_duration: Number(config.endpoint_freeze_duration),
    onset_trigger: triggers.homing_onset,
    hold_trigger: triggers.start_hold_onset,
    target_trigger: triggers[`target_${condition.condition_id}`],
    movement_trigger: triggers.movement_onset,
    complete_trigger: triggers.reach_complete,
    hit_trigger: triggers.cursor_hit,
    timeout_trigger: triggers.reach_timeout
  }).to_dict();

  const tooSlow = trial.unit("too_slow").addStim(stimBank.get("too_slow"));
  set_trial_context(tooSlow, {
    trial_id: trial.trial_id,
    phase: "too_slow",
    deadline_s: Number(config.too_slow_duration),
    valid_keys: [],
    block_id,
    condition_id: condition.condition_id,
    task_factors: { ...condition, stage: "too_slow" },
    stim_id: "too_slow"
  });
  tooSlow.when((snapshot) => snapshot.units.reach?.timed_out === true).show({
    duration: Number(config.too_slow_duration)
  });

  trial.finalize((snapshot, runtime, helpers) => {
    const state = snapshot.units.reach;
    if (!state) return;
    const completed = state.completed === true;
    const current: Record<string, unknown> = {
      ...condition,
      completed,
      timed_out: state.timed_out === true,
      search_time: stateNumber(snapshot, "search_time"),
      reaction_time: stateNumber(snapshot, "reaction_time"),
      movement_time: stateNumber(snapshot, "movement_time"),
      hand_angle_deg: stateNumber(snapshot, "hand_angle_deg"),
      cursor_angle_deg: stateNumber(snapshot, "cursor_angle_deg"),
      cursor_error_deg: stateNumber(snapshot, "cursor_error_deg"),
      cursor_hit: state.cursor_hit === true
    };
    const analysis = analyzeReachRow(current, runtime.getReducedRows());
    for (const [key, value] of Object.entries({
      ...current,
      ...analysis,
      physical_endpoint: state.physical_endpoint ?? null,
      display_endpoint: state.display_endpoint ?? null,
      trajectory_physical: state.physical_positions ?? [],
      trajectory_display: state.display_positions ?? [],
      sample_times: state.sample_times ?? [],
      sample_count: Number(state.sample_count ?? 0),
      outcome: completed ? "complete" : "too_slow",
      response_correct: completed
    })) helpers.setTrialState(key, value);
  });
  return trial;
}

export { runTrial as run_trial };
export default runTrial;
