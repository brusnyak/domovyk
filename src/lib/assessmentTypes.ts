export type PortabilityClass = 'portable' | 'rework' | 'rewrite' | 'unknown';
export type ConfidenceLevel = 'high' | 'medium' | 'low';
export type EvidenceStatus = 'verified' | 'estimated' | 'unverified';
export type CostStatus = 'verified' | 'estimated' | 'unknown';
export type ScenarioType = 'stay' | 'optimize' | 'hybrid' | 'exit';
export type FeasibilityState = 'feasible' | 'conditional' | 'infeasible' | 'unassessed';
export type SovereigntyDimension =
  | 'data_residency'
  | 'provider_ownership'
  | 'operational_access'
  | 'data_processing'
  | 'exit_readiness';
export type SovereigntyStatus = 'verified' | 'risk_identified' | 'unassessed' | 'not_applicable';

export interface CatalogueMetadata {
  source: string;
  license: string;
  catalogueVersion: string;
  checkedOn: string;
  oldestPriceDate: string;
  stale?: boolean;
}

export interface SourceMetadata {
  provider: 'aws';
  accountRef?: string;
  regions: string[];
  billingPeriod?: string;
  billingFormat?: 'focus_1.2' | 'aws_cur_2.0' | 'none';
  inventoryHash: string;
  billingHash?: string;
  repoScanned?: boolean;
}

export interface ServiceCoverageEntry {
  scope: string;
  attempted: boolean;
  completed: boolean;
  paginationComplete?: boolean;
  resourceCount: number;
  missingPermissions?: string[];
  limitations?: string[];
}

export interface CoverageSummary {
  resourceCoveragePct: number;
  spendModeledPct: number;
  services: ServiceCoverageEntry[];
}

export interface AssessmentResource {
  id: string;
  name?: string;
  provider: string;
  region: string;
  service: string;
  type: string;
  state?: string;
  workloadId?: string;
  classification: PortabilityClass;
  monthlySpendEur: number | null;
  spendStatus?: CostStatus;
  recommendedEuTarget?: string;
  wasteFlag?: string;
  caveat?: string;
  evidenceIds: string[];
}

export interface DependencyEdge {
  sourceId: string;
  targetId: string;
  kind: 'network' | 'identity' | 'data' | 'runtime' | 'configuration';
  origin: 'observed' | 'declared' | 'inferred';
  confidence: ConfidenceLevel;
  evidenceIds: string[];
}

export interface RepoSignal {
  id: string;
  ecosystem: 'npm' | 'go' | 'python' | 'java' | 'terraform' | 'other';
  packageOrModule: string;
  awsService: string;
  classification: PortabilityClass;
  filePath: string;
  note?: string;
  evidenceIds: string[];
}

export interface OptimizationLever {
  label: string;
  monthlySavingsEur: number;
  effort: 'low' | 'medium' | 'high';
  evidenceIds?: string[];
}

export interface ScenarioDefaults {
  opsHoursPerMonth?: number;
  opsHourlyRateEur?: number;
  migrationWeeks?: number;
  dualRunMonths?: number;
}

export interface CostLineItem {
  category:
    | 'infrastructure'
    | 'network_egress'
    | 'operations'
    | 'migration'
    | 'support'
    | 'risk'
    | 'unmodeled';
  label?: string;
  currency: string;
  low: number | null;
  base: number | null;
  high: number | null;
  period: 'monthly' | 'one_time';
  status: CostStatus;
  evidenceIds: string[];
}

export interface Scenario {
  id: string;
  type: ScenarioType;
  title: string;
  summary?: string;
  targetProviders: string[];
  feasibility: FeasibilityState;
  recommended?: boolean;
  optimizationLevers?: OptimizationLever[];
  defaults?: ScenarioDefaults;
  costs: CostLineItem[];
  assumptions: string[];
  blockers: string[];
  missingEvidence: string[];
}

export interface SovereigntyCheck {
  dimension: SovereigntyDimension;
  status: SovereigntyStatus;
  summary: string;
  detail?: string;
  evidenceIds: string[];
}

export interface EvidenceRecord {
  id: string;
  kind:
    | 'api'
    | 'billing'
    | 'provider_source'
    | 'measurement'
    | 'repo_scan'
    | 'user_input'
    | 'inference';
  source: string;
  capturedAt: string;
  checkedAt?: string;
  locator?: string;
  artifactHash?: string;
  confidence: ConfidenceLevel;
  status: EvidenceStatus;
  note?: string;
}

export interface Assessment {
  schemaVersion: '1.0.0';
  id: string;
  title?: string;
  redacted?: boolean;
  isSample?: boolean;
  generatedAt: string;
  engineVersion: string;
  catalogue: CatalogueMetadata;
  source: SourceMetadata;
  coverage: CoverageSummary;
  resources: AssessmentResource[];
  dependencies: DependencyEdge[];
  repoSignals: RepoSignal[];
  scenarios: Scenario[];
  sovereignty: SovereigntyCheck[];
  evidence: EvidenceRecord[];
  limitations: string[];
}

export interface SensitivityControls {
  horizonMonths: number;
  opsHourlyRateEur: number;
  opsHoursMultiplier: number;
  migrationDayRateEur: number;
  migrationEffortMultiplier: number;
  dualRunMonthsOverride: number | null;
  optimizationCapturePct: number;
}
