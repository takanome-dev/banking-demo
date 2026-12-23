package main

import (
	"encoding/json"
	"net/http"
	"os"
	"regexp"
	"strings"
	"testing"
)

func loadStoryRoot(t *testing.T) map[string]any {
	t.Helper()
	raw, err := os.ReadFile("content/chapters.json")
	if err != nil {
		t.Fatalf("read chapters.json: %v", err)
	}
	var root map[string]any
	if err := json.Unmarshal(raw, &root); err != nil {
		t.Fatalf("decode chapters.json: %v", err)
	}
	story, ok := root["story"].(map[string]any)
	if !ok {
		t.Fatal("chapters.json missing root story object")
	}
	return story
}

func assertNoEmDash(t *testing.T, v any, path string) {
	t.Helper()
	switch x := v.(type) {
	case string:
		if strings.Contains(x, "\u2014") {
			t.Errorf("em dash in %s: %q", path, x)
		}
	case []any:
		for i, item := range x {
			assertNoEmDash(t, item, path)
			_ = i
		}
	case map[string]any:
		for k, item := range x {
			assertNoEmDash(t, item, path+"."+k)
		}
	}
}

func TestStorySchema(t *testing.T) {
	story := loadStoryRoot(t)
	assertNoEmDash(t, story, "story")

	ui, ok := story["ui"].(map[string]any)
	if !ok {
		t.Fatal("story.ui missing")
	}
	for _, key := range []string{
		"bookTitle", "eyebrow", "heroTitle", "heroSubtitle", "enterSoundLabel", "enterQuietLabel",
		"scrollHintLabel", "soundOnLabel", "soundOffLabel", "soundHintLabel", "platePrefix",
		"prologueLabel", "stepCounterTemplate", "progressAriaLabel", "returnTopLabel",
		"soundActionPlaying", "soundActionIdle",
	} {
		if strings.TrimSpace(stringField(ui, key)) == "" {
			t.Errorf("story.ui.%s missing or empty", key)
		}
	}

	plates, ok := story["plates"].([]any)
	if !ok || len(plates) != 7 {
		t.Fatalf("story.plates must have 7 plates, got %T len %d", story["plates"], len(plates))
	}
	allowedKinds := map[string]bool{
		"cashInk": true, "birth": true, "journey": true, "erasure": true,
		"river": true, "destinations": true, "time": true,
	}
	seenIDs := map[string]bool{}
	seenKinds := map[string]bool{}
	for i, raw := range plates {
		p, ok := raw.(map[string]any)
		if !ok {
			t.Fatalf("plate %d is not an object", i)
		}
		id := stringField(p, "id")
		kind := stringField(p, "kind")
		if id == "" || seenIDs[id] {
			t.Errorf("plate %d invalid or duplicate id %q", i, id)
		}
		seenIDs[id] = true
		if !allowedKinds[kind] {
			t.Errorf("plate %d invalid kind %q", i, kind)
		}
		seenKinds[kind] = true
		for _, k := range []string{"numeral", "label", "title", "kicker", "marginNote"} {
			if strings.TrimSpace(stringField(p, k)) == "" {
				t.Errorf("plate %s missing %s", id, k)
			}
		}
		steps, ok := p["steps"].([]any)
		if !ok || len(steps) < 2 || len(steps) > 4 {
			t.Fatalf("plate %s needs 2-4 steps, got %v", id, p["steps"])
		}
		for j, rawStep := range steps {
			s, ok := rawStep.(map[string]any)
			if !ok {
				t.Fatalf("plate %s step %d not object", id, j)
			}
			for _, k := range []string{"tag", "text", "caption"} {
				if strings.TrimSpace(stringField(s, k)) == "" {
					t.Errorf("plate %s step %d missing %s", id, j, k)
				}
			}
		}
	}
	if len(seenKinds) != len(allowedKinds) {
		t.Errorf("expected all %d plate kinds covered, got %d", len(allowedKinds), len(seenKinds))
	}

	// Story-specific plate label configs stay in JSON (all copy outside SVG code strings).
	for _, key := range []string{"cashInk", "birth", "journey", "erasure", "river", "destinations", "time", "epilogue"} {
		cfg, ok := story[key].(map[string]any)
		if !ok || len(cfg) == 0 {
			t.Errorf("story.%s config object missing or empty", key)
			continue
		}
		assertNoEmDash(t, cfg, "story."+key)
	}

	ep, ok := story["epilogue"].(map[string]any)
	if !ok {
		t.Fatal("story.epilogue missing")
	}
	points, ok := ep["points"].([]any)
	if !ok || len(points) < 3 {
		t.Fatalf("epilogue.points needs >=3 items")
	}
	sources, ok := ep["sources"].([]any)
	if !ok || len(sources) < 2 {
		t.Fatalf("epilogue.sources needs >=2 items")
	}
	seenURLs := map[string]bool{}
	for i, raw := range sources {
		item, ok := raw.(map[string]any)
		if !ok {
			t.Fatalf("epilogue.sources[%d] must be an object with label, note, url", i)
		}
		if strings.TrimSpace(stringField(item, "label")) == "" || strings.TrimSpace(stringField(item, "note")) == "" {
			t.Errorf("epilogue.sources[%d] missing label or note", i)
		}
		u := stringField(item, "url")
		if !strings.HasPrefix(u, "https://") {
			t.Errorf("epilogue.sources[%d] url must use https: %q", i, u)
		}
		if seenURLs[u] {
			t.Errorf("duplicate epilogue source url: %q", u)
		}
		seenURLs[u] = true
	}
}

func TestStoryLandingAssetsAndSVGGuards(t *testing.T) {
	srv := testServer(t)
	for _, p := range []string{"/static/css/story.css", "/static/js/story.js", "/static/js/soundscape.js", "/static/js/model.js"} {
		res := get(t, srv, p)
		res.Body.Close()
		if res.StatusCode != http.StatusOK {
			t.Errorf("GET %s status = %d, want 200", p, res.StatusCode)
		}
	}

	htmlBytes, err := os.ReadFile("public/index.html")
	if err != nil {
		t.Fatal(err)
	}
	html := string(htmlBytes)
	for _, ref := range []string{"/static/css/story.css", "/static/js/story.js", "/static/js/soundscape.js", "storyPage"} {
		if !strings.Contains(html, ref) {
			t.Errorf("index.html missing reference %s", ref)
		}
	}
	svgRe := regexp.MustCompile(`(?s)<svg\b[^>]*>.*?</svg>`)
	matches := svgRe.FindAllString(html, -1)
	if len(matches) < 7 {
		t.Errorf("expected at least 7 literal inline SVG illustrations, got %d", len(matches))
	}
	for i, s := range matches {
		if strings.Contains(strings.ToLower(s), "<template") {
			t.Errorf("literal <template inside <svg #%d (breaks SVG namespace)", i)
		}
	}

	epStart := strings.Index(html, `class="ep-sources"`)
	if epStart < 0 {
		t.Fatal("index.html missing .ep-sources block")
	}
	epEnd := strings.Index(html[epStart:], "</div>")
	if epEnd < 0 {
		t.Fatal("unclosed .ep-sources block")
	}
	epBlock := html[epStart : epStart+epEnd]
	for _, want := range []string{`<a class="ep-source-link"`, `:href="s.url"`, `target="_blank"`, `rel="noopener noreferrer"`, `x-text="s.label"`} {
		if !strings.Contains(epBlock, want) {
			t.Errorf("epilogue sources link markup missing %s", want)
		}
	}
}
