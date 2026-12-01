/**
 * server.ts emitter
 * Generates a zero-dependency HTTP server
 */
import type { CodegenIR } from '../codegen/types.js';

export function buildServerTs(ir: CodegenIR): string {
  const lines: string[] = [];

  // Header
  lines.push("import { createServer } from 'node:http';");
  lines.push("import { compute } from './model.ts';");
  lines.push('');

  // OpenAPI spec builder
  lines.push('function buildOpenApiSpec() {');
  lines.push('  const inputProps: Record<string, any> = {};');
  lines.push('  const outputProps: Record<string, any> = {};');
  lines.push('');

  // Input properties
  for (const input of ir.inputs) {
    const type =
      input.type === 'string' ? 'string' : input.type === 'boolean' ? 'boolean' : 'number';
    const description = input.label || input.id;
    lines.push(`  inputProps['${input.id}'] = {`);
    lines.push(`    type: '${type}',`);
    lines.push(`    description: '${description.replace(/'/g, "\\'")}',`);
    lines.push('  };');
  }

  lines.push('');

  // Output properties
  for (const output of ir.outputs) {
    const description = output.label || output.id;
    lines.push(`  outputProps['${output.id}'] = {`);
    lines.push('    oneOf: [');
    lines.push("      { type: 'number' },");
    lines.push("      { type: 'string' },");
    lines.push("      { type: 'boolean' },");
    lines.push("      { type: 'null' },");
    lines.push("      { type: 'object', properties: { error: { type: 'string' } } }");
    lines.push('    ],');
    lines.push(`    description: '${description.replace(/'/g, "\\'")}',`);
    lines.push('  };');
  }

  lines.push('');
  lines.push('  return {');
  lines.push("    openapi: '3.1.0',");
  lines.push('    info: {');
  lines.push("      title: 'Generated Model API',");
  lines.push("      version: '1.0.0',");
  lines.push('    },');
  lines.push('    paths: {');
  lines.push("      '/compute': {");
  lines.push('        post: {');
  lines.push("          summary: 'Compute outputs from inputs',");
  lines.push('          requestBody: {');
  lines.push('            content: {');
  lines.push("              'application/json': {");
  lines.push('                schema: {');
  lines.push("                  type: 'object',");
  lines.push('                  properties: inputProps,');
  lines.push('                  required: Object.keys(inputProps),');
  lines.push('                },');
  lines.push('              },');
  lines.push('            },');
  lines.push('          },');
  lines.push('          responses: {');
  lines.push("            '200': {");
  lines.push("              description: 'Computed outputs',");
  lines.push('              content: {');
  lines.push("                'application/json': {");
  lines.push('                  schema: {');
  lines.push("                    type: 'object',");
  lines.push('                    properties: outputProps,');
  lines.push('                  },');
  lines.push('                },');
  lines.push('              },');
  lines.push('            },');
  lines.push('          },');
  lines.push('        },');
  lines.push('      },');
  lines.push('    },');
  lines.push('  };');
  lines.push('}');
  lines.push('');

  // Server
  lines.push('const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;');
  lines.push('');
  lines.push('const server = createServer((req, res) => {');
  lines.push("  if (req.method === 'POST' && req.url === '/compute') {");
  lines.push("    let body = '';");
  lines.push("    req.on('data', (chunk) => { body += chunk; });");
  lines.push("    req.on('end', () => {");
  lines.push('      try {');
  lines.push('        const inputs = JSON.parse(body);');
  lines.push('        const outputs = compute(inputs);');
  lines.push("        res.writeHead(200, { 'Content-Type': 'application/json' });");
  lines.push('        res.end(JSON.stringify(outputs));');
  lines.push('      } catch (err) {');
  lines.push("        res.writeHead(400, { 'Content-Type': 'application/json' });");
  lines.push(
    '        res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));',
  );
  lines.push('      }');
  lines.push('    });');
  lines.push("  } else if (req.method === 'GET' && req.url === '/openapi.json') {");
  lines.push('    const spec = buildOpenApiSpec();');
  lines.push("    res.writeHead(200, { 'Content-Type': 'application/json' });");
  lines.push('    res.end(JSON.stringify(spec, null, 2));');
  lines.push('  } else {');
  lines.push('    res.writeHead(404);');
  lines.push("    res.end('Not Found');");
  lines.push('  }');
  lines.push('});');
  lines.push('');
  lines.push('server.listen(PORT, () => {');
  lines.push('  console.log(`Server listening on port ${PORT}`);');
  lines.push('});');

  return lines.join('\n');
}
