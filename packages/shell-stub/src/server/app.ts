import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import express, { type Express, type RequestHandler } from 'express';
import { createProxyMiddleware } from 'http-proxy-middleware';
import type { StubConfig } from '../config.js';
import type { Brand } from './brand.js';

export interface StubOptions extends StubConfig {
  /** The brand stylesheet the page links, as the Shell FES's (MVP-4): `resolveBrand()`. */
  brand: Brand;
  /** The MFE's FES, e.g. http://localhost:3002. */
  mfeUrl: string;
  /**
   * Development mode: the MFE's Vite dev server, running in this process, serves /mfe/<name>
   * instead of the FES. It sees the full path, base included.
   */
  devMiddleware?: RequestHandler;
  /** The built stub page (dist/client). */
  clientDir: string;
}

const CONFIG_PLACEHOLDER = '<!--shell-stub-config-->';

/** Escapes `<` so the JSON cannot close the script element it sits in. */
function configScript(config: StubConfig): string {
  const json = JSON.stringify(config).replace(/</g, '\\u003c');
  return `<script type="application/json" id="shell-stub-config">${json}</script>`;
}

/**
 * One origin for one MFE, as the router is for the whole shop: `/mfe/<name>` and `/api/<name>` go
 * to the MFE's FES (its files come from its Vite dev server in development mode), `/__stub/` serves
 * the stub page's files, and every other page is the stub page.
 */
export function createApp({
  mfeUrl,
  devMiddleware,
  clientDir,
  brand,
  ...config
}: StubOptions): Express {
  const app = express();
  app.disable('x-powered-by');

  const under = (prefix: string) => (path: string) =>
    path === prefix || path.startsWith(`${prefix}/`) || path.startsWith(`${prefix}?`);
  const isMfeFile = under(`/mfe/${config.name}`);

  if (devMiddleware) {
    app.use((req, res, next) => {
      if (isMfeFile(req.path)) devMiddleware(req, res, next);
      else next();
    });
  } else {
    app.use(createProxyMiddleware({ target: mfeUrl, xfwd: true, pathFilter: isMfeFile }));
  }
  app.use(
    createProxyMiddleware({ target: mfeUrl, xfwd: true, pathFilter: under(`/api/${config.name}`) }),
  );

  app.use(
    '/__stub',
    express.static(clientDir, {
      index: false,
      setHeaders: (res, path) => {
        res.set(
          'Cache-Control',
          path.includes('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
        );
      },
    }),
  );

  // The brand, as the Shell FES serves it: one stylesheet at a path that changes with its content.
  app.get(brand.path, (_req, res) => {
    res
      .set('Cache-Control', 'public, max-age=31536000, immutable')
      .type('text/css')
      .send(brand.css);
  });
  app.use('/brand', (_req, res) => {
    res.sendStatus(404);
  });

  // The brand's link is in the head, so it blocks the first paint as in the Shell. The stub's own
  // stylesheets declare no brand or semantic tokens, so their order does not matter.
  const page = readFileSync(join(clientDir, 'index.html'), 'utf8').replace(
    CONFIG_PLACEHOLDER,
    `${brand.link}${configScript(config)}`,
  );
  app.get('/{*path}', (_req, res) => {
    res.set('Cache-Control', 'no-cache').type('html').send(page);
  });
  return app;
}
