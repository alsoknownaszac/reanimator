/**
 * Worker for reanimate (codegen + proof + package; runs off the request thread)
 */
import { buildPackage } from '../domain/report/package.js';
import type { BuildPackageResult } from '../domain/report/package.js';

export interface ReanimateWorkerInput {
  fileBytes: Uint8Array;
  fileName: string;
  scenarios: number;
  seed?: number;
}

export interface ReanimateWorkerOutput {
  result: BuildPackageResult;
}

export default async function reanimateWorker(
  input: ReanimateWorkerInput,
): Promise<ReanimateWorkerOutput> {
  const { fileBytes, fileName, scenarios, seed } = input;

  const opts: { scenarios: number; seed?: number } = { scenarios };
  if (seed !== undefined) {
    opts.seed = seed;
  }

  const result = await buildPackage(Buffer.from(fileBytes), fileName, opts);

  return { result };
}
