# **Domovyk — Complete product & implementation specification**

**Positioning:** Independent cloud decision intelligence  
**Audience:** MSPs, IT consultancies, agencies and SaaS companies  
**Business model:** Open-source CLI + paid assessments + professional services  
**Implementation:** Google AI Studio + local engineering agent  
**Repository:** [brusnyak/domovyk](https://github.com/brusnyak/domovyk?utm_source=chatgpt.com)

## **1\. Product vision**

**Domovyk — Know where your infrastructure belongs.**

An independent platform that helps organizations determine where to run their infrastructure based on actual costs, technical dependencies, operational requirements, portability and sovereignty considerations.

Domovyk must answer five questions:

*   What infrastructure do we actually have?
    
*   Are we spending more than necessary?
    
*   How dependent are we on our current provider?
    
*   Which alternative architecture makes sense?
    
*   Is switching worth the cost and risk?
    

The product must remain useful even when its recommendation is to **stay on AWS**.

## **2\. Product catalogue**

**Cloud Economics**

Billing analysis, waste detection, rightsizing, total cost of ownership and savings scenarios.

**Cloud Portability**

Infrastructure dependencies, proprietary services, lock-in and replacement options.

**Digital Sovereignty**

Data residency, provider ownership, jurisdiction, subprocessors and evidence gaps.

**Migration Intelligence**

Destination architecture, migration complexity, cost, sequencing and rollback planning.

**Continuous Intelligence**

Cost changes, infrastructure drift, new lock-in and evolving provider alternatives.

The flagship paid product combines these into a **Cloud Decision Assessment** suitable for presentation to a CTO, CFO or client.

## **3\. Competitive strategy**

Competitor

Strength

Domovyk response

MoveInfra

EU cloud migration

Independent, multi-scenario decisions

Cloudamize

Infrastructure assessment

Transparent, local-first analysis

CAST Highlight

Application portability

Combine application and infrastructure evidence

Vantage / OpenCost

Cloud cost visibility

Connect economics to portability

Hyperscaler migration tools

Mature discovery

Provider-neutral destination comparison

Do not compete by building another comprehensive FinOps platform or managed migration service.

The potential moat is the combination of:

**Versioned provider mappings + dependency intelligence + defensible economics + verified migration outcomes.**

This is a proposed competitive advantage, not yet validated.

## **4\. Ideal system architecture**

### **Technology decisions**

Layer

Implementation

Core engine

Existing Go CLI

Discovery

AWS SDK; provider adapters later

Billing normalization

FOCUS-compatible imports

Provider catalogue

Versioned YAML/JSON datasets

Infrastructure generation

Existing OpenTofu generator

Web workspace

React + TypeScript + Vite

API

Go HTTP service

Hosted persistence

PostgreSQL, when required

Authentication

Managed OIDC provider

AI

Optional report interpretation and research

Verification

Native tests + optional ShipCheck

**Do not rewrite the Go engine in TypeScript.** Studio should build the interface against a shared API and schema contract.

AI must not control cost calculations, invent infrastructure resources or independently authorize migrations.

## **5\. Core intelligence engine**

### **Infrastructure graph**

The existing inventory model must evolve from a list of resources into a dependency-aware representation.

ILLUSTRATIVE WORKLOAD TOPOLOGY

● Portable● Rework● Rewrite● Unknown

Every dependency must identify whether it was observed, declared or inferred.

Do not infer that two resources communicate simply because they exist in the same AWS account.

### **Provider intelligence catalogue**

Each provider mapping must include:

*   Supported capabilities, regions, limits and service maturity.
    
*   Equivalent functionality and missing features.
    
*   Operational requirements and migration complexity.
    
*   Pricing source, currency, verification date and licensing.
    
*   Confidence, limitations and evidence provenance.
    

A managed database cannot be treated as equivalent to an unmanaged virtual machine without accounting for the additional operational responsibilities.

## **6\. Cloud economics engine**

Compare four scenarios by default:

Scenario

Description

Stay

Current infrastructure and expenditure

Optimize

Rightsizing and reducing existing cloud waste

Hybrid

Move suitable workloads while retaining managed services

Exit

Move all feasible workloads to alternative infrastructure

Calculate total cost of ownership using:

\\\[ TCO = I + M + N + O + S + R \\\]

Where infrastructure, migration, networking, operations, support and quantified risk allowances are included.

Unknown costs must remain visible rather than silently defaulting to zero.

### **Interactive economics concept**

ILLUSTRATIVE SCENARIO — NOT CUSTOMER DATA

## **Cloud investment decision**

Current monthly spend

**€8,000**

Optimized AWS spend

**€6,200**

Target infrastructure

**€2,600**

Additional monthly operations

**€1,500**

One-time migration cost

**€12,000**

**Three-year cumulative cost**

Stay

€288,000

Optimize

€223,200

Migrate

€159,600

Annual savings vs current

# **€46,800**

Payback vs current

# **3.1 months**

**Lowest modeled 36-month cost:** Migrate.

Simplified model. Excludes discounting, taxes, growth, uncertainty and additional optimization costs.

The production engine must additionally support sensitivity analysis, utilization, discounts, commitments, exchange rates, data transfer, redundancy, growth assumptions and low/base/high estimates.

## **7\. Sovereignty assessment**

Do not market this as automated GDPR compliance certification.

Evaluate separate dimensions:

Dimension

Evidence required

Data residency

Actual deployment and backup regions

Provider ownership

Corporate ownership and jurisdiction

Operational access

Support and administrator access

Data processing

DPA and subprocessors

Exit readiness

Export formats, contracts and switching limitations

Statuses: `verified`, `risk_identified`, `unassessed`, `not_applicable`.

EU hosting alone does not establish legal compliance or digital sovereignty.

## **8\. UX and product experience**

The application should resemble a professional infrastructure intelligence workspace, not a generic AI chatbot.

## **domovyk**

WORKSPACE / CLIENT PROJECT / OVERVIEW

# **Cloud assessment**

Illustrative report using synthetic data

Monthly spend

# **€8,000**

Potential net savings

# **€3,900**

Resources discovered

# **142**

Assessment coverage

# **78%**

**Infrastructure portability**

54% portable24% rework12% rewrite10% unknown

**Strategic options**

**Stay on AWS**

Baseline

€8,000/mo

**Optimize AWS**

Lower migration risk

€6,200/mo

**Hybrid architecture**

Requires validation

€4,100/mo

**Full cloud exit**

Missing dependencies

Unverified

**Assessment incomplete**

Database performance, recovery requirements and application dependencies require further evidence.

### **Required screens**

Screen

Function

Landing page

Explain value and assessment products

Partner workspace

Clients, projects, assessments

Import wizard

Local CLI bundle, billing and inventory

Infrastructure explorer

Resources, relationships, coverage

Cost explorer

Spend, utilization, anomalies

Scenario builder

Compare providers and architectures

Sovereignty explorer

Evidence and unresolved risks

Migration planner

Workload waves and dependencies

Report viewer

Executive and technical recommendations

Settings

Branding, permissions, integrations

Use compact typography, restrained colors, progressive disclosure and meaningful charts. Every headline metric must link back to its underlying evidence.

## **9\. Shared data contracts**

The Go engine owns the canonical schemas. Studio consumes generated TypeScript types from JSON Schema or OpenAPI.

### **Resource and dependency model**

```
interface Resource {
  id: string;
  provider: string;
  accountRef: string;
  region: string;
  service: string;
  type: string;
  workloadId?: string;
  attributes: Record<string, unknown>;
  evidenceIds: string[];
}

interface Dependency {
  sourceId: string;
  targetId: string;
  kind: "network" | "identity" | "data"
      | "runtime" | "configuration";
  origin: "observed" | "declared" | "inferred";
  confidence: "high" | "medium" | "low";
  evidenceIds: string[];
}

interface ProviderMapping {
  id: string;
  sourceService: string;
  targetProvider: string;
  targetService: string;
  classification: "portable" | "rework"
                | "rewrite" | "unknown";
  prerequisites: string[];
  limitations: string[];
  evidenceIds: string[];
  checkedAt: string;
}
```

### **Economics and scenario model**

```
interface CostEstimate {
  currency: string;
  low: string;
  base: string;
  high: string;
  period: "monthly" | "one_time";
  category: string;
  status: "verified" | "estimated" | "unknown";
  evidenceIds: string[];
}

interface Scenario {
  id: string;
  type: "stay" | "optimize" | "hybrid" | "exit";
  targetProviders: string[];
  workloadMappings: string[];
  costs: CostEstimate[];
  assumptions: string[];
  blockers: string[];
  missingEvidence: string[];
  feasibility: "feasible" | "conditional"
             | "infeasible" | "unassessed";
}

interface Assessment {
  schemaVersion: string;
  id: string;
  inventoryHash: string;
  billingHash?: string;
  catalogueVersion: string;
  engineVersion: string;
  coverage: Coverage[];
  resources: Resource[];
  dependencies: Dependency[];
  scenarios: Scenario[];
  evidence: Evidence[];
  limitations: string[];
  generatedAt: string;
}
```

Use decimal arithmetic for money. Unknown monetary values require an explicit unknown representation; they must never participate as zero-valued estimates.

### **Evidence contract**

```
interface Evidence {
  id: string;
  kind: "api" | "billing" | "provider_source"
      | "measurement" | "user_input" | "inference";
  source: string;
  capturedAt: string;
  checkedAt?: string;
  artifactHash?: string;
  locator?: string;
  confidence: "high" | "medium" | "low";
  status: "verified" | "estimated" | "unverified";
}

interface Coverage {
  scope: string;
  attempted: boolean;
  completed: boolean;
  paginationComplete?: boolean;
  missingPermissions: string[];
  limitations: string[];
}
```

Every recommendation must be traceable to an assessment, catalogue version, source data and calculation methodology.

## **10\. CLI and API**

Preserve the existing commands and backward compatibility.

```
# Existing capabilities
domovyk discover
domovyk score
domovyk price
domovyk generate

# Proposed additions
domovyk assess --inventory inventory.json
domovyk optimize --focus billing.csv
domovyk compare --targets hetzner,ovhcloud
domovyk report --format html
domovyk export --redact
domovyk validate --assessment assessment.json
domovyk drift --baseline previous.json
```

Proposed API surface:

```
POST /api/projects
POST /api/projects/:id/import
POST /api/projects/:id/assessments
GET  /api/assessments/:id
GET  /api/assessments/:id/events
POST /api/assessments/:id/scenarios
GET  /api/assessments/:id/report
GET  /api/catalogue/providers
```

The initial web version should import locally generated assessment bundles rather than require customers to grant AWS access to a hosted application.

## **11\. Reuse strategy**

Component

Reuse decision

Existing Domovyk Go engine

Preserve and extend

[EU Cloud Price Index](https://github.com/moveinfra/eu-cloud-prices?utm_source=chatgpt.com)

Evaluate as provider catalogue source

[FOCUS](https://focus.finops.org/?utm_source=chatgpt.com)

Billing normalization standard

[OpenCost](https://github.com/opencost/opencost?utm_source=chatgpt.com)

Kubernetes cost analysis

[Steampipe](https://github.com/turbot/steampipe?utm_source=chatgpt.com)

Evaluate additional discovery coverage

[Infracost](https://github.com/infracost/infracost?utm_source=chatgpt.com)

Evaluate infrastructure cost estimation

[OpenTofu](https://github.com/opentofu/opentofu?utm_source=chatgpt.com)

Infrastructure generation and validation

[rclone](https://github.com/rclone/rclone?utm_source=chatgpt.com), [pgcopydb](https://github.com/dimitri/pgcopydb?utm_source=chatgpt.com), [Velero](https://github.com/vmware-tanzu/velero?utm_source=chatgpt.com)

Future migration execution

ShipCheck

Optional post-migration verification

These are integration candidates, not verified compatible dependencies.

Review maintenance status, licensing, redistribution restrictions, accuracy and security before adoption. Pin versions and maintain provenance.

## **12\. Security architecture**

Infrastructure metadata is sensitive even without credentials.

Mandatory requirements:

*   **Local-first:** AWS credentials remain on the customer's machine. No secret keys in CLI arguments, reports or hosted uploads.
    
*   **Least privilege:** Explicit read-only IAM policies, permission coverage checks and no automatic provisioning.
    
*   **Data protection:** Redacted exports, encryption in transit and at rest, configurable retention and deletion.
    
*   **Partner isolation:** Tenant-scoped access, client-level permissions, audit logs and explicit report sharing.
    
*   **Execution safety:** No automatic OpenTofu apply, migration, deletion or DNS changes. Generated infrastructure remains a reviewable proposal.
    

Provider documents and uploaded files must be treated as untrusted data, particularly when passed to AI models.

AI-generated recommendations cannot override deterministic security policies.

## **13\. Commercial offering**

**Sell through partners rather than competing for every infrastructure customer individually.**

**Community CLI**

Local discovery, basic portability and pricing. Open-source adoption.

**Free**

**Cloud Decision Assessment**

Detailed economics, architecture alternatives and prioritized recommendations.

**€490–990**

**Cloud Exit Feasibility**

Human-reviewed dependencies, migration plan, risk and payback analysis.

**€1,500–3,000**

**Partner workspace**

Multi-client assessments, white-label reports and monitoring.

**€149–499/mo**

**Migration assistance**

Separately scoped implementation, delivered directly or through qualified partners.

**€5,000+**

Prices are hypotheses to test, not verified market rates.

### **Ideal first customer**

An MSP or cloud consultancy managing several SaaS clients, with at least one client spending approximately €3,000–30,000 monthly on cloud infrastructure.

The partner already has the customer relationship, infrastructure access and technical delivery capacity. Domovyk reduces assessment work and helps justify migration projects.

### **Partner sales message**

We’re building a local-first cloud assessment tool for MSPs and infrastructure consultancies.

It compares existing AWS costs against optimization and European cloud alternatives, including migration effort, operational costs and vendor lock-in.

The aim is to produce a client-ready assessment without uploading cloud credentials or manually researching every service.

Would you be open to testing it against one anonymized client environment?

## **14\. Implementation roadmap**

### **Implementation tracker**

0/22

**P0 — Validate existing engine**

Run discovery against a representative AWS workload

Import and reconcile a real FOCUS billing export

Validate generated OpenTofu against pinned provider schemas

Review IAM permissions and threat model

**P1 — Decision intelligence MVP**

Introduce canonical schemas and evidence provenance

Build workload dependency graph

Implement stay, optimize, hybrid and exit scenarios

Add complete TCO and sensitivity analysis

Generate standalone executive and technical reports

**P2 — Studio workspace**

Build landing page and partner workspace

Implement local assessment bundle import

Build infrastructure and scenario explorers

Connect reports to actual assessment data

Implement tenant isolation and access controls

**P3 — Partner commercialization**

Run three real partner pilot assessments

Measure report accuracy and time saved

Add client branding and report export

Implement paid assessment entitlements

**P4 — Expansion**

Add provider adapters based on customer demand

Implement continuous cost and portability monitoring

Introduce reviewed migration runbooks

Integrate optional ShipCheck verification

**Scope restriction:** Azure, GCP, automatic migration, recurring monitoring and enterprise compliance workflows are not MVP requirements.

## **15\. Acceptance criteria**

Test

Mandatory outcome

AWS permission denied

Incomplete discovery explicitly reported

Expired credentials

Clear actionable error

Missing dependency evidence

Migration feasibility remains conditional

Billing reconciliation

Imported totals match source totals within documented rounding

Unknown target pricing

No fabricated savings estimate

Stale catalogue

Warning and affected estimates identified

Identical inputs and versions

Reproducible calculations

Unsupported provider resource

Explicitly classified as unknown

Generated infrastructure

Passes applicable OpenTofu validation

Sensitive export

Credentials and configured sensitive identifiers excluded

Unauthorized client access

Denied

Interrupted assessment

No successful completion reported

No migration benefit

Stay or optimize can be recommended

Unverified sovereignty claim

Cannot receive verified status

### **Commercial validation gates**

Before expanding the platform:

*   Complete three representative workload assessments.
    
*   Obtain feedback from at least five qualified partner prospects.
    
*   Secure at least one paid pilot.
    
*   Measure assessment time against the partner's existing manual process.
    
*   Record actual discrepancies between estimated and realized costs when migration occurs.
    

These are proposed validation targets, not existing achievements.

## **16\. Studio and local agent ownership**

Studio

Local engineering agent

Landing page and product UX

Go engine

Partner workspace

AWS discovery

Scenario visualization

Deterministic calculations

Interactive infrastructure graph

Dependency intelligence

Report presentation

Provider catalogue

Import experience

Schema and API contracts

Account experience

Security and verification

Studio must not implement an independent financial calculation engine or substitute generated content for actual assessment results.

## **17\. Implementation directive**

# Domovyk implementation directive

Transform the existing Domovyk repository into an independent, local-first cloud decision intelligence product according to the accompanying specification.

**Preserve the existing Go engine. Do not rebuild from scratch.**

## Execution order

1.  Inspect the repository, documentation, existing tests, IAM policies, pricing data and OpenTofu generator.
    
2.  Produce a gap analysis against the specification. Identify reusable components, technical debt and unsupported assumptions.
    
3.  Complete Phase 0 before claiming the engine is ready for customer workloads.
    
4.  Define versioned JSON schemas and an OpenAPI contract. Generate frontend types from these contracts.
    
5.  Implement deterministic cloud economics, dependency analysis and scenario comparison in Go.
    
6.  Build the Studio application around real assessment imports and verified backend contracts.
    
7.  Keep demonstration data isolated and explicitly labeled.
    
8.  Add partner functionality only after the core assessment workflow operates end to end.
    

## Non-negotiable requirements

*   No cloud credentials uploaded to Domovyk-operated services.
    
*   No automatic provisioning, migration or destructive operations.
    
*   No invented provider pricing, savings, infrastructure or compliance claims.
    
*   Unknown costs and incomplete discovery remain visible.
    
*   Every recommendation is traceable to evidence.
    
*   Staying with the existing provider is a valid recommendation.
    
*   Preserve backward compatibility where practical.
    
*   Verify licenses before integrating third-party components.
    

## Definition of done

A partner can run Domovyk locally against a representative AWS environment, import real billing data, produce a redacted assessment bundle, open it in the web workspace, compare feasible infrastructure scenarios and export a defensible client-ready report.

The report identifies costs, assumptions, evidence gaps, migration risks and recommended next actions.

Run build, vet, unit tests, integration tests, schema validation and relevant browser tests. Provide actual verification outputs and document unresolved blockers.

Do not claim production readiness merely because the interface renders or synthetic fixtures pass.

Implement progressively. Do not activate unsupported features or create additional infrastructure without a demonstrated requirement.

## **18\. Final product assessment**

Dimension

Provisional assessment

Commercial opportunity

8/10

Technical foundation

7/10

Current differentiation

4/10

Potential differentiation

8/10

Production readiness

3/10

These are qualitative judgments, not benchmark results.

🟢 Existing Go architecture, documented capabilities and recent successful CI runs were inspected.

🟡 Proposed integrations, pricing, commercial demand and expanded architecture remain untested.

🔴 Representative workload validation and real billing reconciliation remain outstanding.

**My recommendation:** Prioritize Domovyk's paid assessment service before building the full SaaS. Its reports could become a higher-ticket commercial offering, while ShipCheck provides complementary technical verification.

No repository changes, commits or PRs have been made. The architectural and commercial decisions above are proposed for your approval.

**Next action:** Authorize Phase 0 and Phase 1, using one representative AWS environment as the first verified cloud decision assessment.

alrigh this is good, but for the agents the nice diagrams converted to asic would be easier and better?

Yes. **ASCII diagrams are better for agent handoffs** than rendered graphics: directly readable, copyable, searchable and Git-friendly.

I'd standardize both Domovyk and ShipCheck specifications using Markdown, ASCII diagrams, explicit contracts and acceptance tests.

### **Domovyk — architecture**

```
 AWS / Azure* / GCP* / Billing exports
                  |
                  v
       [ Local Go CLI Engine ]
                  |
       Discovery + Normalization
                  |
       [ Infrastructure Graph ]
                  |
       +----------+----------+
       |          |          |
   Economics  Portability Sovereignty
       |          |          |
       +----------+----------+
                  |
        [ Scenario Engine ]
                  |
     Stay / Optimize / Hybrid / Exit
                  |
        [ Evidence Ledger ]
                  |
       [ Assessment Report ]
                  |
       +----------+----------+
       |          |          |
      CLI        Web     Partner API
                  |
       Optional migration planning
                  |
        ShipCheck verification

 * Future provider adapters
```

### **Studio — workspace wireframe**

```
+------------------------------------------------------+
| DOMOVYK                 Client: Acme     [Account]   |
+---------------+--------------------------------------+
| Overview      | CLOUD ASSESSMENT                     |
| Infrastructure|                                      |
| Economics     | Spend       Savings      Coverage    |
| Portability   | EUR 8,000   EUR 3,900    78%         |
| Sovereignty   |                                      |
| Scenarios     | PORTABILITY                          |
| Migration     | [###########=====---??]              |
| Reports       |                                      |
|               | SCENARIO          MONTHLY    STATUS  |
|               | Stay              8,000      Known   |
|               | Optimize          6,200      Est.    |
|               | Hybrid            4,100      Est.    |
|               | Exit              Unknown    Blocked |
|               |                                      |
|               | [Compare] [Evidence] [Export Report] |
+---------------+--------------------------------------+
```

### **Agent ownership**

```
LOCAL AGENT                 STUDIO AGENT
-----------                 ------------
Go engine                   Frontend
Discovery                   Workspace
Calculations                Visualization
Security                    Report presentation
Verification                User experience
     |                           |
     +--- Shared API / Schema ---+
```

**Recommended documentation standard:**

*   ASCII for architecture, workflows and wireframes.
    
*   JSON Schema/OpenAPI for machine-readable contracts.
    
*   Markdown for requirements and implementation instructions.
    
*   Given/When/Then for acceptance criteria.
    
*   Actual test outputs for verification.
    

ASCII alone isn't sufficient for precise implementation, but combined with explicit contracts it is considerably more useful than decorative diagrams.

I'd use this format for all future agent handoffs.