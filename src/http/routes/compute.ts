/**
 * POST /v1/analyses/:id/compute - Try it live
 */
import type { FastifyInstance } from 'fastify';
import type { Env } from '../../config/env.js';
import { parseWorkbook } from '../../adapters/sheetjs/parser.js';
import { buildGraph } from '../../domain/graph/builder.js';
import { analyze } from '../../domain/graph/analyze.js';
import { compileWorkbook } from '../../domain/codegen/compiler.js';
import { emit } from '../../domain/codegen/emitter.js';
import { loadGenerated } from '../../domain/prove/load.js';
import { store } from '../../adapters/store/memory-store.js';
import { AppError } from '../schemas/errors.js';

interface ComputeBody {
  inputs: Record<string, number | string | boolean | null>;
}

export async function computeRoutes(app: FastifyInstance, opts: { env: Env }) {
  app.post(
    '/analyses/:id/compute',
    {
      config: {
        rateLimit: {
          max: opts.env.RATE_LIMIT_COMPUTE,
          timeWindow: '1 minute',
        },
      },
      schema: {
        description: 'Try it live - compute outputs from inputs',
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
            inputs: { type: 'object' },
          },
          required: ['inputs'],
        },
        response: {
          200: {
            type: 'object',
            properties: {
              outputs: { type: 'object' },
            },
          },
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = request.body as ComputeBody;

      const entry = store.get(id);
      if (!entry) {
        throw new AppError('ANALYSIS_NOT_FOUND', 'Analysis not found', 404);
      }

      if (!entry.result) {
        throw new AppError('NOT_REANIMATED', 'Analysis has not been reanimated yet', 409);
      }

      // Parse workbook to get IR and generate code
      const workbook = parseWorkbook(entry.fileBytes);
      const graph = buildGraph(workbook);
      const analysisData = analyze(workbook);
      const ir = compileWorkbook(
        workbook,
        graph,
        analysisData,
        entry.analysis.fileName,
        entry.fileBytes,
      );
      const source = emit(ir);

      // Build complete inputs: use provided inputs, fill missing with workbook values
      const completeInputs: Record<string, unknown> = {};

      for (const input of ir.inputs) {
        const parts = input.ref.split('!');
        const sheetName = parts[0] ?? '';
        const cellRef = parts[1] ?? '';

        if (body.inputs[input.id] !== undefined) {
          completeInputs[input.id] = body.inputs[input.id];
        } else {
          // Use workbook value as default
          const sheet = workbook.sheets.get(sheetName);
          const cell = sheet?.cells.get(cellRef);
          completeInputs[input.id] = cell?.value ?? null;
        }
      }

      // Check for unknown input keys
      for (const key of Object.keys(body.inputs)) {
        const found = ir.inputs.some((input) => input.id === key);
        if (!found) {
          throw new AppError('INVALID_INPUT', `Unknown input key: ${key}`, 400);
        }
      }

      // Execute with timeout
      let outputs: Record<string, unknown>;
      try {
        const compute = loadGenerated(source);
        const timeoutMs = 2000;

        // Run with timeout
        const timeoutPromise = new Promise((_, reject) => {
          setTimeout(() => reject(new Error('TIMEOUT')), timeoutMs);
        });

        const computePromise = Promise.resolve(compute(completeInputs));

        outputs = (await Promise.race([computePromise, timeoutPromise])) as Record<string, unknown>;
      } catch (err) {
        if (err instanceof Error && err.message === 'TIMEOUT') {
          throw new AppError('PROOF_TIMEOUT', 'Computation exceeded 2000ms timeout', 504);
        }
        throw new AppError('COMPUTATION_ERROR', 'Failed to compute outputs', 500);
      }

      return reply.send({ outputs });
    },
  );
}
