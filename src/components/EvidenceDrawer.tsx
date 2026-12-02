import { X, ExternalLink, ShieldCheck, AlertTriangle } from 'lucide-react';
import type { EvidenceRecord } from '../lib/assessmentTypes';

interface EvidenceDrawerProps {
  open: boolean;
  evidenceIds: string[];
  allEvidence: EvidenceRecord[];
  contextLabel?: string;
  onClose: () => void;
}

const KIND_LABELS: Record<EvidenceRecord['kind'], string> = {
  api: 'AWS Read-Only API',
  billing: 'Billing Export',
  provider_source: 'Provider Catalogue',
  measurement: 'Telemetry Measurement',
  repo_scan: 'Local Repo / IaC Scan',
  user_input: 'Operator Input',
  inference: 'Deterministic Inference',
};

export function EvidenceDrawer({
  open,
  evidenceIds,
  allEvidence,
  contextLabel,
  onClose,
}: EvidenceDrawerProps) {
  if (!open) return null;

  const matched =
    evidenceIds.length > 0
      ? allEvidence.filter((ev) => evidenceIds.includes(ev.id))
      : allEvidence;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/25 no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Evidence provenance inspector"
    >
      <div className="w-full max-w-lg bg-white h-full border-l border-slate-200 flex flex-col">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 truncate">
              Evidence provenance
            </h2>
            {contextLabel && (
              <p className="text-xs text-slate-500 mt-0.5 truncate">{contextLabel}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 transition-colors"
            aria-label="Close evidence panel"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {matched.length === 0 ? (
            <div className="border border-slate-200 rounded-lg p-5 bg-slate-50 text-sm text-slate-600 flex items-start gap-3">
              <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
              <div>
                <p className="font-medium text-slate-900">No linked evidence records</p>
                <p className="text-xs text-slate-600 mt-1">
                  This item has no verified source ID attached. Treat associated estimates as unverified until confirmed locally.
                </p>
              </div>
            </div>
          ) : (
            matched.map((ev) => (
              <div
                key={ev.id}
                className="border border-slate-200 rounded-lg p-4 bg-white space-y-2.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs text-slate-500 flex items-center gap-1.5 flex-wrap">
                      <span>{KIND_LABELS[ev.kind]}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{ev.id}</span>
                    </div>
                    <p className="text-sm font-medium text-slate-900 mt-0.5 break-words">
                      {ev.source}
                    </p>
                  </div>
                  <span
                    className={`text-xs font-medium shrink-0 ${
                      ev.status === 'verified'
                        ? 'text-emerald-700'
                        : ev.status === 'estimated'
                          ? 'text-amber-700'
                          : 'text-slate-600'
                    }`}
                  >
                    {ev.status === 'verified' ? 'Verified' : ev.status === 'estimated' ? 'Estimated' : 'Unverified'}
                  </span>
                </div>

                <div className="text-xs text-slate-500 flex flex-wrap gap-x-3 gap-y-1 font-mono">
                  <span>Captured {ev.capturedAt.slice(0, 10)}</span>
                  {ev.checkedAt && <span>Checked {ev.checkedAt}</span>}
                  <span>Confidence: {ev.confidence}</span>
                </div>

                {ev.note && (
                  <p className="text-xs text-slate-700 leading-relaxed pt-1 border-t border-slate-100">
                    {ev.note}
                  </p>
                )}

                {ev.locator && (
                  <a
                    href={ev.locator}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900 underline pt-1"
                  >
                    Source reference
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            ))
          )}
        </div>

        <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 text-xs text-slate-600 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-slate-500 shrink-0" />
          <span>Every headline figure in Domovyk traces back to local CLI capture logs or dated provider sources.</span>
        </div>
      </div>
    </div>
  );
}
