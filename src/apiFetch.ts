export function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  let token = '';
  try {
    token = sessionStorage.getItem('kle_session_token') || '';
  } catch {
    // Ignore unavailable sessionStorage.
  }

  const headers = new Headers(init?.headers);
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  return window.fetch(input, { ...init, headers });
}
