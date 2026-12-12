import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createBrand } from '@arun-dev/tokens/createBrand';
import { describe, expect, it } from 'vitest';
import { brandFromEnv } from './brand.js';

const arun = readFileSync(
  fileURLToPath(import.meta.resolve('@arun-dev/tokens/brands/arun')),
  'utf8',
);

describe('brandFromEnv (MVP-4)', () => {
  it('serves the published arun brand, unchanged, when neither setting is set', () => {
    for (const env of [{}, { BRAND_NAME: '', BRAND_SEED: '' }]) {
      expect(brandFromEnv(env).css).toBe(arun);
    }
  });

  it("serves createBrand()'s output for the tenant's name and seed", () => {
    const brand = brandFromEnv({ BRAND_NAME: 'orga', BRAND_SEED: '#0284c7' });
    expect(brand.css).toBe(createBrand({ name: 'orga', seed: '#0284c7' }));
    expect(brand.css).not.toBe(arun);
  });

  it('gives a content-hashed path and a stylesheet link to it', () => {
    const brand = brandFromEnv({ BRAND_NAME: 'orga', BRAND_SEED: '#0284c7' });
    expect(brand.path).toMatch(/^\/brand\/[0-9a-f]{16}\.css$/);
    expect(brand.link).toBe(`<link rel="stylesheet" href="${brand.path}">`);
    expect(brandFromEnv({ BRAND_NAME: 'orga', BRAND_SEED: '#0284c7' }).path).toBe(brand.path);
    expect(brandFromEnv({ BRAND_NAME: 'orgb', BRAND_SEED: '#15803d' }).path).not.toBe(brand.path);
    expect(brandFromEnv({}).path).not.toBe(brand.path);
  });

  it.each([{ BRAND_NAME: 'orga' }, { BRAND_SEED: '#0284c7' }])(
    'refuses only one of the two settings: %o',
    (env) => {
      expect(() => brandFromEnv(env)).toThrow('BRAND_NAME and BRAND_SEED must be set together');
    },
  );

  it.each(['red', '#12', '#0284c', '#0284c7a', '#12345g', '0284c7', ' #0284c7'])(
    'refuses the seed "%s"',
    (seed) => {
      expect(() => brandFromEnv({ BRAND_NAME: 'orga', BRAND_SEED: seed })).toThrow(
        `BRAND_SEED must be #rrggbb, got "${seed}"`,
      );
    },
  );

  it.each(['Orga', '1orga', 'org_a', 'x */ :root{--a:1} /*', '-orga', 'a'.repeat(33)])(
    'refuses the name "%s"',
    (name) => {
      expect(() => brandFromEnv({ BRAND_NAME: name, BRAND_SEED: '#0284c7' })).toThrow(
        `BRAND_NAME must be [a-z][a-z0-9-]*, at most 32 characters, got "${name}"`,
      );
    },
  );

  it('accepts a name of 32 characters and an upper-case seed', () => {
    expect(() =>
      brandFromEnv({ BRAND_NAME: `a${'1'.repeat(31)}`, BRAND_SEED: '#0284C7' }),
    ).not.toThrow();
  });
});
