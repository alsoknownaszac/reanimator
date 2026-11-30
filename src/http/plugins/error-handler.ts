/**
 * Global error handler middleware
 * Returns error envelope: { error: { code, message, details?, requestId } }
 * No stack traces in responses
 */
import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';
import { DomainError, ERROR_CODE_TO_STATUS, type ErrorEnvelope } from '../schemas/errors.js';

export async function errorHandler(
  error: FastifyError | Error,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  const requestId = request.id || 'unknown';

  // Domain errors (expected)
  if (error instanceof DomainError) {
    const envelope: ErrorEnvelope = {
      error: {
        code: error.code,
        message: error.message,
        requestId,
      },
    };

    if (error.details) {
      envelope.error.details = error.details;
    }

    const statusCode = ERROR_CODE_TO_STATUS[error.code] || error.statusCode;
    reply.status(statusCode).send(envelope);
    return;
  }

  // Fastify validation errors
  if ('validation' in error && error.validation) {
    const envelope: ErrorEnvelope = {
      error: {
        code: 'INVALID_CELL_REF', // Default for validation errors
        message: error.message || 'Validation failed',
        details: error.validation,
        requestId,
      },
    };
    reply.status(400).send(envelope);
    return;
  }

  // Unexpected errors (sanitized)
  request.log.error({ error, requestId }, 'Unexpected error');

  const envelope: ErrorEnvelope = {
    error: {
      code: 'INTERNAL',
      message: 'An internal error occurred',
      requestId,
    },
  };

  reply.status(500).send(envelope);
}
