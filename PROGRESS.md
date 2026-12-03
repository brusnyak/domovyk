# PROGRESS: domovyk (for Yegor)

Status: in-development (pre-alpha). Scope: v0.0 to v0.3 implemented. Build, vet, and tests pass; GitHub Actions CI on push/PR.

## Done
- [x] `README.md` — reframed as pre-migration readiness assessment (AWS→EU), ASCII architecture diagram, honest generate claims, Known Issues section
- [x] `LICENSE` (full Apache-2.0 text), `go.mod`
- [x] `docs/SPEC.md`, `docs/THREAT-MODEL.md` (draft), `docs/RESEARCH.md`, `docs/ROADMAP.md`, `docs/PRICE.md`
- [x] `cmd/domovyk/main.go` — compiled, `go build` and `go vet` pass; CLI with `discover`, `score`, `price`, `generate`
- [x] `internal/inventory` — Resource + Inventory types, JSON save/load (mode 0600), versioned manifest with account ID, region, per-service coverage, pagination completion, unit tested
- [x] `internal/discover` — read-only AWS discovery (EC2, EBS, RDS, S3, EKS, Lambda, IAM) with injected mockable clients, pagination on every paginated API, caller context + 2-min per-service timeout, nil-safe conversion, no credential CLI flags (issue #4), unit tested (nil fields, pagination, access denied, partial failures). **Bug fix: EBS volumes were tagged `Service: "ec2"` and scored `portable`; now `Service: "ebs"` → `rework`. Regression test added.**
- [x] `internal/score` — classifies resources as portable/rework/rewrite using map/domovyk-map.yaml, unit tested (bug fix: classify match-length comparison; EBS regression test).
- [x] `internal/generate` — v0.3 OpenTofu HCL generation (`hcloud_*` / `ovh_*`) for portable/rework resources, unit tested. Now emits `provider.tf` with `required_providers`, provider block, API-token + region variables so `tofu apply` can run after review. Uses actual AMI from inventory.
  - **Bug fixes (this session):**
    - Hetzner has no managed database product: `generate` now skips RDS for Hetzner instead of emitting invalid `hcloud_database` HCL
    - Region mapping: AWS region names (e.g. `eu-central-1`) were passed verbatim into EU provider HCL; servers/volumes/buckets now emit provider-valid regions (`nbg1` Hetzner, `PAR1` OVHcloud)
    - Volume region set via `targetRegion`
- [x] `go build ./cmd/domovyk`, `go vet ./...`, `go test ./...` all pass
- [x] `npx ai-shipcheck .` → `READY`, 5/5 checks, 0 findings
- [x] `.gitignore` — ignores `.env` / `.*env*` (resolved ShipCheck medium finding)
- [x] `scripts/shipcheck.sh` — pre-release gate: go build/vet/test + ShipCheck scan
- [x] GitHub Actions CI: `.github/workflows/ci.yml` build/vet/test on push and PR
- [x] `iam/domovyk-readonly-policy.json` — reviewed against actual SDK calls; `sts:GetCallerIdentity` added; simulator check pending live AWS
- [x] `map/domovyk-map.yaml` — 30 rows, each carrying `checked_on: "2026-11-23"` and `status: reviewed` per `map/SCHEMA.md`
- [x] `map/prices.yaml` — Hetzner + OVHcloud rows with checked_on and status; OVHcloud compute/managed_db marked unverified pending page confirmation
- [x] `tf/reference-aws/` — OpenTofu reference setup: main.tf, variables.tf, vpc.tf, ec2.tf, rds.tf, s3.tf, alb.tf, README.md
- [x] `deploy/k8s/README.md` — container proof: kind + domovyk score job, real output captured
- [x] `docs/AWS-E2E-FINDINGS.md` — real AWS eu-north-1 discovery: 10 IAM roles, all unknown/unmapped
- [x] README + SPEC + RESEARCH reconciled: verified/unverified contradiction resolved; map rows cited as source of truth; architecture diagram consolidated
- [x] Price data gap sizing vs MoveInfra `eu-cloud-prices`: domovyk covers Hetzner/OVHcloud only, manually maintained; MoveInfra covers AWS/Azure/GCP + UpCloud/Hetzner/Scaleway/OVHcloud/Exoscale, monthly API refresh. domovyk does not yet consume MoveInfra catalogue (known gap).

- [x] IAM policy simulator check against real AWS (account `004406188742`, read-only): all write actions (ec2:RunInstances/TerminateInstances, s3:PutObject/DeleteBucket, lambda:CreateFunction, rds:CreateDBInstance) → explicitDeny under domovyk's policy; `iam:CreateUser` allowed via the principal's pre-existing AccountFullAccessRole, not domovyk's policy.
- [ ] Run `price` against a real FOCUS billing export (synthetic testdata exists; verified working on synthetic data)
- [ ] Reference AWS `.tf` apply into a sandbox account (owner decision; spend is owner's decision — will not run)
- [ ] Portfolio drafts: owner review; lingonberry-ops has no data

## Next steps
- **Live `discover` against AWS is BLOCKED** — credentials expired 2026-11-23 (401/403/InvalidToken on all 7 services). `aws login --profile new-profile-name` fails: AWS CLI v2.40.3 bundled Python missing `prompt_toolkit`. Installed prompt_toolkit into `~/.local/lib/python3.14/site-packages` but `aws login` still reports "No package metadata was found for prompt_toolkit" — the PyInstaller bundle may not use that path. `aws login` also requires an interactive browser flow (human step: login/CAPTCHA/2FA).
  - To unblock: refresh credentials (`aws login` or write short-lived creds to `~/.aws/credentials` mode 0600), then run:
    1. `go run ./cmd/domovyk discover --region eu-north-1 --profile default --out inventory.json`
    2. `go run ./cmd/domovyk score --inventory inventory.json --out score.json`
    3. `go run ./cmd/domovyk generate --inventory inventory.json --out generated --target hetzner` (or ovhcloud)
    4. Review `generated/*.tf`, right-size, then `tofu apply` in a sandbox.
- [ ] Run `domovyk price` with a real FOCUS 1.2 billing export.
- [ ] Verify seed rows and IAM policy before claiming anything on a CV.

## Unverified items
- [ ] Live `discover` against AWS (blocked on credential refresh + aws login)
- [ ] Run `price` against a real FOCUS billing export (synthetic testdata exists; verified working on synthetic data)
- [ ] Threat model is a draft, not reviewed (`docs/THREAT-MODEL.md`)
- [ ] Reference AWS plan has no cost figure (`tf/reference-aws/README.md`)
- [ ] Any price number: none written; none should be added without `checked_on`
- [ ] Portfolio drafts: owner review; lingonberry-ops has no data

## Verified (owner-cited, in docs/RESEARCH.md)
- EU Data Act switching charges end 12 Jan 2027; parallel multi-cloud egress allowed at cost.
