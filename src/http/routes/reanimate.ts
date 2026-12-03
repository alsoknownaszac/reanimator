/**
 * POST /v1/analyses/:id/reanimate - Generate code and proof
 */
import type { FastifyInstance } from 'fastify';
import type { WorkerPoolService } from '../../services/worker-pool.js';
import type { ReanimateWorkerOutput } from '../../workers/reanimate-worker.js';
import { store } from '../../adapters/store/memory-store.js';
import { AppError } from '../schemas/errors.js';
import type { ReanimationResult, ProofSummary } from '../../adapters/store/types.js';
import { buildSummary } from '../../domain/report/health-json.js';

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
              summary: { type: 'string' },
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
              explanation: {
                type: 'object',
                properties: {
                  overview: { type: 'string' },
                  inputs: {
                    type: 'object',
                    properties: {
                      settings: {
                        type: 'array',
                        items: {
                          type: 'object',
                          properties: {
                            id: { type: 'string' },
                            cell: { type: 'string' },
                            label: { type: 'string' },
                            value: {},
                            isSettings: { type: 'boolean' },
                          },
                        },
                      },
                      tableInputs: {
                        type: 'array',
                        items: {
                          type: 'object',
                          properties: {
                            tableName: { type: 'string' },
                            count: { type: 'number' },
                            rows: { type: 'number' },
                            columns: { type: 'number' },
                          },
                        },
                      },
                    },
                  },
                  results: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        cell: { type: 'string' },
                        label: { type: 'string' },
                        formula: { type: 'string' },
                        explanation: { type: 'string' },
                        value: { type: 'string' },
                        isOutput: { type: 'boolean' },
                      },
                    },
                  },
                  steps: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        cell: { type: 'string' },
                        label: { type: 'string' },
                        formula: { type: 'string' },
                        explanation: { type: 'string' },
                        value: { type: 'string' },
                        isOutput: { type: 'boolean' },
                        perRow: {
                          type: 'object',
                          properties: {
                            entity: { type: 'string' },
                            count: { type: 'number' },
                          },
                        },
                      },
                    },
                  },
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

      // Note: output validation removed - it required parsing workbook on main thread
      // The worker will handle the full workbook processing

      // Capped by the server's capacity; the summary reports what actually ran
      const scenarios = Math.min(body.scenarios ?? 100, opts.env.SCENARIOS_CAP);
      const seed = body.seed;

      // Estimate supported formula count from functions list
      const supportedFunctionCells = entry.analysis.functions
        .filter((f) => f.supported)
        .reduce((sum, f) => sum + f.cells, 0);

      // Scale scenarios based on formula cell count
      let actualScenarios = scenarios;
      if (supportedFunctionCells > 2000) {
        // Scale down: 2000 cells → 500 scenarios, 10000 cells → 100 scenarios
        actualScenarios = Math.max(100, Math.floor((2000 / supportedFunctionCells) * scenarios));
      }

      // Generate package using worker pool - ALL heavy work happens in worker
      const fileName = entry.analysis.fileName;
      const formulaCellCount = entry.analysis.formulaCells;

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

      // Count lines of code in generated source
      const linesOfCode = packageResult.generatedSource.split('\n').length;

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

      // Build plain-English summary
      const summary = buildSummary({
        findings: packageResult.health.findings,
        proof: packageResult.proof,
        unsupportedCount: entry.analysis.unsupported.length,
      });

      const result: ReanimationResult = {
        id,
        summary,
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
        generatedSource: packageResult.generatedSource,
        inputsWithValues: packageResult.inputsWithValues,
        outputIds: packageResult.outputIds,
        explanation: packageResult.explanation,
      };

      // Store result
      // The store is small (20 files); if this file was dropped while converting, put it back
      if (!store.has(id)) store.set(id, entry.fileBytes, entry.analysis);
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
