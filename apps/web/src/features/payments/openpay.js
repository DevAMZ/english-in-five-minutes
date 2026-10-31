let scripts;
function loadScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = resolve;
    script.onerror = () => {
      script.remove();
      reject(
        new Error('No se pudo cargar Openpay. Revisa tu conexión y vuelve a abrir el checkout.'),
      );
    };
    document.head.appendChild(script);
  });
}
export async function loadOpenpay(settings) {
  if (!settings.enabled || !settings.sandbox)
    throw new Error('Los pagos de prueba aún no están configurados.');
  if (!scripts) {
    scripts = loadScript('https://resources.openpay.mx/lib/openpay-js/1.2.38/openpay.v1.min.js')
      .then(() =>
        loadScript(
          'https://resources.openpay.mx/lib/openpay-data-js/1.2.38/openpay-data.v1.min.js',
        ),
      )
      .catch((error) => {
        scripts = null;
        throw error;
      });
  }
  await scripts;
  const provider = window.OpenPay;
  provider.setId(settings.merchantId);
  provider.setApiKey(settings.publicKey);
  provider.setSandboxMode(true);
  return provider;
}
export function tokenize(provider, card) {
  return new Promise((resolve, reject) => {
    provider.token.create(
      card,
      (response) => resolve(response.data.id),
      () => {
        reject(
          new Error(
            'Openpay no pudo validar la tarjeta de prueba. Revisa sus datos e inténtalo nuevamente.',
          ),
        );
      },
    );
  });
}
