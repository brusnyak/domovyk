import type { Assessment, Scenario, SensitivityControls } from './assessmentTypes';

export const DEFAULT_SENSITIVITY: SensitivityControls = {
  horizonMonths: 36,
  opsHourlyRateEur: 95,
  opsHoursMultiplier: 1.0,
  migrationDayRateEur: 760,
  migrationEffortMultiplier: 1.0,
  dualRunMonthsOverride: null,
  optimizationCapturePct: 100,
};

export interface ScenarioComputedTco {
  scenario: Scenario;
  monthlyKnownEur: number;
  monthlyInfraEur: number;
  monthlyNetworkEur: number;
  monthlyOpsEur: number;
  monthlySupportRiskEur: number;
  oneTimeMigrationEur: number;
  oneTimeDualRunEur: number;
  totalOneTimeEur: number;
  horizonCumulativeEur: number;
  annualSavingsVsStayEur: number;
  paybackMonthsVsStay: number | null;
  unknownLineCount: number;
  hasUnknowns: boolean;
  cumulativeCurve: number[];
}

function sumKnownMonthly(scenario: Scenario, categories: string[]): number {
  let total = 0;
  for (const c of scenario.costs) {
    if (c.period !== 'monthly' || c.status === 'unknown' || c.base === null) continue;
    if (categories.includes(c.category)) {
      total += c.base;
    }
  }
  return total;
}

function sumKnownOneTime(scenario: Scenario, categories: string[]): number {
  let total = 0;
  for (const c of scenario.costs) {
    if (c.period !== 'one_time' || c.status === 'unknown' || c.base === null) continue;
    if (categories.includes(c.category)) {
      total += c.base;
    }
  }
  return total;
}

export function computeScenarioTco(
  scenario: Scenario,
  stayScenario: Scenario | undefined,
  controls: SensitivityControls,
): ScenarioComputedTco {
  const unknownLineCount = scenario.costs.filter((c) => c.status === 'unknown' || c.base === null).length;
  const hasUnknowns = unknownLineCount > 0 || scenario.missingEvidence.length > 0;

  let monthlyInfraEur = sumKnownMonthly(scenario, ['infrastructure']);
  const monthlyNetworkEur = sumKnownMonthly(scenario, ['network_egress']);
  const monthlySupportRiskEur = sumKnownMonthly(scenario, ['support', 'risk']);

  // Adjust Optimize AWS savings proportionally if optimizationCapturePct < 100
  if (scenario.type === 'optimize' && stayScenario && controls.optimizationCapturePct !== 100) {
    const stayInfraNet =
      sumKnownMonthly(stayScenario, ['infrastructure']) +
      sumKnownMonthly(stayScenario, ['network_egress']);
    const optInfraNet = monthlyInfraEur + monthlyNetworkEur;
    const rawSavings = Math.max(0, stayInfraNet - optInfraNet);
    const adjustedSavings = rawSavings * (controls.optimizationCapturePct / 100);
    const adjustedTotal = stayInfraNet - adjustedSavings;
    const ratio = optInfraNet > 0 ? monthlyInfraEur / optInfraNet : 1;
    monthlyInfraEur = adjustedTotal * ratio;
  }

  // Operations monthly tax: use explicit defaults when present so sensitivity controls re-price transparently
  let monthlyOpsEur = sumKnownMonthly(scenario, ['operations']);
  if (scenario.defaults?.opsHoursPerMonth !== undefined) {
    monthlyOpsEur =
      scenario.defaults.opsHoursPerMonth *
      controls.opsHoursMultiplier *
      controls.opsHourlyRateEur;
  } else {
    monthlyOpsEur = monthlyOpsEur * controls.opsHoursMultiplier;
  }

  const monthlyKnownEur = monthlyInfraEur + monthlyNetworkEur + monthlyOpsEur + monthlySupportRiskEur;

  // One-time migration cost
  let oneTimeMigrationEur = sumKnownOneTime(scenario, ['migration']);
  if (scenario.defaults?.migrationWeeks !== undefined) {
    oneTimeMigrationEur =
      scenario.defaults.migrationWeeks *
      5 *
      controls.migrationEffortMultiplier *
      controls.migrationDayRateEur;
  } else {
    oneTimeMigrationEur = oneTimeMigrationEur * controls.migrationEffortMultiplier;
  }

  // Dual-run overlap cost during cutover (old monthly infra + new monthly infra overlapping)
  const dualRunMonths =
    controls.dualRunMonthsOverride !== null
      ? controls.dualRunMonthsOverride
      : (scenario.defaults?.dualRunMonths ?? 0);

  const oneTimeDualRunEur =
    scenario.type === 'hybrid' || scenario.type === 'exit'
      ? dualRunMonths * (monthlyInfraEur + monthlyNetworkEur)
      : 0;

  const totalOneTimeEur = oneTimeMigrationEur + oneTimeDualRunEur;

  const cumulativeCurve: number[] = [];
  for (let m = 0; m <= controls.horizonMonths; m++) {
    cumulativeCurve.push(totalOneTimeEur + monthlyKnownEur * m);
  }

  const horizonCumulativeEur = cumulativeCurve[controls.horizonMonths] ?? totalOneTimeEur;

  // Payback vs Stay
  let annualSavingsVsStayEur = 0;
  let paybackMonthsVsStay: number | null = null;

  if (stayScenario) {
    const stayMonthly =
      sumKnownMonthly(stayScenario, ['infrastructure', 'network_egress', 'operations', 'support', 'risk']);
    const monthlySavings = stayMonthly - monthlyKnownEur;
    annualSavingsVsStayEur = monthlySavings * 12;

    if (scenario.type === 'stay') {
      paybackMonthsVsStay = 0;
    } else if (monthlySavings > 0) {
      paybackMonthsVsStay = totalOneTimeEur > 0 ? totalOneTimeEur / monthlySavings : 0;
    }
  }

  return {
    scenario,
    monthlyKnownEur,
    monthlyInfraEur,
    monthlyNetworkEur,
    monthlyOpsEur,
    monthlySupportRiskEur,
    oneTimeMigrationEur,
    oneTimeDualRunEur,
    totalOneTimeEur,
    horizonCumulativeEur,
    annualSavingsVsStayEur,
    paybackMonthsVsStay,
    unknownLineCount,
    hasUnknowns,
    cumulativeCurve,
  };
}

export function computeAllScenariosTco(
  assessment: Assessment,
  controls: SensitivityControls,
): ScenarioComputedTco[] {
  const stay = assessment.scenarios.find((s) => s.type === 'stay');
  return assessment.scenarios.map((s) => computeScenarioTco(s, stay, controls));
}
