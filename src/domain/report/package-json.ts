/**
 * package.json builder
 */
export function buildPackageJson(fileName: string): string {
  const pkg = {
    name: fileName
      .replace(/\.xlsx?$/i, '')
      .replace(/[^a-z0-9-]/gi, '-')
      .toLowerCase(),
    version: '1.0.0',
    type: 'module',
    license: 'MIT',
    scripts: {
      start: 'node --experimental-strip-types server.ts',
      test: 'vitest run',
    },
    devDependencies: {
      vitest: '^5.1.0',
    },
  };

  return JSON.stringify(pkg, null, 2);
}
