// Precarga exclusiva del ejecutor de pruebas locales. Nunca se importa en el API.
const originalFetch = globalThis.fetch;
globalThis.fetch = (input, options) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
    throw new Error('Las pruebas locales bloquearon una petición HTTP externa.');
  return originalFetch(input, { ...options, redirect: 'error' });
};
