import type { Assessment } from './assessmentTypes';

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  assessment?: Assessment;
}

const VALID_SCENARIO_TYPES = new Set(['stay', 'optimize', 'hybrid', 'exit']);
const VALID_CLASSIFICATIONS = new Set(['portable', 'rework', 'rewrite', 'unknown']);
const VALID_COST_STATUSES = new Set(['verified', 'estimated', 'unknown']);

export function validateAssessmentBundle(input: unknown): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { valid: false, errors: ['Root payload must be a JSON object.'], warnings };
  }

  const obj = input as Record<string, unknown>;

  if (obj.schemaVersion !== '1.0.0') {
    errors.push(
      `Unsupported or missing schemaVersion: expected "1.0.0", got ${JSON.stringify(obj.schemaVersion)}.`,
    );
  }

  if (typeof obj.id !== 'string' || obj.id.trim() === '') {
    errors.push('Missing required string field "id".');
  }
  if (typeof obj.generatedAt !== 'string' || obj.generatedAt.trim() === '') {
    errors.push('Missing required ISO timestamp "generatedAt".');
  }
  if (typeof obj.engineVersion !== 'string' || obj.engineVersion.trim() === '') {
    errors.push('Missing required string field "engineVersion".');
  }

  // Catalogue
  const catalogue = obj.catalogue as Record<string, unknown> | undefined;
  if (!catalogue || typeof catalogue !== 'object') {
    errors.push('Missing required object "catalogue".');
  } else {
    if (typeof catalogue.checkedOn !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(catalogue.checkedOn)) {
      errors.push('catalogue.checkedOn must be a YYYY-MM-DD calendar date.');
    } else {
      const checkedDate = Date.parse(catalogue.checkedOn);
      const ageDays = (Date.now() - checkedDate) / (1000 * 60 * 60 * 24);
      if (Number.isFinite(ageDays) && ageDays > 30) {
        warnings.push(
          `Provider price catalogue was last checked on ${catalogue.checkedOn} (${Math.floor(ageDays)} days ago). Refresh via MoveInfra eu-cloud-prices before signing off.`,
        );
      }
    }
    if (catalogue.stale) {
      warnings.push('Bundle explicitly marks price catalogue as stale.');
    }
  }

  // Source
  const source = obj.source as Record<string, unknown> | undefined;
  if (!source || typeof source !== 'object') {
    errors.push('Missing required object "source".');
  } else {
    if (source.provider !== 'aws') {
      errors.push(`Unsupported source.provider: expected "aws", got ${JSON.stringify(source.provider)}.`);
    }
    if (!Array.isArray(source.regions)) {
      errors.push('source.regions must be an array of region strings.');
    }
  }

  // Coverage
  const coverage = obj.coverage as Record<string, unknown> | undefined;
  if (!coverage || typeof coverage !== 'object') {
    errors.push('Missing required object "coverage".');
  } else {
    if (!Array.isArray(coverage.services)) {
      errors.push('coverage.services must be an array.');
    } else {
      const incomplete = (coverage.services as Array<Record<string, unknown>>).filter(
        (s) => s && (s.completed === false || s.paginationComplete === false),
      );
      if (incomplete.length > 0) {
        warnings.push(
          `${incomplete.length} AWS discovery scope(s) did not complete (${incomplete.map((s) => s.scope).join(', ')}). Feasibility remains conditional.`,
        );
      }
    }
  }

  // Arrays
  for (const key of ['resources', 'dependencies', 'repoSignals', 'scenarios', 'sovereignty', 'evidence', 'limitations']) {
    if (!Array.isArray(obj[key])) {
      errors.push(`Missing or invalid array "${key}".`);
    }
  }

  if (Array.isArray(obj.resources)) {
    (obj.resources as Array<Record<string, unknown>>).forEach((r, idx) => {
      if (!r || typeof r.id !== 'string' || !VALID_CLASSIFICATIONS.has(String(r.classification))) {
        errors.push(`resources[${idx}] has invalid id or classification.`);
      }
    });
  }

  if (Array.isArray(obj.scenarios)) {
    if (obj.scenarios.length === 0) {
      errors.push('scenarios array must contain at least one scenario.');
    }
    (obj.scenarios as Array<Record<string, unknown>>).forEach((sc, idx) => {
      if (!sc || !VALID_SCENARIO_TYPES.has(String(sc.type))) {
        errors.push(`scenarios[${idx}] has invalid type.`);
      }
      if (!Array.isArray(sc.costs)) {
        errors.push(`scenarios[${idx}].costs must be an array.`);
      } else {
        (sc.costs as Array<Record<string, unknown>>).forEach((c, cIdx) => {
          if (!VALID_COST_STATUSES.has(String(c.status))) {
            errors.push(`scenarios[${idx}].costs[${cIdx}] has invalid status.`);
          }
          if (c.status === 'unknown' && c.base !== null && c.base !== undefined) {
            errors.push(
              `scenarios[${idx}].costs[${cIdx}] violates unknown-cost invariant: status "unknown" must have null cost values (never 0).`,
            );
          }
        });
      }
    });
  }

  if (errors.length > 0) {
    return { valid: false, errors, warnings };
  }

  return {
    valid: true,
    errors: [],
    warnings,
    assessment: obj as unknown as Assessment,
  };
}

export function redactAssessmentBundle(assessment: Assessment): Assessment {
  const hashString = (val: string, prefix: string): string => {
    let h = 2166136261;
    for (let i = 0; i < val.length; i++) {
      h ^= val.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return `${prefix}-${(h >>> 0).toString(16).padStart(8, '0')}`;
  };

  return {
    ...assessment,
    redacted: true,
    source: {
      ...assessment.source,
      accountRef: assessment.source.accountRef ? hashString(assessment.source.accountRef, 'acct') : undefined,
    },
    resources: assessment.resources.map((r) => ({
      ...r,
      id: hashString(r.id, r.service),
      name: r.name ? hashString(r.name, 'res') : undefined,
    })),
    dependencies: assessment.dependencies.map((d) => ({
      ...d,
      sourceId: hashString(d.sourceId, 'src'),
      targetId: hashString(d.targetId, 'tgt'),
    })),
    repoSignals: assessment.repoSignals.map((sig) => ({
      ...sig,
      filePath: sig.filePath.replace(/^\/Users\/[^/]+|^\/home\/[^/]+/g, '~'),
    })),
  };
}
