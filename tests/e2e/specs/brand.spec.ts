// MVP-4: a brand per tenant. A Shell FES and a router of its own, started with a non-default brand, and
// each MFE in that brand both integrated (in the Shell, through the router) and standalone (on the
// Shell stub, built and in development mode). The default brand is checked in shell.spec.ts.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrand } from '@arun-dev/tokens/createBrand';
import { expect, test, type Page } from '@playwright/test';
import { mfes, ports, routerDir } from '../mfes.js';
import {
  brand,
  brandShade,
  expectNoAxeViolations,
  shadeIn,
  start,
  stopAll,
  untilUp,
} from './helpers.js';

const shellDir = resolve(import.meta.dirname, '../../..');
const stubDir = resolve(shellDir, 'packages/shell-stub');

const tenant = { name: 'e2e-sky', seed: '#0284c7' };
const css = createBrand(tenant);
const arun = readFileSync(
  fileURLToPath(import.meta.resolve('@arun-dev/tokens/brands/arun')),
  'utf8',
);
const fesPort = 3801;
const router = 'http://localhost:3800';

// Fixed ports: in order, in one worker (see standalone.spec.ts).
test.describe.configure({ mode: 'default' });

test.beforeAll(async () => {
  start(`${shellDir}/fes`, {
    PORT: String(fesPort),
    BACKEND_URL: `http://localhost:${ports.backend}`,
    CLIENT_DIST: '../client/dist',
    BRAND_NAME: tenant.name,
    BRAND_SEED: tenant.seed,
  });
  await untilUp(`http://localhost:${fesPort}/health/live`);
  start(routerDir, {
    PORT: '3800',
    SHELL_URL: `http://localhost:${fesPort}`,
    ...Object.fromEntries(
      mfes.map((m) => [`MFE_${m.name.toUpperCase()}_URL`, `http://localhost:${m.fesPort}`]),
    ),
  });
  await untilUp(`${router}/`);
});

test.afterAll(stopAll);

async function checkThemes(page: Page): Promise<void> {
  await expectNoAxeViolations(page);
  await page.getByRole('combobox', { name: 'Theme' }).selectOption('dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(await brandShade(page)).toBe(shadeIn(css));
  await expectNoAxeViolations(page);
}

test.describe('the Shell in a tenant brand', () => {
  test("the first HTML links the tenant's stylesheet, and no other brand", async ({ request }) => {
    const html = await (await request.get(`${router}/`)).text();
    const links = [
      ...html.matchAll(/<link rel="stylesheet" href="(\/brand\/[0-9a-f]{16}\.css)">/g),
    ];
    expect(links).toHaveLength(1);
    // In the head: it applies before the first paint, with or without JavaScript.
    const path = links[0]?.[1] ?? '';
    expect(html.indexOf(path)).toBeLessThan(html.indexOf('</head>'));
    expect(await (await request.get(`${router}${path}`)).text()).toBe(css);
  });

  test("every page shows the tenant's brand, in light and dark, with no violations", async ({
    page,
  }) => {
    const brandFiles: string[] = [];
    page.on('request', (req) => {
      const { pathname } = new URL(req.url());
      if (pathname.startsWith('/brand/')) brandFiles.push(pathname);
    });
    await page.goto(`${router}/`);
    await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();
    expect(await brandShade(page)).toBe(shadeIn(css));
    expect(shadeIn(css)).not.toBe(shadeIn(arun));
    expect(new Set(brandFiles).size).toBe(1);
    await checkThemes(page);
  });
});

for (const [index, mfe] of mfes.entries()) {
  const { name } = mfe;
  const stub = `http://localhost:${3810 + index}`;
  const devStub = `http://localhost:${3820 + index}`;
  const stubArgs = (port: string) => [
    'bin/shell-stub.js',
    '--name',
    name,
    '--mfe-url',
    `http://localhost:${mfe.fesPort}`,
    '--port',
    port,
    '--brand-name',
    tenant.name,
    '--brand-seed',
    tenant.seed,
  ];

  test.describe(`${name} in a tenant brand`, () => {
    test.skip(!mfe.available, `shop-${name} is not checked out next to shop-shell and built`);

    test.beforeAll(async () => {
      start(stubDir, {}, stubArgs(String(3810 + index)));
      await untilUp(`${stub}/${name}`);
    });

    test('integrated: follows the Shell brand in light and dark, with no violations', async ({
      page,
    }) => {
      await page.goto(`${router}/${name}`);
      await expect(page.locator('#mfe-root h1')).toBeVisible();
      expect(await brandShade(page)).toBe(shadeIn(css));
      await checkThemes(page);
    });

    test('standalone: looks as it does in the Shell in the same brand', async ({ page }) => {
      await page.goto(`${router}/${name}`);
      await expect(page.locator('#mfe-root h1')).toBeVisible();
      const inShell = await brand(page);
      await page.goto(`${stub}/${name}`);
      await expect(page.locator('#mfe-root h1')).toBeVisible();
      await expect.poll(() => brand(page)).toEqual(inShell);
      expect(await brandShade(page)).toBe(shadeIn(css));
      await checkThemes(page);
    });

    test('standalone in development mode: the same brand', async ({ page }) => {
      test.skip(!mfe.devMode, `shop-${name} has no standalone development mode`);
      start(stubDir, {}, [
        ...stubArgs(String(3820 + index)),
        '--dev',
        '--dev-root',
        `${mfe.dir}/client`,
      ]);
      await untilUp(`${devStub}/${name}`);
      await page.goto(`${devStub}/${name}`);
      await expect(page.locator('#mfe-root h1')).toBeVisible();
      expect(await brandShade(page)).toBe(shadeIn(css));
    });
  });
}

test.describe('bad brand settings', () => {
  const exitCode = (child: ReturnType<typeof start>) =>
    new Promise<number | null>((done) => child.once('exit', done));

  for (const env of [
    { BRAND_NAME: 'orga' },
    { BRAND_NAME: 'orga', BRAND_SEED: 'red' },
    { BRAND_NAME: 'Orga', BRAND_SEED: '#0284c7' },
  ]) {
    test(`stop the Shell FES at start: ${JSON.stringify(env)}`, async () => {
      const child = start(`${shellDir}/fes`, {
        PORT: '3802',
        BACKEND_URL: `http://localhost:${ports.backend}`,
        CLIENT_DIST: '../client/dist',
        ...env,
      });
      expect(await exitCode(child)).not.toBe(0);
    });
  }

  for (const flags of [
    ['--brand-name', 'orga'],
    ['--brand-name', 'orga', '--brand-seed', 'red'],
  ]) {
    test(`stop the stub at start: ${flags.join(' ')}`, async () => {
      const child = start(stubDir, {}, [
        'bin/shell-stub.js',
        '--name',
        'catalog',
        '--mfe-url',
        'http://localhost:3002',
        '--port',
        '3830',
        ...flags,
      ]);
      expect(await exitCode(child)).not.toBe(0);
    });
  }
});
