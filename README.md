# Reanimator

**Turn your spreadsheet into owned, documented API code, with proof it matches Excel.**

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

**On 47 of 50 real Enron corporate spreadsheets**, the generated code reproduced **59,246 of 59,545** supported formula cells (**99.5%**) against the values Excel saved. This excludes cells using unsupported functions or depending on them.

**Source:** [docs/evidence/corpus-proof.md](docs/evidence/corpus-proof.md) (2026-12-01, seed 20261130)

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

| Suite       | Tests               | Description                                                                    |
| ----------- | ------------------- | ------------------------------------------------------------------------------ |
| Unit        | 149                 | Tokenizer, parser, graph, codegen helpers, detectors, comparison               |
| Integration | 15                  | API routes, error handling, OpenAPI drift                                      |
| Flow        | 6                   | Full journeys (upload → reanimate → download → compute) on each golden fixture |
| Property    | 31 (20 quarantined) | Round-trip, oracle equivalence (HyperFormula), mutation detection              |
| Golden      | 5                   | GOLD-01..05 fixture workbooks (pricing, loan, payroll, errors, unsupported)    |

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

**Supported functions (18):** SUM, IF, ROUND, AVERAGE, SUMIF, COUNTIF, ABS, MIN, MAX, AND, PMT, PV, LEFT, RIGHT, LEN, FIND, VLOOKUP, EDATE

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

- **File size:** ≤ 10 MB
- **Functions:** 18 functions supported (see above); XNPV, XIRR, INDEX, MATCH, and 300+ others are unsupported
- **Constructs:** No VBA (detected, not converted), array formulas, LAMBDA, external links, or volatile functions
- **Storage:** In-memory cache cleared on restart; results expire after 24 h
- **Hosting:** Render Free tier has cold start (~30 s)
- **Property tests:** 18 of 31 property tests are quarantined pending further review (see [docs/handover.md](docs/handover.md))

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
**Tech lead:** Claude  
**Built with:** Kiro IDE
