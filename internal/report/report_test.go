package report

import (
	"flag"
	"os"
	"strings"
	"testing"
	"time"
)

var update = flag.Bool("update", false, "rewrite golden files")

var opt = Options{ToolVersion: "v0.1", Now: time.Date(2026, 12, 13, 9, 0, 0, 0, time.UTC), ScoreName: "score.json", PriceName: "price.json"}

func read(t *testing.T, p string) []byte {
	t.Helper()
	b, err := os.ReadFile(p)
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func golden(t *testing.T, name string, got []byte) {
	t.Helper()
	p := "testdata/" + name
	if *update {
		if err := os.WriteFile(p, got, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	if want := read(t, p); string(want) != string(got) {
		t.Fatalf("%s differs from golden (run go test -update):\n%s", name, got)
	}
}

func TestGolden(t *testing.T) {
	sc, pr := read(t, "testdata/score.json"), read(t, "testdata/price.json")
	for _, c := range []struct {
		name, format string
		price        []byte
	}{{"report.md.golden", "md", pr}, {"report-noprice.md.golden", "md", nil}, {"report.html.golden", "html", pr}} {
		out, err := Render(sc, c.price, c.format, opt)
		if err != nil {
			t.Fatal(err)
		}
		golden(t, c.name, out)
	}
}

func TestHTMLEscapedAndSelfContained(t *testing.T) {
	out, err := Render(read(t, "testdata/score.json"), read(t, "testdata/price.json"), "html", opt)
	if err != nil {
		t.Fatal(err)
	}
	s := string(out)
	for _, bad := range []string{"<script", "src=", "href=", "http://", "https://", "@import", "url("} {
		if strings.Contains(s, bad) {
			t.Errorf("html contains %q", bad)
		}
	}
	if !strings.Contains(s, "fn-&lt;script&gt;alert(1)&lt;/script&gt;") {
		t.Error("resource id not escaped")
	}
}

func TestMarkdownPipeEscaped(t *testing.T) {
	out, _ := Render(read(t, "testdata/score.json"), nil, "md", opt)
	if strings.Contains(string(out), "<script") {
		t.Error("raw html in markdown")
	}
	if !strings.Contains(string(out), `differ \| needs rebuild`) {
		t.Error("pipe not escaped")
	}
	if !strings.Contains(string(out), "No price input given") {
		t.Error("missing no-price line")
	}
}

func TestErrors(t *testing.T) {
	if _, err := Render([]byte(`{`), nil, "md", opt); err == nil {
		t.Error("bad json")
	}
	if _, err := Render([]byte(`{"summary":{"total":2},"results":[]}`), nil, "md", opt); err == nil {
		t.Error("inconsistent total")
	}
	if _, err := Render([]byte(`{"summary":{},"results":[]}`), nil, "pdf", opt); err == nil {
		t.Error("bad format")
	}
	if _, err := Render([]byte(`{"summary":{},"results":[]}`), []byte(`{`), "md", opt); err == nil {
		t.Error("bad price")
	}
	out, err := Render([]byte(`{"summary":{},"results":[]}`), nil, "md", opt)
	if err != nil || !strings.Contains(string(out), "NO DATA") {
		t.Errorf("empty: %v", err)
	}
}

func TestSwitchingStatusDates(t *testing.T) {
	if !strings.Contains(switchingStatus(time.Date(2027, 1, 12, 0, 0, 0, 0, time.UTC)), "has passed") {
		t.Error("after")
	}
	if !strings.Contains(switchingStatus(opt.Now), "not yet passed") {
		t.Error("before")
	}
}
