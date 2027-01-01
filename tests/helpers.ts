import { spawn, ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const ADMIN = { email: 'admin@example.test', password: 'Admin12345' };
export const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer().on('error', reject).listen(0, () => {
      const { port } = server.address() as net.AddressInfo;
      server.close(() => resolve(port));
    });
  });
}

export interface Reply { status: number; body: any; type: string }

/**
 * Runs the real server in an empty temporary folder, so tests never touch the
 * project's .env, database file or uploads. Set TEST_DATABASE_URL to an EMPTY
 * throwaway PostgreSQL database to run the same tests against it.
 */
export class TestServer {
  private child!: ChildProcess;
  private dir = fs.mkdtempSync(path.join(os.tmpdir(), 'renthub-test-'));
  private output = '';
  private url = '';
  private counter = 0;

  async start() {
    fs.mkdirSync(path.join(this.dir, 'server/db'), { recursive: true });
    fs.copyFileSync(path.join(ROOT, 'server/db/schema.sql'), path.join(this.dir, 'server/db/schema.sql'));
    const port = await freePort();
    this.url = `http://127.0.0.1:${port}`;
    this.child = spawn(process.execPath, ['--import', import.meta.resolve('tsx'), path.join(ROOT, 'server.ts')], {
      cwd: this.dir,
      env: {
        PATH: process.env.PATH,
        NODE_ENV: 'production',
        PORT: String(port),
        JWT_SECRET: 'test-only-secret',
        DATABASE_URL: process.env.TEST_DATABASE_URL || '',
        ADMIN_EMAIL: ADMIN.email,
        ADMIN_PASSWORD: ADMIN.password
      }
    });
    this.child.stdout!.on('data', d => { this.output += d; });
    this.child.stderr!.on('data', d => { this.output += d; });
    for (let i = 0; i < 150; i++) {
      if (this.child.exitCode !== null) break;
      if (await fetch(`${this.url}/api/health`).then(r => r.ok, () => false)) return;
      await new Promise(r => setTimeout(r, 100));
    }
    throw new Error(`Test server did not start:\n${this.output}`);
  }

  private async halt() {
    if (this.child.exitCode !== null) return;
    const closed = new Promise(r => this.child.once('exit', r));
    this.child.kill();
    await closed;
  }

  async stop() {
    await this.halt();
    fs.rmSync(this.dir, { recursive: true, force: true });
  }

  /** Simulates a redeploy: a new process on a machine with an empty disk. */
  async redeploy() {
    await this.halt();
    fs.rmSync(path.join(this.dir, 'server/data'), { recursive: true, force: true });
    await this.start();
  }

  async call(method: string, route: string, options: { body?: unknown; raw?: string; token?: string } = {}): Promise<Reply> {
    const payload = options.raw ?? (options.body === undefined ? undefined : JSON.stringify(options.body));
    const response = await fetch(this.url + route, {
      method,
      headers: {
        ...(payload === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {})
      },
      body: payload
    });
    const text = await response.text();
    let body: any = text;
    try { body = JSON.parse(text); } catch { /* not JSON */ }
    return { status: response.status, body, type: response.headers.get('content-type') || '' };
  }

  async register(role: 'renter' | 'landlord') {
    const email = `${role}-${process.pid}-${Date.now()}-${++this.counter}@example.test`;
    const r = await this.call('POST', '/api/auth/register', { body: { name: `Test ${role}`, email, password: 'secret12', role } });
    if (r.status !== 201) throw new Error(`register failed: ${JSON.stringify(r)}`);
    return { id: r.body.user.id as string, token: r.body.token as string, email };
  }

  async adminToken(): Promise<string> {
    return (await this.call('POST', '/api/auth/login', { body: ADMIN })).body.token;
  }

  async createListing(token: string, overrides: object = {}): Promise<string> {
    const r = await this.call('POST', '/api/properties', { token, body: listing(overrides) });
    if (r.status !== 201) throw new Error(`create listing failed: ${JSON.stringify(r)}`);
    return r.body.property.id;
  }
}

export const listing = (overrides: object = {}) => ({
  title: 'Test flat', description: 'A flat', propertyType: 'Apartment', price: 15000, neighborhood: 'Bole',
  bedrooms: 2, bathrooms: 1, images: ['https://example.test/photo.jpg'], amenities: ['WiFi'], ...overrides
});
