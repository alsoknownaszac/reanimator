/**
 * POST /v1/analyses - Upload and analyze
 * GET /v1/analyses/:id - Get analysis
 */
import type { FastifyInstance } from 'fastify';
import { createHash } from 'crypto';
import type { Env } from '../../config/env.js';
import type { WorkerPoolService } from '../../services/worker-pool.js';
import type { AnalyzeWorkerOutput } from '../../workers/analyze-worker.js';
import { parseWorkbook } from '../../adapters/sheetjs/parser.js';
import { buildGraph } from '../../domain/graph/builder.js';
import { analyze } from '../../domain/graph/analyze.js';
import { compileWorkbook } from '../../domain/codegen/compiler.js';
import { buildAnalysis } from '../../domain/analysis/builder.js';
import { store } from '../../adapters/store/memory-store.js';
import { AppError } from '../schemas/errors.js';
import { workbookSummarySchema } from '../schemas/summary.js';
import { summarizeWorkbook } from '../../domain/explain/summary.js';

export async function analysesRoutes(
  app: FastifyInstance,
  opts: { env: Env; workerPool: WorkerPoolService },
) {
  // POST /analyses
  app.post(
    '/analyses',
    {
      config: {
        rateLimit: {
          max: opts.env.RATE_LIMIT_UPLOADS,
          timeWindow: '10 minutes',
        },
      },
      schema: {
        description: 'Upload and analyze a spreadsheet',
        tags: ['analyses'],
        response: {
          201: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              fileName: { type: 'string' },
              sheets: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    name: { type: 'string' },
                    cells: { type: 'number' },
                    formulaCells: { type: 'number' },
                  },
                },
              },
              formulaCells: { type: 'number' },
              functions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    name: { type: 'string' },
                    cells: { type: 'number' },
                    supported: { type: 'boolean' },
                  },
                },
              },
              inputs: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    cell: { type: 'string' },
                    label: { type: 'string' },
                    type: { type: 'string' },
                    value: {},
                  },
                },
              },
              outputs: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    cell: { type: 'string' },
                    label: { type: 'string' },
                  },
                },
              },
              unsupported: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    cell: { type: 'string' },
                    reason: { type: 'string' },
                  },
                },
              },
              expiresAt: { type: 'string' },
              summary: workbookSummarySchema,
            },
          },
        },
      },
    },
    async (request, reply) => {
      // Check content-type first
      const contentType = request.headers['content-type'];
      if (!contentType || !contentType.includes('multipart/form-data')) {
        throw new AppError('FILE_MISSING', 'No file provided', 400);
      }

      // Get file from multipart
      let data;
      try {
        data = await request.file();
      } catch (err) {
        // Map multipart errors
        if (err instanceof Error) {
          if (err.message.includes('FST_REQ_FILE_TOO_LARGE')) {
            throw new AppError('FILE_TOO_LARGE', 'File exceeds 10 MB limit', 413);
          }
        }
        // Other errors - probably invalid multipart
        throw new AppError('FILE_MISSING', 'No file provided', 400);
      }

      if (!data) {
        throw new AppError('FILE_MISSING', 'No file provided', 400);
      }

      // Check if file was truncated due to size limit
      if (data.file.truncated) {
        throw new AppError('FILE_TOO_LARGE', 'File exceeds 10 MB limit', 413);
      }

      // Check file size
      const buffer = await data.toBuffer();
      if (buffer.length > 10 * 1024 * 1024) {
        throw new AppError('FILE_TOO_LARGE', 'File exceeds 10 MB limit', 413);
      }

      // Calculate ID
      const id = createHash('sha256').update(buffer).digest('hex');

      // Check if already exists (idempotent)
      if (store.has(id)) {
        const existing = store.get(id);
        if (existing) {
          return reply.code(201).send(existing.analysis);
        }
      }

      // Parse workbook using worker pool
      let workbook: any;
      let analysisData: any;
      try {
        const workerResult = (await opts.workerPool.analyze({
          fileBytes: new Uint8Array(buffer),
          limits: {
            maxFormulaLength: 8192, // Excel's limit
            maxNestingDepth: 64, // Excel's limit
            maxFormulaCells: opts.env.MAX_FORMULA_CELLS,
            maxSheets: opts.env.MAX_SHEETS,
          },
        })) as { workbook: unknown; analysis: unknown };

        workbook = workerResult.workbook;
        analysisData = workerResult.analysis;
      } catch (err) {
        if (err instanceof Error) {
          // Check for worker pool errors first (BUSY, JOB_TIMEOUT)
          // These are thrown directly by the worker pool, not from within workers
          if ('code' in err && 'statusCode' in err) {
            const workerError = err as Error & {
              code: string;
              statusCode: number;
              retryAfter?: number;
              details?: unknown;
            };
            if (workerError.code === 'BUSY') {
              throw err; // Let the error handler deal with it
            }
            if (workerError.code === 'JOB_TIMEOUT') {
              throw err; // Let the error handler deal with it
            }
            if (workerError.code === 'WORKBOOK_TOO_COMPLEX') {
              throw err; // Let the error handler deal with it
            }
            if (workerError.code === 'NO_FORMULAS') {
              throw new AppError('NO_FORMULAS', 'This workbook has no formulas to convert.', 422);
            }
            if (workerError.code === 'UNSUPPORTED_FILE_TYPE') {
              throw new AppError('UNSUPPORTED_FILE_TYPE', 'File type not supported', 415);
            }
            if (workerError.code === 'WORKBOOK_UNREADABLE') {
              throw new AppError('WORKBOOK_UNREADABLE', 'Failed to parse workbook', 422);
            }
          }
        }
        throw new AppError('WORKBOOK_UNREADABLE', 'Failed to parse workbook', 422);
      }

      // Compile to get IR with input/output IDs (need to rebuild graph for now)
      const graph = buildGraph(workbook);
      const ir = compileWorkbook(workbook, graph, analysisData, data.filename, buffer);

      // Build Analysis response
      const analysis = buildAnalysis(id, data.filename, workbook, graph, analysisData, ir);
      analysis.summary = summarizeWorkbook(workbook, graph, analysisData, ir.inputs);

      // Store
      store.set(id, buffer, analysis);

      return reply.code(201).send(analysis);
    },
  );

  // GET /analyses/:id
  app.get(
    '/analyses/:id',
    {
      schema: {
        description: 'Get analysis by ID',
        tags: ['analyses'],
        params: {
          type: 'object',
          properties: {
            id: { type: 'string' },
          },
          required: ['id'],
        },
        response: {
          200: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              fileName: { type: 'string' },
              sheets: { type: 'array' },
              formulaCells: { type: 'number' },
              functions: { type: 'array' },
              inputs: { type: 'array' },
              outputs: { type: 'array' },
              unsupported: { type: 'array' },
              expiresAt: { type: 'string' },
              summary: workbookSummarySchema,
            },
          },
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };

      const entry = store.get(id);
      if (!entry) {
        throw new AppError('ANALYSIS_NOT_FOUND', 'Analysis not found', 404);
      }

      return reply.send(entry.analysis);
    },
  );
}
