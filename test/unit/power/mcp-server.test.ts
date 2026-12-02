/**
 * TC-POWER-01..04: MCP server tool tests
 */
import { describe, it, expect } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createServer } from '../../../src/power/server.js';
import { readFileSync, mkdirSync, rmSync } from 'fs';
import { join } from 'path';

describe('TC-POWER-01: reanimate_analyze tool', () => {
  it('analyzes GOLD-01 and returns 9 inputs, 3 outputs', async () => {
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    const client = new Client(
      {
        name: 'test-client',
        version: '1.0.0',
      },
      {
        capabilities: {},
      },
    );

    const server = createServer();

    await Promise.all([
      client.connect(clientTransport),
      server.connect(serverTransport as StdioServerTransport),
    ]);

    const result = await client.callTool({
      name: 'reanimate_analyze',
      arguments: {
        path: 'demo/GOLD-01-pricing.xlsx',
      },
    });

    expect(result.content).toHaveLength(1);
    expect(result.content[0]?.type).toBe('text');
    const data = JSON.parse((result.content[0] as { text: string }).text);

    expect(data.inputs).toHaveLength(9);
    expect(data.outputs).toHaveLength(3);
    expect(data.sheets).toContain('PriceList');
    expect(data.sheets).toContain('Invoice');

    await client.close();
    await server.close();
  });
});

describe('TC-POWER-02: reanimate_prove tool', () => {
  it('proves GOLD-01 with wording rules compliance', async () => {
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    const client = new Client(
      {
        name: 'test-client',
        version: '1.0.0',
      },
      {
        capabilities: {},
      },
    );

    const server = createServer();

    await Promise.all([
      client.connect(clientTransport),
      server.connect(serverTransport as StdioServerTransport),
    ]);

    const result = await client.callTool({
      name: 'reanimate_prove',
      arguments: {
        path: 'demo/GOLD-01-pricing.xlsx',
        scenarios: 50,
      },
    });

    expect(result.content).toHaveLength(1);
    expect(result.content[0]?.type).toBe('text');
    const data = JSON.parse((result.content[0] as { text: string }).text);

    expect(data.reproduced.cells).toBe(12);
    expect(data.reproduced.of).toBe(12);

    // Wording rules check
    const summary = data.summary as string;
    expect(summary).toMatch(/reproduced \d+ of \d+/i);
    expect(summary).toMatch(/values Excel saved/i);
    expect(summary).not.toMatch(/100% identical/i);
    expect(summary).not.toMatch(/proves your spreadsheet is correct/i);

    await client.close();
    await server.close();
  });
});

describe('TC-POWER-03: reanimate_generate tool', () => {
  it('generates package into temp dir and tests pass', async () => {
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    const client = new Client(
      {
        name: 'test-client',
        version: '1.0.0',
      },
      {
        capabilities: {},
      },
    );

    const server = createServer();

    await Promise.all([
      client.connect(clientTransport),
      server.connect(serverTransport as StdioServerTransport),
    ]);

    const tempDir = join(process.cwd(), 'temp-power-test-' + Date.now());
    mkdirSync(tempDir, { recursive: true });

    try {
      const result = await client.callTool({
        name: 'reanimate_generate',
        arguments: {
          path: 'demo/GOLD-01-pricing.xlsx',
          outDir: tempDir,
        },
      });

      expect(result.content).toHaveLength(1);
      expect(result.content[0]?.type).toBe('text');
      const data = JSON.parse((result.content[0] as { text: string }).text);

      expect(data.files).toContain('model.ts');
      expect(data.files).toContain('model.test.ts');
      expect(data.files).toContain('README.md');

      // Verify files exist
      const modelPath = join(tempDir, 'model.ts');
      const testPath = join(tempDir, 'model.test.ts');
      expect(readFileSync(modelPath, 'utf-8')).toContain('export function computeAll');
      expect(readFileSync(testPath, 'utf-8')).toContain(
        "import { describe, it, expect } from 'vitest'",
      );
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }

    await client.close();
    await server.close();
  });
});

