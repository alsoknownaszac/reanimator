/**
 * Profile real-3 to find the timeout cause
 */
import { readFileSync } from 'fs';
import { buildPackage } from '../src/domain/report/package.js';

async function main() {
  const filename = 'real-3-james_steffes_000_1_1.pst.221.xlsx';
  console.log(`\n=== Profiling ${filename} ===\n`);

  const fileBytes = readFileSync(`tmp/large/${filename}`);
  console.log(`File size: ${(fileBytes.length / 1024).toFixed(1)} KB`);

  // Enable profiling
  const originalEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'development';

  const startTime = Date.now();
  try {
    const result = await buildPackage(fileBytes, filename, {
      scenarios: 100,
      scenarioBudgetMs: 15000, // 15s budget
    });

    const totalTime = Date.now() - startTime;
    console.log(`\n=== Results ===`);
    console.log(`Total time: ${totalTime}ms`);

    if (result.profiling) {
      console.log(`\n=== Stage Breakdown ===`);
      console.table(
        result.profiling.stages.map((s) => ({
          Stage: s.stage,
          'Duration (ms)': s.durationMs,
          'Heap (MB)': s.heapUsedMB.toFixed(1),
          'RSS (MB)': s.rssMB.toFixed(1),
        })),
      );
      console.log(`Peak Heap: ${result.profiling.peakHeapMB.toFixed(1)} MB`);
      console.log(`Peak RSS: ${result.profiling.peakRssMB.toFixed(1)} MB`);
    }

    console.log(`\n=== Proof Summary ===`);
    console.log(`Reproduced: ${result.proof.reproduced.cells} of ${result.proof.reproduced.of}`);
    console.log(`Supported: ${result.proof.breakdown.supported}`);
    console.log(`Scenarios: ${result.proof.scenario?.scenarios}`);
    console.log(`Cells checked: ${result.proof.scenario?.cellsChecked}`);
    console.log(`Cells agreed: ${result.proof.scenario?.cellsAgreed}`);
  } catch (err) {
    const totalTime = Date.now() - startTime;
    console.error(`Failed after ${totalTime}ms:`, err);
  }

  process.env.NODE_ENV = originalEnv;
}

main().catch(console.error);
