import { useState } from 'react';
import { assessmentEditorSchema } from '../../../../../shared/assessments.mjs';
import { Button, Field, Form, Notice, ResourceState, SelectField } from '../../components/ui';
import { useResource } from '../../hooks/useResource';
import { api } from '../../services/api';
import CoursePicker from '../booking/CoursePicker';

const blankQuestion = () => ({ prompt: '', options: ['', ''], correctIndex: 0, explanation: '' });
export default function AdminAssessments() {
  const [course, setCourse] = useState(null);
  return (
    <>
      <div className="section-heading">
        <div>
          <span className="eyebrow">UN PASO PARA DEMOSTRAR LO APRENDIDO</span>
          <h1>Evaluaciones.</h1>
          <p>
            Prepara la evaluación final de cada curso. Los intentos anteriores conservan su
            contenido.
          </p>
        </div>
      </div>
      <div className="panel">
        <CoursePicker
          selected={course}
          onSelect={setCourse}
          searchLabel="Buscar curso para la evaluación"
        />
      </div>
      {course && <AssessmentEditorLoader key={course.id} course={course} />}
    </>
  );
}
function AssessmentEditorLoader({ course }) {
  const resource = useResource(`/admin/learning/courses/${course.id}/assessment`);
  return (
    <section className="assessment-section">
      <ResourceState {...resource} retry={resource.reload} />
      {resource.data && (
        <AssessmentEditor
          course={course}
          initial={resource.data.assessment}
          reload={resource.reload}
        />
      )}
    </section>
  );
}
export function AssessmentEditor({ course, initial, reload }) {
  const [form, setForm] = useState(() =>
    initial
      ? {
          title: initial.title,
          status: initial.status,
          revision: initial.revision,
          questions: initial.questions,
        }
      : { title: 'Evaluación final', status: 'draft', revision: 0, questions: [blankQuestion()] },
  );
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(null),
    [message, setMessage] = useState(''),
    [errors, setErrors] = useState({});
  const update = (patch) => {
    setForm((value) => ({ ...value, ...patch }));
    setErrors({});
    setMessage('');
  };
  function question(index, patch) {
    update({ questions: form.questions.map((q, i) => (i === index ? { ...q, ...patch } : q)) });
  }
  async function save() {
    setError(null);
    setMessage('');
    const result = assessmentEditorSchema.safeParse(form);
    if (!result.success) {
      const fields = {};
      for (const issue of result.error.issues) fields[issue.path.join('.')] ||= issue.message;
      setErrors(fields);
      setError(new Error('Revisa los campos señalados de la evaluación.'));
      return;
    }
    setBusy(true);
    try {
      const saved = await api(`/admin/learning/courses/${course.id}/assessment`, {
        method: 'PUT',
        body: result.data,
      });
      setForm({ ...result.data, revision: saved.revision });
      setMessage(saved.message);
    } catch (error) {
      setError(error);
      setErrors(error.fields || {});
    } finally {
      setBusy(false);
    }
  }
  return (
    <Form onSubmit={save} className="assessment-editor">
      <div className="panel assessment-stack">
        <h2>{course.title}</h2>
        <p>80 % para aprobar · Tres intentos por alumno · Una respuesta correcta por pregunta.</p>
        <Field
          label="Título de la evaluación"
          name="title"
          value={form.title}
          onChange={(e) => update({ title: e.target.value })}
          maxLength={120}
          error={errors.title}
          disabled={busy}
        />
        <SelectField
          label="Estado de la evaluación"
          name="status"
          value={form.status}
          onChange={(e) => update({ status: e.target.value })}
          disabled={busy}
        >
          <option value="draft">Borrador</option>
          <option value="published">Publicada</option>
        </SelectField>
        <p className="muted">
          Hasta 50 preguntas y de dos a seis opciones por pregunta. Añade una explicación para la
          revisión del alumno.
        </p>
      </div>
      {form.questions.map((q, index) => (
        <section
          className="panel assessment-stack"
          key={index}
          aria-label={`Pregunta ${index + 1}`}
        >
          <div className="section-heading">
            <h3>Pregunta {index + 1}</h3>
            <Button
              type="button"
              variant="secondary"
              disabled={busy || form.questions.length <= 1}
              onClick={() => update({ questions: form.questions.filter((_, i) => i !== index) })}
            >
              Quitar pregunta {index + 1}
            </Button>
          </div>
          <Field
            label={`Texto de la pregunta ${index + 1}`}
            name={`questions.${index}.prompt`}
            value={q.prompt}
            multiline
            rows={2}
            maxLength={500}
            disabled={busy}
            onChange={(e) => question(index, { prompt: e.target.value })}
            error={errors[`questions.${index}.prompt`]}
          />
          {q.options.map((option, oi) => (
            <div className="assessment-option-editor" key={oi}>
              <Field
                label={`Opción ${oi + 1} de la pregunta ${index + 1}`}
                name={`questions.${index}.options.${oi}`}
                value={option}
                maxLength={200}
                disabled={busy}
                onChange={(e) =>
                  question(index, {
                    options: q.options.map((v, i) => (i === oi ? e.target.value : v)),
                  })
                }
                error={errors[`questions.${index}.options.${oi}`]}
              />
              <Button
                type="button"
                variant="secondary"
                disabled={busy || q.options.length <= 2}
                onClick={() =>
                  question(index, {
                    options: q.options.filter((_, i) => i !== oi),
                    correctIndex:
                      q.correctIndex === oi
                        ? 0
                        : q.correctIndex > oi
                          ? q.correctIndex - 1
                          : q.correctIndex,
                  })
                }
              >
                Quitar opción {oi + 1}
              </Button>
            </div>
          ))}
          <Button
            type="button"
            variant="secondary"
            disabled={busy || q.options.length >= 6}
            onClick={() => question(index, { options: [...q.options, ''] })}
          >
            Añadir opción a la pregunta {index + 1}
          </Button>
          <SelectField
            label={`Respuesta correcta de la pregunta ${index + 1}`}
            name={`questions.${index}.correctIndex`}
            value={q.correctIndex}
            disabled={busy}
            onChange={(e) => question(index, { correctIndex: Number(e.target.value) })}
            error={errors[`questions.${index}.correctIndex`]}
          >
            {q.options.map((_, i) => (
              <option value={i} key={i}>
                Opción {i + 1}
              </option>
            ))}
          </SelectField>
          <Field
            label={`Explicación de la pregunta ${index + 1}`}
            name={`questions.${index}.explanation`}
            value={q.explanation}
            multiline
            rows={2}
            maxLength={1000}
            disabled={busy}
            onChange={(e) => question(index, { explanation: e.target.value })}
            error={errors[`questions.${index}.explanation`]}
          />
        </section>
      ))}
      <div className="panel assessment-stack">
        {errors.questions && <Notice>{errors.questions}</Notice>}
        {error && <Notice>{error.message}</Notice>}
        {message && <Notice success>{message}</Notice>}
        {error?.type === 'ASSESSMENT_CHANGED' && (
          <Button type="button" variant="secondary" onClick={reload}>
            Recargar evaluación guardada
          </Button>
        )}
        <div className="assessment-actions">
          <Button
            type="button"
            variant="secondary"
            disabled={busy || form.questions.length >= 50}
            onClick={() => update({ questions: [...form.questions, blankQuestion()] })}
          >
            Añadir pregunta
          </Button>
          <Button type="submit" loading={busy}>
            Guardar evaluación
          </Button>
        </div>
      </div>
    </Form>
  );
}
