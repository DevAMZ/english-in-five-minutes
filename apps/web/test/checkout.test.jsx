import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import AppTheme from '../src/theme';
import CheckoutPage from '../src/features/payments/CheckoutPage';

const mocks = vi.hoisted(() => ({ api: vi.fn(), tokenize: vi.fn() }));
vi.mock('../src/services/api', () => ({ api: mocks.api }));
vi.mock('../src/features/payments/openpay', () => ({
  loadOpenpay: vi.fn(async () => ({
    deviceData: { setup: () => 'a'.repeat(32) },
    card: {
      cardType: (value) => (/^3[47]/.test(value) ? 'american express' : 'visa'),
      validateCardNumber: () => true,
      validateExpiry: () => true,
      validateCVC: () => true,
    },
  })),
  tokenize: mocks.tokenize,
}));

function mount() {
  return render(
    <AppTheme>
      <MemoryRouter initialEntries={['/checkout/1']}>
        <Routes>
          <Route path="/checkout/:id" element={<CheckoutPage />} />
          <Route path="/pagos/:id" element={<p>Referencia generada</p>} />
        </Routes>
      </MemoryRouter>
    </AppTheme>,
  );
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.api.mockImplementation(async (url) => {
    if (url === '/reservations/1/checkout')
      return {
        reservation: {
          id: 1,
          status: 'held',
          course_title_snapshot: 'Inglés de prueba',
          price_snapshot: '1299.99',
          starts_at: '2026-12-20 00:00:00',
          expires_at: '2099-12-20 00:00:00',
          server_now: '2026-11-06 18:00:00',
        },
      };
    if (url === '/payments/config')
      return { enabled: true, sandbox: true, methods: ['card', 'store', 'bank_account'] };
    if (url === '/payments/card-options')
      return {
        card: {
          brand: 'visa',
          last4: '4242',
          type: 'credit',
          installments: [3, 6, 9, 12],
          points: false,
        },
      };
    if (url === '/payments') return { payment: { order_id: 'eifm_test' } };
    throw new Error(`Solicitud inesperada: ${url}`);
  });
  mocks.tokenize.mockResolvedValue('token_simulado');
});
async function completeCard(user, number, cvv) {
  const holder = await screen.findByRole('textbox', { name: 'Nombre del titular' });
  await waitFor(() => expect(holder.disabled).toBe(false));
  await user.type(holder, 'Persona de prueba');
  await user.type(screen.getByRole('textbox', { name: 'Número de tarjeta de prueba' }), number);
  await user.type(screen.getByRole('textbox', { name: 'Mes' }), '12');
  await user.type(screen.getByRole('textbox', { name: 'Año' }), '29');
  await user.type(
    screen.getByLabelText('Código de seguridad', { exact: false, selector: 'input' }),
    cvv,
  );
}
describe('Regresión del checkout con campos MUI', () => {
  it('bloquea American Express con tres dígitos y permite cuatro sin avisos nativos', async () => {
    const user = userEvent.setup();
    mount();
    await completeCard(user, '371449635398431', '123');
    await user.click(screen.getByRole('button', { name: 'Continuar', exact: true }));
    expect(mocks.tokenize).not.toHaveBeenCalled();
    expect(screen.getByText('Escribe al menos 4 caracteres.')).toBeTruthy();
    await user.type(
      screen.getByLabelText('Código de seguridad', { exact: false, selector: 'input' }),
      '4',
    );
    await user.click(screen.getByRole('button', { name: 'Continuar', exact: true }));
    expect(await screen.findByRole('heading', { name: 'Revisa tu forma de pago' })).toBeTruthy();
    expect(mocks.tokenize).toHaveBeenCalledTimes(1);
  });
  it('conserva el saldo de puntos, excluye su combinación con MSI y oculta planes para débito', async () => {
    const original = mocks.api.getMockImplementation();
    mocks.api.mockImplementation(async (url, options) =>
      url === '/payments/card-options'
        ? {
            card: {
              brand: 'visa',
              last4: '4242',
              type: 'credit',
              installments: [3, 6],
              points: true,
              points_balance: 250,
              points_full_payment: true,
            },
          }
        : original(url, options),
    );
    const user = userEvent.setup();
    mount();
    await completeCard(user, '4242424242424242', '123');
    await user.click(screen.getByRole('button', { name: 'Continuar', exact: true }));
    await screen.findByRole('combobox', { name: 'Plazo de pago' });
    expect(screen.getByText('Puntos disponibles equivalentes a $250.00 MXN.')).toBeTruthy();
    await user.click(screen.getByRole('combobox', { name: 'Pago con puntos' }));
    await user.click(screen.getByRole('option', { name: 'Puntos y pesos' }));
    expect(
      screen.getByRole('combobox', { name: 'Plazo de pago' }).getAttribute('aria-disabled'),
    ).toBe('true');
    await user.click(screen.getByRole('button', { name: 'Cambiar tarjeta' }));
    mocks.api.mockImplementation(async (url, options) =>
      url === '/payments/card-options'
        ? { card: { brand: 'visa', last4: '1111', type: 'debit', installments: [], points: false } }
        : original(url, options),
    );
    await completeCard(user, '4111111111111111', '123');
    await user.click(screen.getByRole('button', { name: 'Continuar', exact: true }));
    expect(await screen.findByText('Pago en una sola exhibición.')).toBeTruthy();
    expect(screen.queryByRole('combobox', { name: 'Plazo de pago' })).toBe(null);
    expect(screen.queryByRole('combobox', { name: 'Pago con puntos' })).toBe(null);
  });
  it('mantiene los grupos de cuatro, el máximo de tarjeta y CVV de tres o cuatro dígitos', async () => {
    const user = userEvent.setup();
    mount();
    const number = await screen.findByRole('textbox', { name: 'Número de tarjeta de prueba' });
    await waitFor(() => expect(number.disabled).toBe(false));
    await user.type(number, '41111111111111111111');
    expect(number.value).toBe('4111 1111 1111 1111');
    const cvv = screen.getByLabelText('Código de seguridad', { exact: false, selector: 'input' });
    await user.type(cvv, '12a345');
    expect(cvv.value).toBe('123');
    await user.clear(number);
    await user.type(number, '371449635398431999');
    expect(number.value).toBe('3714 4963 5398 431');
    expect(cvv.value).toBe('');
    expect(cvv.maxLength).toBe(4);
    await user.type(cvv, '12a345');
    expect(cvv.value).toBe('1234');
    await user.clear(number);
    await user.type(number, '4242424242424242');
    expect(cvv.maxLength).toBe(3);
    expect(cvv.value).toBe('');
  });
  it('conserva tokenización, selección de MSI y envía al API solo el token y las opciones', async () => {
    const user = userEvent.setup();
    mount();
    const holder = await screen.findByRole('textbox', { name: 'Nombre del titular' });
    await waitFor(() => expect(holder.disabled).toBe(false));
    await user.type(holder, 'Persona de prueba');
    await user.type(
      screen.getByRole('textbox', { name: 'Número de tarjeta de prueba' }),
      '4242424242424242',
    );
    await user.type(screen.getByRole('textbox', { name: 'Mes' }), '12');
    await user.type(screen.getByRole('textbox', { name: 'Año' }), '29');
    await user.type(
      screen.getByLabelText('Código de seguridad', { exact: false, selector: 'input' }),
      '123',
    );
    await user.click(screen.getByRole('button', { name: 'Continuar', exact: true }));
    await screen.findByRole('heading', { name: 'Revisa tu forma de pago' });
    expect(mocks.tokenize).toHaveBeenCalledTimes(1);
    expect(mocks.api).toHaveBeenCalledWith('/payments/card-options', {
      method: 'POST',
      body: { reservationId: 1, tokenId: 'token_simulado' },
    });
    await user.click(screen.getByRole('combobox', { name: 'Plazo de pago' }));
    await user.click(screen.getByRole('option', { name: '6 meses sin intereses' }));
    await user.click(screen.getByRole('button', { name: /Pagar/ }));
    await screen.findByText('Referencia generada');
    const request = mocks.api.mock.calls.find(([url]) => url === '/payments')[1].body;
    expect(request).toEqual({
      reservationId: 1,
      method: 'card',
      tokenId: 'token_simulado',
      deviceSessionId: 'a'.repeat(32),
      installments: 6,
      points: 'NONE',
    });
    expect(JSON.stringify(request)).not.toMatch(/card_number|cvv|4242/);
  });
  it.each([
    ['Efectivo Paynet', 'store'],
    ['Transferencia SPEI', 'bank_account'],
  ])('mantiene %s y Alipay oculto', async (label, method) => {
    const user = userEvent.setup();
    mount();
    await user.click(await screen.findByRole('button', { name: label, exact: true }));
    expect(screen.queryByRole('button', { name: 'Alipay' })).toBe(null);
    await user.click(screen.getByRole('button', { name: 'Generar datos de pago' }));
    await screen.findByText('Referencia generada');
    expect(mocks.api).toHaveBeenCalledWith('/payments', {
      method: 'POST',
      body: { reservationId: 1, method },
    });
  });
});
