import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowUpRight, BookOpen, CheckCircle2, Circle, PlayCircle } from 'lucide-react';
import {
  Button,
  Notice,
  Pagination,
  ResourceState,
  Field,
  Form,
  ActionLink,
} from '../../components/ui';
import { useResource } from '../../hooks/useResource';
import { api } from '../../services/api';
import LinearProgress from '@mui/material/LinearProgress';
import { CourseCertificate } from '../documents/Documents';
export function CourseProgress({ course }) {
  return (
    <div className="learning-progress">
      <div>
        <span>
          {course.completed_lessons} de {course.total_lessons}{' '}
          {course.total_lessons === 1 ? 'lección completada' : 'lecciones completadas'}
        </span>
        <strong>{course.progress_percent}%</strong>
      </div>
      <LinearProgress
        variant="determinate"
        value={Number(course.progress_percent)}
        aria-label={`Progreso de ${course.title}`}
      />
    </div>
  );
}
export function MyCourses({ embedded = false }) {
  const [page, setPage] = useState(1),
    [search, setSearch] = useState('');
  const limit = embedded ? 3 : 20,
    Heading = embedded ? 'h2' : 'h1';
  const resource = useResource(
    `/learning/courses?page=${page}&limit=${limit}&search=${encodeURIComponent(search)}`,
  );
  return (
    <section
      id={embedded ? 'mis-cursos' : undefined}
      className={embedded ? 'learning-section' : 'container section-space'}
    >
      <div className="section-heading">
        <div>
          <span className="eyebrow">TU SIGUIENTE CAPÍTULO</span>
          <Heading>Mis cursos.</Heading>
          <p>Un pequeño paso, una lección más. Tu avance se guarda contigo.</p>
        </div>
        {embedded ? (
          <Link className="text-link" to="/mis-cursos">
            Ver todos mis cursos <ArrowUpRight size={18} />
          </Link>
        ) : (
          <Link className="text-link" to="/mi-cuenta">
            Volver a mi espacio
          </Link>
        )}
      </div>
      {!embedded && (
        <Form
          className="admin-search"
          onSubmit={(event) => {
            event.preventDefault();
            setSearch(new FormData(event.currentTarget).get('search').trim());
            setPage(1);
          }}
        >
          <Field
            type="search"
            name="search"
            aria-label="Buscar en mis cursos"
            placeholder="Busca tu curso"
            maxLength={100}
            label="Buscar en mis cursos"
          />
          <Button type="submit" variant="secondary">
            Buscar
          </Button>
        </Form>
      )}
      <ResourceState {...resource} retry={resource.reload} />
      {!resource.loading && !resource.error && resource.data?.data.length === 0 && (
        <div className="panel learning-empty">
          <BookOpen size={30} />
          <h2>
            {search
              ? 'No encontramos cursos con esa búsqueda.'
              : 'Tu siguiente curso empieza aquí.'}
          </h2>
          <p>Tus cursos aparecerán cuando tu inscripción y pago estén confirmados.</p>
          <ActionLink className="button button-primary" to="/cursos">
            Explorar cursos
          </ActionLink>
        </div>
      )}
      <div className="learning-course-grid">
        {resource.data?.data.map((course) => (
          <article className="panel learning-course-card" key={course.id}>
            <span className="eyebrow">MI APRENDIZAJE</span>
            <h2>{course.title}</h2>
            <p>{course.summary}</p>
            <CourseProgress course={course} />
            {!course.total_lessons && <p className="muted">Contenido en preparación.</p>}
            <ActionLink className="button button-primary" to={`/mis-cursos/${course.id}`}>
              {course.total_lessons ? 'Continuar aprendiendo' : 'Ver mi curso'}
              <ArrowUpRight size={17} />
            </ActionLink>
          </article>
        ))}
      </div>
      {resource.data?.total > 0 && (
        <Pagination page={page} limit={limit} total={resource.data.total} onPage={setPage} />
      )}
    </section>
  );
}
export function LessonReader({ lessonId, preview = false, onProgress }) {
  const resource = useResource(
    lessonId ? `${preview ? '/admin' : ''}/learning/lessons/${lessonId}` : null,
  );
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(null),
    [message, setMessage] = useState(''),
    [completion, setCompletion] = useState(null);
  const lesson = resource.data?.lesson,
    completed = completion ?? lesson?.completed;
  async function saveProgress() {
    setBusy(true);
    setError(null);
    setMessage('');
    try {
      const result = await api(`/learning/lessons/${lessonId}/progress`, {
        method: 'PUT',
        body: {
          completed: !completed,
        },
      });
      setCompletion(result.progress.completed);
      setMessage(result.message);
      onProgress?.(result);
    } catch (error) {
      setError(error);
      if ([401, 403, 404].includes(error.status)) resource.reload();
    } finally {
      setBusy(false);
    }
  }
  return (
    <article className="panel lesson-reader">
      <ResourceState {...resource} retry={resource.reload} />
      {lesson && (
        <>
          <span className="eyebrow">{preview ? 'VISTA PREVIA' : lesson.module_title}</span>
          <h2>{lesson.title}</h2>
          {preview && (
            <Notice>
              Vista de administración. El contenido puede estar en borrador o archivado; aquí no se
              registra progreso.
            </Notice>
          )}
          {lesson.video_embed_url && (
            <div className="lesson-video">
              <iframe
                src={lesson.video_embed_url}
                title={`Video de la lección: ${lesson.title}`}
                loading="lazy"
                allow="encrypted-media; picture-in-picture; fullscreen"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
              />
            </div>
          )}
          {lesson.video_url && (
            <a
              className="text-link"
              href={lesson.video_url}
              target="_blank"
              rel="noopener noreferrer"
            >
              Abrir video en su sitio original <ArrowUpRight size={16} />
            </a>
          )}
          {lesson.content && <div className="lesson-content">{lesson.content}</div>}
          {!lesson.content && !lesson.video_url && <p>Contenido en preparación.</p>}
          {error && <Notice>{error.message}</Notice>}
          {message && <Notice success>{message}</Notice>}
          {!preview && (
            <div className="lesson-completion">
              <span>
                {completed
                  ? 'Completada. Puedes volver a revisarla cuando quieras.'
                  : 'Cuando termines, registra este paso.'}
              </span>
              <Button
                type="button"
                loading={busy}
                variant={completed ? 'secondary' : 'primary'}
                onClick={saveProgress}
              >
                {completed ? <CheckCircle2 size={18} /> : <Circle size={18} />}{' '}
                {completed ? 'Marcar como pendiente' : 'Marcar como completada'}
              </Button>
            </div>
          )}
        </>
      )}
    </article>
  );
}
export function ClassroomPage() {
  const { courseId } = useParams();
  return <Classroom key={courseId} courseId={courseId} />;
}
function Classroom({ courseId }) {
  const [modulePage, setModulePage] = useState(1),
    [lessonPage, setLessonPage] = useState(1);
  const [moduleId, setModuleId] = useState(null),
    [lessonId, setLessonId] = useState(null);
  const [updatedCourse, setUpdatedCourse] = useState(null),
    [completions, setCompletions] = useState({});
  const resource = useResource(`/learning/courses/${courseId}`);
  const modules = useResource(
    resource.data ? `/learning/courses/${courseId}/modules?page=${modulePage}&limit=20` : null,
  );
  const lessons = useResource(
    moduleId ? `/learning/modules/${moduleId}/lessons?page=${lessonPage}&limit=20` : null,
  );
  const course = updatedCourse || resource.data?.course;
  useEffect(() => {
    if (modules.data && !modules.data.data.some((item) => item.id === moduleId)) {
      setModuleId(modules.data.data[0]?.id || null);
      setLessonId(null);
      setLessonPage(1);
    }
  }, [modules.data, moduleId]);
  useEffect(() => {
    if (lessons.data && !lessons.data.data.some((item) => item.id === lessonId))
      setLessonId(lessons.data.data[0]?.id || null);
  }, [lessons.data, lessonId]);
  return (
    <section className="container section-space classroom-page">
      <Link className="text-link" to="/mis-cursos">
        <ArrowLeft size={17} /> Mis cursos
      </Link>
      <ResourceState {...resource} retry={resource.reload} />
      {course && (
        <>
          <header className="classroom-heading">
            <span className="eyebrow">UN PASO MÁS, A TU RITMO</span>
            <h1>{course.title}</h1>
            <p>{course.summary}</p>
            <CourseProgress course={course} />
          </header>
          <div className="panel assessment-section">
            <h2>¿Listo para demostrar lo aprendido?</h2>
            <p>
              Completa las lecciones publicadas para desbloquear la evaluación final. Se aprueba con
              80 % y tienes tres intentos.
            </p>
            <ActionLink
              className="button button-secondary"
              to={`/mis-cursos/${courseId}/evaluacion`}
            >
              Ver mi evaluación
            </ActionLink>
          </div>
          <CourseCertificate
            key={`${course.completed_lessons}-${course.total_lessons}`}
            courseId={courseId}
          />
          {!course.total_lessons && (
            <Notice success>
              Contenido en preparación. Aquí aparecerán las lecciones publicadas de tu curso.
            </Notice>
          )}
          <div className="classroom-layout">
            <aside className="panel classroom-outline">
              <h2>
                <BookOpen size={21} /> Tu ruta
              </h2>
              <ResourceState {...modules} retry={modules.reload} />
              {modules.data?.data.map((module) => (
                <Button
                  key={module.id}
                  className={`learning-module-button ${moduleId === module.id ? 'selected' : ''}`}
                  aria-pressed={moduleId === module.id}
                  onClick={() => {
                    setModuleId(module.id);
                    setLessonId(null);
                    setLessonPage(1);
                  }}
                  type="button"
                >
                  <span>
                    {module.position}. {module.title}
                  </span>
                  <small>
                    {module.total_lessons} {module.total_lessons === 1 ? 'lección' : 'lecciones'}
                  </small>
                </Button>
              ))}
              {modules.data?.total > 20 && (
                <Pagination
                  page={modulePage}
                  limit={20}
                  total={modules.data.total}
                  onPage={setModulePage}
                />
              )}
              {moduleId && (
                <div className="classroom-lessons">
                  <ResourceState {...lessons} retry={lessons.reload} />
                  {!lessons.loading && lessons.data?.data.length === 0 && (
                    <p>Contenido en preparación para este módulo.</p>
                  )}
                  {lessons.data?.data.map((lesson) => {
                    const done = completions[lesson.id] ?? Boolean(lesson.completed);
                    return (
                      <Button
                        key={lesson.id}
                        className={`learning-lesson-button ${lessonId === lesson.id ? 'selected' : ''}`}
                        aria-pressed={lessonId === lesson.id}
                        onClick={() => setLessonId(lesson.id)}
                        type="button"
                      >
                        {done ? <CheckCircle2 size={18} /> : <PlayCircle size={18} />}
                        <span>{lesson.title}</span>
                        {done && <span className="sr-only">Completada</span>}
                      </Button>
                    );
                  })}
                  {lessons.data?.total > 20 && (
                    <Pagination
                      page={lessonPage}
                      limit={20}
                      total={lessons.data.total}
                      onPage={setLessonPage}
                    />
                  )}
                </div>
              )}
            </aside>
            <div>
              {lessonId && lessons.data?.data.some((lesson) => lesson.id === lessonId) ? (
                <LessonReader
                  key={lessonId}
                  lessonId={lessonId}
                  onProgress={(result) => {
                    setUpdatedCourse(result.course);
                    setCompletions((previous) => ({
                      ...previous,
                      [lessonId]: result.progress.completed,
                    }));
                  }}
                />
              ) : (
                <div className="panel learning-empty">
                  <BookOpen size={32} />
                  <p>Elige una lección de tu ruta para comenzar.</p>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
