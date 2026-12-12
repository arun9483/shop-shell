import { type ChildProcess, spawn } from 'node:child_process';
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

/** Records the path of every script the page loads, from now on. */
export function scripts(page: Page): string[] {
  const paths: string[] = [];
  page.on('request', (req) => {
    if (req.resourceType() === 'script') paths.push(new URL(req.url()).pathname);
  });
  return paths;
}

/** Records the origin of every request except the New Relic browser agent's own endpoints. */
export function origins(page: Page): Set<string> {
  const seen = new Set<string>();
  page.on('request', (req) => {
    const { origin, hostname } = new URL(req.url());
    if (!hostname.endsWith('.nr-data.net')) seen.add(origin);
  });
  return seen;
}

export async function expectNoAxeViolations(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations).toEqual([]);
}

export const traceparent = '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01';
export const traceId = '0af7651916cd43dd8448eb211c80319c';

const children: ChildProcess[] = [];

/**
 * Starts a built server (`dist/index.js` in `cwd`, or `args`) with New Relic off, for a test's own
 * use.
 */
export function start(
  cwd: string,
  env: Record<string, string>,
  args: readonly string[] = ['dist/index.js'],
): ChildProcess {
  const child = spawn(process.execPath, ['--enable-source-maps', ...args], {
    cwd,
    env: {
      ...process.env,
      NEW_RELIC_ENABLED: 'false',
      NEW_RELIC_NO_CONFIG_FILE: 'true',
      NEW_RELIC_LOG: 'stdout',
      ...env,
    },
    stdio: 'ignore',
  });
  children.push(child);
  return child;
}

/** Stops every server `start` started; use as `test.afterAll(stopAll)`. */
export function stopAll(): void {
  for (const child of children.splice(0)) child.kill();
}

/** Waits until `url` answers 2xx. */
export async function untilUp(url: string): Promise<void> {
  for (let attempt = 0; attempt < 50; attempt++) {
    const ok = await fetch(url).then(
      (res) => res.ok,
      () => false,
    );
    if (ok) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`${url} did not start`);
}

/** The brand values a page resolves: font, accent colour and link colour. */
export function brand(page: Page) {
  return page.evaluate(() => {
    const probe = document.createElement('a');
    probe.className = 'link';
    document.body.append(probe);
    const values = {
      font: getComputedStyle(document.body).fontFamily.split(',')[0],
      accent: getComputedStyle(document.documentElement).getPropertyValue('--color-text-accent'),
      link: getComputedStyle(probe).color,
      interLoaded: [...document.fonts].some((f) => f.family === 'Inter' && f.status === 'loaded'),
    };
    probe.remove();
    return values;
  });
}

/** A brand palette shade on the page's `:root`, e.g. `700`, as `#rrggbb` (MVP-4). */
export function brandShade(page: Page, shade = 700): Promise<string> {
  return page.evaluate(
    (s) => getComputedStyle(document.documentElement).getPropertyValue(`--color-brand-${s}`).trim(),
    shade,
  );
}

/** The same shade in a brand stylesheet's `:root`. */
export function shadeIn(css: string, shade = 700): string {
  const found = new RegExp(`--color-brand-${shade}: (#[0-9a-f]{6});`).exec(css)?.[1];
  if (!found) throw new Error(`No --color-brand-${shade} in the stylesheet`);
  return found;
}
