import {
  StimBank,
  SubInfo,
  TaskSettings,
  TrialBuilder,
  mountTaskApp,
  next_trial_id,
  parsePsyflowConfig,
  reset_trial_counter,
  set_trial_context,
  type CompiledTrial,
  type ReducedTrialRow,
  type StimSpec
} from "psyflow-web";

import { runTrial } from "./src/run_trial";
import {
  formatSummary,
  generateReachSpecs,
  participantAssignment,
  type ReachSpec,
  type SettingsView
} from "./src/utils";

const TASK_ID = "H000105-visuomotor-rotation-adaptation";

async function loadConfig() {
  const response = await fetch(new URL("./config/config.yaml", import.meta.url));
  if (!response.ok) throw new Error(`Failed to load config: ${response.status} ${response.statusText}`);
  return parsePsyflowConfig(await response.text(), import.meta.url);
}

function triggerMap(settings: SettingsView) {
  const triggers = settings.triggers as Record<string, unknown>;
  return ((triggers?.map && typeof triggers.map === "object") ? triggers.map : triggers) as Record<string, number>;
}

function excludedTrial(id: string, trialIndex: number) {
  return new TrialBuilder({ trial_id: id, block_id: id, trial_index: trialIndex, condition: id }).excludeFromReduced();
}

function signalStage(stimBank: StimBank, id: string, trigger: number, trialIndex: number): CompiledTrial {
  const trial = excludedTrial(id, trialIndex).omitIfEmpty();
  const unit = trial.unit(id).addStim(stimBank.get("blank"));
  set_trial_context(unit, {
    trial_id: id, phase: id, deadline_s: 0.001, valid_keys: [], block_id: id,
    condition_id: id, task_factors: { stage: id }, stim_id: "blank"
  });
  unit.show({ duration: 0.001, onset_trigger: trigger });
  return trial.build();
}

function waitScreen(
  stimBank: StimBank,
  id: string,
  trialIndex: number,
  stimulus: string | ((rows: ReducedTrialRow[]) => StimSpec),
  trigger?: number
): CompiledTrial {
  const trial = excludedTrial(id, trialIndex);
  const unit = trial.unit(id).addStim(
    typeof stimulus === "string" ? stimBank.get(stimulus) : (_snapshot, runtime) => stimulus(runtime.getReducedRows())
  );
  set_trial_context(unit, {
    trial_id: id, phase: id, deadline_s: null, valid_keys: ["space"], block_id: id,
    condition_id: id, task_factors: { stage: id }, stim_id: typeof stimulus === "string" ? stimulus : id
  });
  unit.waitAndContinue({ keys: ["space"], onset_trigger: trigger });
  return trial.build();
}

function checkScreen(
  stimBank: StimBank,
  id: "comprehension_check" | "attention_check",
  correctKey: "a" | "b",
  trialIndex: number,
  settings: SettingsView
): CompiledTrial {
  const triggers = triggerMap(settings);
  const trial = excludedTrial(id, trialIndex);
  const unit = trial.unit(id).addStim(stimBank.get(id));
  set_trial_context(unit, {
    trial_id: id, phase: id, deadline_s: Number(settings.check_deadline), valid_keys: ["a", "b"],
    block_id: id, condition_id: id, task_factors: { stage: id, correct_key: correctKey }, stim_id: id
  });
  unit.captureResponse({
    keys: ["a", "b"],
    duration: Number(settings.check_deadline),
    correct_keys: [correctKey],
    onset_trigger: triggers[id],
    response_trigger: { [correctKey]: triggers.check_correct },
    timeout_trigger: triggers.check_failed
  });
  return trial.build();
}

export function buildTrials(
  settings: SettingsView,
  stimBank: StimBank,
  subjectData: Record<string, string | number>
): CompiledTrial[] {
  reset_trial_counter();
  const triggers = triggerMap(settings);
  const assignment = participantAssignment(
    subjectData.subject_id ?? "web105",
    Number(settings.plan_seed),
    (settings.target_angles_deg as number[]).map(Number),
    Number(settings.rotation_magnitude_deg)
  );
  const plans = generateReachSpecs({
    ...assignment,
    target_distance: Number(settings.target_distance_deg),
    baseline_trials: Number(settings.baseline_trials),
    adaptation_trials: Number(settings.adaptation_trials),
    aftereffect_trials: Number(settings.aftereffect_trials)
  });
  const trials: CompiledTrial[] = [
    signalStage(stimBank, "experiment_start", triggers.experiment_start, -10),
    waitScreen(stimBank, "instruction", -9, "instruction"),
    checkScreen(stimBank, "comprehension_check", "a", -8, settings)
  ];
  let trialIndex = 0;
  const addReach = (spec: ReachSpec, blockId: string, blockIndex: number) => {
    const trial = new TrialBuilder({
      trial_id: next_trial_id(), block_id: blockId, trial_index: trialIndex++, condition: spec.condition_id
    });
    runTrial(trial, spec, { settings, stimBank, block_id: blockId, block_idx: blockIndex });
    trials.push(trial.build());
  };

  trials.push(signalStage(stimBank, "baseline_start", triggers.baseline_start, trialIndex++));
  const attentionAfter = Math.min(Number(settings.attention_check_after_trial), plans.baseline.length);
  plans.baseline.slice(0, attentionAfter).forEach((spec) => addReach(spec, "baseline", 0));
  trials.push(checkScreen(stimBank, "attention_check", "b", trialIndex++, settings));
  plans.baseline.slice(attentionAfter).forEach((spec) => addReach(spec, "baseline", 0));
  trials.push(signalStage(stimBank, "baseline_end", triggers.baseline_end, trialIndex++));

  trials.push(
    waitScreen(stimBank, "adaptation_instruction", trialIndex++, "adaptation_instruction"),
    signalStage(stimBank, "adaptation_start", triggers.adaptation_start, trialIndex++)
  );
  plans.adaptation.forEach((spec) => addReach(spec, "adaptation", 1));
  trials.push(signalStage(stimBank, "adaptation_end", triggers.adaptation_end, trialIndex++));

  trials.push(
    waitScreen(stimBank, "aftereffect_instruction", trialIndex++, "aftereffect_instruction", triggers.aftereffect_instruction),
    signalStage(stimBank, "aftereffect_start", triggers.aftereffect_start, trialIndex++)
  );
  plans.aftereffect.forEach((spec) => addReach(spec, "aftereffect", 2));
  trials.push(
    signalStage(stimBank, "aftereffect_end", triggers.aftereffect_end, trialIndex++),
    waitScreen(stimBank, "good_bye", trialIndex++, (rows) =>
      stimBank.get_and_format("good_bye", formatSummary(rows, Number(settings.analysis_window))) as StimSpec
    ),
    signalStage(stimBank, "experiment_end", triggers.experiment_end, trialIndex++)
  );
  return trials;
}

export async function main(root: HTMLElement) {
  const parsed = await loadConfig();
  const settings = TaskSettings.from_dict(parsed.task_config) as SettingsView;
  settings.triggers = parsed.trigger_config;
  const stimBank = new StimBank(parsed.stim_config);
  return mountTaskApp({
    root,
    task_id: TASK_ID,
    task_name: "Visuomotor Rotation Adaptation",
    task_description: "Browser companion for canonical T000105: 30 veridical reaches, 54 reaches with a counterbalanced 45° cursor rotation, and 6 no-feedback aftereffect reaches.",
    settings,
    subInfo: new SubInfo(parsed.subform_config),
    stimBank,
    buildTrials: (subjectData) => buildTrials(settings, stimBank, subjectData)
  });
}

export default main;
