import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import AppTheme from '../src/theme';
import AdminLayout from '../src/layouts/AdminLayout';

vi.mock('@mui/material/useMediaQuery', () => ({ default: () => true }));
vi.mock('../src/features/auth/AuthContext', () => ({
  useAuth: () => ({
    user: { first_name: 'María', role: 'superadmin' },
    logout: vi.fn(async () => {}),
  }),
}));

function mount() {
  render(
    <AppTheme>
      <MemoryRouter initialEntries={['/admin']}>
        <Routes>
          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<h1>Vista general</h1>} />
            <Route path="cursos" element={<h1>Catálogo administrativo</h1>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </AppTheme>,
  );
}
describe('Menú administrativo móvil', () => {
  it('ofrece cierre dentro del panel y devuelve el foco al botón al cerrar con Escape', async () => {
    const user = userEvent.setup();
    mount();
    const trigger = screen.getByRole('button', { name: 'Abrir menú' });
    await user.click(trigger);
    const menu = await screen.findByRole('dialog', { name: 'Menú de administración' });
    expect(menu.contains(screen.getByRole('button', { name: 'Cerrar menú' }))).toBe(true);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
    await waitFor(() => expect(document.activeElement).toBe(trigger));
    await user.click(trigger);
    await user.click(screen.getByRole('button', { name: 'Cerrar menú' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
  });
  it('cierra el menú al navegar y conserva el destino seleccionado', async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole('button', { name: 'Abrir menú' }));
    await user.click(screen.getByRole('link', { name: 'Cursos', exact: true }));
    expect(await screen.findByRole('heading', { name: 'Catálogo administrativo' })).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
    expect(screen.getByRole('button', { name: 'Abrir menú' })).toBeTruthy();
  });
});
