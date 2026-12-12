// MVP-3 phase 3, criterion 5: two tenants side by side (shop-mfe-platform's docker/tenant.sh), each with
// its own shop host, IdP host and Keycloak. A login on one is not a login on the other, and no cookie of
// one reaches the other's hosts. MVP-4 phase 2, criteria 6 and 7: each shows its own brand, from the
// first HTML, in the Shell and in every MFE, and loads no other brand.
//
//   E2E_TENANTS=1 E2E_BASE_URL=https://orga.shop.test E2E_TENANT_B_ORIGIN=https://orgb.shop.test \
//   E2E_TENANT_A_IDP=https://orga-idp.test E2E_TENANT_B_IDP=https://orgb-idp.test \
//   E2E_TENANT_A_PASSWORD=… E2E_TENANT_B_PASSWORD=… \
//   E2E_TENANT_A_BRAND=orga:#0284c7 E2E_TENANT_B_BRAND=orgb:#15803d pnpm test:e2e
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createBrand } from '@arun-dev/tokens/createBrand';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { mfes, origin } from '../mfes.js';
import { brandShade, shadeIn } from './helpers.js';

const required = (name: string) => {
  const value = process.env[name] ?? '';
  expect(value, name).not.toBe('');
  return value;
};

interface Tenant {
  origin: string;
  idp: string;
  password: string;
  /** Its brand stylesheet: createBrand() of its BRAND_NAME and BRAND_SEED, given as `name:#rrggbb`. */
  brand: string;
}

function brandOf(variable: string): string {
  const [name = '', seed = ''] = required(variable).split(':');
  return createBrand({ name, seed });
}

let a: Tenant;
let b: Tenant;

test.beforeAll(() => {
  a = {
    origin,
    idp: required('E2E_TENANT_A_IDP'),
    password: required('E2E_TENANT_A_PASSWORD'),
    brand: brandOf('E2E_TENANT_A_BRAND'),
  };
  b = {
    origin: required('E2E_TENANT_B_ORIGIN'),
    idp: required('E2E_TENANT_B_IDP'),
    password: required('E2E_TENANT_B_PASSWORD'),
    brand: brandOf('E2E_TENANT_B_BRAND'),
  };
});

const hostOf = (url: string) => new URL(url).hostname;

/** Opens the tenant's shop, logs in on its own IdP as alice, and waits to be back. */
async function login(page: Page, tenant: Tenant): Promise<void> {
  await page.goto(`${tenant.origin}/help`);
  await expect(page).toHaveURL(new RegExp(`^${tenant.idp}/`));
  await page.locator('#username').fill('alice');
  await page.locator('#password').fill(tenant.password);
  await page.locator('#kc-login').click();
  await expect(page).toHaveURL(`${tenant.origin}/help`);
  await expect(page.getByText('Alice Test')).toBeVisible();
}

/** Every cookie the browser would send to the tenant's shop or IdP. */
async function cookiesFor(context: BrowserContext, tenant: Tenant) {
  return context.cookies([
    tenant.origin,
    `${tenant.origin}/auth/logout`,
    `${tenant.origin}/auth/callback`,
    tenant.idp,
    `${tenant.idp}/realms/`,
  ]);
}

test('a login on one tenant is not a login on the other, and no cookie crosses over', async ({
  context,
}) => {
  const page = await context.newPage();
  await login(page, a);

  // Tenant A's cookies are host-only, on A's own hosts.
  const aCookies = await context.cookies();
  expect(aCookies.length).toBeGreaterThan(0);
  for (const cookie of aCookies) {
    expect([hostOf(a.origin), hostOf(a.idp)], cookie.name).toContain(cookie.domain);
  }
  // None of them would be sent to tenant B.
  expect(await cookiesFor(context, b)).toEqual([]);

  // Tenant B asks for its own login, on its own IdP.
  const other = await context.newPage();
  await other.goto(`${b.origin}/help`);
  await expect(other).toHaveURL(new RegExp(`^${b.idp}/`));
  expect((await other.request.get(`${b.origin}/api/shell/me`)).status()).toBe(401);

  // Logged in on both, each with its own session; ending B's leaves A's.
  await login(other, b);
  const bCookieNames = (await cookiesFor(context, b)).map((c) => `${c.domain} ${c.name}`);
  expect(
    bCookieNames.every((c) => c.startsWith(hostOf(b.origin)) || c.startsWith(hostOf(b.idp))),
  ).toBe(true);
  await other.getByRole('button', { name: 'Log out' }).click();
  await expect(other).toHaveURL(new RegExp(`^${b.idp}/`));
  expect((await page.request.get(`${a.origin}/api/shell/me`)).status()).toBe(200);
});

const arun = readFileSync(
  fileURLToPath(import.meta.resolve('@arun-dev/tokens/brands/arun')),
  'utf8',
);

for (const which of ['A', 'B'] as const) {
  test(`tenant ${which} shows its own brand from the first HTML, in the Shell and every MFE`, async ({
    page,
  }) => {
    const [tenant, other] = which === 'A' ? [a, b] : [b, a];
    expect(tenant.brand).not.toBe(other.brand);
    const brandFiles = new Set<string>();
    page.on('request', (req) => {
      const { pathname } = new URL(req.url());
      if (pathname.startsWith('/brand/')) brandFiles.add(req.url());
    });
    await login(page, tenant);

    // The first HTML links one brand stylesheet in its head, the tenant's: it applies before the first
    // paint, with or without JavaScript.
    const html = await (await page.request.get(`${tenant.origin}/help`)).text();
    const links = [
      ...html.matchAll(/<link rel="stylesheet" href="(\/brand\/[0-9a-f]{16}\.css)">/g),
    ];
    expect(links).toHaveLength(1);
    const path = links[0]?.[1] ?? '';
    expect(html.indexOf(path)).toBeLessThan(html.indexOf('</head>'));
    const css = await (await page.request.get(`${tenant.origin}${path}`)).text();
    expect(css).toBe(tenant.brand);
    expect(css).not.toBe(arun);

    expect(await brandShade(page)).toBe(shadeIn(tenant.brand));
    for (const { name } of mfes) {
      await page.goto(`${tenant.origin}/${name}`);
      await expect(page.locator('#mfe-root h1')).toBeVisible();
      expect(await brandShade(page), name).toBe(shadeIn(tenant.brand));
    }
    // Only its own brand was ever loaded.
    expect([...brandFiles]).toEqual([`${tenant.origin}${path}`]);
  });
}
