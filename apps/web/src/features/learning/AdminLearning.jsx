import { useState } from 'react';
import { BookOpen, Eye, FileText, Pencil, Plus } from 'lucide-react';
import {
  Button,
  Field,
  Modal,
  Notice,
  Pagination,
  ResourceState,
  SelectField,
  Form,
} from '../../components/ui';
import { useResource } from '../../hooks/useResource';
import { api } from '../../services/api';
import CoursePicker from '../booking/CoursePicker';
import { LessonReader } from './Learning';
const statusLabels = {
  draft: 'Borrador',
  published: 'Publicado',
  archived: 'Archivado',
};
function ContentFilters({ onChange, label }) {
  return (
    <Form
      className="learning-filters"
      onSubmit={(event) => {
        event.preventDefault();
        onChange(Object.fromEntries(new FormData(event.currentTarget)));
      }}
    >
      <Field
        type="search"
        name="search"
        aria-label={`Buscar ${label}`}
        placeholder={`Buscar ${label}`}
        maxLength={100}
        label={`Buscar ${label}`}
      />
      <SelectField name="status" aria-label={`Estado de ${label}`} label={`Estado de ${label}`}>
        <option value="">Todos los estados</option>
        {Object.entries(statusLabels).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </SelectField>
      <Button type="submit" variant="secondary">
        Filtrar
      </Button>
    </Form>
  );
}
export default function AdminLearning() {
  const [course, setCourse] = useState(null),
    [module, setModule] = useState(null);
  const [modulePage, setModulePage] = useState(1),
    [lessonPage, setLessonPage] = useState(1);
  const [moduleFilters, setModuleFilters] = useState({
      search: '',
      status: '',
    }),
    [lessonFilters, setLessonFilters] = useState({
      search: '',
      status: '',
    });
  const [moduleEdit, setModuleEdit] = useState(null),
    [lessonEdit, setLessonEdit] = useState(null),
    [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(null),
    [message, setMessage] = useState('');
  const modules = useResource(
    course
      ? `/admin/learning/courses/${course.id}/modules?page=${modulePage}&limit=20&${new URLSearchParams(moduleFilters)}`
      : null,
  );
  const lessons = useResource(
    module
      ? `/admin/learning/modules/${module.id}/lessons?page=${lessonPage}&limit=20&${new URLSearchParams(lessonFilters)}`
      : null,
  );
  function chooseCourse(value) {
    setCourse(value);
    setModule(null);
    setModulePage(1);
    setLessonPage(1);
    setModuleFilters({
      search: '',
      status: '',
    });
    setLessonFilters({
      search: '',
      status: '',
    });
    setError(null);
    setMessage('');
  }
  async function editLesson(id) {
    setError(null);
    setBusy(true);
    try {
      setLessonEdit((await api(`/admin/learning/lessons/${id}`)).lesson);
    } catch (error) {
      setError(error);
    } finally {
      setBusy(false);
    }
  }
  async function save(event, isLesson) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setMessage('');
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    const body = isLesson
      ? {
          ...fields,
          id: lessonEdit.id || null,
          moduleId: lessonEdit.module_id || module.id,
        }
      : {
          ...fields,
          id: moduleEdit.id || null,
          courseId: moduleEdit.course_id || course.id,
        };
    try {
      const result = await api(`/admin/learning/${isLesson ? 'lessons' : 'modules'}`, {
        method: 'POST',
        body,
      });
      setMessage(result.message);
      if (isLesson) {
        setLessonEdit(null);
        lessons.reload();
        modules.reload();
      } else {
        setModuleEdit(null);
        modules.reload();
        if (module?.id === body.id)
          setModule({
            ...module,
            ...fields,
          });
      }
    } catch (error) {
      setError(error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="section-heading">
        <div>
          <span className="eyebrow">APRENDER, UN PASO A LA VEZ</span>
          <h1>Contenido de cursos.</h1>
          <p>Organiza módulos, publica lecciones y revisa lo que verá el alumno.</p>
        </div>
      </div>
      {error && !moduleEdit && !lessonEdit && <Notice>{error.message}</Notice>}
      {message && <Notice success>{message}</Notice>}
      <div className="panel">
        <CoursePicker
          selected={course}
          onSelect={chooseCourse}
          disabled={busy}
          searchLabel="Buscar curso para el contenido"
        />
      </div>
      {course && (
        <div className="admin-learning-layout">
          <section className="panel">
            <div className="section-heading">
              <h2>
                <BookOpen size={21} /> Módulos
              </h2>
              <Button
                type="button"
                onClick={() => {
                  setError(null);
                  setModuleEdit({
                    position: 1,
                    status: 'draft',
                  });
                }}
              >
                <Plus size={17} /> Nuevo módulo
              </Button>
            </div>
            <ContentFilters
              key={course.id}
              label="módulos"
              onChange={(filters) => {
                setModuleFilters(filters);
                setModulePage(1);
              }}
            />
            <ResourceState {...modules} retry={modules.reload} empty={modules.data?.total === 0} />
            <div className="learning-admin-list">
              {modules.data?.data.map((item) => (
                <article key={item.id} className={module?.id === item.id ? 'selected' : ''}>
                  <div>
                    <span className="pill">{statusLabels[item.status]}</span>
                    <h3>
                      {item.position}. {item.title}
                    </h3>
                    <small>
                      {item.total_lessons} {item.total_lessons === 1 ? 'lección' : 'lecciones'}
                    </small>
                  </div>
                  <div className="learning-actions">
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => {
                        setModule(item);
                        setLessonPage(1);
                        setLessonFilters({
                          search: '',
                          status: '',
                        });
                      }}
                    >
                      Ver lecciones
                    </Button>
                    <Button
                      type="button"
                      className="icon-button"
                      aria-label={`Editar módulo ${item.title}`}
                      onClick={() => {
                        setError(null);
                        setModuleEdit(item);
                      }}
                    >
                      <Pencil size={18} />
                    </Button>
                  </div>
                </article>
              ))}
            </div>
            {modules.data && (
              <Pagination
                page={modulePage}
                limit={20}
                total={modules.data.total}
                onPage={setModulePage}
              />
            )}
          </section>
          <section className="panel">
            <div className="section-heading">
              <h2>
                <FileText size={21} /> {module ? module.title : 'Lecciones'}
              </h2>
              {module && (
                <Button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setLessonEdit({
                      position: 1,
                      status: 'draft',
                      content: '',
                      video_url: '',
                    });
                  }}
                >
                  <Plus size={17} /> Nueva lección
                </Button>
              )}
            </div>
            {!module && <p>Selecciona un módulo para administrar sus lecciones.</p>}
            {module && (
              <>
                <ContentFilters
                  key={module.id}
                  label="lecciones"
                  onChange={(filters) => {
                    setLessonFilters(filters);
                    setLessonPage(1);
                  }}
                />
                <ResourceState
                  {...lessons}
                  retry={lessons.reload}
                  empty={lessons.data?.total === 0}
                />
                <div className="learning-admin-list">
                  {lessons.data?.data.map((lesson) => (
                    <article key={lesson.id}>
                      <div>
                        <span className="pill">{statusLabels[lesson.status]}</span>
                        <h3>
                          {lesson.position}. {lesson.title}
                        </h3>
                      </div>
                      <div className="learning-actions">
                        <Button
                          type="button"
                          className="icon-button"
                          aria-label={`Vista previa de ${lesson.title}`}
                          onClick={() => setPreview(lesson.id)}
                        >
                          <Eye size={18} />
                        </Button>
                        <Button
                          type="button"
                          className="icon-button"
                          disabled={busy}
                          aria-label={`Editar lección ${lesson.title}`}
                          onClick={() => editLesson(lesson.id)}
                        >
                          <Pencil size={18} />
                        </Button>
                      </div>
                    </article>
                  ))}
                </div>
                {lessons.data && (
                  <Pagination
                    page={lessonPage}
                    limit={20}
                    total={lessons.data.total}
                    onPage={setLessonPage}
                  />
                )}
              </>
            )}
          </section>
        </div>
      )}
      {(moduleEdit || lessonEdit) && (
        <Modal
          title={
            lessonEdit
              ? lessonEdit.id
                ? 'Editar lección'
                : 'Nueva lección'
              : moduleEdit.id
                ? 'Editar módulo'
                : 'Nuevo módulo'
          }
          onClose={() => {
            if (!busy) {
              setModuleEdit(null);
              setLessonEdit(null);
              setError(null);
            }
          }}
        >
          {error && <Notice>{error.message}</Notice>}
          <Form className="stack-form" onSubmit={(event) => save(event, Boolean(lessonEdit))}>
            <Field
              name="title"
              label="Título"
              required
              defaultValue={(lessonEdit || moduleEdit).title || ''}
              error={error?.fields?.title}
            />
            <div className="form-row">
              <Field
                name="position"
                label="Orden"
                type="number"
                min={1}
                max={2147483647}
                step={1}
                required
                defaultValue={(lessonEdit || moduleEdit).position}
                error={error?.fields?.position}
              />
              <SelectField
                name="status"
                defaultValue={(lessonEdit || moduleEdit).status}
                label="Estado"
              >
                {Object.entries(statusLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </SelectField>
            </div>
            {lessonEdit && (
              <>
                <Field
                  name="content"
                  rows={10}
                  maxLength={10000}
                  defaultValue={lessonEdit.content}
                  aria-invalid={!!error?.fields?.content}
                  label="Contenido de la lección"
                  error={error?.fields?.content}
                  hint="Escribe la explicación, los ejemplos y la práctica. Hasta 10,000 caracteres."
                  multiline
                />
                <Field
                  name="videoUrl"
                  label="Video de YouTube o Vimeo (opcional)"
                  type="url"
                  maxLength={1000}
                  defaultValue={lessonEdit.video_url || ''}
                  error={error?.fields?.videoUrl}
                  hint="Usa un enlace HTTPS al video. Para publicar, añade un video o al menos 20 caracteres de contenido."
                />
              </>
            )}
            <div className="learning-actions">
              <Button type="submit" loading={busy}>
                Guardar {lessonEdit ? 'lección' : 'módulo'}
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={() => {
                  setModuleEdit(null);
                  setLessonEdit(null);
                  setError(null);
                }}
              >
                Cancelar
              </Button>
            </div>
          </Form>
        </Modal>
      )}
      {preview && (
        <Modal title="Vista previa de la lección" onClose={() => setPreview(null)}>
          <LessonReader key={preview} lessonId={preview} preview />
        </Modal>
      )}
    </>
  );
}
