import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import AppTheme from '../src/theme';
import { AssessmentEditor } from '../src/features/assessments/AdminAssessments';
import AssessmentPage, { AttemptReader } from '../src/features/assessments/Assessments';
import { api } from '../src/services/api';
vi.mock('../src/services/api', () => ({ api: vi.fn() }));
vi.mock('../src/features/documents/Documents', () => ({ CourseCertificate: () => null }));
const question = {
  id: 1,
  prompt: '¿Cómo te presentas? ✨',
  options: ['My name is Ana.', 'Good night.'],
};
const attempt = {
  id: 1,
  course_id: 1,
  attempt_number: 1,
  title_snapshot: 'Evaluación final',
  submitted_at: null,
  score_percent: null,
  passed: null,
  total_questions: 1,
};
const mount = (ui) =>
  render(
    <AppTheme>
      <MemoryRouter>{ui}</MemoryRouter>
    </AppTheme>,
  );
beforeEach(() => {
  vi.resetAllMocks();
});

describe('Evaluaciones con MUI y validación de esquemas', () => {
  it('muestra errores en el editor sin validación nativa ni solicitudes al guardar una pregunta vacía', async () => {
    const user = userEvent.setup();
    mount(<AssessmentEditor course={{ id: 1, title: 'Inglés de práctica' }} initial={null} />);
    await user.click(screen.getByRole('button', { name: 'Guardar evaluación' }));
    expect(api).not.toHaveBeenCalled();
    expect(screen.getByText('La pregunta debe tener entre 3 y 500 caracteres.')).toBeTruthy();
    expect(screen.getAllByText('Escribe una opción de hasta 200 caracteres.')).toHaveLength(2);
    expect(document.querySelector('form').noValidate).toBe(true);
  });
  it('guarda las preguntas completas, mantiene UTF-8 y usa la revisión devuelta en la siguiente edición', async () => {
    api.mockResolvedValue({ revision: 1, message: 'Evaluación guardada correctamente.' });
    const user = userEvent.setup();
    mount(<AssessmentEditor course={{ id: 1, title: 'Inglés' }} initial={null} />);
    for (const [name, value] of [
      ['Texto de la pregunta 1', question.prompt],
      ['Opción 1 de la pregunta 1', question.options[0]],
      ['Opción 2 de la pregunta 1', question.options[1]],
      ['Explicación de la pregunta 1', 'Usamos «My name is» para presentarnos. ✨'],
    ]) {
      await user.click(screen.getByRole('textbox', { name }));
      await user.paste(value);
    }
    await user.click(screen.getByRole('button', { name: 'Guardar evaluación' }));
    await screen.findByText('Evaluación guardada correctamente.');
    expect(api.mock.calls[0][1].body.questions[0].correctIndex).toBe(0);
    expect(api.mock.calls[0][1].body.questions[0].prompt).toBe(question.prompt);
    expect(api.mock.calls[0][1].body.revision).toBe(0);
    await user.click(screen.getByRole('button', { name: 'Guardar evaluación' }));
    await waitFor(() => expect(api).toHaveBeenCalledTimes(2));
    expect(api.mock.calls[1][1].body.revision).toBe(1);
  });
  it('impide entregar sin respuesta y usa un grupo de opciones accesible', async () => {
    api.mockResolvedValue({ attempt, questions: [question] });
    const user = userEvent.setup();
    mount(<AttemptReader attemptId={1} />);
    await user.click(await screen.findByRole('button', { name: 'Entregar evaluación' }));
    expect(screen.getByText('Responde todas las preguntas antes de entregar.')).toBeTruthy();
    expect(screen.getByText('Selecciona una respuesta.')).toBeTruthy();
    expect(screen.getByRole('radiogroup', { name: `1. ${question.prompt}` })).toBeTruthy();
    expect(api.mock.calls.every(([, options]) => !options?.method)).toBe(true);
  });
  it('envía solo las respuestas y muestra la nota calculada por el servidor sin permitir otra entrega', async () => {
    let resolve;
    api.mockImplementation(async (url, options) =>
      options?.method === 'POST'
        ? new Promise((done) => {
            resolve = done;
          })
        : { attempt, questions: [question] },
    );
    const user = userEvent.setup(),
      onSubmitted = vi.fn();
    mount(<AttemptReader attemptId={1} onSubmitted={onSubmitted} />);
    await user.click(await screen.findByRole('radio', { name: question.options[0] }));
    await user.click(screen.getByRole('button', { name: 'Entregar evaluación' }));
    expect(screen.getByRole('button', { name: 'Entregar evaluación' }).disabled).toBe(true);
    const submittedCall = api.mock.calls.find(([, options]) => options?.method === 'POST');
    expect(submittedCall[1].body).toEqual({ answers: [{ questionId: 1, optionIndex: 0 }] });
    resolve({
      attempt: {
        ...attempt,
        submitted_at: '2026-11-19 12:00:00',
        score_percent: 100,
        passed: true,
        correct_count: 1,
      },
      questions: [
        {
          ...question,
          correctIndex: 0,
          selectedIndex: 0,
          explanation: 'Esta frase sirve para presentarnos. ✨',
        },
      ],
    });
    expect(await screen.findByText(/¡Evaluación aprobada!/)).toBeTruthy();
    expect(screen.getByText('Esta frase sirve para presentarnos. ✨')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Entregar evaluación' })).toBe(null);
    expect(onSubmitted).toHaveBeenCalledOnce();
  });
  it.each([
    {
      unlocked: false,
      attempts_used: 0,
      text: 'Completa todas las lecciones publicadas del curso para desbloquearla.',
    },
    {
      unlocked: true,
      attempts_used: 3,
      text: 'Ya utilizaste los tres intentos. Puedes consultar tus resultados.',
    },
  ])(
    'mantiene el bloqueo del resumen con $attempts_used intentos y unlocked=$unlocked',
    async (state) => {
      api.mockResolvedValue({
        summary: { course_id: 1, title: 'Evaluación final', revision: 1, ...state },
        data: [],
        total: 0,
      });
      render(
        <AppTheme>
          <MemoryRouter initialEntries={['/mis-cursos/1/evaluacion']}>
            <Routes>
              <Route path="/mis-cursos/:courseId/evaluacion" element={<AssessmentPage />} />
            </Routes>
          </MemoryRouter>
        </AppTheme>,
      );
      expect(await screen.findByText(state.text)).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Iniciar evaluación' }).disabled).toBe(true);
    },
  );
  it('al cambiar opciones conserva una sola respuesta correcta', async () => {
    const user = userEvent.setup();
    mount(
      <AssessmentEditor
        course={{ id: 1, title: 'Inglés' }}
        initial={{
          revision: 1,
          title: 'Evaluación final',
          status: 'draft',
          questions: [
            {
              prompt: 'Pregunta inicial',
              options: ['Uno', 'Dos', 'Tres'],
              correctIndex: 2,
              explanation: 'La tercera opción es correcta.',
            },
          ],
        }}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Quitar opción 1' }));
    const section = screen.getByRole('region', { name: 'Pregunta 1' });
    expect(
      within(section).getByRole('combobox', { name: 'Respuesta correcta de la pregunta 1' })
        .textContent,
    ).toContain('Opción 2');
    expect(
      within(section)
        .getAllByRole('textbox')
        .map((x) => x.value),
    ).toContain('Tres');
  });
});
