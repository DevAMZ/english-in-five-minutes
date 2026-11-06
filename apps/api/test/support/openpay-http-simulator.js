import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { createOpenpayClient } from '../../src/lib/openpay.js';

// Respuestas de prueba con el contrato de cargos Openpay. No simula un banco real.
export async function openpayHttpSimulator() {
  const settings = {
    sandbox: true,
    merchantId: 'm1234567890123456789',
    publicKey: 'pk_abcd1234',
    privateKey: 'sk_abcd1234',
  };
  const charges = new Map(),
    events = [],
    errors = [];
  const control = { loseNextCreationResponse: false, failReads: false };
  const prefix = `/v1/${settings.merchantId}/charges`;
  const json = (res, status, body) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(body));
  };
  const server = createServer(async (req, res) => {
    try {
      assert.equal(
        req.headers.authorization,
        `Basic ${Buffer.from(settings.privateKey + ':').toString('base64')}`,
      );
      const url = new URL(req.url, 'http://127.0.0.1');
      if (req.method === 'POST' && url.pathname === prefix) {
        let raw = '';
        for await (const chunk of req) {
          raw += chunk;
          assert.ok(raw.length <= 65536);
        }
        const body = JSON.parse(raw);
        assert.ok(['store', 'bank_account'].includes(body.method));
        assert.equal(body.currency, 'MXN');
        assert.equal(body.amount, 1299.99);
        assert.equal(body.source_id, undefined);
        assert.equal(body.device_session_id, undefined);
        assert.match(body.due_date, /Z$/);
        assert.ok(!['card_number', 'cvv', 'cvv2'].some((key) => Object.hasOwn(body, key)));
        assert.ok(![...charges.values()].some((charge) => charge.order_id === body.order_id));
        const id = `tr${randomBytes(9).toString('hex')}`;
        const reference = `REF${id.slice(2)}`;
        const charge = {
          id,
          order_id: body.order_id,
          method: body.method,
          operation_type: 'in',
          transaction_type: 'charge',
          amount: body.amount,
          currency: body.currency,
          status: 'in_progress',
          due_date: body.due_date,
          payment_method:
            body.method === 'store'
              ? { reference, barcode_url: `https://sandbox-api.openpay.mx/barcode/${reference}` }
              : { name: reference, clabe: '012914002014112176', bank: 'Banco de prueba ✨' },
        };
        charges.set(id, charge);
        events.push({ operation: 'create', id, method: body.method });
        if (control.loseNextCreationResponse) {
          control.loseNextCreationResponse = false;
          res.destroy();
        } else json(res, 200, charge);
      } else if (req.method === 'GET' && url.pathname === prefix) {
        events.push({ operation: 'find' });
        json(
          res,
          200,
          [...charges.values()].filter(
            (charge) => charge.order_id === url.searchParams.get('order_id'),
          ),
        );
      } else if (req.method === 'GET' && url.pathname.startsWith(prefix + '/')) {
        const id = url.pathname.slice(prefix.length + 1);
        events.push({ operation: 'get', id });
        if (control.failReads) {
          res.writeHead(503, { 'Content-Type': 'text/html' });
          res.end('<h1>Servicio de prueba no disponible</h1>');
        } else if (charges.has(id)) json(res, 200, charges.get(id));
        else json(res, 404, { error_code: 1005 });
      } else json(res, 501, { error_code: 1004 });
    } catch (error) {
      errors.push(error.message);
      json(res, 500, { error_code: 1000 });
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const client = createOpenpayClient(settings, (target, options) => {
    const url = new URL(target);
    assert.equal(url.origin, 'https://sandbox-api.openpay.mx');
    assert.ok(url.pathname === prefix || url.pathname.startsWith(prefix + '/'));
    // Solo el adaptador de pruebas cambia el destino; el cliente productivo no cambia.
    return fetch(base + url.pathname + url.search, options);
  });
  return {
    client,
    charges,
    events,
    errors,
    control,
    set(id, changes) {
      assert.ok(charges.has(id));
      Object.assign(charges.get(id), changes);
    },
    async close() {
      await new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeAllConnections();
      });
    },
  };
}
