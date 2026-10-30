import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowUpRight, BookOpen, Check, Search, Sparkles, Target } from 'lucide-react';
import { useResource } from '../../hooks/useResource';
import { Button, currency, levelLabel, Pagination, ResourceState } from '../../components/ui';
import { useAuth } from '../auth/AuthContext';

export function CourseCard({ course, index = 0 }) {
  return (
    <article className="course-card">
      <Link
        to={`/cursos/${course.slug}`}
        className={`course-art art-${index % 3}`}
        tabIndex={-1}
        aria-hidden="true"
      >
        <span className="art-label">ENGLISH / YOUR NEXT STEP</span>
        <div className="art-word">
          {course.level === 'beginner' ? (
            <>
              Hello,
              <br />
              <i>world.</i>
            </>
          ) : index % 2 ? (
            <>
              Own your
              <br />
              <i>next step.</i>
            </>
          ) : (
            <>
              Let’s
              <br />
              <i>talk.</i>
            </>
          )}
        </div>
        <span className="art-orbit" />
        <ArrowUpRight className="art-arrow" />
      </Link>
      <div className="course-content">
        <div className="course-meta">
          <span>
            <span className="tiny-dot" />
            {levelLabel(course.level)}
          </span>
          <span>Inglés práctico</span>
        </div>
        <h3>
          <Link to={`/cursos/${course.slug}`}>{course.title}</Link>
        </h3>
        <p>{course.summary}</p>
        <div className="course-bottom">
          <strong>
            {currency(course.price)} <small>MXN</small>
          </strong>
          <Link
            to={`/cursos/${course.slug}`}
            aria-label={`Ver ${course.title}`}
            className="round-link"
          >
            <ArrowUpRight size={21} />
          </Link>
        </div>
      </div>
    </article>
  );
}
export function CoursesPage() {
  const [query, setQuery] = useState(''),
    [search, setSearch] = useState(''),
    [page, setPage] = useState(1);
  const resource = useResource(
    `/courses?search=${encodeURIComponent(search)}&page=${page}&limit=9`,
  );
  return (
    <section className="container section-space">
      <span className="eyebrow">ENCUENTRA TU SIGUIENTE PASO</span>
      <div className="section-heading">
        <div>
          <h1>Una ruta para cada objetivo.</h1>
          <p>No importa dónde empieces. Lo importante es hacia dónde quieres ir.</p>
        </div>
      </div>
      <form
        className="search-bar"
        onSubmit={(event) => {
          event.preventDefault();
          setPage(1);
          setSearch(query);
        }}
      >
        <Search size={20} />
        <input
          aria-label="Buscar cursos"
          placeholder="¿Qué te gustaría aprender?"
          value={query}
          maxLength={100}
          onChange={(event) => setQuery(event.target.value)}
        />
        <Button type="submit">Buscar</Button>
      </form>
      <ResourceState
        {...resource}
        retry={resource.reload}
        empty={resource.data?.data.length === 0}
      />
      <div className="course-grid">
        {resource.data?.data.map((course, index) => (
          <CourseCard key={course.id} course={course} index={index} />
        ))}
      </div>
      {resource.data && <Pagination {...resource.data} onPage={setPage} />}
    </section>
  );
}
export function CoursePage() {
  const { slug } = useParams(),
    { user } = useAuth();
  const resource = useResource(`/courses/${encodeURIComponent(slug)}`);
  const course = resource.data?.course;
  return (
    <section className="container section-space">
      <Link to="/cursos" className="back-link">
        ← Todos los cursos
      </Link>
      <ResourceState {...resource} retry={resource.reload} />
      {course && (
        <div className="course-detail">
          <div>
            <span className="eyebrow">
              {levelLabel(course.level).toUpperCase()} · INGLÉS PRÁCTICO
            </span>
            <h1>{course.title}</h1>
            <p className="lead">{course.summary}</p>
            <div className="detail-description">
              <h2>Tu siguiente paso empieza aquí</h2>
              <p>{course.description}</p>
            </div>
            <div className="detail-benefits">
              <span>
                <Target />
                Objetivos claros
              </span>
              <span>
                <BookOpen />
                Aprendizaje práctico
              </span>
              <span>
                <Sparkles />A tu ritmo
              </span>
            </div>
          </div>
          <aside className="enrollment-card">
            <span>Invierte en tu siguiente paso</span>
            <strong>
              {currency(course.price)} <small>MXN</small>
            </strong>
            <p>Las inscripciones abrirán pronto. Crea tu cuenta para preparar tu perfil.</p>
            <Link className="button button-primary" to={user ? '/mi-cuenta' : '/registro'}>
              {user ? 'Ir a mi cuenta' : 'Crear mi cuenta'}
              <ArrowUpRight size={18} />
            </Link>
            <small>
              <Check size={15} />
              Sin cobros al crear tu cuenta
            </small>
          </aside>
        </div>
      )}
    </section>
  );
}
