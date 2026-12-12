import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { brandFromEnv } from './brand.js';

const version = { name: 'fes', version: '0.1.0', commit: 'test', buildTime: 'now' };
const brand = brandFromEnv({ BRAND_NAME: 'orga', BRAND_SEED: '#0284c7' });

let backend: Server;
let backendUrl: string;
const clientDist = mkdtempSync(join(tmpdir(), 'shell-client-'));

beforeAll(async () => {
  writeFileSync(join(clientDist, 'index.html'), '<!doctype html><title>Shell</title>');
  mkdirSync(join(clientDist, 'assets'));
  writeFileSync(join(clientDist, 'assets', 'index-abc123.js'), 'export {};');

  const fake = express();
  fake.get('/greeting', (_req, res) => {
    res.json({ message: 'hi' });
  });
  fake.get('/test-error', (_req, res) => {
    res.status(500).type('application/problem+json').json({ status: 500 });
  });
  fake.get('/health/ready', (_req, res) => {
    res.json({ status: 'pass' });
  });
  backend = fake.listen(0);
  await new Promise((resolve) => backend.once('listening', resolve));
  backendUrl = `http://localhost:${(backend.address() as AddressInfo).port}`;
});

afterAll(() => {
  backend.close();
  rmSync(clientDist, { recursive: true, force: true });
});

const app = () => createApp({ backendUrl, clientDist, version, brand, backendTimeoutMs: 1000 });

describe('shell FES API', () => {
  it('forwards the greeting from its backend', async () => {
    const res = await request(app()).get('/api/shell/greeting');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ message: 'hi' });
    expect(res.headers.traceresponse).toBeDefined();
  });

  it('throws its own test error', async () => {
    const res = await request(app()).get('/api/shell/test-error');
    expect(res.status).toBe(500);
    expect((res.body as { instance: string }).instance).toBe('/api/shell/test-error');
  });

  it('forwards the backend test error', async () => {
    const res = await request(app()).get('/api/shell/test-error?in=backend');
    expect(res.status).toBe(500);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
  });

  it('answers unknown API routes with a 404 problem', async () => {
    const res = await request(app()).get('/api/shell/nope');
    expect(res.status).toBe(404);
    expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
  });
});

describe('shell FES static files', () => {
  it('serves hashed files as immutable', async () => {
    const res = await request(app()).get('/assets/index-abc123.js');
    expect(res.headers['cache-control']).toBe('public, max-age=31536000, immutable');
  });

  it('serves the app shell for client routes, uncached', async () => {
    for (const path of ['/', '/help', '/catalog/42']) {
      const res = await request(app()).get(path);
      expect(res.status).toBe(200);
      expect(res.headers['cache-control']).toBe('no-cache');
      expect(res.text).toContain('<title>Shell</title>');
    }
  });

  it('does not serve the app shell for missing assets', async () => {
    expect((await request(app()).get('/assets/missing.js.map')).status).toBe(404);
  });
});

describe('shell FES health', () => {
  it('is ready when its backend is ready', async () => {
    expect((await request(app()).get('/health/ready')).status).toBe(200);
  });

  it('is not ready when its backend is down', async () => {
    const down = createApp({
      backendUrl: 'http://localhost:1',
      clientDist,
      version,
      brand,
      backendTimeoutMs: 1000,
    });
    expect((await request(down).get('/health/ready')).status).toBe(503);
  });
});

describe('shell FES backend auth', () => {
  it('sends its backend headers on API calls and readiness checks', async () => {
    const seen: (string | undefined)[] = [];
    const privateBackend = express();
    privateBackend.use((req, res) => {
      seen.push(req.get('authorization'));
      res.json({ ok: true });
    });
    const server = privateBackend.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    const url = `http://localhost:${(server.address() as AddressInfo).port}`;
    const app = createApp({
      backendUrl: url,
      clientDist,
      version,
      brand,
      backendTimeoutMs: 1000,
      backendHeaders: () => Promise.resolve({ Authorization: 'Bearer token-123' }),
    });
    await request(app).get('/api/shell/greeting');
    await request(app).get('/health/ready');
    expect(seen).toEqual(['Bearer token-123', 'Bearer token-123']);
    server.close();
  });
});

