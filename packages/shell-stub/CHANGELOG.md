# @arun-shop/shell-stub

## 0.4.0

### Minor Changes

- 3df47c5: Run an MFE in a tenant's brand (MVP-4): `--brand-name` and `--brand-seed` (or `SHELL_STUB_BRAND_NAME` and `SHELL_STUB_BRAND_SEED`) give the brand the Shell FES makes from a tenant's `BRAND_NAME` and `BRAND_SEED`, with `createBrand()` from `@arun-dev/tokens`. The page links it as `/brand/<hash>.css`, as in the Shell. With neither, the stub uses the `arun` brand, as before. Both must be given together; a name outside `[a-z][a-z0-9-]*` (at most 32 characters) or a seed that is not `#rrggbb` stops the stub at start. `@arun-dev/tokens` is now a dependency.

## 0.3.1

### Patch Changes

- 032314e: The theme switcher's storage and the page's no-flash script come from `@arun-dev/client`; same key (`shop-theme`) and behaviour.

## 0.3.0

### Minor Changes

- 7bf5141: Add the Shell's theme switcher (light, dark or system) to the stub page, so an MFE can be checked in every theme standalone. The choice is kept for the next visit and applied before the first paint.

## 0.2.0

### Minor Changes

- 3e78614: Add `--dev`: development mode with HMR. The stub runs the MFE's own Vite (from its `node_modules`, with
  its `vite.config.ts`) inside its own process, so the MFE's source is served on the stub's origin with HMR
  and React Fast Refresh; the API still goes to the FES. `--dev-root` names the MFE's Vite project
  (default `client`) and `--dev-entry` its source entry (default `src/entry.tsx`). Without `--dev`,
  nothing changes.

  Ports: a port in use is now a clear message instead of a stack trace, `--port 0` picks any free port,
  and `SHELL_STUB_PORT` / `SHELL_STUB_MFE_URL` override the flags for other ports on one machine. An MFE
  URL must start with `http://` or `https://`.

## 0.1.2

### Patch Changes

- b30192d: Released with changesets and npm trusted publishing from `release.yml`, as in arun-design-system.
