/**
 * POST /v1/analyses/:id/compute - Try it live
 */
import type { FastifyInstance } from 'fastify';
import type { Env } from '../../config/env.js';
import { loadGeneratedCached } from '../../domain/prove/load.js';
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
              outputs: {
                type: 'object',
                additionalProperties: true,
              },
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

      // Use stored generated source and input values
      const { generatedSource, inputsWithValues, outputIds } = entry.result;

      // Build complete inputs: start with workbook values, override with provided inputs
      const completeInputs: Record<string, unknown> = {};

      for (const input of inputsWithValues) {
        completeInputs[input.id] = input.value;
      }

      // Override with provided inputs
      for (const [key, value] of Object.entries(body.inputs)) {
        const found = inputsWithValues.some((input) => input.id === key);
        if (!found) {
          throw new AppError('INVALID_INPUT', `Unknown input key: ${key}`, 400);
        }
        completeInputs[key] = value;
      }

      // Execute with timeout
      let allOutputs: Record<string, unknown>;
      try {
        const compute = loadGeneratedCached(generatedSource);
        const timeoutMs = 2000;

        // Run with timeout
        const timeoutPromise = new Promise((_, reject) => {
          setTimeout(() => reject(new Error('TIMEOUT')), timeoutMs);
        });

        const computePromise = Promise.resolve(compute(completeInputs));

        allOutputs = (await Promise.race([computePromise, timeoutPromise])) as Record<
          string,
          unknown
        >;
      } catch (err) {
        if (err instanceof Error && err.message === 'TIMEOUT') {
          throw new AppError('PROOF_TIMEOUT', 'Computation exceeded 2000ms timeout', 504);
        }
        throw new AppError('COMPUTATION_ERROR', 'Failed to compute outputs', 500);
      }

      // Filter to only the declared output IDs
      const outputs: Record<string, unknown> = {};
      for (const outputId of outputIds) {
        if (outputId in allOutputs) {
          outputs[outputId] = allOutputs[outputId];
        }
      }

      return reply.send({ outputs });
    },
  );
}
