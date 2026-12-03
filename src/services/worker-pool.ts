/**
 * Worker pool service using Piscina
 */
import Piscina from 'piscina';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import type { Env } from '../config/env.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

export interface WorkerPoolConfig {
  size: number;
  maxQueue: number;
  analyzeTimeout: number;
  reanimateTimeout: number;
  maxQueueWaitMs: number;
  workerMaxHeapMb?: number | undefined;
}

export class WorkerPoolService {
  private analyzePool: any;
  private reanimatePool: any;
  private pool: any;
  private config: WorkerPoolConfig;
  private recentJobTimes: number[] = []; // Track recent job execution times for estimation
  private maxJobTimeSamples = 10;
  private msPerFormulaCell = 2; // Conservative estimate: 2ms per formula cell for initial estimate

  constructor(config: WorkerPoolConfig) {
    this.config = config;

    // In tests (NODE_ENV=test), workers are in src/ as .ts
    // In production, workers are in dist/ as .js
    const isTest = process.env.NODE_ENV === 'test';
    const jobWorkerPath = isTest
      ? join(__dirname, '../workers/job-worker.ts')
      : join(__dirname, '../workers/job-worker.js');

    // Use tsx loader for TypeScript in tests
    const execArgv = isTest ? ['--import', 'tsx'] : [];

    // Worker heap limit from environment
    const resourceLimits = config.workerMaxHeapMb
      ? { maxOldGenerationSizeMb: config.workerMaxHeapMb }
      : undefined;

    // One worker thread for both jobs (one copy of the libraries in memory), kept alive
    // so the next request doesn't pay start-up time. Jobs queue and run one at a time.
    const pool = new (Piscina as any)({
      filename: jobWorkerPath,
      minThreads: 0, // started by the first job (not at boot), then kept for 10 minutes
      maxThreads: config.size,
      maxQueue: config.maxQueue,
      idleTimeout: 10 * 60_000,
      execArgv,
      resourceLimits,
    });
    this.analyzePool = {
      run: (input: unknown, opts: Record<string, unknown>) =>
        pool.run(input, { ...opts, name: 'analyze' }),
      get queueSize() {
        return pool.queueSize;
      },
    };
    this.reanimatePool = {
      run: (input: unknown, opts: Record<string, unknown>) =>
        pool.run(input, { ...opts, name: 'reanimate' }),
      get queueSize() {
        return pool.queueSize;
      },
    };
    this.pool = pool;
  }

