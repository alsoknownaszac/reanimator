/**
 * Dependency graph types
 */
import type { ASTNode } from '../formula/ast.js';

export interface GraphCell {
  address: string;
  type: 'formula' | 'value';
  ast?: ASTNode;
  value: any;
}

export interface Edge {
  from: string; // dependency (address)
  to: string; // dependent (address)
}

export interface UnsupportedReason {
  code:
    | 'PARSE_ERROR'
    | 'UNSUPPORTED_FUNCTION'
    | 'EXTERNAL_REFERENCE'
    | 'ARRAY_FORMULA'
    | 'CIRCULAR_REFERENCE'
    | 'DEPENDS_ON_UNSUPPORTED'
    | 'UNSUPPORTED_XLOOKUP_SPILL'
    | 'UNSUPPORTED_XLOOKUP_BINARY_SEARCH'
    | 'UNSUPPORTED_XLOOKUP_NON_LITERAL_SEARCH_MODE';
  message?: string;
  function?: string; // The unsupported function name, if applicable
}

export interface Graph {
  cells: Map<string, GraphCell>;
  edges: Edge[];
  unsupported: Map<string, UnsupportedReason>;
}

export interface Input {
  address: string;
  domain: 'number' | 'text' | 'boolean' | 'date';
  observedValue: any;
}

export interface Output {
  address: string;
  formula: string;
}

export interface Analysis {
  inputs: Input[];
  outputs: Output[];
  supportedFormulas: Array<{ address: string; formula: string }>;
  unsupportedFormulas: Array<{ address: string; reason: UnsupportedReason }>;
  topoOrder: string[];
}
