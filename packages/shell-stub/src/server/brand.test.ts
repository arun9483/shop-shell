import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createBrand } from '@arun-dev/tokens/createBrand';
import { describe, expect, it } from 'vitest';
import { resolveBrand } from './brand.js';

const arun = readFileSync(
  fileURLToPath(import.meta.resolve('@arun-dev/tokens/brands/arun')),
  'utf8',
);
const orga = { name: 'orga', seed: '#0284c7' };

describe('resolveBrand (MVP-4)', () => {
  it('uses the published arun brand, unchanged, when no brand is given', () => {
    expect(resolveBrand({}, {}).css).toBe(arun);
  });

  it("uses createBrand()'s output for the flags", () => {
    expect(resolveBrand(orga, {}).css).toBe(createBrand(orga));
  });

  it('lets SHELL_STUB_BRAND_NAME and SHELL_STUB_BRAND_SEED override the flags', () => {
    const env = { SHELL_STUB_BRAND_NAME: 'orgb', SHELL_STUB_BRAND_SEED: '#15803d' };
    expect(resolveBrand(orga, env).css).toBe(createBrand({ name: 'orgb', seed: '#15803d' }));
  });

  it('gives the path and link the Shell FES gives for the same brand', () => {
    const brand = resolveBrand(orga, {});
    expect(brand.path).toMatch(/^\/brand\/[0-9a-f]{16}\.css$/);
    expect(brand.link).toBe(`<link rel="stylesheet" href="${brand.path}">`);
    expect(resolveBrand({}, {}).path).not.toBe(brand.path);
  });

  it.each([{ name: 'orga' }, { seed: '#0284c7' }])('refuses only one of the two: %o', (flags) => {
    expect(() => resolveBrand(flags, {})).toThrow('must be given together');
  });

  it.each(['red', '#12', '#12345g', '0284c7'])('refuses the seed "%s"', (seed) => {
    expect(() => resolveBrand({ name: 'orga', seed }, {})).toThrow(
      `--brand-seed (or SHELL_STUB_BRAND_SEED) must be #rrggbb, got "${seed}"`,
    );
  });

  it.each(['Orga', 'x */ :root{--a:1} /*', 'a'.repeat(33)])('refuses the name "%s"', (name) => {
    expect(() => resolveBrand({ name, seed: '#0284c7' }, {})).toThrow(
      `--brand-name (or SHELL_STUB_BRAND_NAME) must be [a-z][a-z0-9-]*, at most 32 characters, got "${name}"`,
    );
  });
});
