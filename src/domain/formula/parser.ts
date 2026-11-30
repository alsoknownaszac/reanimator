/**
 * Excel formula parser (recursive descent with precedence climbing)
 */
import type { ASTNode, CellRef, BinaryOp } from './ast.js';
import { tokenize, type Token } from './tokenizer.js';

class Parser {
  private tokens: Token[];
  private pos = 0;

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  private current(): Token {
    return this.tokens[this.pos] ?? this.tokens[this.tokens.length - 1]!;
  }

  private peek(): Token {
    return this.tokens[this.pos + 1] ?? this.tokens[this.tokens.length - 1]!;
  }

  private advance(): Token {
    return this.tokens[this.pos++]!;
  }

  private match(...types: string[]): boolean {
    return types.includes(this.current().type);
  }

  private expect(type: string): Token {
    const tok = this.current();
    if (tok.type !== type) {
      throw new Error(`Expected ${type}, got ${tok.type} at position ${tok.pos}`);
    }
    return this.advance();
  }

  private parseCellRef(value: string): CellRef {
    // Parse: [Sheet!]$?Col$?Row
    let sheet: string | undefined;
    let rest = value;

    if (value.includes('!')) {
      const parts = value.split('!');
      sheet = parts[0]!.replace(/'/g, '');
      rest = parts[1]!;
    }

    // Parse $?Col$?Row
    const match = rest.match(/^(\$?)([A-Z]+)(\$?)(\d+)$/);
    if (!match) {
      throw new Error(`Invalid cell reference: ${value}`);
    }

    const ref: CellRef = {
      col: match[2]!,
      row: parseInt(match[4]!, 10),
      absolute: { col: match[1] === '$', row: match[3] === '$' },
    };

    if (sheet) {
      ref.sheet = sheet;
    }

    return ref;
  }

  parse(): ASTNode {
    return this.parseExpression(0);
  }

  private getPrecedence(op: string): number {
    switch (op) {
      case '=':
      case '<>':
      case '<':
      case '>':
      case '<=':
      case '>=':
        return 5;
      case '&':
        return 6;
      case '+':
      case '-':
        return 7;
      case '*':
      case '/':
        return 8;
      case '^':
        return 9;
      default:
        return 0;
    }
  }

  private parseExpression(minPrec: number): ASTNode {
    let left = this.parsePrimary();

    while (true) {
      const tok = this.current();

      // Postfix percent
      if (tok.type === 'PERCENT') {
        this.advance();
        left = { kind: 'unary', op: '%', operand: left };
        continue;
      }

      // Ranges
      if (tok.type === 'COLON') {
        this.advance();
        const right = this.parsePrimary();
        if (left.kind !== 'cell' || right.kind !== 'cell') {
          throw new Error('Range requires cell references');
        }
        left = { kind: 'range', start: left.ref, end: right.ref };
        continue;
      }

      // Binary operators
      if (tok.type === 'OP') {
        const prec = this.getPrecedence(tok.value);
        if (prec < minPrec) break;

        this.advance();
        const right = this.parseExpression(prec + 1);
        left = { kind: 'binary', op: tok.value as BinaryOp, left, right };
        continue;
      }

      break;
    }

    return left;
  }

  private parsePrimary(): ASTNode {
    const tok = this.current();

    // Unary + or -
    if (tok.type === 'OP' && (tok.value === '+' || tok.value === '-')) {
      this.advance();
      const operand = this.parsePrimary();
      return { kind: 'unary', op: tok.value, operand };
    }

    // Number
    if (tok.type === 'NUMBER') {
      this.advance();
      return { kind: 'number', value: parseFloat(tok.value) };
    }

    // String
    if (tok.type === 'STRING') {
      this.advance();
      return { kind: 'string', value: tok.value };
    }

    // Boolean
    if (tok.type === 'BOOLEAN') {
      this.advance();
      return { kind: 'boolean', value: tok.value === 'TRUE' };
    }

    // Error
    if (tok.type === 'ERROR') {
      this.advance();
      return { kind: 'error', value: tok.value };
    }

    // Cell reference
    if (tok.type === 'CELL_REF') {
      this.advance();
      return { kind: 'cell', ref: this.parseCellRef(tok.value) };
    }

    // Function or defined name
    if (tok.type === 'IDENT') {
      const name = tok.value;
      this.advance();

      if (this.current().type === 'LPAREN') {
        // Function call
        this.advance();
        const args: ASTNode[] = [];

        if (this.current().type !== 'RPAREN') {
          args.push(this.parseExpression(0));
          while (this.current().type === 'COMMA') {
            this.advance();
            args.push(this.parseExpression(0));
          }
        }

        this.expect('RPAREN');
        return { kind: 'function', name, args };
      } else {
        // Defined name
        return { kind: 'name', name };
      }
    }

    // Parenthesized expression
    if (tok.type === 'LPAREN') {
      this.advance();
      const expr = this.parseExpression(0);
      this.expect('RPAREN');
      return expr;
    }

    throw new Error(`Unexpected token ${tok.type} at position ${tok.pos}`);
  }
}

export function parse(formula: string): ASTNode {
  const tokens = tokenize(formula);
  const parser = new Parser(tokens);
  return parser.parse();
}
