/**
 * Load runtime helpers for property testing
 */
import { HELPER_FUNCTIONS, TYPE_DEFINITIONS } from '../../src/domain/codegen/runtime.js';
import { loadModuleExports } from '../../src/domain/prove/load.js';

/**
 * Load all runtime helpers as callable functions
 */
export function loadRuntime(
  src: string = HELPER_FUNCTIONS,
): Record<string, (...a: unknown[]) => unknown> {
  // Build complete module with all functions and types
  // Export all fn_* and op_* functions
  const functionNames = [...src.matchAll(/function\s+((?:fn|op)_[A-Za-z0-9_]+)\s*\(/g)]
    .map((m) => m[1])
    .filter((n, i, a) => a.indexOf(n) === i); // unique

  const moduleSource = `
${TYPE_DEFINITIONS}

${src}

// Export all functions
module.exports = {
  ${functionNames.join(',\n  ')}
};
`;

  const result = loadModuleExports(moduleSource) as Record<string, (...a: unknown[]) => unknown>;

  // Quick sanity check
  if (typeof result.op_add !== 'function') {
    throw new Error('op_add not loaded correctly');
  }

  return result;
}

/**
 * Apply a mutation to the helper functions source
 * @throws {Error} if the find string is not present in the source
 */
export function mutate(source: string, find: string, replace: string): string {
  if (!source.includes(find)) {
    throw new Error(`Mutation failed: "${find}" not found in source`);
  }
  const out = source.replace(find, replace);
  if (out === source) {
    throw new Error(`Mutation did not apply: ${find}`);
  }
  return out;
}
