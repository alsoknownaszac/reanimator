/**
 * TC-CFG-01: Configuration validation
 * Tests that invalid environment variables cause process exit with error message
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

describe('TC-CFG-01: Config validation', () => {
  let originalEnv: NodeJS.ProcessEnv;
  let exitSpy: ReturnType<typeof vi.spyOn>;
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    originalEnv = { ...process.env };
    exitSpy = vi.spyOn(process, 'exit').mockImplementation((() => {}) as any);
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    process.env = originalEnv;
    exitSpy.mockRestore();
    consoleErrorSpy.mockRestore();
  });

  it('should exit non-zero when PORT is not a number', async () => {
    process.env.PORT = 'not-a-number';
    process.env.CORS_ORIGINS = 'http://localhost:3000';

    const { loadEnv } = await import('../../src/config/env.js');
    loadEnv();

    expect(exitSpy).toHaveBeenCalledWith(1);
    expect(consoleErrorSpy).toHaveBeenCalled();
    const errorMessage = consoleErrorSpy.mock.calls[0][0];
    expect(errorMessage).toContain('Invalid environment variable');
  });

  it('should exit non-zero when NODE_ENV is invalid', async () => {
    process.env.NODE_ENV = 'invalid-env';
    process.env.CORS_ORIGINS = 'http://localhost:3000';

    // Need to reload module to get fresh import
    vi.resetModules();
    const { loadEnv } = await import('../../src/config/env.js');
    loadEnv();

    expect(exitSpy).toHaveBeenCalledWith(1);
    expect(consoleErrorSpy).toHaveBeenCalled();
    const errorMessage = consoleErrorSpy.mock.calls[0][0];
    expect(errorMessage).toContain('Invalid environment variable');
  });

  it('should load valid config successfully', async () => {
    process.env.NODE_ENV = 'test';
    process.env.PORT = '4000';
    process.env.HOST = '127.0.0.1';
    process.env.CORS_ORIGINS = 'http://localhost:3000,http://localhost:5173';
    process.env.LOG_LEVEL = 'debug';

    vi.resetModules();
    const { loadEnv } = await import('../../src/config/env.js');
    const config = loadEnv();

    expect(exitSpy).not.toHaveBeenCalled();
    expect(config.NODE_ENV).toBe('test');
    expect(config.PORT).toBe(4000);
    expect(config.HOST).toBe('127.0.0.1');
    expect(config.CORS_ORIGINS).toEqual(['http://localhost:3000', 'http://localhost:5173']);
    expect(config.LOG_LEVEL).toBe('debug');
  });
});