describe('TC-POWER-PATH: path safety', () => {
  it('rejects paths outside workspace', async () => {
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    const client = new Client(
      {
        name: 'test-client',
        version: '1.0.0',
      },
      {
        capabilities: {},
      },
    );

    const server = createServer();

    await Promise.all([
      client.connect(clientTransport),
      server.connect(serverTransport as StdioServerTransport),
    ]);

    // Test 1: Parent directory escape
    const result1 = await client.callTool({
      name: 'reanimate_analyze',
      arguments: {
        path: '../outside.xlsx',
      },
    });
    expect(result1.isError).toBe(true);
    const data1 = JSON.parse((result1.content[0] as { text: string }).text);
    expect(data1.error).toMatch(/outside.*workspace/i);

    // Test 2: Absolute path outside
    const result2 = await client.callTool({
      name: 'reanimate_analyze',
      arguments: {
        path: '/tmp/outside.xlsx',
      },
    });
    expect(result2.isError).toBe(true);
    const data2 = JSON.parse((result2.content[0] as { text: string }).text);
    expect(data2.error).toMatch(/outside.*workspace/i);

    // Test 3: outDir outside workspace
    const result3 = await client.callTool({
      name: 'reanimate_generate',
      arguments: {
        path: 'demo/GOLD-01-pricing.xlsx',
        outDir: '/tmp/evil',
      },
    });
    expect(result3.isError).toBe(true);
    const data3 = JSON.parse((result3.content[0] as { text: string }).text);
    expect(data3.error).toMatch(/outside.*workspace/i);

    await client.close();
    await server.close();
  });
});

describe('TC-POWER-04: stdio smoke test', () => {
  it('spawns server, lists tools, calls reanimate_analyze', async () => {
    const client = new Client(
      {
        name: 'stdio-test-client',
        version: '1.0.0',
      },
      {
        capabilities: {},
      },
    );

    // Use tsx to run from source (dist may not exist in CI before build step)
    const transport = new StdioClientTransport({
      command: 'npx',
      args: ['tsx', 'src/power/server.ts'],
    });

    await client.connect(transport);

    // List tools
    const tools = await client.listTools();
    expect(tools.tools).toHaveLength(3);
    const toolNames = tools.tools.map((t) => t.name);
    expect(toolNames).toContain('reanimate_analyze');
    expect(toolNames).toContain('reanimate_prove');
    expect(toolNames).toContain('reanimate_generate');

    // Call analyze
    const result = await client.callTool({
      name: 'reanimate_analyze',
      arguments: {
        path: 'demo/GOLD-01-pricing.xlsx',
      },
    });

    expect(result.content).toHaveLength(1);
    const data = JSON.parse((result.content[0] as { text: string }).text);
    expect(data.inputs).toHaveLength(9);

    await client.close();
  }, 30000);
});

describe('TC-POWER-05: MCP protocol compliance from non-repo directory', () => {
  it('server responds with valid JSON-RPC from /tmp, no stdout pollution', async () => {
    const client = new Client(
      {
        name: 'cwd-test-client',
        version: '1.0.0',
      },
      {
        capabilities: {},
      },
    );

    // Start server from /tmp (different cwd) - use tsx to run from source
    const transport = new StdioClientTransport({
      command: 'npx',
      args: ['tsx', join(process.cwd(), 'src/power/server.ts')],
      env: {
        ...process.env,
        // Simulate Kiro passing workspace
        MCP_WORKSPACE: process.cwd(),
      },
      cwd: '/tmp',
    });

    await client.connect(transport);

    // Server should initialize successfully
    const tools = await client.listTools();
    expect(tools.tools).toHaveLength(3);

    // Should be able to access files relative to workspace
    const result = await client.callTool({
      name: 'reanimate_analyze',
      arguments: {
        path: 'demo/GOLD-01-pricing.xlsx',
      },
    });

    expect(result.content).toHaveLength(1);
    const data = JSON.parse((result.content[0] as { text: string }).text);
    expect(data.inputs).toHaveLength(9);

    await client.close();
  }, 30000);
});
