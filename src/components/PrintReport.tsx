import type { Assessment } from '../lib/assessmentTypes';
import type { ScenarioComputedTco } from '../lib/tco';
import { formatEur } from './OverviewView';

interface PrintReportProps {
  assessment: Assessment;
  computedScenarios: ScenarioComputedTco[];
  horizonMonths: number;
}

export function PrintReport({
  assessment,
  computedScenarios,
  horizonMonths,
}: PrintReportProps) {
  const recommended =
    computedScenarios.find((s) => s.scenario.recommended) ?? computedScenarios[0];

  return (
    <div className="hidden print-only space-y-6 text-slate-900">
      <div className="border-b border-slate-300 pb-4 flex items-end justify-between">
        <div>
          <div className="text-xs font-mono text-slate-500">
            domovyk · Cloud Decision Assessment · {assessment.id}
          </div>
          <h1 className="text-2xl font-bold mt-1">
            {assessment.title || 'Cloud Infrastructure Decision Report'}
          </h1>
        </div>
        <div className="text-right text-xs font-mono text-slate-600">
          <div>Generated {assessment.generatedAt.slice(0, 10)}</div>
          <div>Catalogue checked {assessment.catalogue.checkedOn}</div>
        </div>
      </div>

      {assessment.isSample && (
        <div className="border border-slate-300 p-3 text-xs">
          <strong>Sample notice:</strong> Illustrative report using synthetic redacted data.
        </div>
      )}

      <div className="space-y-2">
        <h2 className="text-sm font-bold">Executive recommendation</h2>
        <p className="text-sm">
          <strong>{recommended?.scenario.title}:</strong> {recommended?.scenario.summary}
        </p>
        <p className="text-xs text-slate-600 font-mono">
          Coverage: {assessment.coverage.resourceCoveragePct}% resources ·{' '}
          {assessment.coverage.spendModeledPct}% spend modeled ·{' '}
          {assessment.evidence.length} evidence records
        </p>
      </div>

      <div className="space-y-2">
        <h2 className="text-sm font-bold">{horizonMonths}-month scenario comparison</h2>
        <table className="w-full text-left text-xs border-collapse border border-slate-300">
          <thead>
            <tr className="bg-slate-100">
              <th className="border border-slate-300 px-2.5 py-2">Scenario</th>
              <th className="border border-slate-300 px-2.5 py-2">Targets</th>
              <th className="border border-slate-300 px-2.5 py-2 text-right">Monthly</th>
              <th className="border border-slate-300 px-2.5 py-2 text-right">One-time</th>
              <th className="border border-slate-300 px-2.5 py-2 text-right">{horizonMonths}-mo TCO</th>
              <th className="border border-slate-300 px-2.5 py-2">Feasibility</th>
            </tr>
          </thead>
          <tbody>
            {computedScenarios.map((item) => (
              <tr key={item.scenario.id}>
                <td className="border border-slate-300 px-2.5 py-2 font-medium">
                  {item.scenario.title}
                </td>
                <td className="border border-slate-300 px-2.5 py-2 font-mono">
                  {item.scenario.targetProviders.join(' + ')}
                </td>
                <td className="border border-slate-300 px-2.5 py-2 font-mono text-right">
                  {item.scenario.feasibility === 'unassessed' && item.monthlyKnownEur === 0
                    ? 'Unknown'
                    : formatEur(item.monthlyKnownEur)}
                </td>
                <td className="border border-slate-300 px-2.5 py-2 font-mono text-right">
                  {formatEur(item.totalOneTimeEur)}
                </td>
                <td className="border border-slate-300 px-2.5 py-2 font-mono text-right">
                  {item.scenario.feasibility === 'unassessed' && item.horizonCumulativeEur === 0
                    ? 'Unknown'
                    : formatEur(item.horizonCumulativeEur)}
                </td>
                <td className="border border-slate-300 px-2.5 py-2">
                  {item.scenario.feasibility}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="space-y-2">
        <h2 className="text-sm font-bold">Sovereignty &amp; exit checklist</h2>
        <ul className="text-xs space-y-1">
          {assessment.sovereignty.map((s) => (
            <li key={s.dimension}>
              <strong>{s.dimension.replace('_', ' ')} ({s.status}):</strong> {s.summary}
            </li>
          ))}
        </ul>
      </div>

      {assessment.limitations.length > 0 && (
        <div className="space-y-1 text-xs text-slate-600 border-t border-slate-300 pt-3">
          <div className="font-bold text-slate-800">Limitations &amp; caveats</div>
          {assessment.limitations.map((l, i) => (
            <div key={i}>• {l}</div>
          ))}
        </div>
      )}
    </div>
  );
}
