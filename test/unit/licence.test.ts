/**
 * TC-LIC-01: MIT SPDX headers in generated files
 * TC-LIC-02: LICENSE file and package.json "license": "MIT"
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import JSZip from 'jszip';
import { buildPackage } from '../../src/domain/report/package.js';

describe('TC-LIC-01: MIT SPDX headers in generated files', () => {
  it('model.ts has SPDX-License-Identifier: MIT', async () => {
    const bytes = readFileSync('demo/GOLD-01-pricing.xlsx');
    const result = await buildPackage(bytes, 'GOLD-01-pricing.xlsx', { seed: 42, scenarios: 100 });

    const zip = await JSZip.loadAsync(result.zip);
    const modelTs = await zip.file('model.ts')!.async('string');

    expect(modelTs).toContain('SPDX-License-Identifier: MIT');
  }, 30000);

  it('server.ts has SPDX-License-Identifier: MIT', async () => {
    const bytes = readFileSync('demo/GOLD-01-pricing.xlsx');
    const result = await buildPackage(bytes, 'GOLD-01-pricing.xlsx', { seed: 42, scenarios: 100 });

    const zip = await JSZip.loadAsync(result.zip);
    const serverTs = await zip.file('server.ts')!.async('string');

    expect(serverTs).toContain('SPDX-License-Identifier: MIT');
  }, 30000);

  it('model.test.ts has SPDX-License-Identifier: MIT', async () => {
    const bytes = readFileSync('demo/GOLD-01-pricing.xlsx');
    const result = await buildPackage(bytes, 'GOLD-01-pricing.xlsx', { seed: 42, scenarios: 100 });

    const zip = await JSZip.loadAsync(result.zip);
    const modelTestTs = await zip.file('model.test.ts')!.async('string');

    expect(modelTestTs).toContain('SPDX-License-Identifier: MIT');
  }, 30000);
});

describe('TC-LIC-02: LICENSE file and package.json "license": "MIT"', () => {
  it('LICENSE file exists and contains MIT License text', async () => {
    const bytes = readFileSync('demo/GOLD-01-pricing.xlsx');
    const result = await buildPackage(bytes, 'GOLD-01-pricing.xlsx', { seed: 42, scenarios: 100 });

    const zip = await JSZip.loadAsync(result.zip);
    const license = await zip.file('LICENSE')!.async('string');

    expect(license).toContain('MIT License');
    expect(license).toContain('Permission is hereby granted, free of charge');
  }, 30000);

  it('package.json has "license": "MIT"', async () => {
    const bytes = readFileSync('demo/GOLD-01-pricing.xlsx');
    const result = await buildPackage(bytes, 'GOLD-01-pricing.xlsx', { seed: 42, scenarios: 100 });

    const zip = await JSZip.loadAsync(result.zip);
    const packageJsonStr = await zip.file('package.json')!.async('string');
    const packageJson = JSON.parse(packageJsonStr);

    expect(packageJson.license).toBe('MIT');
  }, 30000);

  it('README.md has Licence section', async () => {
    const bytes = readFileSync('demo/GOLD-01-pricing.xlsx');
    const result = await buildPackage(bytes, 'GOLD-01-pricing.xlsx', { seed: 42, scenarios: 100 });

    const zip = await JSZip.loadAsync(result.zip);
    const readme = await zip.file('README.md')!.async('string');

    expect(readme).toContain('## Licence');
    expect(readme).toContain('This generated code is licensed under the MIT License.');
  }, 30000);
});
