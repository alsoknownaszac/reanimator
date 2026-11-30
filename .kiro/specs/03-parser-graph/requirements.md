# Step 03 — Formula parser + dependency graph + I/O inference

**Delivers:** AST for every formula, graph, inferred inputs/outputs, unsupported list. **Est:** 4 h.

## Requirements

- R3.1 THE SYSTEM SHALL tokenize and parse Excel formulas into an AST supporting: numbers, strings, booleans, error literals, cell refs (A1, $A$1, Sheet!A1, 'Sheet Name'!A1), ranges, defined names, unary/binary operators with Excel precedence (including `%`, `^`, `&`, comparisons), function calls with nested arguments.
- R3.2 FOR ANY AST in the supported grammar, print(parse(s)) re-parsed SHALL equal the AST (round-trip property).
- R3.3 WHEN a formula contains an unsupported construct (array formula, unsupported function, external reference, volatile function) THE SYSTEM SHALL record the cell in `unsupported` with a specific reason code and SHALL treat it as unreproducible along with every cell that depends on it.
- R3.4 THE SYSTEM SHALL build a dependency graph and detect cycles (cells in a cycle → unsupported `CIRCULAR_REFERENCE`).
- R3.5 Inputs SHALL be non-formula cells referenced (directly or via ranges) by at least one supported formula; outputs SHALL be formula cells not referenced by any other formula. Each input SHALL carry an inferred domain: number (with observed value), text, boolean, date.
- R3.6 THE SYSTEM SHALL produce a topological order of supported formula cells.
- R3.7 The supported function set SHALL be: SUM, IF, ROUND, AVERAGE, SUMIF, ABS, MIN, MAX, AND, PMT, PV, LEFT, RIGHT, LEN, FIND, VLOOKUP, EDATE (17 functions, owner decision 2026-11-30). A function counts as supported when its emitted helper passes property tests against HyperFormula.

## Tests

TC-PARSE-01..10, PROP-PARSE-01 (round-trip), TC-GRAPH-01..05 (inputs, outputs, cycle, unsupported propagation, topo order), GOLD-01..05 analysis snapshots.
