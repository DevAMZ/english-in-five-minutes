const base = (import.meta.env.VITE_API_BASE || '/api').replace(/\/$/, '');

export async function api(path, { method = 'GET', body, signal } = {}) {
  let response;
  try {
    response = await fetch(`${base}${path}`, {
      method,
      credentials: 'include',
      signal,
      headers: {
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('No se pudo conectar con el servidor. Inténtalo de nuevo.');
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && path !== '/auth/login')
      window.dispatchEvent(new Event('session-expired'));
    const error = new Error(data.message || 'No se pudo completar la solicitud.');
    error.status = response.status;
    error.type = data.type || 'REQUEST_ERROR';
    error.fields = data.fields || {};
    throw error;
  }
  return data;
}
