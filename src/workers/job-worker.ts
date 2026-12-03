/**
 * The single worker thread: one set of spreadsheet libraries in memory, used for both
 * jobs. Piscina picks the function by name: run(input, { name: 'analyze' | 'reanimate' }).
 */
export { default as analyze } from './analyze-worker.js';
export { default as reanimate } from './reanimate-worker.js';
