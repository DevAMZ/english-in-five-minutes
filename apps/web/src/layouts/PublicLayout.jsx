import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { ArrowUpRight, Menu, X } from 'lucide-react';
import { Brand, Button, ActionLink } from '../components/ui';
import { useAuth } from '../features/auth/AuthContext';
export default function PublicLayout() {
  const [open, setOpen] = useState(false);
  const { user } = useAuth();
  return (
    <>
      <header className="site-header">
        <div className="container nav-bar">
          <Brand />
          <Button
            className="mobile-menu icon-button"
            aria-label={open ? 'Cerrar menú' : 'Abrir menú'}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            type="button"
          >
            {open ? <X /> : <Menu />}
          </Button>
          <nav
            className={open ? 'site-nav open' : 'site-nav'}
            onClick={() => setOpen(false)}
            aria-label="Navegación principal"
          >
            <NavLink to="/" end>
              Inicio
            </NavLink>
            <NavLink to="/cursos">Nuestros cursos</NavLink>
            <a href="/#metodo">El método</a>
            {user ? (
              <>
                <NavLink to="/mis-cursos">Mis cursos</NavLink>
                <ActionLink
                  className="button button-primary button-small"
                  to={user.role === 'student' ? '/mi-cuenta' : '/admin'}
                >
                  Mi espacio <ArrowUpRight size={17} />
                </ActionLink>
              </>
            ) : (
              <>
                <NavLink to="/login" className="login-link">
                  Iniciar sesión
                </NavLink>
                <ActionLink className="button button-primary button-small" to="/registro">
                  Empieza hoy <ArrowUpRight size={17} />
                </ActionLink>
              </>
            )}
          </nav>
        </div>
      </header>
      <main>
        <Outlet />
      </main>
      <footer className="site-footer">
        <div className="container footer-content">
          <Brand light />
          <p>
            Pequeños pasos.
            <br />
            Grandes conversaciones.
          </p>
          <div>
            <Link to="/cursos">Explora los cursos</Link>
            <Link to="/login">Accede a tu cuenta</Link>
          </div>
        </div>
        <div className="container footer-bottom">
          <span>© {new Date().getFullYear()} English in Five Minutes.</span>
          <span>Hecho para tu siguiente paso.</span>
        </div>
      </footer>
    </>
  );
}
