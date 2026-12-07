/** The editor's API (api.mjs, under /editor/api). Every request carries the header writes need. A
    File (a recording) is sent as its bytes, any other body as JSON. */
export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const { method = 'GET', body } = init;
  const raw = body instanceof Blob;
  const res = await fetch(`/editor/api${path}`, {
    method,
    headers: {
      'X-Blog-Editor': '1',
      ...(body !== undefined && { 'Content-Type': raw ? 'application/octet-stream' : 'application/json' }),
    },
    body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? res.statusText);
  return data as T;
}
