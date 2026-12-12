import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createBrand } from '@arun-dev/tokens/createBrand';

/** The page's brand stylesheet (MVP-4): its CSS, its content-hashed path and the tag for the page. */
export interface Brand {
  css: string;
  /** `/brand/<hash>.css`, as the Shell FES serves it. */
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
 * The brand to run the MFE in, as the Shell FES makes it from a tenant's BRAND_NAME and BRAND_SEED:
 * from SHELL_STUB_BRAND_NAME and SHELL_STUB_BRAND_SEED if set, else from the flags. Neither gives the
 * published `arun` brand, unchanged; both give `createBrand()`'s output. createBrand() does not check
 * its input, which ends up in CSS, so anything else throws and the stub does not start.
 */
export function resolveBrand(
  flags: { name?: string | undefined; seed?: string | undefined },
  env: NodeJS.ProcessEnv,
): Brand {
  const name = env.SHELL_STUB_BRAND_NAME || flags.name || undefined;
  const seed = env.SHELL_STUB_BRAND_SEED || flags.seed || undefined;
  if (!name && !seed) {
    const arun = fileURLToPath(import.meta.resolve('@arun-dev/tokens/brands/arun'));
    return served(readFileSync(arun, 'utf8'));
  }
  if (!name || !seed) {
    throw new Error('shell-stub: --brand-name and --brand-seed must be given together, or neither');
  }
  if (!NAME.test(name)) {
    throw new Error(
      `shell-stub: --brand-name (or SHELL_STUB_BRAND_NAME) must be [a-z][a-z0-9-]*, at most 32 characters, got "${name}"`,
    );
  }
  if (!SEED.test(seed)) {
    throw new Error(
      `shell-stub: --brand-seed (or SHELL_STUB_BRAND_SEED) must be #rrggbb, got "${seed}"`,
    );
  }
  return served(createBrand({ name, seed }));
}
