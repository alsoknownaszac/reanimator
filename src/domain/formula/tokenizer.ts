/**
 * Excel formula tokenizer
 */

export type TokenType =
  | 'NUMBER'
  | 'STRING'
  | 'BOOLEAN'
  | 'ERROR'
  | 'IDENT'
  | 'CELL_REF'
  | 'COLON'
  | 'COMMA'
  | 'LPAREN'
  | 'RPAREN'
  | 'OP'
  | 'PERCENT'
  | 'EOF';

export interface Token {
  type: TokenType;
  value: string;
  pos: number;
}

const OPERATORS = ['<=', '>=', '<>', '+', '-', '*', '/', '^', '&', '=', '<', '>'];

export function tokenize(formula: string): Token[] {
  const tokens: Token[] = [];
  let pos = 0;

  function peek(offset = 0): string {
    return formula[pos + offset] || '';
  }

  function advance(n = 1): void {
    pos += n;
  }

  function skipWhitespace(): void {
    while (pos < formula.length && /\s/.test(formula[pos]!)) {
      pos++;
    }
  }

  while (pos < formula.length) {
    skipWhitespace();
    if (pos >= formula.length) break;

    const ch = peek();
    const start = pos;

    // String literal
    if (ch === '"') {
      advance();
      let str = '';
      while (pos < formula.length) {
        if (peek() === '"') {
          if (peek(1) === '"') {
            str += '"';
            advance(2);
          } else {
            advance();
            break;
          }
        } else {
          str += peek();
          advance();
        }
      }
      tokens.push({ type: 'STRING', value: str, pos: start });
      continue;
    }

    // Number
    if (/\d/.test(ch) || (ch === '.' && /\d/.test(peek(1)))) {
      let num = '';
      while (pos < formula.length && /[\d.]/.test(peek())) {
        num += peek();
        advance();
      }
      // Handle scientific notation: e or E followed by optional +/- and digits
      if (pos < formula.length && /[eE]/.test(peek())) {
        num += peek();
        advance();
        if (pos < formula.length && /[+-]/.test(peek())) {
          num += peek();
          advance();
        }
        while (pos < formula.length && /\d/.test(peek())) {
          num += peek();
          advance();
        }
      }
      tokens.push({ type: 'NUMBER', value: num, pos: start });
      continue;
    }

    // Error literals (fixed set)
    if (ch === '#') {
      const errorLiterals = ['#DIV/0!', '#REF!', '#NAME?', '#VALUE!', '#N/A', '#NUM!', '#NULL!'];
      let matched = false;
      for (const errLiteral of errorLiterals) {
        if (formula.substring(pos, pos + errLiteral.length) === errLiteral) {
          tokens.push({ type: 'ERROR', value: errLiteral, pos: start });
          advance(errLiteral.length);
          matched = true;
          break;
        }
      }
      if (matched) {
        continue;
      }
      // Fall through if not a recognized error literal
    }

    // Sheet reference with quotes 'Sheet Name'!
    if (ch === "'") {
      let sheet = '';
      advance();
      while (pos < formula.length && peek() !== "'") {
        sheet += peek();
        advance();
      }
      if (peek() === "'") advance();
      if (peek() === '!') {
        advance();
        // Now read cell ref
        const cellStart = pos;
        let cellRef = '';
        while (pos < formula.length && /[$A-Za-z0-9]/.test(peek())) {
          cellRef += peek();
          advance();
        }
        tokens.push({ type: 'CELL_REF', value: `'${sheet}'!${cellRef}`, pos: start });
      }
      continue;
    }

    // Cell reference or identifier
    if (/[A-Za-z$_]/.test(ch)) {
      let ident = '';
      // Read identifier or sheet name
      while (pos < formula.length && /[A-Za-z0-9$_.]/.test(peek())) {
        ident += peek();
        advance();
      }

      // Check for ! (sheet reference)
      if (peek() === '!') {
        const sheet = ident;
        advance(); // skip !
        // Now read cell ref
        let cellRef = '';
        while (pos < formula.length && /[$A-Za-z0-9]/.test(peek())) {
          cellRef += peek();
          advance();
        }
        tokens.push({ type: 'CELL_REF', value: `${sheet}!${cellRef}`, pos: start });
        continue;
      }

      // Not a sheet reference, check what we have
      if (/^(\$?[A-Z]+\$?\d+)$/i.test(ident)) {
        tokens.push({ type: 'CELL_REF', value: ident.toUpperCase(), pos: start });
      } else if (ident.toUpperCase() === 'TRUE' || ident.toUpperCase() === 'FALSE') {
        tokens.push({ type: 'BOOLEAN', value: ident.toUpperCase(), pos: start });
      } else {
        // Strip _xlfn. and _xlws. prefixes (Excel's newer function markers)
        let funcName = ident.toUpperCase();
        funcName = funcName.replace(/^_XLFN\._XLWS\./, ''); // Strip _xlfn._xlws.
        funcName = funcName.replace(/^_XLFN\./, ''); // Strip _xlfn.
        funcName = funcName.replace(/^_XLWS\./, ''); // Strip _xlws.

        tokens.push({ type: 'IDENT', value: funcName, pos: start });
      }
      continue;
    }

    // Operators
    let found = false;
    for (const op of OPERATORS) {
      if (formula.substring(pos, pos + op.length) === op) {
        tokens.push({ type: 'OP', value: op, pos: start });
        advance(op.length);
        found = true;
        break;
      }
    }
    if (found) continue;

    // Single-char tokens
    if (ch === '%') {
      tokens.push({ type: 'PERCENT', value: '%', pos: start });
      advance();
      continue;
    }
    if (ch === ':') {
      tokens.push({ type: 'COLON', value: ':', pos: start });
      advance();
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'COMMA', value: ',', pos: start });
      advance();
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'LPAREN', value: '(', pos: start });
      advance();
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'RPAREN', value: ')', pos: start });
      advance();
      continue;
    }

    throw new Error(`Unexpected character '${ch}' at position ${pos}`);
  }

  tokens.push({ type: 'EOF', value: '', pos });
  return tokens;
}
