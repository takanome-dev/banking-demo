package main

import (
	"encoding/json"
	"io"
	"os"
	"strings"
	"testing"
)

type testBlock struct {
	Type            string         `json:"type"`
	Text            string         `json:"text"`
	AfterPrediction string         `json:"afterPrediction"`
	AfterMission    string         `json:"afterMission"`
	Config          map[string]any `json:"config"`
}

type testChapter struct {
	ID     string      `json:"id"`
	Order  int         `json:"order"`
	Title  string      `json:"title"`
	Kicker string      `json:"kicker"`
	Source string      `json:"source"`
	Blocks []testBlock `json:"blocks"`
}

func loadTestChapters(t *testing.T) (map[string]testChapter, []testChapter) {
	t.Helper()
	raw, err := os.ReadFile("content/chapters.json")
	if err != nil {
		t.Fatalf("read chapters.json: %v", err)
	}
	var payload struct {
		Chapters []testChapter `json:"chapters"`
	}
	if err := json.Unmarshal(raw, &payload); err != nil {
		t.Fatalf("decode chapters.json: %v", err)
	}
	byID := make(map[string]testChapter, len(payload.Chapters))
	for _, ch := range payload.Chapters {
		byID[ch.ID] = ch
	}
	return byID, payload.Chapters
}

func findBlock(ch testChapter, blockType string) (testBlock, bool) {
	for _, b := range ch.Blocks {
		if b.Type == blockType {
			return b, true
		}
	}
	return testBlock{}, false
}

func findBlockByPredictionID(ch testChapter, id string) (testBlock, int, bool) {
	for i, b := range ch.Blocks {
		if s, ok := b.Config["id"].(string); b.Type == "prediction" && ok && s == id {
			return b, i, true
		}
	}
	return testBlock{}, -1, false
}

func stringField(m map[string]any, key string) string {
	s, _ := m[key].(string)
	return s
}

func validatePredictionConfig(t *testing.T, b testBlock) {
	t.Helper()
	for _, key := range []string{"id", "kicker", "prompt", "revealLabel", "revealText"} {
		if strings.TrimSpace(stringField(b.Config, key)) == "" {
			t.Errorf("prediction %v missing %s", b.Config["id"], key)
		}
	}
	rawOpts, ok := b.Config["options"].([]any)
	if !ok || len(rawOpts) < 2 {
		t.Fatalf("prediction %v needs at least 2 options", b.Config["id"])
	}
	seen := map[string]bool{}
	for i, raw := range rawOpts {
		opt, ok := raw.(map[string]any)
		if !ok {
			t.Fatalf("prediction %v option %d is not an object", b.Config["id"], i)
		}
		label := strings.TrimSpace(stringField(opt, "label"))
		feedback := strings.TrimSpace(stringField(opt, "feedback"))
		if label == "" || feedback == "" || seen[label] {
			t.Errorf("prediction %v option %d has empty/duplicate label or empty feedback", b.Config["id"], i)
		}
		seen[label] = true
	}
	ans, ok := b.Config["answer"].(float64)
	if !ok || ans < 0 || ans >= float64(len(rawOpts)) || ans != float64(int(ans)) {
		t.Errorf("prediction %v has invalid answer index %v", b.Config["id"], b.Config["answer"])
	}
}

func TestMissionScriptOrder(t *testing.T) {
	srv := testServer(t)
	res := get(t, srv, "/")
	body, err := io.ReadAll(res.Body)
	if err != nil {
		t.Fatalf("read index: %v", err)
	}
	html := string(body)
	modelIdx := strings.Index(html, "/static/js/model.js")
	appIdx := strings.Index(html, "/static/js/app.js")
	if modelIdx < 0 || appIdx < 0 || modelIdx > appIdx {
		t.Fatalf("expected model.js before app.js, got model=%d app=%d", modelIdx, appIdx)
	}
	jsRes := get(t, srv, "/static/js/model.js")
	if jsRes.StatusCode != 200 {
		t.Fatalf("model.js status = %d, want 200", jsRes.StatusCode)
	}
}

func TestSharedUILabels(t *testing.T) {
	srv := testServer(t)
	res := get(t, srv, "/api/chapters")
	raw, err := io.ReadAll(res.Body)
	if err != nil {
		t.Fatal(err)
	}
	var payload map[string]any
	if err := json.Unmarshal(raw, &payload); err != nil {
		t.Fatal(err)
	}
	ui, ok := payload["ui"].(map[string]any)
	if !ok {
		t.Fatal("chapters.json is missing shared ui label object")
	}
	for _, key := range []string{
		"missionsLabel", "resetLabel", "masteredSuffix", "notMasteredSuffix",
		"showAnswerLabel", "retryLabel", "practiceLabel", "predictedTag", "answerTag",
		"statusReady", "statusWrong", "statusSolved", "statusRevealed", "mythBackLabel", "panelPrefix",
		"introLabel", "chapterPrefix",
	} {
		if strings.TrimSpace(stringField(ui, key)) == "" {
			t.Errorf("ui.%s is missing or empty", key)
		}
	}
}

