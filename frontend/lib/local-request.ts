// This dashboard runs without accounts and only accepts requests to loopback hosts.
// Next.js may normalize request.url to localhost even when the browser uses 127.0.0.1.
export function isLocalRequest(request: Request): boolean {
  try {
    const url = new URL(request.url);
    const host = request.headers.get('host');
    if (!host) return false;
    const actual = new URL(`${url.protocol}//${host}`);
    const localHosts = ['localhost', '127.0.0.1', '[::1]'];
    const origin = request.headers.get('origin');
    return localHosts.includes(url.hostname)
      && localHosts.includes(actual.hostname)
      && host === actual.host && actual.port === url.port
      && request.headers.get('sec-fetch-site') !== 'cross-site'
      && (!origin || origin === actual.origin);
  } catch {
    return false;
  }
}
