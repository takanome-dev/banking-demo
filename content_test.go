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
	appIdx := strings.Index(html, "/static/js/story.js")
	if appIdx < 0 {
		appIdx = strings.Index(html, "/static/js/app.js")
	}
	if modelIdx < 0 || appIdx < 0 || modelIdx > appIdx {
		t.Fatalf("expected model.js before page controller script, got model=%d controller=%d", modelIdx, appIdx)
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

func TestSharedLoanConfigs(t *testing.T) {
	byID, _ := loadTestChapters(t)
	createCh := byID["the-machine"]
	repayCh := byID["the-delete-key"]
	createT, createIdx, ok1 := findTAccountIndex(createCh)
	repayT, repayIdx, ok2 := findTAccountIndex(repayCh)
	if !ok1 || !ok2 {
		t.Fatal("both chapters need a taccount block")
	}
	if stringField(createT.Config, "mode") != "create" || stringField(repayT.Config, "mode") != "repay" {
		t.Errorf("taccount modes = %v / %v, want create / repay", createT.Config["mode"], repayT.Config["mode"])
	}
	for _, key := range []string{"principal", "interest", "years"} {
		a, okA := createT.Config[key].(float64)
		b, okB := repayT.Config[key].(float64)
		if !okA || !okB || a <= 0 || a != b {
			t.Errorf("shared numeric %s mismatch: create=%v repay=%v", key, createT.Config[key], repayT.Config[key])
		}
	}

	commonLabels := []string{
		"resetLabel", "backLabel", "locationTitle", "borrowerLabel", "sellerLabel",
		"settlementNote", "moneyStockLabel", "footnote", "bankLabel", "assetTitle",
		"assetSub", "liabilityTitle", "liabilitySub", "loanEntryLabel", "depositEntryLabel",
		"netLabel", "moneyDeletedTag", "interestTag", "matchedTag", "differedTag",
		"hypothesisStatus", "changeHypothesisLabel",
	}
	createLabels := []string{
		"carryLabel", "autoLabel", "pauseLabel", "approveLabel", "spendLabel",
	}
	repayLabels := []string{
		"setupNote", "setupApproveLabel", "reviewCreateLabel", "spendFirstLabel",
		"interestNote", "repayPrincipalLabel", "payInterestLabel", "replayLabel",
	}
	for _, tc := range []struct {
		name   string
		cfg    map[string]any
		labels []string
	}{{"create", createT.Config, append(append([]string{}, commonLabels...), createLabels...)},
		{"repay", repayT.Config, append(append([]string{}, commonLabels...), repayLabels...)}} {
		for _, key := range tc.labels {
			if strings.TrimSpace(stringField(tc.cfg, key)) == "" {
				t.Errorf("%s taccount config missing %s", tc.name, key)
			}
		}
		foot := strings.ToLower(stringField(tc.cfg, "footnote"))
		if !strings.Contains(foot, "capital") || !strings.Contains(foot, "profit") ||
			(!strings.Contains(foot, "bank of england") && !strings.Contains(foot, "boe")) {
			t.Errorf("%s footnote should cover capital, profitability, and Bank of England attribution: %q", tc.name, foot)
		}
		captions, ok := tc.cfg["captions"].(map[string]any)
		if !ok {
			t.Errorf("%s config missing captions map", tc.name)
		} else {
			for _, phase := range []string{"idle", "approved", "spent", "principalRepaid", "repaid"} {
				if strings.TrimSpace(stringField(captions, phase)) == "" {
					t.Errorf("%s captions missing %s", tc.name, phase)
				}
			}
		}
		hyp, ok := tc.cfg["hypothesis"].(map[string]any)
		if !ok {
			t.Errorf("%s config missing hypothesis object", tc.name)
			continue
		}
		if strings.TrimSpace(stringField(hyp, "prompt")) == "" {
			t.Errorf("%s hypothesis missing prompt", tc.name)
		}
		opts, ok := hyp["options"].([]any)
		if !ok || len(opts) < 2 {
			t.Errorf("%s hypothesis needs at least 2 options", tc.name)
			continue
		}
		matchesCount := 0
		seenLabels := map[string]bool{}
		for i, raw := range opts {
			opt, ok := raw.(map[string]any)
			if !ok {
				t.Errorf("%s hypothesis option %d invalid", tc.name, i)
				continue
			}
			label := stringField(opt, "label")
			if label == "" || seenLabels[label] || strings.TrimSpace(stringField(opt, "feedback")) == "" {
				t.Errorf("%s hypothesis option %d empty/duplicate label or feedback", tc.name, i)
			}
			seenLabels[label] = true
			m, ok := opt["matches"].(bool)
			if !ok {
				t.Errorf("%s hypothesis option %d matches must be boolean", tc.name, i)
			} else if m {
				matchesCount++
			}
		}
		if matchesCount != 1 {
			t.Errorf("%s hypothesis must have exactly one matches:true option, got %d", tc.name, matchesCount)
		}
	}

	if createIdx != 0 || createCh.Blocks[1].Type != "paragraph" ||
		createCh.Blocks[1].AfterPrediction != "" || createCh.Blocks[1].AfterMission != "" {
		t.Errorf("Ch.3 taccount must be first with ungated paragraph directly after, got %+v", createCh.Blocks[:2])
	}
	for _, b := range createCh.Blocks[createIdx+2:] {
		if b.Type != "stat" && b.Type != "quote" {
			t.Errorf("unexpected Ch.3 block after explanation paragraph: %s", b.Type)
		}
	}
	if repayIdx != 0 || repayCh.Blocks[1].Type != "comic" || repayCh.Blocks[2].Type != "paragraph" ||
		repayCh.Blocks[2].AfterPrediction != "" || repayCh.Blocks[2].AfterMission != "" {
		t.Errorf("Ch.4 order must be taccount, comic, ungated paragraph, got %+v", repayCh.Blocks)
	}
	comicCfg := repayCh.Blocks[1].Config
	for _, key := range []string{"title", "prevLabel", "nextLabel"} {
		if strings.TrimSpace(stringField(comicCfg, key)) == "" {
			t.Errorf("comic config missing %s", key)
		}
	}
	panels, _ := comicCfg["panels"].([]any)
	plabels, _ := comicCfg["panelLabels"].([]any)
	if len(panels) < 4 || len(plabels) != len(panels) {
		t.Errorf("comic needs >=4 panels and matching panelLabels, got %d and %d", len(panels), len(plabels))
	}
	for i, raw := range plabels {
		s, _ := raw.(string)
		if strings.TrimSpace(s) == "" {
			t.Errorf("comic panelLabels[%d] empty", i)
		}
	}
}

func findTAccountIndex(ch testChapter) (testBlock, int, bool) {
	for i, b := range ch.Blocks {
		if b.Type == "taccount" {
			return b, i, true
		}
	}
	return testBlock{}, -1, false
}

func TestFlowExplorationConfigs(t *testing.T) {
	byID, _ := loadTestChapters(t)

	// Chapter 5: flows-prediction gates chart and summary paragraph; chart owns mastery.
	ch5 := byID["money-flows"]
	fp, fpIdx, ok := findBlockByPredictionID(ch5, "flows-prediction")
	if !ok {
		t.Fatal("money-flows is missing flows-prediction")
	}
	validatePredictionConfig(t, fp)
	if _, hasMission := fp.Config["missionId"]; hasMission {
		t.Error("flows-prediction must not have missionId (chart owns money-flows mastery)")
	}
	if fpIdx != 0 {
		t.Errorf("flows-prediction should be first block in Ch.5, got index %d", fpIdx)
	}
	chartIdx := -1
	for i, b := range ch5.Blocks {
		if b.Type == "chart" {
			chartIdx = i
		}
		if i > fpIdx && b.AfterPrediction != "flows-prediction" {
			t.Errorf("Ch.5 block %d (%s) must have afterPrediction flows-prediction", i, b.Type)
		}
	}
	if chartIdx < 0 || chartIdx < fpIdx {
		t.Fatalf("chart must follow flows-prediction, got chartIdx=%d fpIdx=%d", chartIdx, fpIdx)
	}
	chartCfg := ch5.Blocks[chartIdx].Config
	from, okFrom := chartCfg["from"].(float64)
	to, okTo := chartCfg["to"].(float64)
	if !okFrom || !okTo || to <= from {
		t.Fatalf("invalid chart from/to: %v / %v", chartCfg["from"], chartCfg["to"])
	}
	wantLen := int(to - from + 1)
	data, ok := chartCfg["data"].(map[string]any)
	if !ok {
		t.Fatal("chart.config.data map is missing")
	}
	for _, key := range []string{"mortgage", "business", "prices"} {
		arr, ok := data[key].([]any)
		if !ok || len(arr) != wantLen {
			t.Errorf("chart data.%s must have length %d, got %v", key, wantLen, data[key])
			continue
		}
		for i, raw := range arr {
			n, ok := raw.(float64)
			if !ok || n < 0 {
				t.Errorf("chart data.%s[%d] must be non-negative number, got %v", key, i, raw)
			}
		}
	}
	for _, key := range []string{
		"title", "unit", "mortgageLabel", "businessLabel", "pricesLabel", "deltaLabelTemplate",
		"playLabel", "pauseLabel", "scrubLabel", "overlayShowLabel", "overlayHideLabel",
		"presetYearsLabel", "promptCaption", "captionTemplate", "pricesCaptionTemplate",
		"ariaTemplate", "ariaPricesSuffix",
	} {
		if strings.TrimSpace(stringField(chartCfg, key)) == "" {
			t.Errorf("chart.config missing %s", key)
		}
	}
	for _, tok := range []string{"{year}", "{mortgage}", "{mortgageDelta}", "{business}", "{businessDelta}"} {
		if !strings.Contains(stringField(chartCfg, "captionTemplate"), tok) {
			t.Errorf("chart captionTemplate missing token %s", tok)
		}
	}
	for _, tok := range []string{"{prices}", "{priceDelta}"} {
		if !strings.Contains(stringField(chartCfg, "pricesCaptionTemplate"), tok) {
			t.Errorf("chart pricesCaptionTemplate missing token %s", tok)
		}
	}

	// Chapter 6: fix-prediction gates flow and incentive paragraph; presets drive two-click mastery.
	ch6 := byID["the-fix"]
	xp, xpIdx, ok := findBlockByPredictionID(ch6, "fix-prediction")
	if !ok {
		t.Fatal("the-fix is missing fix-prediction")
	}
	validatePredictionConfig(t, xp)
	if _, hasMission := xp.Config["missionId"]; hasMission {
		t.Error("fix-prediction must not have missionId (flow exploration owns the-fix mastery)")
	}
	if xpIdx != 0 {
		t.Errorf("fix-prediction should be first block in Ch.6, got index %d", xpIdx)
	}
	flowIdx := -1
	for i, b := range ch6.Blocks {
		if b.Type == "flow" {
			flowIdx = i
		}
	}
	if flowIdx < 0 || flowIdx != xpIdx+1 {
		t.Fatalf("flow must immediately follow fix-prediction, got flowIdx=%d xpIdx=%d", flowIdx, xpIdx)
	}
	if flowIdx+1 >= len(ch6.Blocks) || ch6.Blocks[flowIdx+1].Type != "paragraph" ||
		ch6.Blocks[flowIdx+1].AfterPrediction != "fix-prediction" {
		t.Error("bank-incentive paragraph immediately after flow must have afterPrediction fix-prediction")
	}
	if ch6.Blocks[flowIdx].AfterPrediction != "fix-prediction" {
		t.Error("flow block must have afterPrediction fix-prediction")
	}
	flowCfg := ch6.Blocks[flowIdx].Config
	for _, key := range []string{"amount", "jobsPerMillion"} {
		if v, ok := flowCfg[key].(float64); !ok || v <= 0 {
			t.Errorf("flow.config %s must be positive number, got %v", key, flowCfg[key])
		}
	}
	if bs, ok := flowCfg["businessShare"].(float64); !ok || bs < 0 || bs > 100 {
		t.Errorf("flow.config businessShare must be 0..100 number, got %v", flowCfg["businessShare"])
	}
	for _, key := range []string{
		"allocationLabel", "businessShareLabel", "housingShareLabel", "pricePressureLabel",
		"illustrativeJobsLabel", "fullAmountNote", "incentiveLabel", "scenarioNote",
		"srStatusTemplate", "presetLabel", "allocatedLabel", "shareOutputTemplate", "completeNote",
	} {
		if strings.TrimSpace(stringField(flowCfg, key)) == "" {
			t.Errorf("flow.config missing %s", key)
		}
	}
	pressure, ok := flowCfg["pressureLabels"].(map[string]any)
	if !ok {
		t.Error("flow.config pressureLabels map missing")
	} else {
		for _, k := range []string{"high", "medium", "low"} {
			if strings.TrimSpace(stringField(pressure, k)) == "" {
				t.Errorf("pressureLabels missing %s", k)
			}
		}
	}
	presets, ok := flowCfg["presets"].([]any)
	if !ok || len(presets) != 3 {
		t.Fatalf("flow.config presets must have 3 entries, got %v", flowCfg["presets"])
	}
	scenarios, ok := flowCfg["scenarios"].([]any)
	if !ok || len(scenarios) != 2 {
		t.Fatalf("flow.config scenarios must have 2 entries, got %v", flowCfg["scenarios"])
	}
	scenarioIDs := map[string]bool{}
	for i, raw := range scenarios {
		s, ok := raw.(map[string]any)
		if !ok {
			t.Errorf("scenario %d invalid", i)
			continue
		}
		id := stringField(s, "id")
		scenarioIDs[id] = true
		for _, key := range []string{"id", "label", "tone", "side", "incentive"} {
			if strings.TrimSpace(stringField(s, key)) == "" {
				t.Errorf("scenario %d missing %s", i, key)
			}
		}
		pts, _ := s["points"].([]any)
		if len(pts) < 3 {
			t.Errorf("scenario %s needs >=3 points, got %d", id, len(pts))
		}
	}
	sawZeroScenarioPreset := false
	sawHundredScenarioPreset := false
	for i, raw := range presets {
		p, ok := raw.(map[string]any)
		if !ok {
			t.Errorf("preset %d invalid", i)
			continue
		}
		id := stringField(p, "id")
		share, _ := p["share"].(float64)
		if id == "" || strings.TrimSpace(stringField(p, "label")) == "" {
			t.Errorf("preset %d missing id or label", i)
		}
		if share == 0 && scenarioIDs[id] {
			sawZeroScenarioPreset = true
		}
		if share == 100 && scenarioIDs[id] {
			sawHundredScenarioPreset = true
		}
	}
	if !sawZeroScenarioPreset || !sawHundredScenarioPreset {
		t.Error("presets must include share 0 and share 100 whose ids match scenario IDs")
	}
}

func TestTransferQuiz(t *testing.T) {
	byID, _ := loadTestChapters(t)
	ch7 := byID["the-takeaway"]
	kindsPred, _, _ := findBlockByPredictionID(byID["three-kinds"], "kinds-prediction")
	ch1Prompt := stringField(kindsPred.Config, "prompt")

	quizIdx, paraIdx, linksIdx := -1, -1, -1
	for i, b := range ch7.Blocks {
		switch b.Type {
		case "quiz":
			quizIdx = i
		case "paragraph":
			if paraIdx == -1 {
				paraIdx = i
			}
		case "links":
			linksIdx = i
		}
	}
	if quizIdx < 0 || paraIdx < 0 || linksIdx < 0 {
		t.Fatalf("Ch.7 needs quiz, paragraph, links; got indices %d, %d, %d", quizIdx, paraIdx, linksIdx)
	}
	if !(quizIdx < paraIdx && paraIdx < linksIdx && linksIdx == len(ch7.Blocks)-1) {
		t.Errorf("Ch.7 order must be quiz before takeaway paragraph before ungated links last, got quiz=%d para=%d links=%d total=%d", quizIdx, paraIdx, linksIdx, len(ch7.Blocks))
	}
	for _, i := range []int{quizIdx, paraIdx, linksIdx} {
		if ch7.Blocks[i].AfterPrediction != "" || ch7.Blocks[i].AfterMission != "" {
			t.Errorf("Ch.7 block %s must be ungated, got afterPrediction=%q afterMission=%q", ch7.Blocks[i].Type, ch7.Blocks[i].AfterPrediction, ch7.Blocks[i].AfterMission)
		}
	}

	qc := ch7.Blocks[quizIdx].Config
	if stringField(qc, "missionId") != "the-takeaway" {
		t.Errorf("quiz missionId = %v, want the-takeaway", qc["missionId"])
	}
	for _, key := range []string{
		"title", "correctLabel", "yourAnswerLabel", "caseTagTemplate", "progressTemplate",
		"finalTag", "finalScoreTemplate", "finalLine", "partialTemplate",
	} {
		if strings.TrimSpace(stringField(qc, key)) == "" {
			t.Errorf("quiz config missing %s", key)
		}
	}

	qs, ok := qc["questions"].([]any)
	if !ok || len(qs) != 3 {
		t.Fatalf("quiz needs exactly 3 questions, got %d", len(qs))
	}
	if q0 := stringField(qs[0].(map[string]any), "q"); !strings.Contains(q0, "24,000") {
		t.Errorf("Q1 must use new $24,000 bakery scenario, got %q", q0)
	}
	q1Text := stringField(qs[1].(map[string]any), "q")
	if !strings.Contains(q1Text, "6,000") || !strings.Contains(q1Text, "1,200") {
		t.Errorf("Q2 must mention $6,000 principal and $1,200 interest, got %q", q1Text)
	}

	wantAnswers := []float64{0, 2, 1}
	wantKinds := []string{"create", "repay", "flows"}
	seenKinds := map[string]bool{}

	for i, raw := range qs {
		q, ok := raw.(map[string]any)
		if !ok {
			t.Fatalf("question %d invalid", i)
		}
		qText := stringField(q, "q")
		if strings.TrimSpace(qText) == "" || qText == ch1Prompt || qText == "Who creates most of the money?" {
			t.Errorf("question %d reuses old quiz/poll prompt: %q", i, qText)
		}
		ans, ok := q["answer"].(float64)
		if !ok || ans != wantAnswers[i] {
			t.Errorf("question %d answer = %v, want %v (varied positions)", i, q["answer"], wantAnswers[i])
		}
		for _, key := range []string{"why", "replayLabel"} {
			if strings.TrimSpace(stringField(q, key)) == "" {
				t.Errorf("question %d missing %s", i, key)
			}
		}
		opts, ok := q["options"].([]any)
		if !ok || len(opts) < 3 {
			t.Errorf("question %d needs >=3 option objects, got %v", i, q["options"])
			continue
		}
		labels := map[string]bool{}
		feedbacks := map[string]bool{}
		for oi, oraw := range opts {
			// Legacy string options fail type assertion.
			opt, ok := oraw.(map[string]any)
			if !ok {
				t.Errorf("question %d option %d must be {label, feedback} object, got %T", i, oi, oraw)
				continue
			}
			label := strings.TrimSpace(stringField(opt, "label"))
			fb := strings.TrimSpace(stringField(opt, "feedback"))
			if label == "" || fb == "" || labels[label] {
				t.Errorf("question %d option %d empty or duplicate label, or empty feedback", i, oi)
			}
			labels[label] = true
			feedbacks[fb] = true
		}
		if len(opts) >= 2 && len(feedbacks) == 1 {
			t.Errorf("question %d option feedback strings must not all be identical", i)
		}

		rep, ok := q["replay"].(map[string]any)
		if !ok {
			t.Errorf("question %d missing replay config object", i)
			continue
		}
		kind := stringField(rep, "kind")
		seenKinds[kind] = true
		if kind != wantKinds[i] {
			t.Errorf("question %d replay.kind = %q, want %q", i, kind, wantKinds[i])
		}
		for _, key := range []string{"resetLabel", "localNote"} {
			if strings.TrimSpace(stringField(rep, key)) == "" {
				t.Errorf("question %d replay missing %s", i, key)
			}
		}
		if kind == "create" || kind == "repay" {
			for _, key := range []string{"principal", "interest"} {
				if v, ok := rep[key].(float64); !ok || v <= 0 {
					t.Errorf("question %d replay.%s must be positive number, got %v", i, key, rep[key])
				}
			}
			for _, key := range []string{
				"approveLabel", "spendLabel", "repayLabel", "interestLabel", "interestIncomeLabel",
				"assetLabel", "depositLabel",
			} {
				if strings.TrimSpace(stringField(rep, key)) == "" {
					t.Errorf("question %d loan replay missing %s", i, key)
				}
			}
		}
		if kind == "flows" {
			if v, ok := rep["amount"].(float64); !ok || v <= 0 {
				t.Errorf("flows replay amount must be positive number, got %v", rep["amount"])
			}
			for _, key := range []string{"housingLabel", "businessLabel", "housingRowLabel", "businessRowLabel", "jobsLabel"} {
				if strings.TrimSpace(stringField(rep, key)) == "" {
					t.Errorf("flows replay missing %s", key)
				}
			}
		}
	}
	for _, k := range []string{"create", "repay", "flows"} {
		if !seenKinds[k] {
			t.Errorf("quiz replay kinds must cover %s", k)
		}
	}
}
