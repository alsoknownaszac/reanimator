/**
 * POST /v1/analyses/:id/reanimate - Generate code and proof
 */
import type { FastifyInstance } from 'fastify';
import type { WorkerPoolService } from '../../services/worker-pool.js';
import type { ReanimateWorkerOutput } from '../../workers/reanimate-worker.js';
import { parseWorkbook } from '../../adapters/sheetjs/parser.js';
import { buildGraph } from '../../domain/graph/builder.js';
import { analyze } from '../../domain/graph/analyze.js';
import { compileWorkbook } from '../../domain/codegen/compiler.js';
import { emit } from '../../domain/codegen/emitter.js';
import { prove } from '../../domain/prove/index.js';
import { detectHardcodedConstants } from '../../domain/detect/hardcoded-constant.js';
import { buildPackage } from '../../domain/report/package.js';
import { store } from '../../adapters/store/memory-store.js';
import { AppError } from '../schemas/errors.js';
import type { ReanimationResult, ProofSummary } from '../../adapters/store/types.js';

interface ReanimateBody {
  outputs?: string[];
  scenarios?: number;
  seed?: number;
}

export async function reanimateRoutes(
  app: FastifyInstance,
  opts: { workerPool: WorkerPoolService; env: any },
) {
  app.post(
    '/analyses/:id/reanimate',
    {
      schema: {
        description: 'Generate code and run proof',
        tags: ['analyses'],
        params: {
          type: 'object',
          properties: {
            id: { type: 'string' },
          },
          required: ['id'],
        },
        body: {
          type: 'object',
          properties: {
            outputs: {
              type: 'array',
              items: { type: 'string' },
            },
            scenarios: { type: 'number', minimum: 0, maximum: 500 },
            seed: { type: 'number' },
          },
        },
        response: {
          200: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              generated: {
                type: 'object',
                properties: {
                  files: { type: 'array', items: { type: 'string' } },
                  linesOfCode: { type: 'number' },
                },
              },
              proof: {
                type: 'object',
                properties: {
                  reproduced: {
                    type: 'object',
                    properties: {
                      cells: { type: 'number' },
                      of: { type: 'number' },
                    },
                  },
                  breakdown: {
                    type: 'object',
                    properties: {
                      formulaCells: { type: 'number' },
                      supported: { type: 'number' },
                      unsupported: { type: 'number' },
                      dependentOnUnsupported: { type: 'number' },
                      matched: { type: 'number' },
                      mismatched: { type: 'number' },
                    },
                  },
                  scenario: {
                    type: 'object',
                    properties: {
                      scenarios: { type: 'number' },
                      seed: { type: 'number' },
                      cellsChecked: { type: 'number' },
                      cellsAgreed: { type: 'number' },
                      oracleUnavailable: { type: 'number' },
                      counterexamplesCount: { type: 'number' },
                    },
                  },
                },
              },
              health: {
                type: 'object',
                properties: {
                  findings: { type: 'array' },
                },
              },
              notReproduced: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    cell: { type: 'string' },
                    reason: { type: 'string' },
                  },
                },
              },
            },
          },
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = (request.body || {}) as ReanimateBody;

      const entry = store.get(id);
      if (!entry) {
        throw new AppError('ANALYSIS_NOT_FOUND', 'Analysis not found', 404);
      }

      // Validate outputs if provided
      if (body.outputs && body.outputs.length > 0) {
        // Check that all specified outputs are valid formula cells
        const workbook = parseWorkbook(entry.fileBytes);
        for (const cellRef of body.outputs) {
          const parts = cellRef.split('!');
          if (parts.length !== 2) {
            throw new AppError('INVALID_CELL_REF', `Invalid cell reference: ${cellRef}`, 400);
          }
          const [sheetName, cellAddr] = parts;
          const sheet = workbook.sheets.get(sheetName!);
          if (!sheet) {
            throw new AppError('INVALID_CELL_REF', `Sheet not found: ${sheetName}`, 400);
          }
          const cell = sheet.cells.get(cellAddr!);
          if (!cell || !cell.formula) {
            throw new AppError('INVALID_CELL_REF', `Not a formula cell: ${cellRef}`, 400);
          }
        }
      }

      const scenarios = Math.min(body.scenarios ?? 100, 500);
      const seed = body.seed;

      const workbook = parseWorkbook(entry.fileBytes);
      const graph = buildGraph(workbook);
      const analysisData = analyze(workbook);
      const supportedCount = analysisData.supportedFormulas.length;

      let actualScenarios = scenarios;
      if (supportedCount > 2000) {
        // Scale down: 2000 cells → 500 scenarios, 10000 cells → 100 scenarios
        actualScenarios = Math.max(100, Math.floor((2000 / supportedCount) * scenarios));
      }

      // Generate package using worker pool
      const fileName = entry.analysis.fileName;
      const formulaCellCount = workbook.formulaCellCount;

      const workerResult = (await opts.workerPool.reanimate({
        fileBytes: new Uint8Array(entry.fileBytes),
        fileName,
        scenarios: actualScenarios,
        seed,
        scenarioBudgetMs: opts.env.SCENARIO_BUDGET_MS,
        formulaCellCount,
        timeoutMs: opts.env.REANIMATE_TIMEOUT_MS,
      })) as ReanimateWorkerOutput;

      const packageResult = workerResult.result;

      // Extract generated source, inputs with values, and output IDs from IR
      const ir = compileWorkbook(workbook, graph, analysisData, fileName, entry.fileBytes);
      const generatedSource = emit(ir);

      // Build inputs with their workbook values
      const inputsWithValues = ir.inputs.map((input) => {
        const parts = input.ref.split('!');
        const sheetName = parts[0] ?? '';
        const cellRef = parts[1] ?? '';
        const sheet = workbook.sheets.get(sheetName);
        const cell = sheet?.cells.get(cellRef);
        return {
          id: input.id,
          value: cell?.value ?? null,
        };
      });

      // Extract output IDs
      const outputIds = ir.outputs.map((output) => output.id);

      // Count lines of code in model.ts
      const modelTs = packageResult.zip;
      // We need to unzip to count lines - for now, estimate
      const linesOfCode = 100; // Placeholder - actual impl would unzip and count

      // Build proof summary (without agreeing scenarios list)
      const proof: ProofSummary = {
        reproduced: packageResult.proof.reproduced,
        breakdown: packageResult.proof.breakdown,
      };

      if (packageResult.proof.scenario) {
        proof.scenario = {
          scenarios: packageResult.proof.scenario.scenarios,
          seed: packageResult.proof.scenario.seed,
          cellsChecked: packageResult.proof.scenario.cellsChecked,
          cellsAgreed: packageResult.proof.scenario.cellsAgreed,
          oracleUnavailable: packageResult.proof.scenario.oracleUnavailable,
          counterexamplesCount: packageResult.proof.scenario.counterexamples.length,
        };
      }

      const result: ReanimationResult = {
        id,
        generated: {
          files: [
            'model.ts',
            'model.test.ts',
            'server.ts',
            'package.json',
            'README.md',
            'proof.json',
            'health.json',
          ],
          linesOfCode,
        },
        proof,
        health: packageResult.health,
        notReproduced: entry.analysis.unsupported,
        zipBytes: packageResult.zip,
        generatedSource,
        inputsWithValues,
        outputIds,
      };

      // Store result
      store.setResult(id, result);

      // Return without zipBytes, generatedSource, inputsWithValues, outputIds
      const {
        zipBytes,
        generatedSource: _source,
        inputsWithValues: _inputs,
        outputIds: _outputs,
        ...response
      } = result;
      return reply.send(response);
    },
  );
}
