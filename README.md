# Reanimator

**Turn the spreadsheet your business runs on into working software, and see that the numbers still match.**

🔗 **Live:** [https://reanimator.onrender.com](https://reanimator.onrender.com)  
📄 **API:** [/docs](https://reanimator.onrender.com/docs) (OpenAPI)  
⚡ **Kiro Power:** [docs/kiro-power.md](docs/kiro-power.md)

---

## What it does

Reanimator converts a business-critical Excel spreadsheet into owned, documented TypeScript API code, and proves the generated code reproduces the spreadsheet: first against the values Excel saved in your file, then across thousands of generated input scenarios checked by independent engines. It also flags likely errors in the original spreadsheet.

Upload a `.xlsx` file, review the inferred inputs and outputs, and download a TypeScript package containing:

- **`model.ts`** — TypeScript functions implementing your formulas (compiles with `tsc --strict`, zero runtime dependencies)
- **`model.test.ts`** — Vitest tests encoding the proof scenarios
- **`proof.json`** — Detailed proof results
- **`health.json`** — Health findings from error detectors
- **`README.md`** — How to use the generated package
- **`server.ts`** — Simple compute endpoint wrapper

---

## Evidence

**On 150 real Enron spreadsheets** (seeded sample of the 1,232-file corpus), the generated code reproduced **141,243 of 142,914** converted formula cells (**98.8%**) against the values Excel saved, and agreed with an independent engine (HyperFormula) on 2,011,706 of 2,013,645 checkable scenario checks. Cells using unsupported functions, or depending on them, are excluded and listed.

**Source:** [docs/evidence/corpus-sweep.md](docs/evidence/corpus-sweep.md) (2026-12-03, commit `bce5e30`, seed 20261203). Earlier measurement (18 functions, 2026-12-01): [docs/evidence/corpus-proof.md](docs/evidence/corpus-proof.md).

---

## Quick start

### Local

```bash
npm ci
npm run build
npm start
```

Then visit `http://localhost:3000` or use the API at `/v1/analyses`.

### Docker (optional)

```bash
docker build -t reanimator .
docker run -p 3000:3000 reanimator
```

---

## API

**OpenAPI spec:** [/docs](https://reanimator.onrender.com/docs)

| Method | Path                          | Purpose                                                       |
| ------ | ----------------------------- | ------------------------------------------------------------- |
| `POST` | `/v1/analyses`                | Upload `.xlsx` → analysis (inputs, outputs, unsupported list) |
| `GET`  | `/v1/analyses/{id}`           | Fetch analysis                                                |
| `POST` | `/v1/analyses/{id}/reanimate` | Generate code, run proof, return results                      |
| `GET`  | `/v1/analyses/{id}/download`  | Download zip package                                          |
| `POST` | `/v1/analyses/{id}/compute`   | Execute generated model with given inputs                     |

**Rate limits:** 20 uploads / 10 min / IP; 60 computes / 1 min / IP

---

## Kiro Power

Use Reanimator from inside Kiro (IDE, CLI, Web) via MCP. The Power exposes three tools:

- **`reanimate_analyze`** — Parse and analyze a spreadsheet (inputs, outputs, functions)
- **`reanimate_prove`** — Generate code and run the proof
- **`reanimate_generate`** — Write generated package to a directory

**Install:** See [docs/kiro-power.md](docs/kiro-power.md)

**Example workflow:** "Analyze `demo/GOLD-01-pricing.xlsx`, then prove it with 500 scenarios."

---

## How it's tested

Counts measured 2026-12-03:

| Suite                      | Command                 | Tests                     | Runs in              |
| -------------------------- | ----------------------- | ------------------------- | -------------------- |
| Unit + integration         | `npm test`              | 488 in 56 files           | pre-push hook and CI |
| Flow + load (timing-based) | `npm run test:flow`     | 9 in 2 files              | CI                   |
| Property (fast-check)      | `npm run test:property` | 72 passed, 26 quarantined | CI                   |

**Gate:** `format:check && lint && typecheck && test && test:flow && test:property && openapi:check && build`

**CI:** GitHub Actions runs the full gate on every push.

---

## Architecture

**Stack:** Node LTS, TypeScript strict ESM, Fastify, SheetJS (parsing), HyperFormula (GPLv3, oracle), fast-check (property tests), Vitest

**Hosting:** Render Free (web service), GitHub Actions (keep-alive + CI)

**Storage:** In-memory TTL cache (24 h, LRU) keyed by file hash. No database in v1 (ADR-0001).

**Key invariants:**

1. `src/domain/` imports nothing outside `src/domain/` → pure, property-testable logic
2. Generated code has zero runtime dependencies (helpers emitted inline)
3. Same file bytes + same overrides + same seed → byte-identical generated code and proof
4. A cell is reported "reproduced" only if its cached-value check matched

**Supported functions (82):** the full list is in [`src/domain/supported-functions.ts`](src/domain/supported-functions.ts) (single source of truth). Deliberately unsupported: TODAY, NOW, RAND, RANDBETWEEN, OFFSET, INDIRECT, TEXT, spilling array formulas.

**Excel semantics implemented:** Blank→0/"" coercion, boolean coercion, tagged error propagation, ROUND half away from zero, 1900 date serials (including leap-year bug), type-based comparison rules

---

## Kiro usage

Reanimator was built using **Kiro IDE** with spec-driven development, steering, agent hooks, and property-based testing. See [docs/kiro-usage.md](docs/kiro-usage.md) for details on:

- How requirements, design, and tasks were structured
- Steering rules that prevented defects
- Agent hooks for automatic testing and OpenAPI drift detection
- Property-based testing with fast-check (tokenizer round-trip, oracle equivalence, mutation detection)
- MCP server and Kiro Power integration

---

## Known limits

- **Demo server (Render free: 512 MB, 0.1 CPU):** workbooks up to 2 MB, 1,000 formulas, 10,000 filled cells and 20 sheets; one conversion at a time; 10 what-if scenarios per conversion. The upload screen shows these limits, and bigger files are refused early with the reason. Configurable with `MAX_UPLOAD_MB`, `MAX_FORMULA_CELLS`, `MAX_FILLED_CELLS`, `MAX_SHEETS` and `SCENARIOS_CAP`.
- **Self-hosted defaults:** 10 MB, 20,000 formulas, up to 500 scenarios
- **Functions:** 82 functions supported (see above); others (for example XNPV, XIRR) are listed as not converted, with the cell
- **Constructs:** No VBA (detected, not converted), array formulas, LAMBDA, external links, or volatile functions
- **Storage:** In-memory cache (the 20 most recent files, 60 MB at most), cleared on restart; results expire after 24 h; the app re-uploads automatically if a file was dropped
- **Hosting:** Render Free tier has cold start (~30 s)
- **Property tests:** 26 of 98 property tests are quarantined (skipped) pending review, measured 2026-12-03 (see [docs/handover.md](docs/handover.md))

---

## Documentation

- **[docs/plan.md](docs/plan.md)** — Compressed planning set (brief, PRD, architecture, API contract, test plan)
- **[docs/build-sequence.md](docs/build-sequence.md)** — Build steps 01-10, requirements, actual hours
- **[docs/evidence/](docs/evidence/)** — Corpus proof, golden analysis, known differences
- **[docs/handover.md](docs/handover.md)** — What is real, configuration, known limits, not verified
- **[docs/kiro-usage.md](docs/kiro-usage.md)** — How Kiro was used to build this
- **[docs/kiro-power.md](docs/kiro-power.md)** — Kiro Power installation and usage

---

## Licence

**GPL-3.0** — see [LICENSE](LICENSE)

Reanimator uses HyperFormula (GPLv3) as an oracle for scenario checking, which requires this project to be GPLv3-licensed.

**Generated output is MIT-licensed** — The TypeScript code generated from your spreadsheet is licensed under the MIT License, allowing you to use it in any project without GPL obligations. See [LICENSE-EXCEPTION.md](LICENSE-EXCEPTION.md) for details.

---

## Credits

**Built for:** Kiroween 2026 Hackathon (Frankenstein category)  
**Deadline:** 2026-12-04 2:00 PM PT  
**Builder:** Collins Amayo ([@alsoknownaszac](https://github.com/alsoknownaszac))  
**Built with:** Kiro IDE