describe('login marker on the page (MVP-2)', () => {
  const pass: express.RequestHandler = (_req, _res, next) => {
    next();
  };
  const auth = { login: express.Router(), page: pass, api: pass };

  it('is on the page only when login is on, so the client asks for the user only then', async () => {
    const off = await request(app()).get('/catalog');
    expect(off.text).not.toContain('shop-login');
    const on = await request(
      createApp({ backendUrl, clientDist, version, brand, backendTimeoutMs: 1000, auth }),
    ).get('/catalog');
    expect(on.status).toBe(200);
    expect(on.text).toContain('<meta name="shop-login" content="on">');
    expect(on.headers['cache-control']).toBe('no-cache');
  });
});

describe('public settings on the page (MVP-3 phase 2)', () => {
  const pass: express.RequestHandler = (_req, _res, next) => {
    next();
  };
  const auth = { login: express.Router(), page: pass, api: pass };
  const pageConfig = { newRelicApplicationId: '42', newRelicBrowserKey: 'browser-</script>' };
  const script =
    '<script type="application/json" id="app-config">' +
    '{"newRelicApplicationId":"42","newRelicBrowserKey":"browser-\\u003c/script>"}</script>';

  // The test page has no </head>, so the brand and the settings go right after the doctype.
  it('are in the head, escaped, with login on or off', async () => {
    const off = createApp({
      backendUrl,
      clientDist,
      version,
      brand,
      backendTimeoutMs: 1000,
      pageConfig,
    });
    const on = createApp({
      backendUrl,
      clientDist,
      version,
      brand,
      backendTimeoutMs: 1000,
      auth,
      pageConfig,
    });
    for (const server of [off, on]) {
      const page = await request(server).get('/help');
      expect(page.status).toBe(200);
      expect(page.text.startsWith(`<!doctype html>${brand.link}${script}`)).toBe(true);
      expect(page.text.match(/<\/script>/g)?.length).toBe(
        (page.text.match(/<script/g) ?? []).length,
      );
    }
  });

  it('leave the page as built, with only the brand added, when there are none', async () => {
    const page = await request(app()).get('/help');
    expect(page.text).toBe(
      readFileSync(join(clientDist, 'index.html'), 'utf8').replace(
        '<!doctype html>',
        `<!doctype html>${brand.link}`,
      ),
    );
  });
});

describe('the brand (MVP-4)', () => {
  // A gate that sends every page to log in, as with an expired login.
  const toLogin: express.RequestHandler = (_req, res) => {
    res.redirect(302, '/auth/login');
  };
  const auth = { login: express.Router(), page: toLogin, api: toLogin };

  it('is linked once from every page, in the head', async () => {
    for (const path of ['/', '/help', '/catalog/42']) {
      const page = await request(app()).get(path);
      expect(page.text.split(brand.link)).toHaveLength(2);
      expect(page.text.indexOf(brand.link)).toBeLessThan(page.text.indexOf('<title>'));
    }
  });

  it('is served at its hashed path as immutable CSS, with login on or off', async () => {
    const on = createApp({ backendUrl, clientDist, version, brand, backendTimeoutMs: 1000, auth });
    for (const server of [app(), on]) {
      const res = await request(server).get(brand.path);
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toMatch(/^text\/css/);
      expect(res.headers['cache-control']).toBe('public, max-age=31536000, immutable');
      expect(res.text).toBe(brand.css);
    }
  });

  it('answers any other path under /brand/ with 404, not the app', async () => {
    for (const path of ['/brand/0123456789abcdef.css', '/brand/', '/brand/x']) {
      const res = await request(app()).get(path);
      expect(res.status).toBe(404);
      expect(res.text).not.toContain('<title>Shell</title>');
    }
  });
});

describe('missing files are never pages (MVP-2 verification, F3)', () => {
  // A gate that sends every page to log in, as with an expired login.
  const toLogin: express.RequestHandler = (_req, res) => {
    res.redirect(302, '/auth/login');
  };
  const auth = { login: express.Router(), page: toLogin, api: toLogin };

  it('answers a missing file with 404, not the app, with login on or off', async () => {
    const on = createApp({ backendUrl, clientDist, version, brand, backendTimeoutMs: 1000, auth });
    for (const server of [app(), on]) {
      const res = await request(server).get('/favicon.ico');
      expect(res.status).toBe(404);
      expect(res.text).not.toContain('<title>Shell</title>');
    }
    expect((await request(on).get('/catalog/42')).status).toBe(302);
  });
});
