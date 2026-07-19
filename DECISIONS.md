# Open decisions & loose ends

Status after M1–M5 (all milestones committed, walkthrough complete end-to-end).
Check items off as you go; hand the file back to the agent to execute.

## 1. Decisions for the owner

### 1.1 Repo name
Module is `banking-walkthrough`, directory is `banking-demo`.

- [ ] Keep `banking-walkthrough` (rename directory)
- [ ] Keep `banking-demo` (rename module in `go.mod`)
- [ ] Something else: __________

### 1.2 Deploy target (spec §17, M5 "preview link")
Single binary works anywhere; nothing in v1 depends on this.

- [ ] Fly.io
- [ ] Own VPS
- [ ] Just local `go run` for now
- [ ] Other: __________

### 1.3 Optional `POST /api/visit` counter (spec §6 stretch, §17)
In-memory counter with mutex + JSON file persistence, off by default.
Framed as a Go-learning exercise.

- [ ] Include it
- [ ] Keep the server pure-static

## 2. Fact integrity (spec §15 — highest risk)

- [ ] **Transcript** — drop it at `work/banking-walkthrough/transcript-source.txt`,
      then ask the agent to tighten all quotes verbatim against it.
- [ ] **84% survey stat** — confirm the source (likely ICM/Positive Money 2014).
      Currently hedged as "survey cited in source video".
- [ ] **BoE quote verbatim** — "At that moment, new money is created." re-check
      against *Money creation in the modern economy* (QB 2014 Q1).

## 3. Manual QA (spec §13 — needs a human, ~10 min)

- [ ] Keyboard-only full pass (Tab + Enter through the whole page;
      quiz/flow/tAccount are all buttons, so this should just work — verify feel)
- [ ] Reduced-motion pass (macOS: System Settings → Accessibility → Reduce Motion;
      everything should become instant)
- [ ] Slow-3G pass (DevTools throttling; page is ~22KB + 60KB JS, should be instant)

## 4. Small polish (agent can do anytime)

- [ ] Ch.3 footnote: add "banks are still constrained by capital rules and
      profitability — the *legal reserve* requirement is what's zero" (spec §16
      mitigation, preempts economist nitpicks)
- [ ] Confirm ratio-bar note reveals correctly on tap (touch devices)

---

*When done with §1–§2, hand this file back and say "execute DECISIONS.md".*
