import type {
  Assessment,
  AssessmentResource,
  EvidenceRecord,
  PortabilityClass,
  Scenario,
} from './assessmentTypes';

interface LegacyInventory {
  manifest?: {
    schema?: string;
    generated_at?: string;
    account_id?: string;
    region?: string;
    regions?: string[];
    services?: Record<
      string,
      {
        attempted?: boolean;
        completed?: boolean;
        resource_count?: number;
        first_error?: string;
        pagination_complete?: boolean;
      }
    >;
    total_resources?: number;
  };
  resources?: Array<{
    id?: string;
    service?: string;
    type?: string;
    region?: string;
    state?: string;
    tags?: Record<string, string>;
    details?: Record<string, string>;
  }>;
}

const SERVICE_CLASSIFICATION: Record<
  string,
  { cls: PortabilityClass; target: string; caveat: string }
> = {
  ec2: {
    cls: 'portable',
    target: 'Hetzner Cloud / OVHcloud Public Cloud',
    caveat: 'Instance sizing and AMI require mapping; review burst vs dedicated vCPU.',
  },
  ebs: {
    cls: 'rework',
    target: 'Provider Block Volume + Velero snapshots',
    caveat: 'Cross-cloud snapshot copy requires data sync; check IOPS tier.',
  },
  s3: {
    cls: 'rework',
    target: 'OVHcloud / Scaleway / Hetzner Object Storage',
    caveat: 'Copy data via rclone; IAM bucket policies and lifecycle rules need translation.',
  },
  rds: {
    cls: 'rework',
    target: 'Scaleway / OVHcloud / UpCloud Managed PostgreSQL',
    caveat: 'Logical replication cutover (pgcopydb --follow); Hetzner lacks native managed DB.',
  },
  eks: {
    cls: 'rework',
    target: 'OVHcloud Managed K8s / Scaleway Kapsule / Talos on Hetzner',
    caveat: 'IRSA, ALB controller, and CSI drivers must be rebuilt.',
  },
  lambda: {
    cls: 'rewrite',
    target: 'Long-running containers or K8s jobs',
    caveat: 'AWS Lambda triggers and IAM execution roles have no direct drop-in equivalent.',
  },
  dynamodb: {
    cls: 'rewrite',
    target: 'PostgreSQL / Valkey (application rewrite)',
    caveat: 'Data model and SDK calls must be rewritten.',
  },
  iam: {
    cls: 'unknown',
    target: 'Keycloak / OIDC / target cloud RBAC',
    caveat: 'IAM roles reflect AWS control-plane permissions and cannot be lift-and-shifted.',
  },
};

// RFC-4180 browser-safe CSV parser (handles quoted commas, CRLF, BOM)
export function parseCsvRows(rawText: string): string[][] {
  const text = rawText.replace(/^\ufeff/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    if (row.some((c) => c !== '')) rows.push(row);
  }
  return rows;
}

export interface ParsedBillingSummary {
  format: 'focus_1.2' | 'aws_cur_2.0';
  period: string;
  currency: string;
  totalMonthlyOriginal: number;
  totalMonthlyEur: number;
  byServiceEur: Record<string, number>;
  computeHours: number;
  storageGbMonth: number;
  egressGb: number;
}