  async analyze<T>(input: T): Promise<unknown> {
    if (this.analyzePool.queueSize >= this.config.maxQueue) {
      const error = new Error('Reanimator is busy. Please try again in a minute.') as Error & {
        code: string;
        statusCode: number;
        retryAfter: number;
      };
      error.code = 'BUSY';
      error.statusCode = 503;
      error.retryAfter = 60;
      throw error;
    }

    try {
      const result = (await this.analyzePool.run(input, {
        signal: AbortSignal.timeout(this.config.analyzeTimeout),
      })) as { ok: boolean; code?: string; message?: string; details?: unknown; result?: unknown };

      // Check if worker returned an error
      if (!result.ok) {
        const error = new Error(result.message || 'Worker error') as Error & {
          code: string;
          statusCode: number;
          details?: unknown;
        };
        error.code = result.code || 'INTERNAL';
        error.statusCode =
          result.code === 'NO_FORMULAS' ||
          result.code === 'WORKBOOK_TOO_COMPLEX' ||
          result.code === 'WORKBOOK_UNREADABLE'
            ? 422
            : 500;
        if (result.details) {
          error.details = result.details;
        }
        throw error;
      }

      return result.result;
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        const error = new Error('Analysis timed out. The workbook may be too complex.') as Error & {
          code: string;
          statusCode: number;
        };
        error.code = 'JOB_TIMEOUT';
        error.statusCode = 504;
        throw error;
      }

      // Check if worker crashed due to memory limit (resourceLimits exceeded)
      if (
        err instanceof Error &&
        (err.message.includes('Worker terminated') ||
          err.message.includes('worker_threads') ||
          err.message.includes('ERR_WORKER_OUT_OF_MEMORY'))
      ) {
        const error = new Error(
          'The workbook is too large for this server. Try a smaller file or fewer formula cells.',
        ) as Error & {
          code: string;
          statusCode: number;
        };
        error.code = 'WORKBOOK_TOO_COMPLEX';
        error.statusCode = 422;
        throw error;
      }

      throw err;
    }
  }

  async reanimate<T extends { formulaCellCount?: number; timeoutMs?: number }>(
    input: T,
  ): Promise<unknown> {
    // Check RSS guard if configured
    const maxRssMb = process.env.MAX_RSS_GUARD_MB
      ? parseInt(process.env.MAX_RSS_GUARD_MB)
      : undefined;
    if (maxRssMb) {
      const currentRssMb = process.memoryUsage().rss / 1024 / 1024;
      if (currentRssMb > maxRssMb) {
        const error = new Error(
          `Reanimator is busy (high memory usage). Please try again in a minute.`,
        ) as Error & {
          code: string;
          statusCode: number;
          retryAfter: number;
        };
        error.code = 'BUSY';
        error.statusCode = 503;
        error.retryAfter = 60;
        throw error;
      }
    }

    // Estimate wait time based on queue size and recent job times (or formula cell count)
    const queueSize = this.reanimatePool.queueSize;
    if (queueSize > 0) {
      let estimatedJobTimeMs: number;
      if (this.recentJobTimes.length > 0) {
        // Use recent average
        estimatedJobTimeMs =
          this.recentJobTimes.reduce((a, b) => a + b, 0) / this.recentJobTimes.length;
      } else if (input.formulaCellCount) {
        // Use formula cell count estimate
        estimatedJobTimeMs = input.formulaCellCount * this.msPerFormulaCell;
      } else {
        // Conservative default: assume 10s job
        estimatedJobTimeMs = 10000;
      }

      const estimatedWaitMs = queueSize * estimatedJobTimeMs;
      if (estimatedWaitMs > 30000) {
        // If estimated wait > 30s, reject with 503 and honest Retry-After
        const retryAfter = Math.ceil(estimatedWaitMs / 1000);
        const error = new Error(
          `Reanimator is busy. Estimated wait time: ${retryAfter}s. Please try again later.`,
        ) as Error & {
          code: string;
          statusCode: number;
          retryAfter: number;
        };
        error.code = 'BUSY';
        error.statusCode = 503;
        error.retryAfter = retryAfter;
        throw error;
      }
    }

    if (queueSize >= this.config.maxQueue) {
      const error = new Error('Reanimator is busy. Please try again in a minute.') as Error & {
        code: string;
        statusCode: number;
        retryAfter: number;
      };
      error.code = 'BUSY';
      error.statusCode = 503;
      error.retryAfter = 60;
      throw error;
    }

    try {
      const jobStart = Date.now();
      // Timeout = run time + max queue wait time (the AbortSignal actually terminates the worker)
      const timeoutMs =
        (input.timeoutMs ?? this.config.reanimateTimeout) + this.config.maxQueueWaitMs;
      const result = await this.reanimatePool.run(input, {
        signal: AbortSignal.timeout(timeoutMs),
      });
      const jobTime = Date.now() - jobStart;

      // Track job time for future estimates
      this.recentJobTimes.push(jobTime);
      if (this.recentJobTimes.length > this.maxJobTimeSamples) {
        this.recentJobTimes.shift();
      }

      return result;
    } catch (err) {
      // Check if this is an AbortError from timeout
      if (err instanceof Error && err.name === 'AbortError') {
        const error = new Error(
          'Code generation timed out. The workbook may be too complex.',
        ) as Error & {
          code: string;
          statusCode: number;
        };
        error.code = 'JOB_TIMEOUT';
        error.statusCode = 504;
        throw error;
      }

      // Check if worker crashed due to memory limit (resourceLimits exceeded)
      // Piscina throws an error with message containing "Worker terminated"
      if (
        err instanceof Error &&
        (err.message.includes('Worker terminated') ||
          err.message.includes('worker_threads') ||
          err.message.includes('ERR_WORKER_OUT_OF_MEMORY'))
      ) {
        const error = new Error(
          'The workbook is too large for this server. Try a smaller file or fewer formula cells.',
        ) as Error & {
          code: string;
          statusCode: number;
        };
        error.code = 'WORKBOOK_TOO_COMPLEX';
        error.statusCode = 422;
        throw error;
      }

      // Worker-level errors are passed through
      throw err;
    }
  }

  async destroy(): Promise<void> {
    await this.pool.destroy();
  }
}

export function createWorkerPool(env: Env): WorkerPoolService {
  return new WorkerPoolService({
    size: env.WORKER_POOL_SIZE,
    maxQueue: env.MAX_QUEUE,
    analyzeTimeout: env.ANALYSE_TIMEOUT_MS,
    reanimateTimeout: env.REANIMATE_TIMEOUT_MS,
    maxQueueWaitMs: env.MAX_QUEUE_WAIT_MS,
    workerMaxHeapMb: env.WORKER_MAX_HEAP_MB,
  });
}
