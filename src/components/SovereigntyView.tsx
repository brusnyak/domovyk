import type { Assessment, SovereigntyDimension, SovereigntyStatus } from '../lib/assessmentTypes';

interface SovereigntyViewProps {
  assessment: Assessment;
  onInspectEvidence: (evidenceIds: string[], context: string) => void;
}

const DIMENSION_LABELS: Record<SovereigntyDimension, string> = {
  data_residency: 'Data residency & backups',
  provider_ownership: 'Corporate ownership & jurisdiction',
  operational_access: 'Operational & KMS key access',
  data_processing: 'DPA & subprocessors',
  exit_readiness: 'Switching & EU Data Act readiness',
};

const STATUS_META: Record<SovereigntyStatus, { label: string; cls: string }> = {
  verified: { label: 'Verified', cls: 'text-emerald-700' },
  risk_identified: { label: 'Risk identified', cls: 'text-amber-700' },
  unassessed: { label: 'Unassessed', cls: 'text-slate-600' },
  not_applicable: { label: 'Not applicable', cls: 'text-slate-500' },
};

export function SovereigntyView({ assessment, onInspectEvidence }: SovereigntyViewProps) {
  return (
    <div className="space-y-8">
      <div className="max-w-3xl space-y-2">
        <h1 className="text-xl font-bold text-slate-900">Sovereignty &amp; exit readiness ledger</h1>
        <p className="text-sm text-slate-600 leading-relaxed">
          Factual tracking of residency, provider jurisdiction, key ownership, and switching friction.
          EU hosting alone does not establish GDPR compliance; this ledger is an engineering checklist, not legal certification.
        </p>
      </div>

      <div className="border border-slate-200 bg-white rounded-lg divide-y divide-slate-200">
        {assessment.sovereignty.map((row) => {
          const st = STATUS_META[row.status] ?? STATUS_META.unassessed;
          return (
            <div
              key={row.dimension}
              className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
            >
              <div className="space-y-1 max-w-2xl">
                <div className="flex items-center gap-3">
                  <h2 className="text-sm font-semibold text-slate-900">
                    {DIMENSION_LABELS[row.dimension]}
                  </h2>
                  <span className={`text-xs font-medium ${st.cls}`}>{st.label}</span>
                </div>
                <p className="text-sm text-slate-700 leading-relaxed">{row.summary}</p>
                {row.detail && <p className="text-xs text-slate-500">{row.detail}</p>}
              </div>

              <div className="shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    onInspectEvidence(row.evidenceIds, DIMENSION_LABELS[row.dimension])
                  }
                  className="text-xs text-slate-600 hover:text-slate-900 underline whitespace-nowrap"
                >
                  {row.evidenceIds.length > 0
                    ? `Inspect ${row.evidenceIds.length} source(s)`
                    : 'No linked evidence'}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="border border-slate-200 bg-white rounded-lg p-5 space-y-2 text-xs text-slate-600">
        <div className="font-semibold text-slate-900">Regulatory context (EU Data Act)</div>
        <p className="leading-relaxed">
          Under Regulation (EU) 2023/2854 (EU Data Act), one-off cloud switching charges phase out from{' '}
          <span className="font-mono text-slate-900">2027-01-12</span>, while parallel multi-cloud data transfer remains billed at cost.
          Routine production egress and application lock-in remain architectural engineering concerns evaluated separately above.
        </p>
      </div>
    </div>
  );
}
