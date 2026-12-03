/**
 * Load and execute generated TypeScript code
 */
import vm from 'node:vm';
import { transformSync } from 'esbuild';

class DomainError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
    this.name = `DomainError: ${code}`;
  }
}

/**
 * Load a module's exports (generic version for any source code)
 */
export function loadModuleExports(source: string): Record<string, unknown> {
  // Use esbuild for fast TS → JS transpilation
  const result = transformSync(source, {
    loader: 'ts',
    format: 'cjs',
    target: 'es2022',
  });

  const js = result.code;

  const mod: { exports: Record<string, unknown> } = { exports: {} };

  new Function('module', 'exports', js)(mod, mod.exports);

  return mod.exports;
}

/**
 * Transpile and load generated TypeScript code, returning the compute function
 */
export function loadGenerated(
  source: string,
): (inputs: Record<string, unknown>) => Record<string, unknown> {
  const exports = loadModuleExports(source);

  if (typeof exports.compute !== 'function') {
    throw new Error('Generated module must export compute function');
  }

  return exports.compute as (i: Record<string, unknown>) => Record<string, unknown>;
}

/**
 * Run generated code in a sandboxed vm context with timeout
 */
// Small cache of compiled models, keyed by their source text (most recent last)
const compiledCache = new Map<
  string,
  (inputs: Record<string, unknown>) => Record<string, unknown>
>();
const COMPILED_CACHE_MAX = 20;

/** loadGenerated, but compiles each distinct source only once (used by /compute) */
export function loadGeneratedCached(
  source: string,
): (inputs: Record<string, unknown>) => Record<string, unknown> {
  const hit = compiledCache.get(source);
  if (hit) {
    compiledCache.delete(source);
    compiledCache.set(source, hit);
    return hit;
  }
  const fn = loadGenerated(source);
  compiledCache.set(source, fn);
  while (compiledCache.size > COMPILED_CACHE_MAX) {
    const oldest = compiledCache.keys().next().value;
    if (oldest === undefined) break;
    compiledCache.delete(oldest);
  }
  return fn;
}

export function runGenerated(
  source: string,
  inputs: Record<string, unknown>,
  opts?: { timeoutMs?: number },
): Record<string, unknown> {
  const timeoutMs = opts?.timeoutMs ?? 5000;

  // Transpile TS → JS (CommonJS)
  const result = transformSync(source, {
    loader: 'ts',
    format: 'cjs',
    target: 'es2022',
  });

  const js = result.code;

  // Create module and exports objects
  const mod: { exports: Record<string, unknown> } = { exports: {} };

  // Create fresh context with module and exports, but no Node.js globals
  const context = vm.createContext({
    module: mod,
    exports: mod.exports,
  });

  try {
    // Execute the module code in the sandbox with timeout
    const script = new vm.Script(js);

    script.runInContext(context, {
      timeout: timeoutMs,
      displayErrors: true,
    });

    // Extract compute function from module.exports
    const compute = mod.exports.compute;
    if (typeof compute !== 'function') {
      throw new Error('Generated module must export compute function');
    }

    // Execute compute with inputs in sandboxed context
    const computeScript = new vm.Script(`compute(inputs)`);
    const computeContext = vm.createContext({
      compute,
      inputs,
    });

    try {
      const outputs = computeScript.runInContext(computeContext, {
        timeout: timeoutMs,
        displayErrors: true,
      });

      return outputs as Record<string, unknown>;
    } catch (computeErr) {
      // Check if it's a timeout error from vm
      const isTimeout =
        (computeErr &&
          typeof computeErr === 'object' &&
          'code' in computeErr &&
          computeErr.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT') ||
        (computeErr &&
          typeof computeErr === 'object' &&
          'message' in computeErr &&
          typeof computeErr.message === 'string' &&
          (computeErr.message.toLowerCase().includes('timeout') ||
            computeErr.message.toLowerCase().includes('timed out')));

      if (isTimeout) {
        throw new DomainError(
          'PROOF_TIMEOUT',
          `PROOF_TIMEOUT: Execution exceeded ${timeoutMs}ms timeout`,
        );
      }
      throw computeErr;
    }
  } catch (err) {
    // Check if it's a timeout error from vm (has code: 'ERR_SCRIPT_EXECUTION_TIMEOUT')
    const isTimeout =
      (err &&
        typeof err === 'object' &&
        'code' in err &&
        err.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT') ||
      (err &&
        typeof err === 'object' &&
        'message' in err &&
        typeof err.message === 'string' &&
        (err.message.toLowerCase().includes('timeout') ||
          err.message.toLowerCase().includes('timed out')));

    if (isTimeout) {
      throw new DomainError(
        'PROOF_TIMEOUT',
        `PROOF_TIMEOUT: Execution exceeded ${timeoutMs}ms timeout`,
      );
    }
    throw err;
  }
}
