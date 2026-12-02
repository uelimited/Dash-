import { isLocalRequest } from '@/lib/local-request';

export async function forwardToPython(request: Request, route: 'workspace' | 'tds-import') {
  const error = (message: string, status: number) => Response.json({ error: message }, {
    status, headers: { 'Cache-Control': 'private, no-store' },
  });
  if (!isLocalRequest(request)) return error('Request origin is not allowed.', 403);

  const headers = new Headers();
  for (const key of ['content-type', 'x-dash-request', 'x-dash-preview-digest', 'x-dash-preview-version', 'x-dash-preview-selection']) {
    const value = request.headers.get(key);
    if (value !== null) headers.set(key, value);
  }
  let body: Uint8Array<ArrayBuffer> | undefined;
  if (request.method !== 'GET') {
    const reader = request.body?.getReader();
    if (!reader) return error('Missing request body.', 400);
    const limit = route === 'workspace' ? 20 : 5;
    let size = 0;
    const chunks: Uint8Array[] = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit * 1024 * 1024) {
        await reader.cancel();
        return error(`Request is larger than ${limit} MB.`, 413);
      }
      chunks.push(value);
    }
    if (!size) return error('Missing request body.', 400);
    body = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      body.set(chunk, offset);
      offset += chunk.length;
    }
  }
  const port = process.env.DASH_BACKEND_PORT || '3300';
  if (!/^\d{1,5}$/.test(port)) return error('Invalid Python backend port.', 503);
  try {
    const upstream = await fetch(`http://127.0.0.1:${port}/api/${route}${new URL(request.url).search}`, {
      method: request.method, headers, body, cache: 'no-store', signal: AbortSignal.timeout(55_000),
    });
    const responseHeaders = new Headers();
    for (const key of ['cache-control', 'content-type', 'content-disposition', 'x-content-type-options']) {
      const value = upstream.headers.get(key);
      if (value !== null) responseHeaders.set(key, value);
    }
    return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
  } catch {
    return error('The local Python backend is unavailable. Restart Dash and try again.', 503);
  }
}
