import { api } from './api';

let pending;
export function prepareGoogleLogin() {
  // Comparte la petición entre montajes de React. No se aborta al desmontar:
  // el navegador debe recibir la cookie que liga el desafío a este dispositivo.
  if (!pending)
    pending = api('/auth/google/challenge', { method: 'POST', body: { purpose: 'login' } }).finally(
      () => {
        pending = null;
      },
    );
  return pending;
}
