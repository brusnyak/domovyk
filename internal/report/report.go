/*
 * Copyright 2026 Yegor
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// Package report renders a score.json (and optional price.json) into a single
// exit-evidence pack as Markdown or self-contained HTML. It makes no network
// calls and reads only the bytes it is given.
package report

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"html"
	"sort"
	"strings"
	"time"

	"github.com/brusnyak/domovyk/internal/price"
	"github.com/brusnyak/domovyk/internal/score"
)

// Options controls rendering. Now is injected so output is reproducible.
type Options struct {
	ToolVersion string
	Now         time.Time
	ScoreName   string // display name of the score input (not a full path)
	PriceName   string
}

type scoreFile struct {
	Summary score.Summary       `json:"summary"`
	Results []score.ScoreResult `json:"results"`
}

type blockKind int

const (
	kPara blockKind = iota
	kList
	kTable
)

type block struct {
	kind  blockKind
	text  string
	items []string
	head  []string
	rows  [][]string
}

type section struct {
	title  string
	blocks []block
}

type doc struct {
	title    string
	sections []section
}

func para(s string) block                  { return block{kind: kPara, text: s} }
func list(items ...string) block           { return block{kind: kList, items: items} }
func table(h []string, r [][]string) block { return block{kind: kTable, head: h, rows: r} }

func sum256(b []byte) string {
	h := sha256.Sum256(b)
	return hex.EncodeToString(h[:])
}

// Render builds the report. priceJSON may be nil. format is "md" or "html".
func Render(scoreJSON, priceJSON []byte, format string, opt Options) ([]byte, error) {
	if format != "md" && format != "html" {
		return nil, fmt.Errorf("unknown format %q (want md or html)", format)
	}
	var sf scoreFile
	if err := json.Unmarshal(scoreJSON, &sf); err != nil {
		return nil, fmt.Errorf("parse score input: %w", err)
	}
	if sf.Summary.Total != len(sf.Results) {
		return nil, fmt.Errorf("score input inconsistent: summary.total=%d but %d results", sf.Summary.Total, len(sf.Results))
	}
	var prices []price.Result
	if priceJSON != nil {
		if err := json.Unmarshal(priceJSON, &prices); err != nil {
			return nil, fmt.Errorf("parse price input: %w", err)
		}
	}
	d := build(sf, prices, priceJSON != nil, scoreJSON, priceJSON, opt)
	if format == "html" {
		return []byte(d.html()), nil
	}
	return []byte(d.markdown()), nil
}

var dataGravity = map[string]string{
	"s3":          "object data (egress and sync time scale with volume)",
	"ebs":         "block volumes (snapshot, copy and cutover freeze window)",
	"rds":         "relational databases (replication or dump/restore, write freeze)",
	"efs":         "shared file systems",
	"dynamodb":    "key-value data (no drop-in EU equivalent)",
	"aurora":      "Aurora storage layer (no drop-in EU equivalent)",
	"elasticache": "cache state",
}

func svcKey(s string) string { return strings.ToLower(strings.TrimSpace(s)) }

func verdict(s score.Summary) (string, string) {
	switch {
	case s.Total == 0:
		return "NO DATA", "The score input contains no resources, so nothing can be concluded. Re-run discover and score."
	case s.Rewrite+s.Unknown > 0:
		return "BLOCKED PENDING DECISIONS", fmt.Sprintf("%d of %d resources need a rewrite or have no mapping. They need an owner decision (rebuild, keep on AWS, or drop) before a move can be priced firmly.", s.Rewrite+s.Unknown, s.Total)
	case s.Rework > 0:
		return "FEASIBLE WITH REWORK", fmt.Sprintf("%d of %d resources are portable as they are; %d need configuration rework. No rewrites or unmapped services were found.", s.Portable, s.Total, s.Rework)
	default:
		return "READY TO PLAN", fmt.Sprintf("All %d resources are classified portable. Review sizing and data volumes before quoting.", s.Total)
	}
}

func cell(s string) string { return strings.TrimSpace(s) }

func fp(p *float64) string {
	if p == nil {
		return "-"
	}
	return fmt.Sprintf("%.2f", *p)
}

func build(sf scoreFile, prices []price.Result, havePrice bool, scoreJSON, priceJSON []byte, opt Options) doc {
	d := doc{title: "domovyk exit-evidence pack"}
	s := sf.Summary
	v, why := verdict(s)

	d.sections = append(d.sections, section{"Summary", []block{
		para("Verdict: " + v),
		para(why),
		table([]string{"Class", "Resources"}, [][]string{
			{"portable", fmt.Sprint(s.Portable)}, {"rework", fmt.Sprint(s.Rework)},
			{"rewrite", fmt.Sprint(s.Rewrite)}, {"unknown (unmapped)", fmt.Sprint(s.Unknown)},
			{"total", fmt.Sprint(s.Total)},
		}),
	}})

	rs := append([]score.ScoreResult(nil), sf.Results...)
	order := map[string]int{"unknown": 0, "rewrite": 1, "rework": 2, "portable": 3}
	sort.SliceStable(rs, func(i, j int) bool {
		if order[rs[i].Class] != order[rs[j].Class] {
			return order[rs[i].Class] < order[rs[j].Class]
		}
		if rs[i].Service != rs[j].Service {
			return rs[i].Service < rs[j].Service
		}
		return rs[i].ResourceID < rs[j].ResourceID
	})
	rows := [][]string{}
	for _, r := range rs {
		rows = append(rows, []string{r.ResourceID, r.Service, r.Type, r.Region, r.Class, cell(r.Caveat), r.Source})
	}
	st := section{title: "Score per resource"}
	if len(rows) == 0 {
		st.blocks = []block{para("No resources.")}
	} else {
		st.blocks = []block{table([]string{"Resource", "Service", "Type", "Region", "Class", "Caveat", "Mapping row"}, rows)}
	}
	d.sections = append(d.sections, st)

	d.sections = append(d.sections, section{"Risks", risks(rs)})
	d.sections = append(d.sections, section{"Cost delta", costBlocks(prices, havePrice)})
	d.sections = append(d.sections, section{"Migration waves", waves(rs)})
	d.sections = append(d.sections, section{"Cutover and rollback", cutover(rs)})
	d.sections = append(d.sections, section{"Regulatory context", []block{
		para("Not legal advice. Check your contract and the text of Regulation (EU) 2023/2854 (Data Act)."),
		list(
			"The Data Act's cloud switching rules apply from 12 September 2025.",
			"Switching charges, including data egress charges for switching, are prohibited from 12 January 2027. "+switchingStatus(opt.Now),
		),
	}})

	app := [][]string{
		{"Tool", "domovyk " + opt.ToolVersion},
		{"Generated", opt.Now.UTC().Format("2006-01-02")},
		{"Score input", nameOr(opt.ScoreName, "score.json")},
		{"Score input sha256", sum256(scoreJSON)},
	}
	if havePrice {
		app = append(app, []string{"Price input", nameOr(opt.PriceName, "price.json")}, []string{"Price input sha256", sum256(priceJSON)})
	} else {
		app = append(app, []string{"Price input", "none"})
	}
	d.sections = append(d.sections, section{"Appendix", []block{table([]string{"Item", "Value"}, app)}})
	return d
}

func nameOr(a, b string) string {
	if a == "" {
		return b
	}
	return a
}

func switchingStatus(now time.Time) string {
	if now.Before(time.Date(2027, 1, 12, 0, 0, 0, 0, time.UTC)) {
		return "That date has not yet passed on the generation date, so switching charges may still apply to a move made now."
	}
	return "That date has passed on the generation date."
}

func risks(rs []score.ScoreResult) []block {
	var unmapped, partial, iamCoupled []string
	gravity := map[string]int{}
	iamCount := 0
	for _, r := range rs {
		id := r.ResourceID + " (" + r.Service + ")"
		switch r.Class {
		case "unknown":
			unmapped = append(unmapped, id)
		case "rework":
			partial = append(partial, id+": "+cell(r.Caveat))
		}
		if _, ok := dataGravity[svcKey(r.Service)]; ok || (r.Class != "portable" && strings.Contains(strings.ToLower(r.Caveat), "dynamodb")) {
			gravity[svcKey(r.Service)]++
		}
		if svcKey(r.Service) == "iam" {
			iamCount++
		} else if strings.Contains(strings.ToLower(r.Caveat), "iam") {
			iamCoupled = append(iamCoupled, id)
		}
	}
	var b []block
	add := func(title string, items []string, none string) {
		if len(items) == 0 {
			b = append(b, para(title+": "+none))
			return
		}
		b = append(b, para(title+":"), list(items...))
	}
	add("Unmapped services (no mapping row, treat as blockers until reviewed)", unmapped, "none")
	add("Partial fit (rework needed)", partial, "none")
	var g []string
	keys := make([]string, 0, len(gravity))
	for k := range gravity {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	for _, k := range keys {
		g = append(g, fmt.Sprintf("%s: %d resource(s), %s", k, gravity[k], dataGravity[k]))
	}
	add("Data gravity", g, "no data-bearing services found in the score input")
	var iam []string
	if iamCount > 0 {
		iam = append(iam, fmt.Sprintf("%d IAM resource(s) discovered; workloads authenticating through AWS roles need a replacement identity scheme on the target", iamCount))
	}
	iam = append(iam, iamCoupled...)
	add("IAM coupling", iam, "none detected in the score input (the score does not read policies; confirm separately)")
	return b
}

func costBlocks(prices []price.Result, have bool) []block {
	if !have {
		return []block{para("No price input given. Re-run with --price price.json to include the cost delta.")}
	}
	if len(prices) == 0 {
		return []block{para("Price input contained no rows.")}
	}
	rows := make([][]string, 0, len(prices))
	for _, p := range prices {
		prov, sku := p.Provider, p.SKU
		if prov == "" {
			prov, sku = "-", "-"
		}
		note := p.Status
		if p.Reason != "" {
			note += ": " + p.Reason
		}
		rows = append(rows, []string{p.AWSService, fmt.Sprintf("%.2f %s", p.AWSMonthly, p.Currency), prov, sku, fp(p.EstimatedMonthly), fp(p.Delta), p.CheckedOn, note})
	}
	return []block{
		para("Monthly figures. Delta is AWS minus target; positive means savings. Each row is an alternative target SKU for the same AWS spend, so rows must not be added together. Rows with status no_price have no comparable rate."),
		table([]string{"AWS service", "AWS monthly", "Provider", "SKU", "Estimated", "Delta", "Checked on", "Status"}, rows),
	}
}

type wave struct {
	name, why string
	ids       []string
}

func waves(rs []score.ScoreResult) []block {
	w := []wave{
		{name: "Wave 0: identity and access prep", why: "Replace AWS IAM coupling before anything moves."},
		{name: "Wave 1: portable stateless resources", why: "Lowest risk, no data migration, easy to roll back."},
		{name: "Wave 2: rework resources without data", why: "Configuration changes; depend on wave 1 networking and compute."},
		{name: "Wave 3: data tier", why: "Largest risk and longest freeze window; depends on waves 1 and 2 being reachable."},
		{name: "Wave 4: rewrite and unmapped", why: "Needs a design decision (rebuild, keep on AWS, drop) before it can be scheduled."},
	}
	for _, r := range rs {
		id := r.ResourceID + " (" + r.Service + ")"
		_, data := dataGravity[svcKey(r.Service)]
		switch {
		case svcKey(r.Service) == "iam":
			w[0].ids = append(w[0].ids, id)
		case r.Class == "unknown" || r.Class == "rewrite":
			w[4].ids = append(w[4].ids, id)
		case data:
			w[3].ids = append(w[3].ids, id)
		case r.Class == "rework":
			w[2].ids = append(w[2].ids, id)
		default:
			w[1].ids = append(w[1].ids, id)
		}
	}
	var b []block
	b = append(b, para("Waves are grouped by dependency and risk using fixed rules (service type and class); they are a starting point for expert review, not a schedule."))
	for _, x := range w {
		if len(x.ids) == 0 {
			continue
		}
		sort.Strings(x.ids)
		b = append(b, para(x.name+" - "+x.why), list(x.ids...))
	}
	if len(b) == 1 {
		b = append(b, para("No resources to schedule."))
	}
	return b
}

func cutover(rs []score.ScoreResult) []block {
	hasData := false
	for _, r := range rs {
		if _, ok := dataGravity[svcKey(r.Service)]; ok {
			hasData = true
		}
	}
	cut := []string{
		"Lower DNS TTLs at least one full old-TTL period before cutover.",
		"Stand up the target stack from reviewed OpenTofu output and run smoke tests against it with production-like data.",
		"Agree a cutover window and a named go/no-go owner; record the go/no-go criteria in advance.",
		"Switch traffic per wave (DNS or load balancer), watching error rate and latency against the AWS baseline.",
	}
	if hasData {
		cut = append(cut[:2], append([]string{"Replicate or copy data to the target ahead of time; at cutover freeze writes, run a final sync and verify checksums or row counts."}, cut[2:]...)...)
	}
	rb := []string{
		"Keep the AWS resources running and unchanged until the agreed validation period ends.",
		"Rollback trigger: any go/no-go criterion missed after cutover. Action: point DNS back to AWS.",
	}
	if hasData {
		rb = append(rb, "If writes reached the target after cutover, reverse-sync them to AWS before pointing traffic back.")
	}
	rb = append(rb, "Decommission AWS resources only after the validation period and a final backup.")
	return []block{para("Template to adapt per wave."), para("Cutover:"), list(cut...), para("Rollback:"), list(rb...)}
}

// ---------- renderers ----------

// mdText neutralises raw HTML in untrusted text.
func mdText(s string) string {
	return strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;").Replace(s)
}

func mdCell(s string) string {
	s = mdText(s)
	s = strings.ReplaceAll(s, "\\", "\\\\")
	s = strings.ReplaceAll(s, "|", "\\|")
	s = strings.ReplaceAll(s, "\r", " ")
	s = strings.ReplaceAll(s, "\n", " ")
	return s
}

func (d doc) markdown() string {
	var b strings.Builder
	b.WriteString("# " + d.title + "\n")
	for _, s := range d.sections {
		b.WriteString("\n## " + s.title + "\n")
		for _, bl := range s.blocks {
			b.WriteString("\n")
			switch bl.kind {
			case kPara:
				b.WriteString(mdText(bl.text) + "\n")
			case kList:
				for _, it := range bl.items {
					b.WriteString("- " + mdText(strings.ReplaceAll(it, "\n", " ")) + "\n")
				}
			case kTable:
				b.WriteString("| " + joinCells(bl.head) + " |\n")
				b.WriteString("|" + strings.Repeat(" --- |", len(bl.head)) + "\n")
				for _, r := range bl.rows {
					b.WriteString("| " + joinCells(r) + " |\n")
				}
			}
		}
	}
	return b.String()
}

func joinCells(c []string) string {
	o := make([]string, len(c))
	for i, x := range c {
		o[i] = mdCell(x)
	}
	return strings.Join(o, " | ")
}

const htmlStyle = "body{font-family:system-ui,sans-serif;max-width:68rem;margin:2rem auto;padding:0 1rem;line-height:1.45}table{border-collapse:collapse;margin:.5rem 0}th,td{border:1px solid #bbb;padding:.25rem .5rem;text-align:left;vertical-align:top}th{background:#eee}"

func (d doc) html() string {
	e := html.EscapeString
	var b bytes.Buffer
	b.WriteString("<!doctype html>\n<html lang=\"en\">\n<head>\n<meta charset=\"utf-8\">\n")
	b.WriteString("<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'\">\n")
	b.WriteString("<title>" + e(d.title) + "</title>\n<style>" + htmlStyle + "</style>\n</head>\n<body>\n")
	b.WriteString("<h1>" + e(d.title) + "</h1>\n")
	for _, s := range d.sections {
		b.WriteString("<h2>" + e(s.title) + "</h2>\n")
		for _, bl := range s.blocks {
			switch bl.kind {
			case kPara:
				b.WriteString("<p>" + e(bl.text) + "</p>\n")
			case kList:
				b.WriteString("<ul>\n")
				for _, it := range bl.items {
					b.WriteString("<li>" + e(it) + "</li>\n")
				}
				b.WriteString("</ul>\n")
			case kTable:
				b.WriteString("<table>\n<tr>")
				for _, h := range bl.head {
					b.WriteString("<th>" + e(h) + "</th>")
				}
				b.WriteString("</tr>\n")
				for _, r := range bl.rows {
					b.WriteString("<tr>")
					for _, c := range r {
						b.WriteString("<td>" + e(c) + "</td>")
					}
					b.WriteString("</tr>\n")
				}
				b.WriteString("</table>\n")
			}
		}
	}
	b.WriteString("</body>\n</html>\n")
	return b.String()
}
