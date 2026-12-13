![domovyk](https://img.shields.io/badge/go-1.24-blue?logo=go) ![CI](https://img.shields.io/github/actions/workflow/status/brusnyak/domovyk/.github/workflows/ci.yml?label=CI) ![License](https://img.shields.io/badge/license-Apache--2.0-green)

# domovyk

**Pre-migration readiness assessment for AWS→EU moves.** A Go CLI that runs on your own machine with a read-only IAM role and produces an evidence bundle (inventory → portability score → price comparison → OpenTofu HCL) for a human expert to review before quoting a fixed-price move to Hetzner, OVHcloud, or staying on AWS.

domovyk does not move anything, does not upload credentials, and does not hand your infrastructure to an agent. Its output is a reviewable proposal: what you have, whether it's portable, what it would cost on EU providers, and what OpenTofu would provision — so you can decide whether switching is worth the cost and risk.

## Why this exists

MoveInfra and similar services will execute the migration for you (fixed price from €4,900, read-only discovery, 30-day switch-back). domovyk is the **pre-flight** for that decision: it runs locally, stays under your control, and produces the evidence an MSP or consultancy needs to scope and price the move. The EU Data Act bans switching charges and data-egress fees from 12 January 2027 — the financial barrier to moving is falling, but the technical decision (what moves, what stays, what breaks) still needs evidence. domovyk supplies that evidence.

## What it does

| Command | Purpose | Status |
|---|---|---|
| `discover` | Read-only inventory of an AWS account into `inventory.json`. EC2/EBS, RDS, S3, EKS, Lambda, IAM — paginated, nil-safe, with per-service coverage manifest. | ✅ Implemented |
| `score` | Classify each resource as `portable`, `rework`, or `rewrite` against the open mapping data (`map/domovyk-map.yaml`). | ✅ Implemented |
| `price` | Compare a FOCUS 1.2 billing export with sourced Hetzner/OVHcloud price lists. Every row carries a `checked_on` date and `verified`/`unverified` status. | ✅ Implemented |
| `report` | Render `score.json` (plus optional `price.json`) into one Markdown or self-contained HTML exit-evidence pack: verdict, score table, risks, cost delta, migration waves, cutover/rollback, appendix with input hashes. `--format md\|html`. | ✅ Implemented |
| `generate` | Emit OpenTofu HCL (`hcloud_*` / `ovh_*`) for portable/rework resources from a scored inventory. Rewrite and unknown resources are skipped; Hetzner has no managed database product, so RDS resources are not generated for that target. Review and right-size before `tofu apply`. | ✅ Implemented |

## Architecture (ASCII)

```
                    +-----------------------------+
                    |   AWS account (read-only    |
                    |   IAM role, local machine)  |
                    +-----------------------------+
                                |
                                v
              +---------------------------------------+
              |  domovyk discover                     |
              |  inventory.json (resources + coverage)|
              +---------------------------------------+
                                |
                                v
              +---------------------------------------+
              |  domovyk score                        |
              |  score.json (portable/rework/rewrite) |
              +---------------------------------------+
                                |
                                v
              +---------------------------------------+
              |  domovyk price                        |
              |  price.json (FOCUS vs Hetzner/OVH)    |
              +---------------------------------------+
                                |
                                v
              +---------------------------------------+
              |  domovyk generate                     |
              |  OpenTofu HCL bundle (review first)   |
              +---------------------------------------+
                                |
                                v
                    [ human expert reviews bundle ]
                    [ quotes fixed-price move or   ]
                    [ recommends stay-on-AWS       ]
```

## Quick start

```sh
# 1. Build
go build ./cmd/domovyk

# 2. Discover (read-only; needs valid AWS credentials)
#    Refresh credentials first if expired: aws login
./domovyk discover --region eu-central-1 --out inventory.json

# 3. Score portability
./domovyk score --inventory inventory.json --out score.json

# 4. Price against Hetzner/OVHcloud (bundled synthetic FOCUS export)
./domovyk price --focus internal/price/testdata/focus.csv --out price.json

# 4b. Optional: use the vendored open EU price snapshot instead (CC BY 4.0, see map/eu-cloud-prices.SOURCE.md)
./domovyk price --source eu-cloud-prices --focus internal/price/testdata/focus.csv --out price.json

# 4c. One-file evidence pack
./domovyk report --score score.json --price price.json --format html --out exit-pack.html

# 5. Generate OpenTofu HCL for review (not apply)
./domovyk generate --inventory inventory.json --out generated --target hetzner
```

`discover` uses `--profile` for a named profile; the default profile resolves credentials through `~/.aws/config` / `~/.aws/credentials` via the AWS SDK default chain. Secret keys are never accepted on the command line.

## Capabilities

| Capability | Detail |
|---|---|
| Read-only discovery | Paginated AWS API calls, caller context + 2-minute per-service timeout, nil-safe response conversion, per-service coverage manifest |
| Versioned inventory | `inventory.json` with `manifest.schema`, `account_id`, `region`, `regions`, `services[].{attempted,completed,pagination_complete,first_error}`, `total_resources` |
| Portability scoring | Schema-validated mapping rows (`map/domovyk-map.yaml`), exact-match-then-substring matching, stable result ordering |
| Price comparison | FOCUS 1.2 CSV parsing, explicit FX conversion, `no_price` with provenance (never invents a verification date), atomic mode-0600 output |
| OpenTofu generation | `hcloud_instance`, `hcloud_volume`, `ovh_instance`, `ovh_volume`, `ovh_database`, `hcloud_bucket`, `ovh_bucket` HCL with advisory pricing; provider block + `required_providers` emitted. Hetzner has no managed database product, so RDS resources are skipped for that target. |

## Honest limits

- **It plans, it does not move.** `generate` emits OpenTofu HCL; you review, right-size, and `tofu apply` yourself. Nothing is provisioned automatically.
- **Instance types are best-effort approximations**, not verified capacity matches.
- **Lambda-heavy accounts → `rewrite`, not lift-and-shift.**
- **No compliance claims.** This is not legal advice. The EU Data Act text is the reference.
- **Prices are point-in-time.** Read the `checked_on` date before trusting a number.
- **Price-data scope:** domovyk's `map/prices.yaml` is a manually maintained subset covering Hetzner and OVHcloud only, refreshed 2026-11-18, with some rows marked `unverified`. MoveInfra's open `eu-cloud-prices` catalogue covers AWS/Azure/GCP plus UpCloud/Hetzner/Scaleway/OVHcloud/Exoscale and refreshes monthly from provider APIs. domovyk does not yet consume it; that is a known gap (see `map/prices.NOTES.md`).
- The IAM policy in `iam/` has been reviewed against the actual SDK calls but not yet run through the AWS IAM policy simulator.
## Known issues (fixed in this release)

- **Hetzner managed databases.** Hetzner Cloud has no managed database product. `generate` used to emit invalid `hcloud_database` HCL for RDS resources; it now skips them for the Hetzner target with no file emitted.
- **Region mapping.** AWS region names (e.g. `eu-central-1`) were passed verbatim into EU provider HCL. Servers, volumes, and buckets now emit provider-valid regions (`nbg1` for Hetzner, `PAR1` for OVHcloud); review and adjust before `tofu apply`.
- **Volume pricing advisory-only.** Block volume prices are shown as `0.00 EUR/mo` in `plan.tf` comments; source them from `map/prices.yaml` or your provider's page before relying on them.
- **`hcloud_bucket`/`ovh_bucket` resource names unverified.** These are best-effort approximations from the provider Terraform schemas; confirm against the provider registry before apply.

## Verification

```sh
go build ./cmd/domovyk
go vet ./...
go test ./...
```

All three pass on go1.27.4 darwin/arm64 (this session). CI (`.github/workflows/ci.yml`) runs build/vet/test on every push and PR.

ShipCheck pre-launch scan: `verdict: ready`, 5/5 checks passed, 0 findings (`node bin/shipcheck.mjs ./domovyk --with-native --no-save`).

Live discovery was attempted against a real AWS account in eu-north-1 this session; all 7 services returned auth errors (401/403/InvalidToken) — credentials need refreshing via `aws login` before discovery returns real data. `discover` correctly reports each service's `first_error` and `completed=false` rather than fabricating results.

## Roadmap

v0.0–v0.3 implemented (`discover`, `score`, `price`, `generate`). v0.4–v0.5 (measured cut-over, monthly drift job, plugin contract tests) are roadmap-only. See `docs/ROADMAP.md`.

## Docs

| Document | What it covers |
|---|---|
| `docs/SPEC.md` | Architecture, versioned inventory schema, six stages, credentials, price-list source decision |
| `docs/ROADMAP.md` | Release plan, gates from GitHub issues #1 / #3 / #4 |
| `docs/RESEARCH.md` | Competitors and open questions, verified vs unverified labels |
| `docs/THREAT-MODEL.md` | Draft threat model (not yet reviewed) |
| `docs/AWS-E2E-FINDINGS.md` | Real AWS eu-north-1 discovery results |
| `tf/reference-aws/` | OpenTofu reference setup (VPC, EC2, RDS, S3, ALB) — sandbox account only |

## Licence

Code: Apache-2.0 (full text in `LICENSE`). Mapping data in `map/`: intended CC-BY-4.0 (licence file for the data not added yet).
