import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef, useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import AppTheme from '../src/theme';
import { Button, Checkbox, Field, Form, SelectField } from '../src/components/ui';
import { validateFields } from '../src/components/form-validation';

vi.mock('../src/services/api', () => ({
  api: vi.fn(async (url) => {
    if (url === '/auth/google/config') return { enabled: true };
    if (url === '/auth/google/status') return { linked: false, hasPassword: true };
    throw new Error('Una prueba de presentación no debe enviar una solicitud de autenticación.');
  }),
}));
import { GoogleAccount } from '../src/features/auth/GoogleAccess';
import { api } from '../src/services/api';

const mount = (children) =>
  render(
    <AppTheme>
      <MemoryRouter>{children}</MemoryRouter>
    </AppTheme>,
  );
describe('Formularios MUI y Zod', () => {
  it('impide enviar campos vacíos y muestra errores accesibles sin validación nativa', async () => {
    const submit = vi.fn(),
      user = userEvent.setup();
    mount(
      <Form onSubmit={submit}>
        <Field name="email" label="Correo" type="email" required />
        <Button>Continuar</Button>
      </Form>,
    );
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(submit).not.toHaveBeenCalled();
    expect(screen.getByText('Completa este campo.')).toBeTruthy();
    expect(screen.getByLabelText('Correo', { exact: false }).getAttribute('aria-invalid')).toBe(
      'true',
    );
    expect(document.querySelector('form').noValidate).toBe(true);
    await user.type(screen.getByRole('textbox'), 'prueba@example.invalid');
    await user.click(screen.getByRole('button'));
    expect(submit).toHaveBeenCalledTimes(1);
  });
  it('conserva correo, longitudes y límites numéricos anteriores', () => {
    expect(validateFields([{ name: 'email', type: 'email', value: 'sin-arroba' }]).email).toContain(
      'válido',
    );
    expect(
      validateFields([{ name: 'password', value: 'corto', minLength: 12 }]).password,
    ).toContain('12');
    expect(
      validateFields([
        { name: 'price', type: 'number', value: '0', min: '.01', max: '99999999.99', step: '.01' },
      ]).price,
    ).toContain('mínimo');
    expect(
      validateFields([{ name: 'capacity', type: 'number', value: '1.5', min: '1', step: '1' }])
        .capacity,
    ).toContain('incrementos');
    expect(
      validateFields([
        { name: 'price', type: 'number', value: '1299.99', min: '.01', step: '.01' },
      ]),
    ).toEqual({});
  });
  it('conserva FormData y cambios de un selector MUI', async () => {
    const user = userEvent.setup(),
      saved = vi.fn();
    mount(
      <Form onSubmit={(e) => saved(Object.fromEntries(new FormData(e.currentTarget)))}>
        <SelectField label="Estado" name="status" defaultValue="active">
          <option value="active">Activo</option>
          <option value="inactive">Inactivo</option>
        </SelectField>
        <Button>Guardar</Button>
      </Form>,
    );
    await user.click(screen.getByRole('combobox', { name: 'Estado' }));
    await user.click(screen.getByRole('option', { name: 'Inactivo' }));
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(saved).toHaveBeenCalledWith({ status: 'inactive' });
  });
  it('entrega el input real a los formateadores y mantiene ref, maxlength y reset', async () => {
    const user = userEvent.setup(),
      ref = createRef(),
      handler = vi.fn((event) => {
        expect(event.currentTarget.tagName).toBe('INPUT');
        event.currentTarget.value = event.currentTarget.value
          .replace(/\D/g, '')
          .slice(0, 16)
          .replace(/(.{4})/g, '$1 ')
          .trim();
      });
    mount(
      <Form ref={ref}>
        <Field name="number" label="Tarjeta" maxLength={19} onChange={handler} />
        <Field name="cvv" label="Código" maxLength={4} />
      </Form>,
    );
    await user.type(screen.getByRole('textbox', { name: 'Tarjeta' }), '4111111111111111111');
    expect(ref.current.elements.namedItem('number').value).toBe('4111 1111 1111 1111');
    await user.type(screen.getByRole('textbox', { name: 'Código' }), '12345');
    expect(new FormData(ref.current).get('cvv')).toBe('1234');
    ref.current.reset();
    expect(ref.current.elements.namedItem('cvv').value).toBe('');
  });
  it('exige la confirmación de una devolución externa', async () => {
    const user = userEvent.setup(),
      submit = vi.fn();
    mount(
      <Form onSubmit={submit}>
        <label>
          <Checkbox required />
          Confirmo la devolución
        </label>
        <Button>Guardar</Button>
      </Form>,
    );
    await user.click(screen.getByRole('button'));
    expect(submit).not.toHaveBeenCalled();
    expect(screen.getByText('Confirma esta opción para continuar.')).toBeTruthy();
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button'));
    expect(submit).toHaveBeenCalledTimes(1);
  });
  it('muestra el calendario en español y conserva el formato local que recibe el API', async () => {
    const saved = vi.fn(),
      user = userEvent.setup();
    function Schedule() {
      const [value, setValue] = useState('2026-11-20T18:30');
      return (
        <Form onSubmit={(e) => saved(new FormData(e.currentTarget).get('startsAt'))}>
          <Field
            type="datetime-local"
            name="startsAt"
            label="Fecha y hora"
            value={value}
            required
            onChange={(e) => setValue(e.target.value)}
          />
          <Button>Guardar fecha</Button>
        </Form>
      );
    }
    mount(<Schedule />);
    await screen.findByRole('button', { name: /elige fecha/i }, { timeout: 30000 });
    await user.click(screen.getByRole('button', { name: 'Guardar fecha' }));
    expect(saved).toHaveBeenCalledWith('2026-11-20T18:30');
    await user.click(screen.getByRole('button', { name: /elige fecha/i }));
    expect(await screen.findByText('noviembre 2026')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Mes siguiente' })).toBeTruthy();
  });
  it('evita la solicitud de vinculación con Google cuando falta la contraseña', async () => {
    const user = userEvent.setup();
    mount(<GoogleAccount />);
    await user.click(
      await screen.findByRole('button', { name: 'Preparar la vinculación con Google' }),
    );
    expect(screen.getByText('Completa este campo.')).toBeTruthy();
    expect(api.mock.calls.some(([url]) => url === '/auth/google/challenge')).toBe(false);
  });
});
