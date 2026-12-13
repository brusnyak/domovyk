package price

import (
	"encoding/json"
	"fmt"
	"io"
	"os"
	"strings"
	"time"
)

// StaleAfter is how old a price snapshot may be before a warning is printed.
const StaleAfter = 45 * 24 * time.Hour

// SnapshotFile is the default path of the vendored eu-cloud-prices snapshot.
const SnapshotFile = "map/eu-cloud-prices.snapshot.json"

// SourceFile is the default path of the hand-maintained domovyk price table.
const SourceFile = "map/prices.yaml"

// Source is a named price importer.
type Source interface {
	Name() string
	// Load returns the price rows and the date the data was generated or last checked.
	Load() ([]Price, time.Time, error)
}

// SourceNames lists selectable --source values.
var SourceNames = []string{"domovyk", "eu-cloud-prices"}

// NewSource returns the importer for name. path overrides the default file
// (map/prices.yaml for "domovyk", the vendored snapshot for "eu-cloud-prices").
func NewSource(name, path string) (Source, error) {
	switch name {
	case "", "domovyk":
		if path == "" {
			path = SourceFile
		}
		return yamlSource{path: path}, nil
	case "eu-cloud-prices":
		if path == "" {
			path = SnapshotFile
		}
		return snapshotSource{path: path}, nil
	}
	return nil, fmt.Errorf("unknown price source %q (have: %s)", name, strings.Join(SourceNames, ", "))
}

// WarnIfStale writes a warning when asOf is older than StaleAfter before now.
func WarnIfStale(w io.Writer, name string, asOf, now time.Time) bool {
	if asOf.IsZero() || now.Sub(asOf) <= StaleAfter {
		return false
	}
	fmt.Fprintf(w, "warning: price source %q is %d days old (generated %s, limit %d); refresh before relying on it\n",
		name, int(now.Sub(asOf).Hours()/24), asOf.Format("2006-01-02"), int(StaleAfter.Hours()/24))
	return true
}

type yamlSource struct{ path string }

func (yamlSource) Name() string { return "domovyk" }

// Load returns the rows and the oldest checked_on date among them.
func (s yamlSource) Load() ([]Price, time.Time, error) {
	rows, err := LoadPrices(s.path)
	if err != nil {
		return nil, time.Time{}, err
	}
	var oldest time.Time
	for _, r := range rows {
		if t, err := time.Parse("2006-01-02", r.CheckedOn); err == nil && (oldest.IsZero() || t.Before(oldest)) {
			oldest = t
		}
	}
	return rows, oldest, nil
}

type snapshotSource struct{ path string }

func (snapshotSource) Name() string { return "eu-cloud-prices" }

type snapshotFile struct {
	Generated string `json:"generated"`
	Currency  string `json:"currency"`
	Services  map[string]struct {
		BlockStorageGBMonth  *snapItem `json:"blockStorageGBMonth"`
		ObjectStorageGBMonth *snapItem `json:"objectStorageGBMonth"`
		Postgres             *snapItem `json:"postgres2vCPU8GBMonthly"`
	} `json:"services"`
	Servers map[string][]struct {
		Name    string  `json:"name"`
		Monthly float64 `json:"monthly"`
		Arch    string  `json:"arch"`
	} `json:"servers"`
}

type snapItem struct {
	Price  float64 `json:"price"`
	Source string  `json:"source"`
}

const snapshotProvenance = "https://github.com/moveinfra/eu-cloud-prices/blob/48e00a491bbf51940570a7d3da83a1297e2d9b40/data/eu-cloud-prices.json"

func (s snapshotSource) Load() ([]Price, time.Time, error) {
	data, err := os.ReadFile(s.path)
	if err != nil {
		return nil, time.Time{}, err
	}
	var f snapshotFile
	if err := json.Unmarshal(data, &f); err != nil {
		return nil, time.Time{}, fmt.Errorf("eu-cloud-prices snapshot: %w", err)
	}
	gen, err := time.Parse("2006-01-02", f.Generated)
	if err != nil || f.Currency != "EUR" {
		return nil, time.Time{}, fmt.Errorf("eu-cloud-prices snapshot: bad generated date or currency")
	}
	var rows []Price
	add := func(provider, sku, category, unit string, price float64, src string) {
		p := price
		if src == "" {
			src = snapshotProvenance
		}
		rows = append(rows, Price{Provider: provider, SKU: sku, Category: category, Unit: unit, PriceEUR: &p, SourceURL: src, CheckedOn: f.Generated, Status: "verified"})
	}
	for _, provider := range []string{"hetzner", "ovhcloud"} {
		for _, srv := range f.Servers[provider] {
			if srv.Arch == "x86" && srv.Monthly >= 0 {
				add(provider, srv.Name, "compute", "month", srv.Monthly, snapshotProvenance)
			}
		}
		svc, ok := f.Services[provider]
		if !ok {
			continue
		}
		if i := svc.BlockStorageGBMonth; i != nil {
			add(provider, "block-storage", "block_storage", "GB-month", i.Price, i.Source)
		}
		if i := svc.ObjectStorageGBMonth; i != nil {
			add(provider, "object-storage", "object_storage", "GB-month", i.Price, i.Source)
		}
		if i := svc.Postgres; i != nil {
			add(provider, "postgresql-2vcpu-8gb", "managed_db", "month", i.Price, i.Source)
		}
	}
	for i, r := range rows {
		if !validCategory(r.Category) || *r.PriceEUR < 0 || r.SourceURL == "" {
			return nil, time.Time{}, fmt.Errorf("eu-cloud-prices snapshot row %d invalid", i+1)
		}
	}
	return rows, gen, nil
}
