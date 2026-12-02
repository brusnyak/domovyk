# Local Engineering Agent Handoff — Domovyk Standalone Engine

**Target repository:** `brusnyak/domovyk` (Go 1.24 CLI)  
**Partner UI in this workspace:** Zero-backend Studio Decision Viewer consuming `/schemas/assessment.schema.json` (`schemaVersion: "1.0.0"`)

---

## 1. Strategic Refocus (Why We Are Changing Scope)

Competitor crawl (`moveinfra/eu-cloud-prices`, `moveinfra/cloud-bill-analyzer`, `moveinfra/eu-cloud-mcp`, `moveinfra/cloud-lock-in-scanner`, Holori, Vantage, Faddom, CAST Highlight) showed:

- **Do NOT compete head-to-head** on a generic multi-tenant FinOps SaaS or hand-maintained 24-row YAML price files. MoveInfra already open-sourced `eu-cloud-prices` & `eu-cloud-map` (`CC BY 4.0`) and `cloud-bill-analyzer` (`Apache-2.0`).
- **Compete on the 3 gaps MoveInfra does NOT solve:**
  1. **Neutrality (`Stay` & `Optimize AWS` vs `Hybrid EU` vs `Full Exit`):** Quantify AWS waste (NAT Gateway, Inter-AZ egress, unattached EBS, GP2→GP3, Savings Plans) so staying on AWS is a credible recommendation when migration isn't worth it.
  2. **Hybrid EU + Ops Tax realism:** Model *Hetzner compute + Scaleway/OVH/UpCloud Managed Postgres* alongside self-managed Ops FTE hours and dual-run migration weeks.
  3. **3-Source Correlation:** Combine **Live Read-Only AWS Discovery + Billing Export (FOCUS 1.2 / CUR 2.0) + Local Repo/IaC Scan (`--repo`)** into one single `assessment.json` (`schemas/assessment.schema.json`).

---

## 2. Immediate Fixes Required in Go CLI (`v0.3` → `v0.4`)

### A. Adopt MoveInfra Open Data (`CC BY 4.0`) + Automated Verification
- Replace manual `map/prices.yaml` maintenance with a `make sync-catalogue` / Go importer reading `moveinfra/eu-cloud-prices` (`data/eu-cloud-prices.json`) and `moveinfra/eu-cloud-map` with attribution in `/NOTICE`.
- Preserve `checked_on` and `status` (`verified` | `unverified`) per row; never fabricate missing SKUs.

### B. Fix Billing Unit Normalization Bug (Critical)
- Current `price` logic (mirrored in `internal/price`) fails when a FOCUS service has >1 `ConsumedUnit` (e.g. EC2 Hours + EBS GB + DataTransfer GB) or when EU SKUs are priced per `month` while AWS FOCUS bills `Hours`.
- Fix:
  1. Split each billing group by `ChargeCategory` (`Usage`, `Credit`, `Tax`, `Discount`) and sub-classify `ResourceType` / `ChargeDescription` into `compute_hours`, `block_gb_month`, `object_gb_month`, `egress_gb`, `nat_gb`, `managed_db_hours`, `requests`.
  2. Normalize compute/DB hours against `730 hours/month` when matching monthly EU SKUs.
  3. Support **AWS CUR 2.0 CSV** alongside **FOCUS 1.2 CSV** (auto-detect headers).

### C. Expand Read-Only AWS Discovery (High-Impact Cost & Lock-In Services)
Extend `internal/discover` + `iam/domovyk-readonly-policy.json` (verify via IAM Policy Simulator):
- `ec2:DescribeNatGateways` (NAT Gateway count + hourly/GB waste detection)
- `elasticloadbalancing:DescribeLoadBalancers`, `DescribeTargetGroups` (ALB/NLB count + idle LBs)
- `ec2:DescribeAddresses` (unassociated Elastic IPs)
- `ec2:DescribeSnapshots` (owner=self, age > 90 days)
- `ec2:DescribeVpcs`, `DescribeSecurityGroups` (network topology edges)
- `elasticache:DescribeCacheClusters`
- `logs:DescribeLogGroups` (retention + storedBytes)
- `cloudfront:ListDistributions`
- `route53:ListHostedZones`

