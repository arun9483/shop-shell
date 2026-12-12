---
'@arun-shop/shell-stub': minor
---

Run an MFE in a tenant's brand (MVP-4): `--brand-name` and `--brand-seed` (or `SHELL_STUB_BRAND_NAME` and `SHELL_STUB_BRAND_SEED`) give the brand the Shell FES makes from a tenant's `BRAND_NAME` and `BRAND_SEED`, with `createBrand()` from `@arun-dev/tokens`. The page links it as `/brand/<hash>.css`, as in the Shell. With neither, the stub uses the `arun` brand, as before. Both must be given together; a name outside `[a-z][a-z0-9-]*` (at most 32 characters) or a seed that is not `#rrggbb` stops the stub at start. `@arun-dev/tokens` is now a dependency.
