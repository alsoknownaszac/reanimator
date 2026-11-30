# Step 03 Tasks

## Task 1: AST types and printer (30 min)

- [x] Create `src/domain/formula/ast.ts` with AST node types
- [x] Create `src/domain/formula/print.ts` with `print(node: ASTNode): string`
- [x] Test: TC-PARSE-PRINT-01 (manual AST → string)

## Task 2: Tokenizer (45 min)

- [ ] Create `src/domain/formula/tokenizer.ts`
- [ ] Handle: numbers, strings, cell refs, sheet refs, operators, parens, comma
- [ ] Test: TC-TOK-01..05 (tokenize various formulas)

## Task 3: Parser (90 min)

- [ ] Create `src/domain/formula/parser.ts` with Pratt parsing
- [ ] Handle: literals, cell refs, ranges, operators (precedence), function calls
- [ ] Tests: TC-PARSE-01..10 (each construct)

## Task 4: Round-trip property (15 min)

- [ ] Test: PROP-PARSE-01 (parse ∘ print ≡ id)

## Task 5: Graph builder Phase 1-2 (45 min)

- [ ] Create `src/domain/graph/types.ts` (Graph, GraphCell, Edge, Unsupported Reason)
- [ ] Create `src/domain/graph/builder.ts` Phase 1 (cells), Phase 2 (edges + supported check)
- [ ] Tests: TC-GRAPH-BUILD-01..02

## Task 6: Cycle detection (30 min)

- [ ] Implement cycle detection (Tarjan or DFS)
- [ ] Test: TC-GRAPH-03 (cycle → CIRCULAR_REFERENCE)

## Task 7: Unsupported propagation (20 min)

- [ ] Propagate unsupported to dependents
- [ ] Test: TC-GRAPH-04

## Task 8: Analysis (inputs, outputs, topo) (60 min)

- [ ] Create `src/domain/graph/analyze.ts`
- [ ] Identify inputs (value cells referenced)
- [ ] Identify outputs (formulas not referenced)
- [ ] Topological sort (Kahn's algorithm)
- [ ] Tests: TC-GRAPH-01, TC-GRAPH-02, TC-GRAPH-05

## Task 9: GOLD analysis (30 min)

- [ ] Run analyze() on all 5 GOLD fixtures
- [ ] Record snapshots (inputs/outputs/supported/unsupported)
- [ ] Test: TC-GOLD-ANALYSIS (verify counts)

## Task 10: Corpus analysis (20 min)

- [ ] Script to run analysis on 20 corpus files
- [ ] Record totals and top unsupported reasons

Total: ~6 hours
