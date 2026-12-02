# Domovyk Assessment Contract (`assessment.schema.json` v1.0.0)

Status: Canonical contract between the **Local Go CLI (`domovyk`)** and the **Standalone Studio Viewer**.

## Architecture

```
  1. Read-Only AWS API         2. Billing Export          3. Optional Repo Scan
  (EC2/EBS/RDS/S3/EKS/         (FOCUS 1.2 or              (*.tf, package.json,
   Lambda/IAM/ALB/NAT)          AWS CUR 2.0 CSV)           go.mod, requirements.txt)
           \                           |                           /
            +--------------------------+--------------------------+
                                       |
                                       v
                     [ Local Go CLI: `domovyk assess` ]
                     - Consumes MoveInfra CC-BY-4.0 prices + map
                     - Detects AWS waste (idle, NAT, egress, GP2)
                     - Correlates live infra + billing + repo SDKs
                     - Computes 4-scenario TCO + unknowns
                                       |
                                       v
                     assessment.json (schemaVersion 1.0.0)
                     (redacted via `--redact`, mode 0600)
                                       |
               +-----------------------+-----------------------+
               |                                               |
               v                                               v
    Standalone HTML Report                        Studio Web Workspace
    (`domovyk report --format html`)              (Zero-backend browser viewer
                                                   via `domovyk ui` or drag-drop)
```

## Non-Negotiable Contract Invariants

1. **Go owns canonical discovery & billing math.** Studio consumes `assessment.json` directly and never invents provider SKUs, fake AWS resources, or compliance claims.
2. **Unknowns are never `$0`.** Any cost item with `status: "unknown"` must set `low: null, base: null, high: null` and appear in the `unmodeled` row + `missingEvidence` array.
3. **Every metric links to `evidenceIds`.** Every `Resource`, `Dependency`, `RepoSignal`, `CostEstimate`, and `SovereigntyCheck` references entries in top-level `evidence[]`.
4. **Incomplete AWS coverage stays explicit.** If any service in `coverage.services[]` has `completed: false` or `paginationComplete: false`, scenarios that rely on that scope cannot be marked `feasible` without noting `missingEvidence`.
5. **Stay / Optimize AWS is a first-class winner.** When `rewrite` dependencies (DynamoDB, Lambda, Step Functions, Cognito) or Ops Tax outweigh compute savings, `stay` or `optimize` is marked `recommended: true`.
6. **Price provenance is mandatory.** `catalogue.checkedOn` and `catalogue.oldestPriceDate` travel with every bundle; stale catalogues (>30 days) trigger an explicit viewer warning.

## Legacy Compatibility (`inventory.json` + `focus.csv`)

Users on Domovyk `v0.1`–`v0.3` can drop their existing `inventory.json` and `focus.csv` into the Studio **Import** screen. The browser performs a transparent client-side upgrade into a `v1.0.0` preview bundle with all unverified fields explicitly marked `unverified` / `unknown` and a banner prompting `domovyk assess` for full TCO.
