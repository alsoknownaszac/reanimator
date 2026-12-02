/**
 * Measure single-user peak RSS for synthetic workbooks
 */
import { readFileSync } from 'fs';
import { configureApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import FormData from 'form-data';

async function main() {
  const env = loadEnv();
  const app = await configureApp(env);
  await app.ready();

  async function measureFile(filename: string): Promise<{ peakRssMB: number }> {
    // Force GC if available
    if (global.gc) global.gc();
    await new Promise((r) => setTimeout(r, 100));

    const baselineRss = process.memoryUsage().rss;
    let peakRss = baselineRss;

    // Monitor RSS during processing
    const monitor = setInterval(() => {
      const rss = process.memoryUsage().rss;
      if (rss > peakRss) peakRss = rss;
    }, 10);

    try {
      const fileBytes = readFileSync(`tmp/large/${filename}`);

      // Upload
      const form = new FormData();
      form.append('file', fileBytes, filename);

      const uploadRes = await app.inject({
        method: 'POST',
        url: '/v1/analyses',
        headers: form.getHeaders(),
        payload: form,
      });

      if (uploadRes.statusCode !== 201) {
        throw new Error(`Upload failed: ${uploadRes.statusCode}`);
      }

      const { id } = uploadRes.json() as { id: string };

      // Reanimate
      const reanimateRes = await app.inject({
        method: 'POST',
        url: `/v1/analyses/${id}/reanimate`,
        headers: { 'content-type': 'application/json' },
        payload: JSON.stringify({ scenarios: 100 }),
      });

      if (reanimateRes.statusCode !== 200) {
        throw new Error(`Reanimate failed: ${reanimateRes.statusCode}`);
      }

      reanimateRes.json();
    } finally {
      clearInterval(monitor);
    }

    // Final check
    const finalRss = process.memoryUsage().rss;
    if (finalRss > peakRss) peakRss = finalRss;

    return { peakRssMB: (peakRss - baselineRss) / 1024 / 1024 };
  }

  console.log('\n=== RSS Measurement ===\n');

  for (const file of ['synthetic-2k.xlsx', 'synthetic-10k.xlsx']) {
    console.log(`Processing ${file}...`);
    const result = await measureFile(file);
    console.log(`  Peak RSS delta: ${result.peakRssMB.toFixed(1)} MB\n`);
  }

  await app.close();
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
