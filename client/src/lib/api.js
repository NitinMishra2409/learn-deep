// Shared API client. Every screen talks to the server through these helpers so
// error handling is uniform: failures throw ApiError carrying the HTTP status and
// the parsed JSON body (e.g. `body.activeSession` on a 409 from POST /api/sessions).
//
//   const { tracks } = await api.get('/api/tracks');
//   await api.post('/api/sessions', { track: 'dsa', kind: 'full' });
//   await api.patch(`/api/problems/${id}/attempts/${attemptId}`, { firstIdea });
//
// Paths are absolute server paths and never carry the SPA base: the API always lives at /api.

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.error ?? `Request failed (${status})`);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

async function request(method, path, body, { signal, keepalive } = {}) {
  let res;
  try {
    res = await fetch(path, {
      method,
      signal,
      keepalive,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError(0, { error: 'Could not reach the server. Is it running?' });
  }
  const text = await res.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

export const api = {
  get: (path, options) => request('GET', path, undefined, options),
  post: (path, body, options) => request('POST', path, body ?? {}, options),
  patch: (path, body, options) => request('PATCH', path, body, options),
  put: (path, body, options) => request('PUT', path, body, options),
};
