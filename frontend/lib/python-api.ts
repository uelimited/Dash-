import { authorizeHostedRequest, hostedAccessEnabled } from '@/lib/hosted-access';
import { isLocalRequest } from '@/lib/local-request';

function acceptsGzip(request: Request) {
  return (request.headers.get('accept-encoding') ?? '').split(',').some(value => {
    const [encoding, ...parameters] = value.trim().toLowerCase().split(';');
    const quality = parameters.map(parameter => parameter.trim()).find(parameter => parameter.startsWith('q='));
    return encoding === 'gzip' && (quality === undefined || Number(quality.slice(2)) > 0);
  });
}

export async function forwardToPython(request: Request, route: 'workspace' | 'tds-import' | 'project-documents' | 'drawing-files' | 'employee-directory' | `trackers/${'tds' | 'procurement' | 'drawing' | 'wms'}`) {
  const error = (message: string, status: number) => Response.json({ error: message }, {
    status, headers: { 'Cache-Control': 'private, no-store' },
  });
  if (hostedAccessEnabled()) {
    const denied = await authorizeHostedRequest(request);
    if (denied) return denied;
  } else if (!isLocalRequest(request)) {
    return error('Request origin is not allowed.', 403);
  }

  const headers = new Headers();
  for (const key of ['content-type', 'x-dash-request', 'x-dash-preview-digest', 'x-dash-preview-version', 'x-dash-preview-selection']) {
    const value = request.headers.get(key);
    if (value !== null) headers.set(key, value);
  }
  let body: Uint8Array<ArrayBuffer> | undefined;
  if (request.method !== 'GET' && (route !== 'project-documents' || request.method !== 'DELETE')) {
    const reader = request.body?.getReader();
    if (!reader) return error('Missing request body.', 400);
    const limit = route === 'workspace' ? 20 : route === 'project-documents' ? 10 : 5;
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
  const backendUrl = process.env.DASH_BACKEND_URL;
  const backendToken = process.env.DASH_BACKEND_TOKEN;
  try {
    let endpoint: URL;
    if (backendUrl) {
      endpoint = new URL('/api/index', backendUrl);
      if (endpoint.protocol !== 'https:' || !backendToken) return error('Hosted Python backend is not configured.', 503);
      headers.set('Authorization', `Bearer ${backendToken}`);
      headers.set('X-Dash-Route', `/api/${route}`);
    } else {
      if (!/^\d{1,5}$/.test(port)) return error('Invalid Python backend port.', 503);
      endpoint = new URL(`http://127.0.0.1:${port}/api/${route}`);
    }
    endpoint.search = new URL(request.url).search;
    const upstream = await fetch(endpoint, {
      method: request.method, headers, body, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(55_000),
    });
    const responseHeaders = new Headers();
    for (const key of ['cache-control', 'content-type', 'content-disposition', 'x-content-type-options']) {
      const value = upstream.headers.get(key);
      if (value !== null) responseHeaders.set(key, value);
    }
    let responseBody = upstream.body;
    if ((route === 'workspace' || route.startsWith('trackers/')) && responseBody && upstream.ok) {
      responseHeaders.set('Vary', 'Accept-Encoding');
      if (acceptsGzip(request)) {
        responseHeaders.set('Content-Encoding', 'gzip');
        responseBody = responseBody.pipeThrough(new CompressionStream('gzip'));
      }
    }
    return new Response(responseBody, { status: upstream.status, headers: responseHeaders });
  } catch {
    return error('The Python backend is unavailable.', 503);
  }
}
