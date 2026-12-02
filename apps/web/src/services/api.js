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

export async function downloadPdf(path, filename) {
  let response;
  try {
    response = await fetch(`${base}${path}`, {
      credentials: 'include',
      headers: { Accept: 'application/pdf' },
    });
  } catch {
    throw new Error('No se pudo conectar con el servidor para descargar el PDF.');
  }
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    if (response.status === 401) window.dispatchEvent(new Event('session-expired'));
    const error = new Error(data.message || 'No se pudo descargar el documento.');
    error.status = response.status;
    throw error;
  }
  if (!response.headers.get('content-type')?.startsWith('application/pdf'))
    throw new Error('El servidor no devolvió un PDF válido.');
  const blob = await response.blob();
  if (!blob.size || blob.size > 2 * 1024 * 1024) throw new Error('El tamaño del PDF no es válido.');
  const url = URL.createObjectURL(blob),
    link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
