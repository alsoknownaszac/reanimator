# Step 03 Design — Formula Parser + Dependency Graph + I/O Inference

## Architecture

```
src/domain/formula/
  ast.ts          AST node types (pure data)
  tokenizer.ts    string → Token[]
  parser.ts       Token[] → AST with Pratt parsing
  print.ts        AST → string (for round-trip test)

src/domain/graph/
  builder.ts      Workbook → Graph (cells, edges, unsupported)
  types.ts        Graph, Cell (formula/value), Edge, Input/Output, UnsupportedReason
  topo.ts         Graph → topological order (Kahn's algorithm)
  analyze.ts      Graph → { inputs, outputs, supportedFormulas, unsupportedFormulas }
```

## AST Design (src/domain/formula/ast.ts)

```typescript
export type ASTNode =
  | { kind: 'number'; value: number }
  | { kind: 'string'; value: string }
  | { kind: 'boolean'; value: boolean }
  | { kind: 'error'; value: string } // #DIV/0!, #REF!, etc.
  | {
      kind: 'cell';
      sheet?: string;
      col: string;
      row: number;
      absolute: { col: boolean; row: boolean };
    }
  | { kind: 'range'; start: CellRef; end: CellRef }
  | { kind: 'name'; name: string } // defined name
  | { kind: 'unary'; op: '+' | '-' | '%'; operand: ASTNode }
  | { kind: 'binary'; op: BinaryOp; left: ASTNode; right: ASTNode }
  | { kind: 'function'; name: string; args: ASTNode[] };

type BinaryOp = '+' | '-' | '*' | '/' | '^' | '&' | '=' | '<>' | '<' | '>' | '<=' | '>=';

type CellRef = {
  sheet?: string;
  col: string;
  row: number;
  absolute: { col: boolean; row: boolean };
};
```

## Tokenizer (src/domain/formula/tokenizer.ts)

