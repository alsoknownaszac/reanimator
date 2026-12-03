/**
 * Starts and stops a real server (dist/main.js) for browser journeys.
 * Requires `npm run build` first.
 */
import { spawn, type ChildProcess } from 'node:child_process';

export class LocalServer {
  private proc: ChildProcess | undefined;
  constructor(
    readonly port: number,
    private readonly extraEnv: Record<string, string> = {},
  ) {}

  get url(): string {
    return `http://localhost:${this.port}`;
  }

  async start(): Promise<void> {
    this.proc = spawn('node', ['dist/main.js'], {
      env: {
        ...process.env,
        PORT: String(this.port),
        HOST: '127.0.0.1',
        NODE_ENV: 'development',
        WORKER_POOL_SIZE: '1',
        LOG_LEVEL: 'warn',
        CORS_ORIGINS: this.url,
        TRUST_PROXY_HOPS: '0',
        // the demo server's limits (production defaults)
        MAX_FORMULA_CELLS: '1000',
        MAX_FILLED_CELLS: '10000',
        MAX_SHEETS: '20',
        MAX_UPLOAD_MB: '2',
        SCENARIOS_CAP: '10',
        ...this.extraEnv,
      },
      stdio: 'ignore',
    });
    const deadline = Date.now() + 30_000;
    while (Date.now() < deadline) {
      try {
        const res = await fetch(`${this.url}/health/ready`);
        if (res.ok) return;
      } catch {
        // not up yet
      }
      await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error(`server on ${this.port} did not become ready`);
  }

  async stop(): Promise<void> {
    const proc = this.proc;
    if (!proc || proc.exitCode !== null) return;
    await new Promise<void>((resolve) => {
      proc.once('exit', () => resolve());
      proc.kill('SIGKILL');
    });
  }

  /** Simulates the free host sleeping or redeploying: the in-memory store is wiped. */
  async restart(): Promise<void> {
    await this.stop();
    await this.start();
  }
}
