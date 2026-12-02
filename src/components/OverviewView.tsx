import type { Assessment } from '../lib/assessmentTypes';
import type { ScenarioComputedTco } from '../lib/tco';

interface OverviewViewProps {
  assessment: Assessment;
  computedScenarios: ScenarioComputedTco[];
  horizonMonths: number;
  onInspectEvidence: (evidenceIds: string[], context: string) => void;
  onOpenScenarioTab: () => void;
  onOpenWorkloadsTab: () => void;
}

export function formatEur(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return 'Unknown';
  return new Intl.NumberFormat('en-IE', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 0,
  }).format(val);
}

const FEASIBILITY_TEXT: Record<string, { label: string; cls: string }> = {
  feasible: { label: 'Feasible', cls: 'text-emerald-700' },
  conditional: { label: 'Conditional', cls: 'text-amber-700' },
  infeasible: { label: 'Infeasible', cls: 'text-rose-700' },
  unassessed: { label: 'Unassessed', cls: 'text-slate-600' },
};

export function OverviewView({
  assessment,
  computedScenarios,
  horizonMonths,
  onInspectEvidence,
  onOpenScenarioTab,
  onOpenWorkloadsTab,
}: OverviewViewProps) {
  const stay = computedScenarios.find((s) => s.scenario.type === 'stay');
  const recommended =
    computedScenarios.find((s) => s.scenario.recommended) ??
    computedScenarios.find((s) => s.scenario.feasibility === 'feasible' && s.scenario.type !== 'stay') ??
    stay;

  const incompleteServices = assessment.coverage.services.filter(
    (s) => !s.completed || s.paginationComplete === false,
  );

  const portabilityCounts = {
    portable: assessment.resources.filter((r) => r.classification === 'portable').length,
    rework: assessment.resources.filter((r) => r.classification === 'rework').length,
    rewrite: assessment.resources.filter((r) => r.classification === 'rewrite').length,
    unknown: assessment.resources.filter((r) => r.classification === 'unknown').length,
  };
  const totalRes = Math.max(1, assessment.resources.length);

  const optimizeScenario = assessment.scenarios.find((s) => s.type === 'optimize');
  const allBlockers = assessment.scenarios.flatMap((sc) =>
    sc.blockers.map((b) => ({ scenario: sc.title, text: b })),
  );
  const allMissing = assessment.scenarios.flatMap((sc) =>
    sc.missingEvidence.map((m) => ({ scenario: sc.title, text: m })),
  );

  const recNetSavings36 =
    stay && recommended && recommended.scenario.type !== 'stay' && !recommended.hasUnknowns
      ? stay.horizonCumulativeEur - recommended.horizonCumulativeEur
      : stay && recommended && recommended.scenario.type !== 'stay'
        ? stay.horizonCumulativeEur - recommended.horizonCumulativeEur
        : 0;

  return (
    <div className="space-y-8">
      {/* Contextual notice strip */}
      {(assessment.isSample || assessment.catalogue.stale || incompleteServices.length > 0) && (
        <div className="border border-slate-200 bg-white rounded-lg p-4 space-y-2 text-sm">
          {assessment.isSample && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-slate-700">
              <span>
                <strong className="font-semibold text-slate-900">Illustrative sample bundle</strong>
                {' — '}
                Synthetic redacted data showing how Domovyk evaluates real trade-offs. Drop your own{' '}
                <span className="font-mono text-xs">assessment.json</span> in Import to replace.
              </span>
            </div>
          )}
          {assessment.catalogue.stale && (
            <p className="text-amber-800 text-xs">
              Stale price catalogue warning: oldest price row checked on{' '}
              <span className="font-mono">{assessment.catalogue.oldestPriceDate}</span>. Refresh via MoveInfra{' '}
              <span className="font-mono">eu-cloud-prices</span> before final sign-off.
            </p>
          )}
          {incompleteServices.length > 0 && (
            <p className="text-amber-800 text-xs">
              Incomplete discovery:{' '}
              {incompleteServices.map((s) => s.scope).join(', ')} returned partial results or missing IAM permissions. Affected scenarios remain conditional or unassessed.
            </p>
          )}
        </div>
      )}

      {/* Verdict + 4 KPI Strip */}
      <section className="space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1 max-w-3xl">
            <p className="text-xs text-slate-500">
              {assessment.source.regions.join(', ')}
              <span aria-hidden="true"> · </span>
              Billing:{' '}
              {!assessment.source.billingFormat || assessment.source.billingFormat === 'none'
                ? 'Not supplied'
                : `${assessment.source.billingFormat.toUpperCase()} (${assessment.source.billingPeriod || 'period n/a'})`}
              <span aria-hidden="true"> · </span>
              Catalogue checked {assessment.catalogue.checkedOn}
            </p>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 text-balance">
              {recommended
                ? `Recommended path: ${recommended.scenario.title}`
                : 'Assessment incomplete — resolve evidence gaps'}
            </h1>
            {recommended?.scenario.summary && (
              <p className="text-sm text-slate-600 leading-relaxed">{recommended.scenario.summary}</p>
            )}
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onInspectEvidence([], 'All assessment provenance')}
              className="px-4 py-2 border border-slate-300 bg-white text-slate-800 text-xs font-medium rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              Inspect evidence ({assessment.evidence.length})
            </button>
            <button
              type="button"
              onClick={onOpenScenarioTab}
              className="px-4 py-2 bg-slate-900 text-white text-xs font-medium rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              Tune TCO assumptions
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-slate-200 bg-white rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
          <div className="p-5">
            <div className="text-xs text-slate-500">Current monthly spend</div>
            <div className="text-2xl font-mono font-semibold text-slate-900 mt-1.5">
              {stay && !stay.hasUnknowns ? formatEur(stay.monthlyKnownEur) : 'Unknown'}
            </div>
            <button
              type="button"
              onClick={() =>
                onInspectEvidence(
                  stay?.scenario.costs.flatMap((c) => c.evidenceIds) ?? [],
                  'Current monthly AWS spend',
                )
              }
              className="text-xs text-slate-500 hover:text-slate-900 underline mt-2"
            >
              View billing source
            </button>
          </div>

          <div className="p-5">
            <div className="text-xs text-slate-500">
              {recommended ? `${recommended.scenario.title} / mo` : 'Modeled monthly'}
            </div>
            <div className="text-2xl font-mono font-semibold text-slate-900 mt-1.5">
              {recommended && recommended.scenario.feasibility !== 'unassessed'
                ? formatEur(recommended.monthlyKnownEur)
                : 'Unassessed'}
            </div>
            <div className="text-xs text-slate-500 mt-2">
              {recommended?.monthlyOpsEur
                ? `Includes ${formatEur(recommended.monthlyOpsEur)}/mo ops tax`
                : 'Zero added ops tax'}
            </div>
          </div>

          <div className="p-5">
            <div className="text-xs text-slate-500">{horizonMonths}-month net delta vs Stay</div>
            <div className="text-2xl font-mono font-semibold text-slate-900 mt-1.5">
              {stay && recommended && recommended.scenario.type !== 'stay' && recommended.scenario.feasibility !== 'unassessed'
                ? `${recNetSavings36 >= 0 ? '+' : ''}${formatEur(recNetSavings36)}`
                : '—'}
            </div>
            <div className="text-xs text-slate-500 mt-2">
              {recommended?.paybackMonthsVsStay !== null &&
              recommended?.paybackMonthsVsStay !== undefined &&
              recommended.scenario.type !== 'stay'
                ? `Payback in ${recommended.paybackMonthsVsStay.toFixed(1)} months`
                : 'Baseline or no payback'}
            </div>
          </div>

          <div className="p-5">
            <div className="text-xs text-slate-500">Discovery & spend coverage</div>
            <div className="text-2xl font-mono font-semibold text-slate-900 mt-1.5">
              {assessment.coverage.resourceCoveragePct}%
              <span className="text-sm font-normal text-slate-500">
                {' '}/ {assessment.coverage.spendModeledPct}%
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenWorkloadsTab}
              className="text-xs text-slate-500 hover:text-slate-900 underline mt-2"
            >
              {assessment.resources.length} resources · {assessment.repoSignals.length} repo signals
            </button>
          </div>
        </div>
      </section>

      {/* 4-Scenario Comparison Matrix */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-base font-semibold text-slate-900">Strategic options</h2>
          <span className="text-xs text-slate-500">
            Unknown costs stay unmodeled rather than silently defaulting to €0
          </span>
        </div>

        <div className="border border-slate-200 bg-white rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-medium">Scenario</th>
                  <th className="px-4 py-3 font-medium">Targets</th>
                  <th className="px-4 py-3 font-medium text-right">Monthly run-rate</th>
                  <th className="px-4 py-3 font-medium text-right">Ops tax / mo</th>
                  <th className="px-4 py-3 font-medium text-right">One-time migration</th>
                  <th className="px-4 py-3 font-medium text-right">{horizonMonths}-mo TCO</th>
                  <th className="px-4 py-3 font-medium text-right">Payback</th>
                  <th className="px-4 py-3 font-medium">Feasibility</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {computedScenarios.map((item) => {
                  const sc = item.scenario;
                  const f = FEASIBILITY_TEXT[sc.feasibility] ?? FEASIBILITY_TEXT.unassessed;
                  const unassessed = sc.feasibility === 'unassessed' || (item.monthlyKnownEur === 0 && item.unknownLineCount > 0);
                  return (
                    <tr
                      key={sc.id}
                      onClick={onOpenScenarioTab}
                      className={`hover:bg-slate-50 cursor-pointer transition-colors ${
                        sc.recommended ? 'bg-slate-50/70' : ''
                      }`}
                    >
                      <td className="px-4 py-3.5">
                        <div className="font-medium text-slate-900">
                          {sc.title}
                          {sc.recommended && (
                            <span className="ml-2 text-xs font-medium text-emerald-700">
                              Recommended
                            </span>
                          )}
                        </div>
                        {sc.summary && (
                          <div className="text-xs text-slate-500 mt-0.5 max-w-md">{sc.summary}</div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-slate-700">
                        {sc.targetProviders.join(' + ')}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-right text-slate-900">
                        {unassessed ? 'Unknown' : formatEur(item.monthlyKnownEur)}
                        {item.unknownLineCount > 0 && !unassessed && (
                          <div className="text-[11px] text-amber-700">
                            +{item.unknownLineCount} unmodeled
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-right text-slate-700">
                        {unassessed ? '—' : formatEur(item.monthlyOpsEur)}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-right text-slate-700">
                        {unassessed ? '—' : formatEur(item.totalOneTimeEur)}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-right font-semibold text-slate-900">
                        {unassessed ? 'Unknown' : formatEur(item.horizonCumulativeEur)}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-right text-slate-700">
                        {sc.type === 'stay'
                          ? 'Baseline'
                          : item.paybackMonthsVsStay !== null
                            ? `${item.paybackMonthsVsStay.toFixed(1)} mo`
                            : 'No payback'}
                      </td>
                      <td className="px-4 py-3.5 text-xs font-medium">
                        <span className={f.cls}>{f.label}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Split Section: Portability Breakdown + Optimization / Gaps */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <div className="border border-slate-200 bg-white rounded-lg p-6 space-y-5">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="text-base font-semibold text-slate-900">Infrastructure portability</h2>
            <button
              type="button"
              onClick={onOpenWorkloadsTab}
              className="text-xs text-slate-600 hover:text-slate-900 underline"
            >
              Inspect {assessment.resources.length} resources
            </button>
          </div>

          <div className="h-3 w-full rounded-full overflow-hidden bg-slate-100 flex">
            <div
              style={{ width: `${(portabilityCounts.portable / totalRes) * 100}%` }}
              className="bg-emerald-600"
              title={`Portable: ${portabilityCounts.portable}`}
            />
            <div
              style={{ width: `${(portabilityCounts.rework / totalRes) * 100}%` }}
              className="bg-amber-500"
              title={`Rework: ${portabilityCounts.rework}`}
            />
            <div
              style={{ width: `${(portabilityCounts.rewrite / totalRes) * 100}%` }}
              className="bg-rose-600"
              title={`Rewrite: ${portabilityCounts.rewrite}`}
            />
            <div
              style={{ width: `${(portabilityCounts.unknown / totalRes) * 100}%` }}
              className="bg-slate-400"
              title={`Unknown: ${portabilityCounts.unknown}`}
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-1">
            <div>
              <div className="text-slate-500">Portable</div>
              <div className="font-mono text-base font-semibold text-emerald-700 mt-0.5">
                {portabilityCounts.portable}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Rework</div>
              <div className="font-mono text-base font-semibold text-amber-700 mt-0.5">
                {portabilityCounts.rework}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Rewrite</div>
              <div className="font-mono text-base font-semibold text-rose-700 mt-0.5">
                {portabilityCounts.rewrite}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Unknown</div>
              <div className="font-mono text-base font-semibold text-slate-700 mt-0.5">
                {portabilityCounts.unknown}
              </div>
            </div>
          </div>

          {optimizeScenario?.optimizationLevers && optimizeScenario.optimizationLevers.length > 0 && (
            <div className="pt-4 border-t border-slate-200 space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-700">
                Identified AWS waste &amp; optimization levers (no cloud exit required)
              </h3>
              <ul className="divide-y divide-slate-100 text-xs">
                {optimizeScenario.optimizationLevers.map((lev, i) => (
                  <li key={i} className="py-2 flex items-center justify-between gap-4">
                    <span className="text-slate-700">{lev.label}</span>
                    <span className="font-mono font-medium text-emerald-700 shrink-0">
                      -{formatEur(lev.monthlySavingsEur)}/mo
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="border border-slate-200 bg-white rounded-lg p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">
            Blockers, evidence gaps &amp; limitations
          </h2>

          {allBlockers.length === 0 && allMissing.length === 0 && assessment.limitations.length === 0 ? (
            <p className="text-sm text-slate-600">
              No unresolved blockers reported for the active scenarios.
            </p>
          ) : (
            <div className="space-y-4 text-xs">
              {allBlockers.length > 0 && (
                <div className="space-y-1.5">
                  <div className="font-semibold text-rose-700">Migration blockers</div>
                  <ul className="space-y-1.5 text-slate-700">
                    {allBlockers.map((b, i) => (
                      <li key={i} className="leading-relaxed">
                        <span className="font-medium text-slate-900">{b.scenario}:</span> {b.text}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {allMissing.length > 0 && (
                <div className="space-y-1.5 pt-3 border-t border-slate-100">
                  <div className="font-semibold text-amber-700">Missing evidence</div>
                  <ul className="space-y-1.5 text-slate-700">
                    {allMissing.map((m, i) => (
                      <li key={i} className="leading-relaxed">
                        <span className="font-medium text-slate-900">{m.scenario}:</span> {m.text}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {assessment.limitations.length > 0 && (
                <div className="space-y-1.5 pt-3 border-t border-slate-100">
                  <div className="font-semibold text-slate-700">Assessment notes</div>
                  <ul className="space-y-1 text-slate-600 list-disc pl-4">
                    {assessment.limitations.map((lim, i) => (
                      <li key={i}>{lim}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
