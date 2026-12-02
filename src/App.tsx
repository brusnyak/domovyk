import { useMemo, useState } from 'react';
import {
  FileUp,
  Layers,
  LayoutDashboard,
  Printer,
  ShieldAlert,
  TrendingDown,
} from 'lucide-react';
import { EvidenceDrawer } from './components/EvidenceDrawer';
import { ImportExportView } from './components/ImportExportView';
import { OverviewView } from './components/OverviewView';
import { PrintReport } from './components/PrintReport';
import { SovereigntyView } from './components/SovereigntyView';
import { TcoSensitivityView } from './components/TcoSensitivityView';
import { WorkloadExplorerView } from './components/WorkloadExplorerView';
import type { Assessment, SensitivityControls } from './lib/assessmentTypes';
import { SAMPLE_ASSESSMENTS } from './lib/samples';
import { computeAllScenariosTco, DEFAULT_SENSITIVITY } from './lib/tco';

type WorkspaceView = 'overview' | 'tco' | 'workloads' | 'sovereignty' | 'import';

const NAV_ITEMS: Array<{
  id: WorkspaceView;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'tco', label: 'TCO & sensitivity', icon: TrendingDown },
  { id: 'workloads', label: 'Workloads & lock-in', icon: Layers },
  { id: 'sovereignty', label: 'Sovereignty', icon: ShieldAlert },
  { id: 'import', label: 'Import & report', icon: FileUp },
];

const SAMPLE_OPTIONS = [
  { key: 'saas-hybrid-eu', label: 'Acme SaaS (Hybrid EU wins)' },
  { key: 'lambda-locked-stay', label: 'FinLedger (Stay on AWS wins)' },
  { key: 'eu-north-1-incomplete', label: 'Sandbox (Incomplete IAM)' },
];

export default function App() {
  const [view, setView] = useState<WorkspaceView>('overview');
  const [selectedSampleKey, setSelectedSampleKey] = useState<string>('saas-hybrid-eu');
  const [assessment, setAssessment] = useState<Assessment>(
    SAMPLE_ASSESSMENTS['saas-hybrid-eu'],
  );
  const [controls, setControls] = useState<SensitivityControls>(DEFAULT_SENSITIVITY);
  const [importNotice, setImportNotice] = useState<string[]>([]);

  const [evidenceDrawer, setEvidenceDrawer] = useState<{
    open: boolean;
    ids: string[];
    context?: string;
  }>({ open: false, ids: [] });

  const computedScenarios = useMemo(
    () => computeAllScenariosTco(assessment, controls),
    [assessment, controls],
  );

  function handleLoadSample(key: string) {
    const sample = SAMPLE_ASSESSMENTS[key];
    if (!sample) return;
    setSelectedSampleKey(key);
    setAssessment(sample);
    setControls(DEFAULT_SENSITIVITY);
    setImportNotice([]);
    setView('overview');
  }

  function handleLoadAssessment(next: Assessment, warnings: string[]) {
    setSelectedSampleKey('');
    setAssessment(next);
    setControls(DEFAULT_SENSITIVITY);
    setImportNotice(warnings);
    setView('overview');
  }

  function handleInspectEvidence(ids: string[], context: string) {
    setEvidenceDrawer({ open: true, ids, context });
  }

  function handlePrintReport() {
    window.print();
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <div className="min-h-screen flex flex-col lg:flex-row no-print">
        {/* Left Sidebar */}
        <aside className="w-full lg:w-64 shrink-0 bg-white border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col justify-between">
          <div>
            <div className="px-5 h-16 border-b border-slate-200 flex items-center">
              <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
                domovyk
              </span>
            </div>

            <nav className="p-3 flex lg:flex-col gap-1 overflow-x-auto">
              {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
                const active = view === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setView(id)}
                    className={`flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-slate-100 text-slate-900 font-semibold'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="hidden lg:block p-4 border-t border-slate-200 space-y-2.5">
            <label className="block space-y-1.5">
              <span className="block text-xs font-medium text-slate-600">
                Sample assessment
              </span>
              <select
                value={selectedSampleKey}
                onChange={(e) => handleLoadSample(e.target.value)}
                className="w-full text-xs bg-white border border-slate-300 rounded-lg px-2.5 py-2 text-slate-800 focus:outline-none focus:border-slate-900"
              >
                {!selectedSampleKey && (
                  <option value="">Custom imported bundle</option>
                )}
                {SAMPLE_OPTIONS.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              Local-first viewer. All parsing runs inside your browser with zero credential uploads.
            </p>
          </div>
        </aside>

        {/* Main Workspace Column */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Top Bar */}
          <header className="h-16 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-6">
            <div className="min-w-0 flex items-center gap-2 text-xs text-slate-500 truncate">
              <span className="shrink-0">Assessments</span>
              <span aria-hidden="true">/</span>
              <span className="font-medium text-slate-900 truncate">
                {assessment.title || assessment.id}
              </span>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setView('import')}
                className="px-3.5 py-2 border border-slate-300 bg-white text-slate-800 text-xs font-medium rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                Import bundle
              </button>
              <button
                type="button"
                onClick={handlePrintReport}
                className="px-4 py-2 bg-slate-900 text-white text-xs font-medium rounded-lg hover:bg-slate-800 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print report</span>
              </button>
            </div>
          </header>

          {/* Main Content */}
          <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-8 space-y-6">
            {importNotice.length > 0 && (
              <div className="border border-amber-200 bg-amber-50 rounded-lg px-4 py-3 text-xs text-amber-900 flex items-start justify-between gap-4">
                <div className="space-y-1">
                  {importNotice.map((msg, i) => (
                    <div key={i}>{msg}</div>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setImportNotice([])}
                  className="text-amber-900 underline shrink-0"
                >
                  Dismiss
                </button>
              </div>
            )}

            {view === 'overview' && (
              <OverviewView
                assessment={assessment}
                computedScenarios={computedScenarios}
                horizonMonths={controls.horizonMonths}
                onInspectEvidence={handleInspectEvidence}
                onOpenScenarioTab={() => setView('tco')}
                onOpenWorkloadsTab={() => setView('workloads')}
              />
            )}

            {view === 'tco' && (
              <TcoSensitivityView
                assessment={assessment}
                computedScenarios={computedScenarios}
                controls={controls}
                onChangeControls={setControls}
                onResetControls={() => setControls(DEFAULT_SENSITIVITY)}
                onInspectEvidence={handleInspectEvidence}
              />
            )}

            {view === 'workloads' && (
              <WorkloadExplorerView
                assessment={assessment}
                onInspectEvidence={handleInspectEvidence}
              />
            )}

            {view === 'sovereignty' && (
              <SovereigntyView
                assessment={assessment}
                onInspectEvidence={handleInspectEvidence}
              />
            )}

            {view === 'import' && (
              <ImportExportView
                assessment={assessment}
                onLoadAssessment={handleLoadAssessment}
                onLoadSample={handleLoadSample}
                onPrintReport={handlePrintReport}
              />
            )}
          </main>
        </div>
      </div>

      {/* Print-only executive summary */}
      <PrintReport
        assessment={assessment}
        computedScenarios={computedScenarios}
        horizonMonths={controls.horizonMonths}
      />

      {/* Evidence Provenance Slide-Over */}
      <EvidenceDrawer
        open={evidenceDrawer.open}
        evidenceIds={evidenceDrawer.ids}
        allEvidence={assessment.evidence}
        contextLabel={evidenceDrawer.context}
        onClose={() => setEvidenceDrawer({ open: false, ids: [] })}
      />
    </div>
  );
}
