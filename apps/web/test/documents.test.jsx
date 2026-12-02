import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import AppTheme from '../src/theme';
import {
  PdfActions,
  CourseCertificate,
  CertificatePage,
  VerifyCertificatePage,
  AdminCertificates,
} from '../src/features/documents/Documents';
import { api, downloadPdf } from '../src/services/api';
vi.mock('../src/services/api', () => ({ api: vi.fn(), downloadPdf: vi.fn() }));
const folio = 'a'.repeat(64),
  cert = {
    id: 1,
    folio,
    student_name_snapshot: 'María Muñoz',
    course_title_snapshot: 'Inglés de práctica ✨',
    score_snapshot: 80,
    issued_at: '2026-11-19 18:00:00',
    is_valid: true,
    status: 'active',
  };
const mount = (ui) =>
  render(
    <AppTheme>
      <MemoryRouter>{ui}</MemoryRouter>
    </AppTheme>,
  );
beforeEach(() => vi.resetAllMocks());
describe('Constancias, PDF y correo', () => {
  it('mantiene deshabilitada la emisión si faltan requisitos', async () => {
    api.mockResolvedValue({ certificate: null, eligibility: { can_issue: false } });
    mount(<CourseCertificate courseId={1} />);
    expect((await screen.findByRole('button', { name: 'Emitir mi constancia' })).disabled).toBe(
      true,
    );
    expect(api.mock.calls.every(([, opts]) => !opts?.method)).toBe(true);
  });
  it('emite una constancia elegible y muestra su enlace sin solicitar nombres ni calificaciones', async () => {
    api.mockImplementation(async (path, opts) =>
      opts?.method === 'POST'
        ? { certificate: cert }
        : { certificate: null, eligibility: { can_issue: true } },
    );
    const user = userEvent.setup();
    mount(<CourseCertificate courseId={1} />);
    await user.click(await screen.findByRole('button', { name: 'Emitir mi constancia' }));
    expect(
      (await screen.findByRole('link', { name: 'Ver mi constancia' })).getAttribute('href'),
    ).toBe(`/constancias/${folio}`);
    expect(api.mock.calls.find(([, opts]) => opts?.method === 'POST')[1].body).toEqual({});
  });
  it('descarga desde el endpoint autorizado y muestra los fallos sin pedir un correo', async () => {
    downloadPdf.mockRejectedValue(new Error('La constancia no está vigente.'));
    const user = userEvent.setup();
    mount(
      <PdfActions
        pdfPath="/certificates/test/pdf"
        emailPath="/certificates/test/email"
        filename="constancia.pdf"
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Descargar PDF' }));
    expect(await screen.findByText('La constancia no está vigente.')).toBeTruthy();
    expect(api).not.toHaveBeenCalled();
  });
  it('conserva la clave al consultar un envío pendiente y no hace reintentos automáticos', async () => {
    api
      .mockResolvedValueOnce({
        delivery: { status: 'pending' },
        message: 'El envío sigue en proceso.',
      })
      .mockResolvedValueOnce({
        delivery: { status: 'accepted' },
        message: 'El servidor aceptó el correo.',
      });
    const user = userEvent.setup();
    mount(<PdfActions pdfPath="/pdf" emailPath="/email" filename="archivo.pdf" />);
    await user.click(screen.getByRole('button', { name: 'Enviar a mi correo' }));
    await user.click(await screen.findByRole('button', { name: 'Consultar envío' }));
    expect(await screen.findByText('El servidor aceptó el correo.')).toBeTruthy();
    expect(api).toHaveBeenCalledTimes(2);
    expect(api.mock.calls[0][1].body).toEqual(api.mock.calls[1][1].body);
    expect(Object.keys(api.mock.calls[0][1].body)).toEqual(['requestId']);
  });
  it('la verificación pública muestra iniciales y vigencia sin nombre completo ni calificación', async () => {
    api.mockResolvedValue({
      certificate: {
        folio,
        student_initials: 'M. M.',
        course_title: 'Inglés de práctica',
        issued_at: cert.issued_at,
        is_valid: true,
      },
    });
    render(
      <AppTheme>
        <MemoryRouter initialEntries={[`/verificar-constancia/${folio}`]}>
          <Routes>
            <Route path="/verificar-constancia/:folio" element={<VerifyCertificatePage />} />
          </Routes>
        </MemoryRouter>
      </AppTheme>,
    );
    expect(await screen.findByText('Esta constancia está vigente.')).toBeTruthy();
    expect(screen.getByText('Alumno: M. M.')).toBeTruthy();
    expect(screen.queryByText(cert.student_name_snapshot)).toBe(null);
    expect(screen.queryByText('80 %')).toBe(null);
  });
  it('una constancia revocada permite consultar el historial y oculta descarga y envío', async () => {
    api.mockResolvedValue({
      certificate: {
        ...cert,
        is_valid: false,
        status: 'revoked',
        revoked_reason: 'Revisión de prueba.',
      },
      can_email: true,
    });
    render(
      <AppTheme>
        <MemoryRouter initialEntries={[`/constancias/${folio}`]}>
          <Routes>
            <Route path="/constancias/:folio" element={<CertificatePage />} />
          </Routes>
        </MemoryRouter>
      </AppTheme>,
    );
    expect(await screen.findByText('Motivo: Revisión de prueba.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Descargar PDF' })).toBe(null);
    expect(screen.queryByRole('button', { name: 'Enviar a mi correo' })).toBe(null);
  });
  it('la revocación administrativa exige motivo mediante MUI antes de llamar al API', async () => {
    api.mockImplementation(async (path, opts) =>
      opts?.method === 'POST' ? { message: 'Constancia revocada.' } : { data: [cert], total: 1 },
    );
    const user = userEvent.setup();
    mount(<AdminCertificates />);
    await user.click(await screen.findByRole('button', { name: 'Revocar constancia' }));
    await user.click(screen.getByRole('button', { name: 'Confirmar revocación' }));
    expect(screen.getByText('Completa este campo.')).toBeTruthy();
    expect(api.mock.calls.some(([, opts]) => opts?.method === 'POST')).toBe(false);
    await user.click(screen.getByRole('textbox', { name: 'Motivo de la revocación' }));
    await user.paste('Motivo de prueba.');
    await user.click(screen.getByRole('button', { name: 'Confirmar revocación' }));
    await waitFor(() =>
      expect(api.mock.calls.some(([, opts]) => opts?.body?.reason === 'Motivo de prueba.')).toBe(
        true,
      ),
    );
  });
});
