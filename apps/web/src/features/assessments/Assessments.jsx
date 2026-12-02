import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  FormControl,
  FormControlLabel,
  FormHelperText,
  FormLabel,
  Radio,
  RadioGroup,
} from '@mui/material';
import { assessmentAnswersSchema } from '../../../../../shared/assessments.mjs';
import { Button, Form, Notice, Pagination, ResourceState } from '../../components/ui';
import { useResource } from '../../hooks/useResource';
import { api } from '../../services/api';
import { CourseCertificate } from '../documents/Documents';

export default function AssessmentPage() {
  const { courseId } = useParams();
  return <CourseAssessment key={courseId} courseId={courseId} />;
}
function CourseAssessment({ courseId }) {
  const [page, setPage] = useState(1),
    [attemptId, setAttemptId] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(null);
  const summary = useResource(`/learning/courses/${courseId}/assessment?page=${page}&limit=10`);
  const s = summary.data?.summary;
  async function start() {
    setBusy(true);
    setError(null);
    try {
      const result = await api(`/learning/courses/${courseId}/assessment/attempts`, {
        method: 'POST',
        body: {},
      });
      setAttemptId(result.attempt.id);
      summary.reload();
    } catch (error) {
      setError(error);
      summary.reload();
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="container section-space assessment-page">
      <Link className="text-link" to={`/mis-cursos/${courseId}`}>
        Volver al aula
      </Link>
      <header className="classroom-heading">
        <span className="eyebrow">DEMUESTRA TU SIGUIENTE PASO</span>
        <h1>Evaluación del curso.</h1>
      </header>
      <ResourceState {...summary} retry={summary.reload} />
      {error && <Notice>{error.message}</Notice>}
      {s && (
        <>
          <div className="panel assessment-stack">
            <h2>{s.title || s.course_title}</h2>
            <p>
              Se aprueba con 80 % o más. Dispones de tres intentos; abrir de nuevo uno sin entregar
              no consume otro.
            </p>
            <p>Intentos utilizados: {s.attempts_used} de 3.</p>
            {!s.revision && !s.active_attempt_id && (
              <Notice>Tu evaluación todavía está en preparación.</Notice>
            )}
            {s.revision && !s.unlocked && !s.active_attempt_id && (
              <Notice>Completa todas las lecciones publicadas del curso para desbloquearla.</Notice>
            )}
            {s.active_attempt_id ? (
              <Button
                type="button"
                disabled={busy}
                onClick={() => setAttemptId(s.active_attempt_id)}
              >
                Continuar mi intento
              </Button>
            ) : (
              <Button
                type="button"
                loading={busy}
                disabled={!s.unlocked || s.attempts_used >= 3}
                onClick={start}
              >
                Iniciar evaluación
              </Button>
            )}
            {s.attempts_used >= 3 && !s.active_attempt_id && (
              <p>Ya utilizaste los tres intentos. Puedes consultar tus resultados.</p>
            )}
          </div>
          <CourseCertificate courseId={courseId} />
          {attemptId && (
            <AttemptReader key={attemptId} attemptId={attemptId} onSubmitted={summary.reload} />
          )}
          <section className="panel assessment-stack" aria-label="Historial de evaluaciones">
            <h2>Mis intentos</h2>
            {summary.data.data.length === 0 && <p>Aquí aparecerán tus intentos y resultados.</p>}
            {summary.data.data.map((a) => (
              <div className="assessment-history-row" key={a.id}>
                <div>
                  <strong>Intento {a.attempt_number}</strong>
                  <p>
                    {a.submitted_at
                      ? `${a.score_percent} % · ${a.passed ? 'Aprobado' : 'No aprobado'}`
                      : 'Sin entregar'}
                  </p>
                </div>
                <Button type="button" variant="secondary" onClick={() => setAttemptId(a.id)}>
                  {a.submitted_at
                    ? `Ver resultado del intento ${a.attempt_number}`
                    : 'Retomar intento'}
                </Button>
              </div>
            ))}
            {summary.data.total > 10 && (
              <Pagination page={page} limit={10} total={summary.data.total} onPage={setPage} />
            )}
          </section>
        </>
      )}
    </section>
  );
}
export function AttemptReader({ attemptId, onSubmitted }) {
  const resource = useResource(`/learning/assessment-attempts/${attemptId}`);
  const [answers, setAnswers] = useState({}),
    [missing, setMissing] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(null),
    [result, setResult] = useState(null);
  const data = result || resource.data,
    submitted = Boolean(data?.attempt.submitted_at);
  async function submit() {
    setError(null);
    const values = data.questions
      .filter((q) => answers[q.id] !== undefined)
      .map((q) => ({ questionId: q.id, optionIndex: answers[q.id] }));
    if (
      values.length !== data.questions.length ||
      !assessmentAnswersSchema.safeParse(values).success
    ) {
      setMissing(true);
      setError(new Error('Responde todas las preguntas antes de entregar.'));
      return;
    }
    setBusy(true);
    try {
      const saved = await api(`/learning/assessment-attempts/${attemptId}/submit`, {
        method: 'POST',
        body: { answers: values },
      });
      setResult(saved);
      onSubmitted?.();
    } catch (error) {
      setError(error);
      // Una respuesta incierta puede haber quedado guardada: la lectura permite recuperarla.
      if (![401, 403, 404].includes(error.status)) resource.reload();
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="assessment-section" aria-label="Mi evaluación">
      <ResourceState {...resource} retry={resource.reload} />
      {data && (
        <>
          <div className="panel assessment-stack">
            <h2>
              {data.attempt.title_snapshot} · Intento {data.attempt.attempt_number}
            </h2>
            {submitted ? (
              <Notice success={data.attempt.passed}>
                {data.attempt.passed ? '¡Evaluación aprobada! ✨' : 'Evaluación no aprobada.'}{' '}
                {data.attempt.score_percent} % · {data.attempt.correct_count} de{' '}
                {data.attempt.total_questions} respuestas correctas.
              </Notice>
            ) : (
              <p>
                Elige una respuesta por pregunta. Tus selecciones se envían al entregar; no se
                guardan al recargar.
              </p>
            )}
          </div>
          <Form onSubmit={submit} className="assessment-editor">
            {data.questions.map((q, i) => (
              <article className="panel assessment-stack" key={q.id}>
                <FormControl
                  component="fieldset"
                  error={missing && !submitted && answers[q.id] === undefined}
                  fullWidth
                >
                  <FormLabel component="legend" id={`question-${attemptId}-${q.id}`}>
                    {i + 1}. {q.prompt}
                  </FormLabel>
                  <RadioGroup
                    aria-labelledby={`question-${attemptId}-${q.id}`}
                    name={`question-${q.id}`}
                    value={submitted ? q.selectedIndex : (answers[q.id] ?? '')}
                    onChange={(e) =>
                      setAnswers((previous) => ({ ...previous, [q.id]: Number(e.target.value) }))
                    }
                  >
                    {q.options.map((option, oi) => (
                      <FormControlLabel
                        key={oi}
                        value={oi}
                        disabled={busy || submitted}
                        control={<Radio />}
                        label={option}
                      />
                    ))}
                  </RadioGroup>
                  {missing && !submitted && answers[q.id] === undefined && (
                    <FormHelperText>Selecciona una respuesta.</FormHelperText>
                  )}
                </FormControl>
                {submitted && (
                  <div className="assessment-feedback">
                    <strong>
                      {q.selectedIndex === q.correctIndex
                        ? 'Respuesta correcta.'
                        : 'Respuesta incorrecta.'}
                    </strong>
                    <p>Respuesta correcta: {q.options[q.correctIndex]}</p>
                    <p>{q.explanation}</p>
                  </div>
                )}
              </article>
            ))}
            {error && <Notice>{error.message}</Notice>}
            {!submitted && (
              <div className="panel assessment-stack">
                <p>Al entregar se califica este intento y sus respuestas quedan cerradas.</p>
                <Button type="submit" loading={busy}>
                  Entregar evaluación
                </Button>
              </div>
            )}
          </Form>
        </>
      )}
    </section>
  );
}
