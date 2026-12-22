export function hostedAccessEnabled(): boolean {
  return process.env.DASH_CONTAINER === '1' || process.env.RENDER === 'true' || Boolean(process.env.DASH_PUBLIC_ORIGIN);
}

export async function authorizeHostedRequest(request: Request): Promise<Response | null> {
  const origin = process.env.DASH_PUBLIC_ORIGIN || process.env.RENDER_EXTERNAL_URL;
  const username = process.env.DASH_AUTH_USERNAME;
  const password = process.env.DASH_AUTH_PASSWORD;
  const headers = { 'Cache-Control': 'private, no-store' };

  if (!origin || !username || username.includes(':') || !password || password.length < 16) {
    return new Response('Dash sign-in is not configured.', { status: 503, headers });
  }

  let publicUrl: URL;
  try {
    publicUrl = new URL(origin);
  } catch {
    return new Response('Dash public URL is invalid.', { status: 503, headers });
  }

  const host = request.headers.get('host');
  const allowedHosts = [publicUrl.host];
  if (process.env.DASH_CONTAINER === '1') {
    for (const vercelHost of [process.env.VERCEL_BRANCH_URL, process.env.VERCEL_URL]) {
      if (vercelHost && /^[a-z0-9][a-z0-9-]*\.vercel\.app$/i.test(vercelHost)) {
        allowedHosts.push(vercelHost.toLowerCase());
      }
    }
  }
  const expectedOrigin = host && allowedHosts.includes(host) ? `https://${host}` : null;
  const requestOrigin = request.headers.get('origin');
  const safeMethod = request.method === 'GET' || request.method === 'HEAD';
  const crossSite = request.headers.get('sec-fetch-site') === 'cross-site';
  const pageNavigation = request.method === 'GET' && requestOrigin === null &&
    request.headers.get('sec-fetch-mode') === 'navigate' &&
    request.headers.get('sec-fetch-dest') === 'document' &&
    !/^\/(?:api|dash-api)(?:\/|$)/.test(new URL(request.url).pathname);
  if (
    publicUrl.protocol !== 'https:' ||
    !expectedOrigin ||
    (crossSite && !pageNavigation) ||
    (requestOrigin !== null && requestOrigin !== expectedOrigin) ||
    (!safeMethod && requestOrigin !== expectedOrigin)
  ) {
    return new Response('Request origin is not allowed.', { status: 403, headers });
  }

  if (await hasHostedOwnerAccess(request) || await matchesCredentials(request, username, password)) return null;

  return new Response('Sign in to Dash.', {
    status: 401,
    headers: { ...headers, 'WWW-Authenticate': 'Basic realm="Dash", charset="UTF-8"' },
  });
}

export async function hasHostedOwnerAccess(request: Request): Promise<boolean> {
  const username = process.env.DASH_OWNER_USERNAME;
  const password = process.env.DASH_OWNER_PASSWORD;
  if (!hostedAccessEnabled() || !username || username.includes(':') ||
      username === process.env.DASH_AUTH_USERNAME || !password || password.length < 16 ||
      password === process.env.DASH_AUTH_PASSWORD) return false;
  return matchesCredentials(request, username, password);
}

async function matchesCredentials(request: Request, username: string, password: string): Promise<boolean> {
  const authorization = request.headers.get('authorization');
  if (authorization?.startsWith('Basic ')) {
    try {
      const supplied = Uint8Array.from(atob(authorization.slice(6)), character => character.charCodeAt(0));
      const encoder = new TextEncoder();
      const expected = encoder.encode(username + ':' + password);
      const [left, right] = await Promise.all([
        crypto.subtle.digest('SHA-256', supplied),
        crypto.subtle.digest('SHA-256', expected),
      ]);
      const actual = new Uint8Array(left);
      const target = new Uint8Array(right);
      let difference = 0;
      for (let index = 0; index < target.length; index++) {
        difference |= actual[index] ^ target[index];
      }
      if (difference === 0) return true;
    } catch {
      // Invalid credentials receive the same challenge as missing credentials.
    }
  }

  return false;
}
