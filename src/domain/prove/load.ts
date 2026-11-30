/**
 * Load and execute generated TypeScript code
 */
import { transformSync } from 'esbuild';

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
