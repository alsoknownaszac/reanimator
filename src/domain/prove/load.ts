/**
 * Load and execute generated TypeScript code
 */
import { transformSync } from 'esbuild';

/**
 * Transpile and load generated TypeScript code, returning the compute function
 */
export function loadGenerated(
  source: string,
): (inputs: Record<string, unknown>) => Record<string, unknown> {
  // Use esbuild for fast TS → JS transpilation
  const result = transformSync(source, {
    loader: 'ts',
    format: 'cjs',
    target: 'es2022',
  });

  const js = result.code;

  const mod: { exports: Record<string, unknown> } = { exports: {} };

  new Function('module', 'exports', js)(mod, mod.exports);

  return mod.exports.compute as (i: Record<string, unknown>) => Record<string, unknown>;
}