Keep strict read-only boundary: **no** `s3:GetObject`, `lambda:GetFunction`, `ec2:DescribeInstanceAttribute`, `secretsmanager:GetSecretValue`.

### D. Add Optional `--repo <path>` Local Lock-In Scanner
- Read-only local filesystem scan (zero network calls):
  - `*.tf` / `*.tf.json` / `terraform.tfstate` (optional): detect AWS provider resources & modules (`aws_dynamodb_table`, `aws_lambda_function`, `aws_sqs_queue`, `aws_cognito_user_pool`, etc.).
  - `package.json` / `package-lock.json`: detect `@aws-sdk/client-*`, `aws-sdk`, `aws-cdk-lib`, `sst`.
  - `go.mod`: detect `github.com/aws/aws-sdk-go-v2/service/*`.
  - `requirements.txt` / `pyproject.toml`: detect `boto3`, `aws-cdk`.
- Emit findings into `assessment.repoSignals[]` with `origin: "declared"` and `evidenceIds` pointing to `kind: "repo_scan"`.

### E. Implement `domovyk assess`, `export --redact`, and `ui`
```
domovyk assess \
  --inventory inventory.json \
  --focus billing.csv \
  --repo ./my-app \
  --targets hetzner,scaleway,ovhcloud,upcloud \
  --out assessment.json

domovyk export --in assessment.json --redact --out assessment-redacted.json
domovyk ui --in assessment.json   # serves the static Studio viewer locally on 127.0.0.1
```

---

## 3. Ownership & Interface Contract

```
LOCAL GO AGENT                          STUDIO WEB VIEWER
--------------                          -----------------
AWS Read-Only Discovery                 Zero-backend React viewer
FOCUS 1.2 / CUR 2.0 Normalization       Drag-drop assessment.json
Repo / IaC SDK Scanner                  Interactive TCO sensitivity sliders
MoveInfra Catalogue Sync                Workload / Evidence / Repo explorer
Deterministic 4-Scenario TCO            Sovereignty & EU Data Act checklist
Redacted Export (mode 0600)             Printable CTO/CFO HTML/PDF report
       |                                       |
       +--- /schemas/assessment.schema.json ---+
```

---

## 4. Acceptance Criteria (Given / When / Then)

1. **Unit mismatch fix:** Given a real AWS FOCUS 1.2 or CUR 2.0 CSV with EC2 billed in `Hours` plus `DataTransfer` in `GB`, when `domovyk assess` runs, EC2 compute maps cleanly against `730h/mo` EU compute SKUs and data transfer maps separately to egress—never `no_price` solely due to mixed units.
2. **Incomplete discovery safety:** Given `iam` or `rds` returns `AccessDenied`, when `domovyk assess` runs, `coverage.services[]` records `completed: false` with `missingPermissions`, and any dependent scenario is forced to `conditional` or `unassessed`.
3. **Unknown cost integrity:** Given an AWS service with no mapped EU price (e.g., AWS Bedrock or Step Functions), when scenarios are calculated, its cost row has `status: "unknown"` and `low/base/high: null`—never `0`.
4. **Stay / Optimize wins when appropriate:** Given a Lambda + DynamoDB + EventBridge heavy account, when `domovyk assess` runs, `exit` is marked `infeasible` (or `conditional` with rewrite blockers) and `optimize` or `stay` is marked `recommended: true`.
5. **Redaction:** Given `domovyk export --redact`, account IDs, ARNs, bucket names, and local repo paths are deterministically hashed/masked before leaving the operator's machine, while preserving resource counts, service types, and cost totals.
6. **Schema parity:** Output of `domovyk assess` validates cleanly against `/schemas/assessment.schema.json` (`schemaVersion: "1.0.0"`).
