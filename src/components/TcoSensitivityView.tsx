import type { Assessment, SensitivityControls } from '../lib/assessmentTypes';
import type { ScenarioComputedTco } from '../lib/tco';
import { formatEur } from './OverviewView';

interface TcoSensitivityViewProps {
  assessment: Assessment;
  computedScenarios: ScenarioComputedTco[];
  controls: SensitivityControls;
  onChangeControls: (next: SensitivityControls) => void;
  onResetControls: () => void;
  onInspectEvidence: (evidenceIds: string[], context: string) => void;
}

const LINE_COLORS: Record<string, string> = {
  stay: '#64748b',
  optimize: '#0284c7',
  hybrid: '#059669',
  exit: '#d97706',
};

export function TcoSensitivityView({
  assessment,
  computedScenarios,
  controls,
  onChangeControls,
  onResetControls,
  onInspectEvidence,
}: TcoSensitivityViewProps) {
  const activeCurves = computedScenarios.filter(
    (s) => s.scenario.feasibility !== 'unassessed' && (s.monthlyKnownEur > 0 || s.totalOneTimeEur > 0),
  );

  const maxY = Math.max(
    10000,
    ...activeCurves.flatMap((c) => c.cumulativeCurve),
  );

  const svgWidth = 720;
  const svgHeight = 250;
  const padLeft = 72;
  const padRight = 24;
  const padTop = 20;
  const padBottom = 34;
  const plotW = svgWidth - padLeft - padRight;
  const plotH = svgHeight - padTop - padBottom;

  const toX = (month: number) => padLeft + (month / controls.horizonMonths) * plotW;
  const toY = (val: number) => padTop + plotH - (val / maxY) * plotH;

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * maxY);
  const xTicks = [0, Math.round(controls.horizonMonths / 3), Math.round((controls.horizonMonths * 2) / 3), controls.horizonMonths];

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">TCO &amp; sensitivity modeling</h1>
          <p className="text-sm text-slate-600 mt-1">
            Adjust operational overhead, migration effort, and horizon over verified unit estimates from{' '}
            <span className="font-mono text-xs">{assessment.catalogue.catalogueVersion}</span>.
          </p>
        </div>
        <button
          type="button"
          onClick={onResetControls}
          className="px-3.5 py-2 border border-slate-300 bg-white text-xs font-medium text-slate-700 rounded-lg hover:bg-slate-50 transition-colors self-start whitespace-nowrap"
        >
          Reset to bundle defaults
        </button>
      </div>

      {/* Interactive Sensitivity Sliders */}
      <section className="border border-slate-200 bg-white rounded-lg p-6 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-sm font-semibold text-slate-900">Decision assumptions</h2>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {[12, 24, 36, 48].map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => onChangeControls({ ...controls, horizonMonths: h })}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  controls.horizonMonths === h
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {h} mo
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 text-xs">
          <label className="space-y-2 block">
            <div className="flex justify-between text-slate-700">
              <span>Engineering ops rate</span>
              <span className="font-mono font-semibold">€{controls.opsHourlyRateEur}/hr</span>
            </div>
            <input
              type="range"
              min={50}
              max={180}
              step={5}
              value={controls.opsHourlyRateEur}
              onChange={(e) =>
                onChangeControls({ ...controls, opsHourlyRateEur: Number(e.target.value) })
              }
              className="w-full accent-slate-900"
            />
          </label>

          <label className="space-y-2 block">
            <div className="flex justify-between text-slate-700">
              <span>Self-managed ops hours factor</span>
              <span className="font-mono font-semibold">{controls.opsHoursMultiplier.toFixed(1)}×</span>
            </div>
            <input
              type="range"
              min={0.5}
              max={2.5}
              step={0.1}
              value={controls.opsHoursMultiplier}
              onChange={(e) =>
                onChangeControls({ ...controls, opsHoursMultiplier: Number(e.target.value) })
              }
              className="w-full accent-slate-900"
            />
          </label>

          <label className="space-y-2 block">
            <div className="flex justify-between text-slate-700">
              <span>Migration effort factor</span>
              <span className="font-mono font-semibold">{controls.migrationEffortMultiplier.toFixed(1)}×</span>
            </div>
            <input
              type="range"
              min={0.5}
              max={2.0}
              step={0.1}
              value={controls.migrationEffortMultiplier}
              onChange={(e) =>
                onChangeControls({
                  ...controls,
                  migrationEffortMultiplier: Number(e.target.value),
                })
              }
              className="w-full accent-slate-900"
            />
          </label>

          <label className="space-y-2 block">
            <div className="flex justify-between text-slate-700">
              <span>Migration engineering day rate</span>
              <span className="font-mono font-semibold">€{controls.migrationDayRateEur}/day</span>
            </div>
            <input
              type="range"
              min={400}
              max={1400}
              step={40}
              value={controls.migrationDayRateEur}
              onChange={(e) =>
                onChangeControls({ ...controls, migrationDayRateEur: Number(e.target.value) })
              }
              className="w-full accent-slate-900"
            />
          </label>

          <label className="space-y-2 block">
            <div className="flex justify-between text-slate-700">
              <span>Dual-run overlap during cutover</span>
              <span className="font-mono font-semibold">
                {controls.dualRunMonthsOverride !== null
                  ? `${controls.dualRunMonthsOverride.toFixed(1)} mo`
                  : 'Bundle default'}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={4}
              step={0.5}
              value={controls.dualRunMonthsOverride ?? 1.0}
              onChange={(e) =>
                onChangeControls({
                  ...controls,
                  dualRunMonthsOverride: Number(e.target.value),
                })
              }
              className="w-full accent-slate-900"
            />
          </label>

          <label className="space-y-2 block">
            <div className="flex justify-between text-slate-700">
              <span>AWS optimization capture rate</span>
              <span className="font-mono font-semibold">{controls.optimizationCapturePct}%</span>
            </div>
            <input
              type="range"
              min={25}
              max={100}
              step={5}
              value={controls.optimizationCapturePct}
              onChange={(e) =>
                onChangeControls({
                  ...controls,
                  optimizationCapturePct: Number(e.target.value),
                })
              }
              className="w-full accent-slate-900"
            />
          </label>
        </div>
      </section>

      {/* Cumulative TCO Curve */}
      <section className="border border-slate-200 bg-white rounded-lg p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">
            Cumulative {controls.horizonMonths}-month spend trajectory (EUR)
          </h2>
          <div className="flex flex-wrap gap-4 text-xs">
            {activeCurves.map((c) => (
              <div key={c.scenario.id} className="flex items-center gap-1.5 text-slate-700">
                <span
                  className="inline-block w-3 h-0.5"
                  style={{ backgroundColor: LINE_COLORS[c.scenario.type] ?? '#0f172a' }}
                />
                <span>{c.scenario.title}</span>
              </div>
            ))}
          </div>
        </div>

        {activeCurves.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">
            Insufficient verified billing data to plot cumulative TCO curves.
          </div>
        ) : (
          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              className="w-full h-64 min-w-[540px]"
              role="img"
              aria-label="Cumulative multi-month TCO trajectory across cloud scenarios"
            >
              {yTicks.map((tick, idx) => {
                const y = toY(tick);
                return (
                  <g key={idx}>
                    <line
                      x1={padLeft}
                      y1={y}
                      x2={svgWidth - padRight}
                      y2={y}
                      stroke="#e2e8f0"
                      strokeWidth={1}
                    />
                    <text
                      x={padLeft - 8}
                      y={y + 4}
                      textAnchor="end"
                      className="fill-slate-500 text-[10px] font-mono"
                    >
                      {formatEur(tick)}
                    </text>
                  </g>
                );
              })}

              {xTicks.map((m) => {
                const x = toX(m);
                return (
                  <text
                    key={m}
                    x={x}
                    y={svgHeight - 10}
                    textAnchor="middle"
                    className="fill-slate-500 text-[10px] font-mono"
                  >
                    M{m}
                  </text>
                );
              })}

              {activeCurves.map((c) => {
                const pts = c.cumulativeCurve
                  .map((v, m) => `${toX(m).toFixed(1)},${toY(v).toFixed(1)}`)
                  .join(' ');
                const color = LINE_COLORS[c.scenario.type] ?? '#0f172a';
                const dash = c.scenario.feasibility === 'conditional' ? '5,4' : undefined;
                return (
                  <polyline
                    key={c.scenario.id}
                    fill="none"
                    stroke={color}
                    strokeWidth={2.25}
                    strokeDasharray={dash}
                    points={pts}
                  />
                );
              })}
            </svg>
          </div>
        )}
      </section>

      {/* Detailed Cost Line Breakdown per Scenario */}
      <section className="space-y-4">
        <h2 className="text-base font-semibold text-slate-900">Scenario cost line ledger</h2>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {computedScenarios.map((item) => {
            const sc = item.scenario;
            return (
              <div
                key={sc.id}
                className="border border-slate-200 bg-white rounded-lg p-5 space-y-4"
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">{sc.title}</h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {sc.targetProviders.join(' + ')} · Feasibility: {sc.feasibility}
                    </p>
                  </div>
                  <div className="text-right font-mono">
                    <div className="text-sm font-semibold text-slate-900">
                      {sc.feasibility === 'unassessed' && item.monthlyKnownEur === 0
                        ? 'Unassessed'
                        : `${formatEur(item.monthlyKnownEur)}/mo`}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      One-time {formatEur(item.totalOneTimeEur)}
                    </div>
                  </div>
                </div>

                <div className="border-t border-slate-100 divide-y divide-slate-100 text-xs">
                  {sc.costs.map((cost, idx) => (
                    <div key={idx} className="py-2 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-slate-800">{cost.label || cost.category}</div>
                        <div className="text-[11px] text-slate-500">
                          {cost.period === 'one_time' ? 'One-time' : 'Monthly'} · {cost.status}
                          {cost.evidenceIds.length > 0 && (
                            <>
                              {' · '}
                              <button
                                type="button"
                                onClick={() =>
                                  onInspectEvidence(
                                    cost.evidenceIds,
                                    `${sc.title} — ${cost.label || cost.category}`,
                                  )
                                }
                                className="underline hover:text-slate-900"
                              >
                                evidence
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="font-mono text-right shrink-0 text-slate-900">
                        {cost.status === 'unknown' || cost.base === null
                          ? 'Unknown'
                          : formatEur(cost.base)}
                      </div>
                    </div>
                  ))}
                  {item.oneTimeDualRunEur > 0 && (
                    <div className="py-2 flex items-start justify-between gap-3">
                      <div>
                        <div className="text-slate-800">Cutover dual-run overlap</div>
                        <div className="text-[11px] text-slate-500">
                          One-time · Sensitivity parameter
                        </div>
                      </div>
                      <div className="font-mono text-right text-slate-900">
                        {formatEur(item.oneTimeDualRunEur)}
                      </div>
                    </div>
                  )}
                </div>

                {sc.assumptions.length > 0 && (
                  <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-500 space-y-1">
                    {sc.assumptions.map((a, i) => (
                      <div key={i}>• {a}</div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
