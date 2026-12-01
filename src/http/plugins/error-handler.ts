/**
 * Global error handler middleware
 * Returns error envelope: { error: { code, message, details?, requestId } }
 * No stack traces in responses
 */
import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';
import { DomainError, ERROR_CODE_TO_STATUS, type ErrorEnvelope } from '../schemas/errors.js';

export function errorHandler(
  error: FastifyError | Error,
  request: FastifyRequest,
  reply: FastifyReply,
): void {
  const requestId = request.id || 'unknown';

  // Worker pool errors (BUSY, JOB_TIMEOUT)
  if ('code' in error && 'statusCode' in error) {
    const workerError = error as Error & { code: string; statusCode: number; retryAfter?: number };
    if (workerError.code === 'BUSY' && workerError.statusCode === 503) {
      const envelope: ErrorEnvelope = {
        error: {
          code: 'BUSY',
          message: workerError.message,
          requestId,
        },
      };
      if (workerError.retryAfter) {
        reply.header('Retry-After', workerError.retryAfter.toString());
      }
      void reply.status(503).send(envelope);
      return;
    }
    if (workerError.code === 'JOB_TIMEOUT' && workerError.statusCode === 504) {
      const envelope: ErrorEnvelope = {
        error: {
          code: 'JOB_TIMEOUT',
          message: workerError.message,
          requestId,
        },
      };
      void reply.status(504).send(envelope);
      return;
    }
    if (workerError.code === 'WORKBOOK_TOO_COMPLEX' && workerError.statusCode === 422) {
      const envelope: ErrorEnvelope = {
        error: {
          code: 'WORKBOOK_TOO_COMPLEX',
          message: workerError.message,
          details: (workerError as any).details,
          requestId,
        },
      };
      void reply.status(422).send(envelope);
      return;
    }
  }

  // Rate limit errors (check if error is the envelope itself)
  if (typeof error === 'object' && error !== null && 'error' in error) {
    const errorEnvelope = error as unknown as { error: { code?: string } };
    if (errorEnvelope.error?.code === 'RATE_LIMITED') {
      void reply.status(429).send(error);
      return;
    }
  }

  // Rate limit errors (check statusCode)
  if ('statusCode' in error && error.statusCode === 429) {
    void reply.status(429).send(error);
    return;
  }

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
    void reply.status(statusCode).send(envelope);
    return;
  }

  // File size limit errors (Fastify multipart)
  if ('code' in error) {
    const fastifyError = error as FastifyError;
    if (
      fastifyError.code === 'FST_REQ_FILE_TOO_LARGE' ||
      fastifyError.code === 'FST_ERR_CTP_BODY_TOO_LARGE'
    ) {
      const envelope: ErrorEnvelope = {
        error: {
          code: 'FILE_TOO_LARGE',
          message: 'File exceeds 10 MB limit',
          requestId,
        },
      };
      void reply.status(413).send(envelope);
      return;
    }

    // JSON parsing errors (content-type parser, malformed JSON, secure-json-parse)
    // These are client errors (400), not server errors (500)
    if (
      fastifyError.code === 'FST_ERR_CTP_INVALID_JSON_BODY' ||
      fastifyError.code === 'FST_ERR_CTP_INVALID_CONTENT_LENGTH' ||
      fastifyError.code === 'FST_ERR_CTP_INVALID_MEDIA_TYPE' ||
      fastifyError.code === 'FST_ERR_CTP_INVALID_HANDLER' ||
      fastifyError.code?.startsWith('FST_ERR_CTP_')
    ) {
      const envelope: ErrorEnvelope = {
        error: {
          code: 'INVALID_INPUT',
          message: 'Invalid request body',
          requestId,
        },
      };
      void reply.status(400).send(envelope);
      return;
    }
  }

  // SyntaxError from JSON.parse or secure-json-parse errors
  if (error instanceof SyntaxError || error.message?.includes('Forbidden prototype property')) {
    const envelope: ErrorEnvelope = {
      error: {
        code: 'INVALID_INPUT',
        message: 'Invalid request body',
        requestId,
      },
    };
    void reply.status(400).send(envelope);
    return;
  }

  // Any error with a 4xx statusCode is a client error
  if ('statusCode' in error && typeof error.statusCode === 'number') {
    if (error.statusCode >= 400 && error.statusCode < 500) {
      const envelope: ErrorEnvelope = {
        error: {
          code: 'INVALID_INPUT',
          message: error.message || 'Invalid request',
          requestId,
        },
      };
      void reply.status(error.statusCode).send(envelope);
      return;
    }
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
    void reply.status(400).send(envelope);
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

  void reply.status(500).send(envelope);
}
