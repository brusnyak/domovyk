# eu-cloud-prices snapshot

`eu-cloud-prices.snapshot.json` is an unmodified copy of `data/eu-cloud-prices.json` from
https://github.com/moveinfra/eu-cloud-prices

- Pinned commit: `48e00a491bbf51940570a7d3da83a1297e2d9b40` (2026-12-02)
- Dataset `generated` date: 2026-12-01
- Data licence: CC BY 4.0 (`LICENSE-DATA` in that repository), (c) MoveInfra, https://moveinfra.eu/
- Code licence of that repository: Apache-2.0 (not vendored)
- Changes by domovyk: none to the file. `domovyk price --source eu-cloud-prices` reads Hetzner and
  OVHcloud x86 server types (per month), block and object storage (per GB-month) and OVHcloud managed
  PostgreSQL 2 vCPU / 8 GB (per month). Egress and load balancers are not imported.
- Refresh: replace the file from a newer commit and update this page. `price` warns when the dataset
  `generated` date is older than 45 days.
- Hetzner server prices in the dataset were "checked by hand" upstream (see `providers[].note`).
