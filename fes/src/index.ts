import { resolve } from 'node:path';
import {
  connectIdp,
  cookieSealer,
  fesGate,
  oidcSettingsFromEnv,
  loginRoutes,
} from '@arun-dev/server/auth';
import { keycloakAdapter } from '@arun-dev/server/auth/keycloak';
import { backendAuth, closeOnSignal, readVersion, requiredEnv } from '@arun-dev/server/http';
import { createApp, type FesAuth } from './app.js';
import { brandFromEnv } from './brand.js';
import { publicConfig } from './public-config.js';

const port = Number(process.env.PORT ?? 3001);
const backendUrl = process.env.BACKEND_URL ?? 'http://localhost:4001';
const clientDist = resolve(process.env.CLIENT_DIST ?? '../client/dist');
const backendTimeoutMs = Number(process.env.BACKEND_TIMEOUT_MS ?? 3000);

// Login (MVP-2) is off unless AUTH_ENABLED=true.
function login(): FesAuth | undefined {
  const settings = oidcSettingsFromEnv();
  if (!settings) return undefined;
  const { idp, adapter } = connectIdp(settings, { keycloak: keycloakAdapter });
  const gate = fesGate({
    idp,
    adapter,
    // The Shell FES logs users in as its own client, so it accepts that client's tokens.
    loginClientId: requiredEnv('OIDC_CLIENT_ID'),
    backendUrl,
    // The backend's client at the IdP: its name in a token's aud.
    backendAudience: process.env.BACKEND_AUDIENCE ?? 'shell-backend',
    backendTimeoutMs,
  });
  const routes = loginRoutes({
    idp,
    adapter,
    publicOrigin: requiredEnv('PUBLIC_ORIGIN'),
    sealer: cookieSealer(requiredEnv('AUTH_COOKIE_KEY')),
  });
  return { login: routes, page: gate.page, api: gate.api };
}

// The tenant's brand (MVP-4), checked first: bad brand settings stop the FES before it listens.
const brand = brandFromEnv();
const auth = login();
const server = createApp({
  brand,
  backendUrl,
  clientDist,
  version: readVersion(import.meta.dirname),
  backendTimeoutMs,
  // BACKEND_AUTH=google on Cloud Run, where the backend is private.
  backendHeaders: backendAuth(process.env.BACKEND_AUTH, backendUrl),
  ...(auth ? { auth } : {}),
  pageConfig: publicConfig(),
}).listen(port, () => {
  console.log(`shell FES on http://localhost:${port}${auth ? ' (login on)' : ''}`);
});
closeOnSignal(server);
