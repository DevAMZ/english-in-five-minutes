import {
  ArrowRight,
  ArrowUpRight,
  AudioLines,
  BookOpen,
  Check,
  Globe2,
  MessageCircle,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useResource } from '../../hooks/useResource';
import { CourseCard } from '../courses/Courses';
import { ResourceState, ActionLink } from '../../components/ui';
export default function HomePage() {
  const courses = useResource('/courses?limit=3');
  return (
    <>
      <section className="hero container">
        <div className="hero-copy">
          <span className="hero-tag">
            <span className="tiny-dot" />
            UN PEQUEÑO PASO, CADA DÍA
          </span>
          <h1>
            Tu futuro
            <br />
            suena mejor
            <br />
            en{' '}
            <span className="highlight">
              inglés.
              <svg viewBox="0 0 310 26" aria-hidden="true">
                <path d="M7 17Q150-6 300 12M20 24Q140 5 290 17" />
              </svg>
            </span>
          </h1>
          <p>
            No necesitas saberlo todo para empezar.
            <br />
            Encuentra tu ruta, gana confianza y abre la puerta a lo que viene.
          </p>
          <div className="hero-actions">
            <ActionLink to="/cursos" className="button button-primary">
              Encuentra tu curso <ArrowUpRight size={20} />
            </ActionLink>
            <a href="#metodo" className="text-link">
              Conoce el método <ArrowRight size={17} />
            </a>
          </div>
          <div className="hero-note">
            <span className="note-icon">
              <Check size={15} />
            </span>
            Inglés para la vida real. A tu ritmo.
          </div>
        </div>
        <div className="hero-visual" aria-label="Hello, future. Tu siguiente paso comienza hoy.">
          <div className="visual-grid" />
          <div className="orbit orbit-one" />
          <div className="orbit orbit-two" />
          <span className="floating-star">✦</span>
          <div className="floating-badge">
            <Globe2 size={23} />
            <span>
              Un idioma.
              <br />
              <strong>Más posibilidades.</strong>
            </span>
          </div>
          <div className="hello-card">
            <div className="hello-top">
              <span className="mini-logo">5′</span>
              <span>YOUR NEXT CHAPTER</span>
              <Sparkles size={20} />
            </div>
            <div className="hello-title">
              Hello,
              <br />
              <span>future.</span>
            </div>
            <div className="hello-bottom">
              <span>Empieza con un “hello”.</span>
              <AudioLines size={30} />
            </div>
          </div>
          <div className="confidence-badge">
            <span>
              <TrendingUp size={22} />
            </span>
            <div>
              Un paso más cerca
              <br />
              <strong>de tu mejor versión.</strong>
            </div>
            <span className="badge-arrow">↗</span>
          </div>
          <span className="visual-caption">MAKE ROOM FOR WHAT’S NEXT.</span>
        </div>
      </section>
      <div className="promise-strip">
        <div className="container">
          <span>
            <Target size={19} />
            Aprende con un objetivo
          </span>
          <span>
            <MessageCircle size={19} />
            Comunícate con confianza
          </span>
          <span>
            <BookOpen size={19} />
            Practica para la vida real
          </span>
          <span>
            <Globe2 size={19} />
            Amplía tus posibilidades
          </span>
        </div>
      </div>
      <section className="container section-space">
        <div className="section-heading">
          <div>
            <span className="eyebrow">ELIGE HACIA DÓNDE QUIERES IR</span>
            <h2>Tu objetivo. Tu siguiente curso.</h2>
            <p>Desde tu primer “hello” hasta tu próxima gran oportunidad.</p>
          </div>
          <Link to="/cursos" className="text-link">
            Explorar todos <ArrowUpRight size={18} />
          </Link>
        </div>
        <ResourceState
          {...courses}
          retry={courses.reload}
          empty={courses.data?.data.length === 0}
        />
        <div className="course-grid">
          {courses.data?.data.map((course, index) => (
            <CourseCard key={course.id} course={course} index={index} />
          ))}
        </div>
      </section>
      <section className="method-section" id="metodo">
        <div className="container">
          <div className="section-heading">
            <div>
              <span className="eyebrow">MENOS COMPLICACIONES. MÁS POSIBILIDADES.</span>
              <h2>
                Los grandes cambios
                <br />
                empiezan con pequeños pasos.
              </h2>
            </div>
            <p>
              No se trata de hacerlo perfecto.
              <br />
              Se trata de empezar y seguir avanzando.
            </p>
          </div>
          <div className="method-grid">
            {[
              [
                '01',
                'Encuentra tu motivo',
                'Viajar, crecer profesionalmente o conversar con más seguridad. Tu objetivo marca el camino.',
                Target,
              ],
              [
                '02',
                'Elige tu siguiente paso',
                'Explora cursos según tu nivel y encuentra una ruta que conecte con lo que quieres lograr.',
                BookOpen,
              ],
              [
                '03',
                'Haz espacio para ti',
                'Crea tu cuenta y prepara tu perfil. Tu próxima oportunidad comienza con una decisión.',
                Sparkles,
              ],
            ].map(([number, title, text, Icon]) => (
              <article key={number}>
                <div>
                  <span>{number}</span>
                  <Icon size={24} />
                </div>
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>
      <section className="container">
        <div className="cta-banner">
          <span className="eyebrow">TU PRÓXIMO CAPÍTULO TE ESPERA</span>
          <h2>
            Empieza con cinco minutos.
            <br />
            Descubre hasta dónde puedes llegar.
          </h2>
          <ActionLink to="/registro" className="button button-lime">
            Quiero dar el primer paso <ArrowUpRight size={20} />
          </ActionLink>
          <span className="cta-star">✳</span>
        </div>
      </section>
    </>
  );
}
