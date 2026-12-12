import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createBrand } from '@arun-dev/tokens/createBrand';

/** The page's brand stylesheet (MVP-4): its CSS, its content-hashed path and the tag for the page. */
export interface Brand {
  css: string;
  /** `/brand/<hash>.css`: a new brand is a new path, so no cache serves the old one. */
  path: string;
  link: string;
}

const NAME = /^[a-z][a-z0-9-]{0,31}$/;
const SEED = /^#[0-9a-fA-F]{6}$/;

function served(css: string): Brand {
  const path = `/brand/${createHash('sha256').update(css).digest('hex').slice(0, 16)}.css`;
  return { css, path, link: `<link rel="stylesheet" href="${path}">` };
}

/**
 * The tenant's brand from `BRAND_NAME` and `BRAND_SEED`: neither set gives the published `arun` brand,
 * unchanged; both give `createBrand()`'s output. createBrand() expects trusted input and does not check
 * it, and these values end up in CSS, so anything else throws and the FES does not start.
 */
export function brandFromEnv(env: NodeJS.ProcessEnv = process.env): Brand {
  const name = env.BRAND_NAME || undefined;
  const seed = env.BRAND_SEED || undefined;
  if (!name && !seed) {
    const arun = fileURLToPath(import.meta.resolve('@arun-dev/tokens/brands/arun'));
    return served(readFileSync(arun, 'utf8'));
  }
  if (!name || !seed) throw new Error('BRAND_NAME and BRAND_SEED must be set together, or neither');
  if (!NAME.test(name)) {
    throw new Error(`BRAND_NAME must be [a-z][a-z0-9-]*, at most 32 characters, got "${name}"`);
  }
  if (!SEED.test(seed)) throw new Error(`BRAND_SEED must be #rrggbb, got "${seed}"`);
  return served(createBrand({ name, seed }));
}