func TestHookPredictionGating(t *testing.T) {
	byID, _ := loadTestChapters(t)
	ch := byID["the-hook"]
	pb, idx, ok := findBlockByPredictionID(ch, "hook-prediction")
	if !ok {
		t.Fatal("the-hook is missing hook-prediction")
	}
	validatePredictionConfig(t, pb)
	if stringField(pb.Config, "missionId") != "the-hook" {
		t.Errorf("hook-prediction missionId = %v, want the-hook", pb.Config["missionId"])
	}
	if idx != 1 || ch.Blocks[0].Type != "typewriter" {
		t.Fatalf("typewriter should stay first and prediction second, got %+v", ch.Blocks)
	}
	twCfg := ch.Blocks[0].Config
	if stringField(twCfg, "skipLabel") == "" || stringField(twCfg, "replayLabel") == "" {
		t.Error("typewriter config needs skipLabel and replayLabel in JSON")
	}
	copyCount := 0
	for _, b := range ch.Blocks[idx+1:] {
		if b.Type != "paragraph" && b.Type != "quote" {
			t.Errorf("unexpected block type after hook prediction: %s", b.Type)
			continue
		}
		copyCount++
		if b.AfterPrediction != "hook-prediction" {
			t.Errorf("block %s must have afterPrediction hook-prediction", b.Type)
		}
	}
	if copyCount < 2 {
		t.Errorf("expected sourced explanation blocks after hook prediction, got %d", copyCount)
	}
}

func TestKindsPredictionFirst(t *testing.T) {
	byID, _ := loadTestChapters(t)
	ch := byID["three-kinds"]
	if len(ch.Blocks) == 0 || ch.Blocks[0].Type != "prediction" {
		t.Fatal("three-kinds must start its blocks with prediction before creator copy")
	}
	pb := ch.Blocks[0]
	validatePredictionConfig(t, pb)
	if stringField(pb.Config, "id") != "kinds-prediction" || stringField(pb.Config, "missionId") != "three-kinds" {
		t.Errorf("unexpected Ch.1 prediction config ids: %+v", pb.Config)
	}
	if !strings.Contains(stringField(pb.Config, "revealText"), "84%") {
		t.Error("kinds-prediction revealText should contain the 84% survey note")
	}
	for _, b := range ch.Blocks {
		if b.Type == "poll" {
			t.Error("legacy poll block should be removed in favor of prediction")
		}
		if b.Type == "ratioBar" {
			if stringField(b.Config, "idleNote") == "" {
				t.Error("ratioBar config needs idleNote label in JSON")
			}
		}
		if (b.Type == "ratioBar" || b.Type == "stat" || b.Type == "paragraph") && b.AfterPrediction != "kinds-prediction" {
			t.Errorf("three-kinds %s block must have afterPrediction kinds-prediction", b.Type)
		}
	}
}

func TestMythPredictionOrder(t *testing.T) {
	byID, _ := loadTestChapters(t)
	ch := byID["the-myth"]
	pb, idx, ok := findBlockByPredictionID(ch, "myth-prediction")
	if !ok {
		t.Fatal("the-myth is missing myth-prediction")
	}
	validatePredictionConfig(t, pb)
	if idx != 0 {
		t.Fatalf("myth-prediction should be first block, got index %d", idx)
	}
	mythIdx := -1
	rateIdx := -1
	for i, b := range ch.Blocks {
		if b.Type == "mythcards" {
			mythIdx = i
			if b.AfterPrediction != "myth-prediction" {
				t.Error("mythcards must have afterPrediction myth-prediction")
			}
			for _, key := range []string{"frontTag", "backTag", "truthTag", "frontHint", "backHint", "stampText", "frontAriaLabel"} {
				if stringField(b.Config, key) == "" {
					t.Errorf("mythcards config missing %s", key)
				}
			}
		}
		if b.Type == "paragraph" && strings.Contains(b.Text, "10") {
			rateIdx = i
		}
	}
	if mythIdx <= idx {
		t.Fatalf("mythcards must follow prediction, got mythIdx=%d predIdx=%d", mythIdx, idx)
	}
	if rateIdx <= mythIdx {
		t.Fatalf("interest-rate evidence must follow myth card, got rateIdx=%d mythIdx=%d", rateIdx, mythIdx)
	}
	if ch.Blocks[rateIdx].AfterMission != "the-myth" {
		t.Error("interest-rate paragraph must have afterMission the-myth")
	}
}
