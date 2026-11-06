import { useState } from 'react';
import { useResource } from '../../hooks/useResource';
import { Button, Pagination, ResourceState, Field } from '../../components/ui';
export default function CoursePicker({
  selected,
  onSelect,
  disabled = false,
  searchLabel = 'Buscar curso para el horario',
}) {
  const [query, setQuery] = useState(''),
    [search, setSearch] = useState(''),
    [page, setPage] = useState(1),
    [open, setOpen] = useState(!selected);
  const resource = useResource(
    open && !disabled
      ? `/admin/courses?search=${encodeURIComponent(search)}&page=${page}&limit=5`
      : null,
  );
  return (
    <div className="course-picker">
      <span className="field-caption">Curso</span>
      {selected && (
        <div className="selected-course">
          <strong>{selected.title || 'Curso sin título'}</strong>
          {!disabled && (
            <Button type="button" className="text-link" onClick={() => setOpen(!open)}>
              {open ? 'Cerrar búsqueda' : 'Cambiar'}
            </Button>
          )}
        </div>
      )}
      {open && !disabled && (
        <div className="course-picker-search">
          <div className="admin-search">
            <Field
              type="search"
              aria-label={searchLabel}
              placeholder="Busca el curso por su título"
              value={query}
              maxLength={100}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  setSearch(query);
                  setPage(1);
                }
              }}
              label={searchLabel}
            />
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setSearch(query);
                setPage(1);
              }}
            >
              Buscar
            </Button>
          </div>
          <ResourceState
            {...resource}
            retry={resource.reload}
            empty={resource.data?.data.length === 0}
          />
          <div className="course-picker-options">
            {resource.data?.data.map((course) => (
              <Button
                type="button"
                key={course.id}
                onClick={() => {
                  onSelect(course);
                  setOpen(false);
                }}
              >
                <span>{course.title || 'Curso sin título'}</span>
                <small>
                  #{course.id} ·{' '}
                  {course.status === 'published'
                    ? 'Publicado'
                    : course.status === 'draft'
                      ? 'Borrador'
                      : 'Inactivo'}
                </small>
              </Button>
            ))}
          </div>
          {resource.data && resource.data.total > resource.data.limit && (
            <Pagination {...resource.data} onPage={setPage} />
          )}
        </div>
      )}
    </div>
  );
}
