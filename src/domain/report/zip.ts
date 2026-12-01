/**
 * ZIP archive builder with deterministic output
 */
import JSZip from 'jszip';
import type { PackageContents } from './types.js';

export async function buildZip(contents: PackageContents): Promise<Uint8Array> {
  const zip = new JSZip();

  // Fixed order (LICENSE first per standard convention)
  const entries: Array<[string, string]> = [
    ['LICENSE', contents.license],
    ['README.md', contents.readme],
    ['package.json', contents.packageJson],
    ['model.ts', contents.modelTs],
    ['server.ts', contents.serverTs],
    ['model.test.ts', contents.modelTestTs],
    ['proof.json', contents.proofJson],
    ['health.json', contents.healthJson],
  ];

  // Fixed timestamp: 1980-01-01 00:00:00
  const fixedDate = new Date('1980-01-01T00:00:00Z');

  for (const [name, content] of entries) {
    zip.file(name, content, { date: fixedDate });
  }

  // Generate with deterministic settings
  const buffer = await zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  return buffer;
}