export function parseBillingExportCsv(csvText: string, usdToEurRate = 0.92): ParsedBillingSummary {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    throw new Error('Billing CSV must include a header row and at least one data row.');
  }

  const header = rows[0];
  const colIdx = new Map<string, number>();
  header.forEach((h, i) => colIdx.set(h, i));

  const isFocus = colIdx.has('ServiceName') && colIdx.has('BilledCost') && colIdx.has('BillingCurrency');
  const isCur =
    (colIdx.has('lineItem/ProductCode') || colIdx.has('product_product_name')) &&
    (colIdx.has('lineItem/UnblendedCost') || colIdx.has('line_item_unblended_cost'));

  if (!isFocus && !isCur) {
    throw new Error(
      'Unrecognized CSV header. Expected FOCUS 1.2 (ServiceName, BilledCost, BillingCurrency) or AWS CUR 2.0 (lineItem/ProductCode, lineItem/UnblendedCost).',
    );
  }

  const byServiceEur: Record<string, number> = {};
  let totalOriginal = 0;
  let totalEur = 0;
  let computeHours = 0;
  let storageGbMonth = 0;
  let egressGb = 0;
  let detectedCurrency = 'EUR';
  let period = '';

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const get = (k: string) => {
      const idx = colIdx.get(k);
      return idx !== undefined ? (r[idx] ?? '') : '';
    };

    const service = isFocus
      ? get('ServiceName')
      : get('lineItem/ProductCode') || get('product_product_name') || 'Unknown';
    const rawCost = Number(isFocus ? get('BilledCost') : get('lineItem/UnblendedCost') || get('line_item_unblended_cost'));
    if (!Number.isFinite(rawCost)) continue;

    const currency = isFocus ? get('BillingCurrency') || 'USD' : get('lineItem/CurrencyCode') || 'USD';
    detectedCurrency = currency;
    const fx = currency === 'EUR' ? 1 : currency === 'USD' ? usdToEurRate : 1;
    const costEur = rawCost * fx;

    totalOriginal += rawCost;
    totalEur += costEur;
    byServiceEur[service] = (byServiceEur[service] ?? 0) + costEur;

    if (!period) {
      const start = isFocus ? get('ChargePeriodStart') : get('lineItem/UsageStartDate');
      if (start.length >= 7) period = start.slice(0, 7);
    }

    const unit = (isFocus ? get('ConsumedUnit') : get('pricing/unit')).toLowerCase();
    const qty = Number(isFocus ? get('ConsumedQuantity') : get('lineItem/UsageAmount')) || 0;
    if (qty > 0) {
      if (unit.includes('hour') || unit === 'hrs' || unit === 'h') {
        computeHours += qty;
      } else if (unit.includes('gb-mo')) {
        storageGbMonth += qty;
      } else if (unit === 'gb' && service.toLowerCase().includes('transfer')) {
        egressGb += qty;
      }
    }
  }

  return {
    format: isFocus ? 'focus_1.2' : 'aws_cur_2.0',
    period: period || new Date().toISOString().slice(0, 7),
    currency: detectedCurrency,
    totalMonthlyOriginal: totalOriginal,
    totalMonthlyEur: totalEur,
    byServiceEur,
    computeHours,
    storageGbMonth,
    egressGb,
  };
}

