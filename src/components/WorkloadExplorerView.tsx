import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { Assessment, PortabilityClass } from '../lib/assessmentTypes';
import { formatEur } from './OverviewView';

interface WorkloadExplorerViewProps {
  assessment: Assessment;
  onInspectEvidence: (evidenceIds: string[], context: string) => void;
}

const CLASS_STYLES: Record<PortabilityClass, string> = {
  portable: 'text-emerald-700 font-medium',
  rework: 'text-amber-700 font-medium',
  rewrite: 'text-rose-700 font-medium',
  unknown: 'text-slate-600 font-medium',
};

export function WorkloadExplorerView({
  assessment,
  onInspectEvidence,
}: WorkloadExplorerViewProps) {
  const [classFilter, setClassFilter] = useState<'all' | PortabilityClass>('all');
  const [query, setQuery] = useState('');

  const filteredResources = useMemo(() => {
    const q = query.trim().toLowerCase();
    return assessment.resources.filter((r) => {
      if (classFilter !== 'all' && r.classification !== classFilter) return false;
      if (!q) return true;
      return (
        r.id.toLowerCase().includes(q) ||
        (r.name ?? '').toLowerCase().includes(q) ||
        r.service.toLowerCase().includes(q) ||
        r.type.toLowerCase().includes(q) ||
        (r.recommendedEuTarget ?? '').toLowerCase().includes(q)
      );
    });
  }, [assessment.resources, classFilter, query]);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Workloads, code lock-in &amp; coverage</h1>
        <p className="text-sm text-slate-600 mt-1">
          Correlated view of observed AWS resources, declared repository SDK dependencies, and IAM scan coverage.
        </p>
      </div>

      {/* Service Coverage Manifest */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Discovery scope coverage</h2>
          <span className="text-xs text-slate-500">
            {assessment.coverage.services.filter((s) => s.completed).length} of{' '}
            {assessment.coverage.services.length} attempted scopes completed
          </span>
        </div>
        {assessment.coverage.services.length === 0 ? (
          <div className="border border-slate-200 bg-white rounded-lg p-5 text-sm text-slate-600">
            No live AWS discovery coverage manifest included in this bundle.
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {assessment.coverage.services.map((svc) => (
              <div
                key={svc.scope}
                className="border border-slate-200 bg-white rounded-lg p-3.5 space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-slate-900">
                    {svc.scope}
                  </span>
                  <span
                    className={`text-[11px] font-medium ${
                      svc.completed ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {svc.completed ? 'Complete' : 'Incomplete'}
                  </span>
                </div>
                <div className="font-mono text-lg font-semibold text-slate-900">
                  {svc.resourceCount}
                </div>
                {svc.missingPermissions && svc.missingPermissions.length > 0 && (
                  <div className="text-[11px] text-rose-700 truncate" title={svc.missingPermissions.join(', ')}>
                    Missing: {svc.missingPermissions.join(', ')}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Filter & Resource Table */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start overflow-x-auto">
            {(['all', 'portable', 'rework', 'rewrite', 'unknown'] as const).map((cls) => (
              <button
                key={cls}
                type="button"
                onClick={() => setClassFilter(cls)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap capitalize ${
                  classFilter === cls
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {cls}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter resource, service, target..."
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
            />
          </div>
        </div>

        <div className="border border-slate-200 bg-white rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-medium">Resource</th>
                  <th className="px-4 py-3 font-medium">Service / Type</th>
                  <th className="px-4 py-3 font-medium">Class</th>
                  <th className="px-4 py-3 font-medium text-right">Monthly spend</th>
                  <th className="px-4 py-3 font-medium">Target &amp; caveats</th>
                  <th className="px-4 py-3 font-medium text-right">Provenance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredResources.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                      No resources match the current filter.
                    </td>
                  </tr>
                ) : (
                  filteredResources.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 align-top">
                        <div className="font-mono font-medium text-slate-900">
                          {r.name || r.id}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                          {r.id} · {r.region}
                        </div>
                      </td>
                      <td className="px-4 py-3 align-top font-mono text-slate-700">
                        <div>{r.service}</div>
                        <div className="text-[11px] text-slate-500">{r.type}</div>
                      </td>
                      <td className="px-4 py-3 align-top capitalize">
                        <span className={CLASS_STYLES[r.classification]}>{r.classification}</span>
                      </td>
                      <td className="px-4 py-3 align-top font-mono text-right text-slate-900">
                        {r.monthlySpendEur !== null ? formatEur(r.monthlySpendEur) : 'Unknown'}
                      </td>
                      <td className="px-4 py-3 align-top max-w-md space-y-1">
                        {r.recommendedEuTarget && (
                          <div className="text-slate-900 font-medium">{r.recommendedEuTarget}</div>
                        )}
                        {r.wasteFlag && (
                          <div className="text-amber-700">Waste: {r.wasteFlag}</div>
                        )}
                        {r.caveat && <div className="text-slate-600">{r.caveat}</div>}
                      </td>
                      <td className="px-4 py-3 align-top text-right">
                        <button
                          type="button"
                          onClick={() =>
                            onInspectEvidence(r.evidenceIds, `${r.service} — ${r.name || r.id}`)
                          }
                          className="underline text-slate-600 hover:text-slate-900 whitespace-nowrap"
                        >
                          {r.evidenceIds.length} source{r.evidenceIds.length === 1 ? '' : 's'}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Declared Repo SDK Lock-in + Observed Dependencies */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="border border-slate-200 bg-white rounded-lg p-5 space-y-3">
          <div className="flex items-baseline justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Application &amp; IaC lock-in signals ({assessment.repoSignals.length})
            </h2>
            <span className="text-xs text-slate-500">
              {assessment.source.repoScanned ? 'Local repo scanned' : 'Repo scan not run'}
            </span>
          </div>

          {assessment.repoSignals.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">
              No repository SDK signals captured. Pass <span className="font-mono">--repo ./path</span> in the Go CLI to detect AWS SDK lock-in inside application code.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {assessment.repoSignals.map((sig) => (
                <div key={sig.id} className="py-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-slate-900">
                      {sig.packageOrModule}
                    </span>
                    <span className={CLASS_STYLES[sig.classification]}>{sig.classification}</span>
                  </div>
                  <div className="font-mono text-[11px] text-slate-500">
                    {sig.ecosystem} · {sig.filePath}
                  </div>
                  {sig.note && <p className="text-slate-700">{sig.note}</p>}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="border border-slate-200 bg-white rounded-lg p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">
            Observed &amp; declared dependencies ({assessment.dependencies.length})
          </h2>

          {assessment.dependencies.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">
              No dependency edges recorded in this bundle. Domovyk never invents edges solely because resources share an AWS account.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {assessment.dependencies.map((dep, i) => (
                <div key={i} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="font-mono text-slate-800 truncate">
                    {dep.sourceId} <span className="text-slate-400">→</span> {dep.targetId}
                  </div>
                  <div className="text-[11px] text-slate-500 shrink-0">
                    {dep.kind} · {dep.origin} · {dep.confidence}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
