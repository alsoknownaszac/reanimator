/**
 * Request body validation middleware
 * Protects against prototype pollution and malicious payloads
 */
import type { FastifyRequest, FastifyReply } from 'fastify';
import { AppError } from '../schemas/errors.js';

const DANGEROUS_KEYS = ['__proto__', 'constructor', 'prototype'];
const MAX_BODY_KEYS = 1000;
const MAX_NESTED_DEPTH = 10;

/**
 * Check if a key is dangerous for prototype pollution
 */
function isDangerousKey(key: string): boolean {
  return DANGEROUS_KEYS.includes(key);
}

/**
 * Recursively scan object for dangerous keys and depth
 */
function scanObject(obj: unknown, depth = 0): void {
  if (depth > MAX_NESTED_DEPTH) {
    throw new AppError('INVALID_INPUT', 'Request body exceeds maximum nesting depth', 400);
  }

  if (obj === null || typeof obj !== 'object') {
    return;
  }

  if (Array.isArray(obj)) {
    for (const item of obj) {
      scanObject(item, depth + 1);
    }
    return;
  }

  // Use getOwnPropertyNames to catch __proto__ if it's an own property
  const keys = Object.getOwnPropertyNames(obj);
  if (keys.length > MAX_BODY_KEYS) {
    throw new AppError('INVALID_INPUT', `Request body exceeds ${MAX_BODY_KEYS} keys`, 400);
  }

  for (const key of keys) {
    if (isDangerousKey(key)) {
      throw new AppError('INVALID_INPUT', `Dangerous key not allowed in request: ${key}`, 400);
    }
    scanObject((obj as Record<string, unknown>)[key], depth + 1);
  }

  // Also check for keys from Object.keys (handles constructor properly)
  for (const key of Object.keys(obj)) {
    if (isDangerousKey(key)) {
      throw new AppError('INVALID_INPUT', `Dangerous key not allowed in request: ${key}`, 400);
    }
  }
}

/**
 * Validate numbers are finite (reject NaN, Infinity)
 */
function validateNumbers(obj: unknown): void {
  if (typeof obj === 'number' && !Number.isFinite(obj)) {
    throw new AppError('INVALID_INPUT', 'Non-finite numbers not allowed (NaN, Infinity)', 400);
  }

  if (obj === null || typeof obj !== 'object') {
    return;
  }

  if (Array.isArray(obj)) {
    for (const item of obj) {
      validateNumbers(item);
    }
    return;
  }

  for (const value of Object.values(obj)) {
    validateNumbers(value);
  }
}

/**
 * Fastify preHandler hook to validate request body
 */
export async function validateRequestBody(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  if (request.method === 'POST' || request.method === 'PUT' || request.method === 'PATCH') {
    if (request.body) {
      try {
        scanObject(request.body);
        validateNumbers(request.body);
      } catch (error) {
        if (error instanceof AppError) {
          // Send error response directly from hook
          reply.code(error.statusCode).send({
            error: {
              code: error.code,
              message: error.message,
              requestId: request.id,
            },
          });
          return;
        }
        // Re-throw unexpected errors
        throw error;
      }
    }
  }
}
