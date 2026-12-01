/**
 * POST /v1/analyses - Upload and analyze
 * GET /v1/analyses/:id - Get analysis
 */
import type { FastifyInstance } from 'fastify';
import { createHash } from 'crypto';
import type { Env } from '../../config/env.js';
import { parseWorkbook } from '../../adapters/sheetjs/parser.js';
import { buildGraph } from '../../domain/graph/builder.js';
import { analyze } from '../../domain/graph/analyze.js';
import { compileWorkbook } from '../../domain/codegen/compiler.js';
import { buildAnalysis } from '../../domain/analysis/builder.js';
import { store } from '../../adapters/store/memory-store.js';
import { AppError } from '../schemas/errors.js';

export async function analysesRoutes(app: FastifyInstance, opts: { env: Env }) {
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
                    cell: { type: 'string' },
                    label: { type: 'string' },
                    type: { type: 'string' },
                  },
                },
              },
              outputs: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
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

      // Parse workbook
      let workbook;
      try {
        workbook = parseWorkbook(buffer);
      } catch (err) {
        if (err instanceof Error) {
          // Check for DomainError with specific codes
          if ('code' in err && (err as any).code === 'NO_FORMULAS') {
            throw new AppError('NO_FORMULAS', 'This workbook has no formulas to convert.', 422);
          }
          if (err.message.includes('UNSUPPORTED_FILE_TYPE')) {
            throw new AppError('UNSUPPORTED_FILE_TYPE', 'File type not supported', 415);
          }
          if (err.message.includes('NO_FORMULAS')) {
            throw new AppError('NO_FORMULAS', 'This workbook has no formulas to convert.', 422);
          }
        }
        throw new AppError('WORKBOOK_UNREADABLE', 'Failed to parse workbook', 422);
      }

      // Build graph and analyze
      const graph = buildGraph(workbook);
      const analysisData = analyze(workbook);

      // Compile to get IR with input/output IDs
      const ir = compileWorkbook(workbook, graph, analysisData, data.filename, buffer);

      // Build Analysis response
      const analysis = buildAnalysis(id, data.filename, workbook, graph, analysisData, ir);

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