export function buildAssessmentFromLegacyInputs(options: {
  inventoryJsonText?: string;
  billingCsvText?: string;
  usdToEurRate?: number;
}): Assessment {
  let inv: LegacyInventory | null = null;
  if (options.inventoryJsonText?.trim()) {
    inv = JSON.parse(options.inventoryJsonText) as LegacyInventory;
    if (!inv || !Array.isArray(inv.resources)) {
      throw new Error('Legacy inventory.json must contain a "resources" array.');
    }
  }

  let billing: ParsedBillingSummary | null = null;
  if (options.billingCsvText?.trim()) {
    billing = parseBillingExportCsv(options.billingCsvText, options.usdToEurRate ?? 0.92);
  }

  if (!inv && !billing) {
    throw new Error('Provide at least an inventory.json or a FOCUS/CUR billing CSV.');
  }

  const now = new Date().toISOString();
  const evidence: EvidenceRecord[] = [];
  if (inv) {
    evidence.push({
      id: 'ev-legacy-inventory',
      kind: 'api',
      source: `domovyk v0.1-v0.3 inventory.json (${inv.resources?.length ?? 0} resources)`,
      capturedAt: inv.manifest?.generated_at ?? now,
      confidence: 'medium',
      status: 'verified',
      note: 'Imported from legacy inventory.json without dependency graph or repo scan.',
    });
  }
  if (billing) {
    evidence.push({
      id: 'ev-legacy-billing',
      kind: 'billing',
      source: `${billing.format.toUpperCase()} CSV (${billing.period}, ${billing.currency})`,
      capturedAt: now,
      confidence: 'high',
      status: 'verified',
      note: `Total parsed: €${billing.totalMonthlyEur.toFixed(2)}/mo (${billing.computeHours.toFixed(0)} compute hrs, ${billing.storageGbMonth.toFixed(0)} GB-mo storage).`,
    });
  }

  const resources: AssessmentResource[] = (inv?.resources ?? []).map((r, idx) => {
    const svc = (r.service || 'unknown').toLowerCase();
    const mapping = SERVICE_CLASSIFICATION[svc] ?? {
      cls: 'unknown' as PortabilityClass,
      target: 'Unmapped — manual review required',
      caveat: `Service "${r.service || 'unknown'}" has no mapping row in client preview.`,
    };
    return {
      id: r.id || `res-${idx}`,
      name: r.tags?.Name,
      provider: 'aws',
      region: r.region || inv?.manifest?.region || 'eu-central-1',
      service: svc,
      type: r.type || 'unknown',
      state: r.state || 'unknown',
      classification: mapping.cls,
      monthlySpendEur: null,
      spendStatus: 'unknown',
      recommendedEuTarget: mapping.target,
      caveat: mapping.caveat,
      evidenceIds: ['ev-legacy-inventory'],
    };
  });

  // Add billing-discovered services if no inventory was provided
  if (!inv && billing) {
    Object.entries(billing.byServiceEur).forEach(([svcName, eur]) => {
      const lower = svcName.toLowerCase();
      const key =
        lower.includes('ec2') ? 'ec2'
        : lower.includes('s3') ? 's3'
        : lower.includes('rds') ? 'rds'
        : lower.includes('lambda') ? 'lambda'
        : lower.includes('eks') ? 'eks'
        : lower.includes('dynamo') ? 'dynamodb'
        : 'unknown';
      const mapping = SERVICE_CLASSIFICATION[key] ?? {
        cls: 'unknown' as PortabilityClass,
        target: 'Unmapped billing line',
        caveat: 'Imported from billing CSV only; run `domovyk discover` for resource topology.',
      };
      resources.push({
        id: `bill-${key}-${svcName}`,
        name: svcName,
        provider: 'aws',
        region: 'billing-export',
        service: key === 'unknown' ? svcName : key,
        type: 'billing-aggregate',
        classification: mapping.cls,
        monthlySpendEur: Number(eur.toFixed(2)),
        spendStatus: 'verified',
        recommendedEuTarget: mapping.target,
        caveat: mapping.caveat,
        evidenceIds: ['ev-legacy-billing'],
      });
    });
  }

  const serviceCoverage = Object.entries(inv?.manifest?.services ?? {}).map(([scope, c]) => ({
    scope,
    attempted: Boolean(c.attempted),
    completed: Boolean(c.completed),
    paginationComplete: Boolean(c.pagination_complete),
    resourceCount: c.resource_count ?? 0,
    missingPermissions: c.first_error ? [c.first_error] : [],
    limitations: [],
  }));

  const currentMonthly = billing ? Number(billing.totalMonthlyEur.toFixed(2)) : null;
  const rewriteCount = resources.filter((r) => r.classification === 'rewrite').length;
  const unknownCount = resources.filter((r) => r.classification === 'unknown').length;

  const scenarios: Scenario[] = [
    {
      id: 'sc-stay',
      type: 'stay',
      title: 'Stay on AWS',
      summary: 'Current baseline from imported billing/inventory.',
      targetProviders: ['aws'],
      feasibility: currentMonthly !== null ? 'feasible' : 'unassessed',
      recommended: currentMonthly === null,
      costs: [
        {
          category: 'infrastructure',
          label: 'AWS monthly spend (imported)',
          currency: 'EUR',
          low: currentMonthly,
          base: currentMonthly,
          high: currentMonthly,
          period: 'monthly',
          status: currentMonthly !== null ? 'verified' : 'unknown',
          evidenceIds: billing ? ['ev-legacy-billing'] : ['ev-legacy-inventory'],
        },
      ],
      assumptions: ['Imported directly in browser from legacy v0.1-v0.3 files.'],
      blockers: [],
      missingEvidence: billing ? [] : ['No FOCUS 1.2 or CUR 2.0 billing CSV supplied.'],
    },
    {
      id: 'sc-optimize',
      type: 'optimize',
      title: 'Optimize AWS',
      summary: 'Rightsizing and commitment tuning require full `domovyk assess` run.',
      targetProviders: ['aws'],
      feasibility: 'conditional',
      costs: [
        {
          category: 'infrastructure',
          label: 'Optimized AWS estimate (requires live metrics / CUR)',
          currency: 'EUR',
          low: null,
          base: null,
          high: null,
          period: 'monthly',
          status: 'unknown',
          evidenceIds: [],
        },
      ],
      assumptions: ['Legacy inventory.json does not capture NAT Gateway/utilization metrics.'],
      blockers: [],
      missingEvidence: ['Run `domovyk assess` locally to compute waste and NAT/egress optimizations.'],
    },
    {
      id: 'sc-hybrid',
      type: 'hybrid',
      title: 'Hybrid EU Architecture',
      summary: 'Requires full provider catalogue matching via Go CLI.',
      targetProviders: ['hetzner', 'scaleway'],
      feasibility: 'unassessed',
      costs: [
        {
          category: 'unmodeled',
          label: 'Target EU pricing pending `domovyk assess`',
          currency: 'EUR',
          low: null,
          base: null,
          high: null,
          period: 'monthly',
          status: 'unknown',
          evidenceIds: [],
        },
      ],
      assumptions: [],
      blockers: rewriteCount > 0 ? [`${rewriteCount} rewrite resource(s) detected.`] : [],
      missingEvidence: [
        'Legacy import mode does not fabricate EU SKU equivalents.',
        ...(unknownCount > 0 ? [`${unknownCount} resource(s) remain unmapped/unknown.`] : []),
      ],
    },
    {
      id: 'sc-exit',
      type: 'exit',
      title: 'Full Cloud Exit',
      summary: 'Blocked or unassessed until full dependency & billing correlation completes.',
      targetProviders: ['hetzner'],
      feasibility: rewriteCount > 0 ? 'conditional' : 'unassessed',
      costs: [
        {
          category: 'unmodeled',
          label: 'Full exit TCO unassessed in legacy preview',
          currency: 'EUR',
          low: null,
          base: null,
          high: null,
          period: 'monthly',
          status: 'unknown',
          evidenceIds: [],
        },
      ],
      assumptions: [],
      blockers: rewriteCount > 0 ? [`${rewriteCount} rewrite services require application refactoring.`] : [],
      missingEvidence: ['Run `domovyk assess --inventory ... --focus ... --repo ...` for verified EU pricing.'],
    },
  ];

  return {
    schemaVersion: '1.0.0',
    id: `legacy-import-${Date.now()}`,
    title: inv?.manifest?.account_id
      ? `Imported AWS Account ${inv.manifest.account_id} (Legacy Preview)`
      : 'Imported Billing / Inventory Preview',
    generatedAt: now,
    engineVersion: 'browser-legacy-adapter-1.0',
    catalogue: {
      source: 'Legacy browser preview (no EU SKU pricing fabricated)',
      license: 'Apache-2.0',
      catalogueVersion: 'preview',
      checkedOn: now.slice(0, 10),
      oldestPriceDate: 'not_available',
      stale: false,
    },
    source: {
      provider: 'aws',
      accountRef: inv?.manifest?.account_id,
      regions: inv?.manifest?.regions ?? (inv?.manifest?.region ? [inv.manifest.region] : ['imported']),
      billingPeriod: billing?.period,
      billingFormat: billing?.format ?? 'none',
      inventoryHash: 'browser-imported',
      repoScanned: false,
    },
    coverage: {
      resourceCoveragePct: inv ? 65 : 25,
      spendModeledPct: billing ? 100 : 0,
      services: serviceCoverage,
    },
    resources,
    dependencies: [],
    repoSignals: [],
    scenarios,
    sovereignty: [
      {
        dimension: 'data_residency',
        status: inv ? 'verified' : 'unassessed',
        summary: inv
          ? `Discovered in region(s): ${(inv.manifest?.regions ?? [inv.manifest?.region]).filter(Boolean).join(', ')}`
          : 'No region inventory imported yet.',
        evidenceIds: inv ? ['ev-legacy-inventory'] : [],
      },
      {
        dimension: 'provider_ownership',
        status: 'risk_identified',
        summary: 'Source workload runs on US-headquartered hyperscaler (AWS).',
        evidenceIds: [],
      },
      {
        dimension: 'operational_access',
        status: 'unassessed',
        summary: 'Support and KMS key access controls not verified in legacy import.',
        evidenceIds: [],
      },
      {
        dimension: 'data_processing',
        status: 'unassessed',
        summary: 'DPA and subprocessor chain not evaluated.',
        evidenceIds: [],
      },
      {
        dimension: 'exit_readiness',
        status: 'unassessed',
        summary: 'EU Data Act switching charges and export paths require review.',
        evidenceIds: [],
      },
    ],
    evidence,
    limitations: [
      'Imported via browser legacy adapter (v0.1-v0.3 compatibility mode).',
      'Missing dependency edges, repo SDK scan, and verified MoveInfra EU SKU pricing — run `domovyk assess` locally for complete TCO.',
    ],
  };
}