Scan left-to-right producing tokens: NUMBER, STRING (double-quoted, "" → "), IDENT (function name or defined name), CELL_REF (A1, $A$1), SHEET_REF ('Sheet Name'!), RANGE (:), OP (operators), LPAREN, RPAREN, COMMA, EOF. Whitespace is ignored except inside strings.

## Parser (src/domain/formula/parser.ts)

Pratt (operator precedence) parser:

1. Precedence: `%` (10), `^` (9), `*` `/` (8), `+` `-` (7), `&` (6), comparisons (5)
2. Unary: `-`, `+`, postfix `%`
3. Function calls: `IDENT LPAREN args RPAREN`
4. Cell refs parsed as atoms; `Sheet!A1` handled via SHEET_REF token
5. Ranges: `A1:B10` parsed as `{ kind: 'range', start, end }`

Export `parse(formula: string): ASTNode` and `print(node: ASTNode): string`.

## Graph Builder (src/domain/graph/builder.ts)

```typescript
export function buildGraph(workbook: Workbook): Graph {
  const cells: Map<string, GraphCell> = new Map();
  const edges: Edge[] = [];
  const unsupported: Map<string, UnsupportedReason> = new Map();

  // Phase 1: Create cells
  for (const [sheetName, sheet] of workbook.sheets) {
    for (const [ref, cell] of sheet.cells) {
      const addr = cell.address.address;
      if (cell.formula) {
        try {
          const ast = parse(cell.formula);
          cells.set(addr, { address: addr, type: 'formula', ast, value: cell.cachedValue });
        } catch (e) {
          unsupported.set(addr, { code: 'PARSE_ERROR', message: String(e) });
        }
      } else {
        cells.set(addr, { address: addr, type: 'value', value: cell.value });
      }
    }
  }

  // Phase 2: Extract dependencies + check supported
  for (const [addr, gcell] of cells) {
    if (gcell.type === 'formula') {
      const deps = extractDependencies(gcell.ast);
      const reason = checkSupported(gcell.ast, supportedFunctions);
      if (reason) {
        unsupported.set(addr, reason);
      } else {
        for (const dep of deps) {
          edges.push({ from: dep, to: addr });
        }
      }
    }
  }

  // Phase 3: Detect cycles
  const cycles = detectCycles(cells, edges);
  for (const addr of cycles) {
    unsupported.set(addr, { code: 'CIRCULAR_REFERENCE' });
  }

  // Phase 4: Propagate unsupported
  propagateUnsupported(cells, edges, unsupported);

  return { cells, edges, unsupported };
}

function extractDependencies(ast: ASTNode): string[] {
  // Walk AST, collect all cell/range refs
}

function checkSupported(ast: ASTNode, supportedFns: Set<string>): UnsupportedReason | null {
  // Walk AST, check for unsupported functions, external refs, array formulas
}
```

## Analyze (src/domain/graph/analyze.ts)

```typescript
export interface Analysis {
  inputs: Input[];
  outputs: Output[];
  supportedFormulas: FormulaCell[];
  unsupportedFormulas: Array<{ address: string; reason: UnsupportedReason }>;
  topoOrder: string[];
}

export function analyze(workbook: Workbook): Analysis {
  const graph = buildGraph(workbook);

  // Inputs: value cells referenced by supported formulas
  const referenced = new Set<string>();
  for (const edge of graph.edges) {
    referenced.add(edge.from);
  }
  const inputs = Array.from(graph.cells.values())
    .filter(c => c.type === 'value' && referenced.has(c.address))
    .map(c => inferInputDomain(c));

  // Outputs: formula cells not referenced
  const outputs = Array.from(graph.cells.values())
    .filter(c => c.type === 'formula' && !referenced.has(c.address) && !graph.unsupported.has(c.address));

  // Topo order
  const topoOrder = topologicalSort(graph);

  return { inputs, outputs, supportedFormulas: ..., unsupportedFormulas: ..., topoOrder };
}

function inferInputDomain(cell: GraphCell): Input {
  if (typeof cell.value === 'number') {
    return { address: cell.address, domain: 'number', observedValue: cell.value };
  }
  // ... text, boolean, date heuristics
}
```

## Supported Function Set (R3.7)

```typescript
const SUPPORTED_FUNCTIONS = new Set([
  'SUM',
  'IF',
  'ROUND',
  'AVERAGE',
  'SUMIF',
  'ABS',
  'MIN',
  'MAX',
  'AND',
  'PMT',
  'PV',
  'LEFT',
  'RIGHT',
  'LEN',
  'FIND',
  'VLOOKUP',
  'EDATE',
]);
```

## Unsupported Reason Codes

- `PARSE_ERROR`: formula did not parse
- `UNSUPPORTED_FUNCTION`: function not in supported set
- `EXTERNAL_REFERENCE`: `[Book.xlsx]Sheet!A1` or similar
- `ARRAY_FORMULA`: `{=...}` syntax
- `CIRCULAR_REFERENCE`: cell is part of a cycle
- `DEPENDS_ON_UNSUPPORTED`: references an unsupported cell

## Tests

**TC-PARSE-01..10**: parse numbers, strings, booleans, cell refs (A1, $A$1, Sheet!A1, 'Sheet Name'!A1), ranges, operators, function calls, nested expressions, errors.

**PROP-PARSE-01**: `∀ ast. parse(print(ast)) === ast` (round-trip).

**TC-GRAPH-01**: inputs identified (value cells referenced by formulas).
**TC-GRAPH-02**: outputs identified (formula cells not referenced).
**TC-GRAPH-03**: cycle detected → CIRCULAR_REFERENCE.
**TC-GRAPH-04**: unsupported propagates (XIRR → cells depending on it).
**TC-GRAPH-05**: topological order (each cell after its dependencies).

**GOLD analysis snapshots**: For each GOLD-01..05, snapshot the analysis JSON (inputs, outputs, supported/unsupported counts, topo order length).

## Implementation Order

1. AST types
2. Tokenizer
3. Parser + print
4. PROP-PARSE-01 (round-trip)
5. Graph builder (Phase 1-2)
6. Cycle detection
7. Analyze (inputs, outputs)
8. Topo sort
9. GOLD analysis
