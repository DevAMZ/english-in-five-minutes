import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  BookOpen,
  ExternalLink,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Users,
  X,
  CalendarDays,
  CalendarCheck2,
  CreditCard,
} from 'lucide-react';
import { Brand, Notice, roleLabel, Button } from '../components/ui';
import { useAuth } from '../features/auth/AuthContext';
import Drawer from '@mui/material/Drawer';
import IconButton from '@mui/material/IconButton';
import useMediaQuery from '@mui/material/useMediaQuery';
export default function AdminLayout() {
  const { user, logout } = useAuth(),
    [open, setOpen] = useState(false),
    [error, setError] = useState(null);
  const location = useLocation();
  const mobile = useMediaQuery('(max-width: 800px)');
  useEffect(() => setOpen(false), [mobile, location.pathname]);
  const title =
    {
      '/admin': 'Vista general',
      '/admin/cursos': 'Cursos',
      '/admin/contenido': 'Contenido de cursos',
      '/admin/evaluaciones': 'Evaluaciones',
      '/admin/constancias': 'Constancias',
      '/admin/usuarios': 'Usuarios',
      '/admin/bitacora': 'Bitácora',
      '/admin/horarios': 'Horarios y cupos',
      '/admin/reservas': 'Reservas',
      '/admin/pagos': 'Pagos',
    }[location.pathname] || 'Administración';
  const sidebar = (
    <>
      <div className="sidebar-brand">
        <Brand light />
        {mobile && (
          <IconButton
            type="button"
            aria-label="Cerrar menú"
            onClick={() => setOpen(false)}
            className="sidebar-close"
          >
            <X size={22} />
          </IconButton>
        )}
      </div>
      <span className="sidebar-caption">TU CENTRO DE CONTROL</span>
      <nav aria-label="Administración" onClick={() => setOpen(false)}>
        <NavLink end to="/admin">
          <LayoutDashboard size={20} />
          Vista general
        </NavLink>
        <NavLink to="/admin/cursos">
          <BookOpen size={20} />
          Cursos
        </NavLink>
        <NavLink to="/admin/horarios">
          <CalendarDays size={20} />
          Horarios y cupos
        </NavLink>
        <NavLink to="/admin/contenido">
          <BookOpen size={20} />
          Contenido de cursos
        </NavLink>
        <NavLink to="/admin/evaluaciones">
          <BookOpen size={20} />
          Evaluaciones
        </NavLink>
        <NavLink to="/admin/constancias">
          <BookOpen size={20} />
          Constancias
        </NavLink>
        <NavLink to="/admin/reservas">
          <CalendarCheck2 size={20} />
          Reservas
        </NavLink>
        <NavLink to="/admin/pagos">
          <CreditCard size={20} />
          Pagos
        </NavLink>
        {user.role === 'superadmin' && (
          <>
            <NavLink to="/admin/usuarios">
              <Users size={20} />
              Usuarios
            </NavLink>
            <NavLink to="/admin/bitacora">
              <History size={20} />
              Bitácora
            </NavLink>
          </>
        )}
      </nav>
      <div className="sidebar-bottom">
        <Link to="/">
          <ExternalLink size={18} />
          Ver sitio público
        </Link>
        <Button onClick={() => logout().catch(setError)} type="button">
          <LogOut size={18} />
          Cerrar sesión
        </Button>
        <div className="sidebar-user">
          <span className="avatar">{user.first_name.slice(0, 1)}</span>
          <div>
            <strong>{user.first_name}</strong>
            <small>{roleLabel(user.role)}</small>
          </div>
        </div>
      </div>
    </>
  );
  return (
    <div className="admin-shell">
      {mobile ? (
        <Drawer
          open={open}
          onClose={() => setOpen(false)}
          slotProps={{
            paper: {
              className: 'admin-sidebar admin-mobile-drawer',
              id: 'admin-mobile-navigation',
              role: 'dialog',
              'aria-label': 'Menú de administración',
            },
          }}
        >
          {sidebar}
        </Drawer>
      ) : (
        <aside className="admin-sidebar">{sidebar}</aside>
      )}
      <div className="admin-main">
        <header className="admin-topbar">
          <div>
            <Button
              className="mobile-menu icon-button"
              aria-label={open ? 'Cerrar menú' : 'Abrir menú'}
              aria-expanded={open}
              aria-controls={mobile ? 'admin-mobile-navigation' : undefined}
              onClick={() => setOpen(!open)}
              type="button"
            >
              {open ? <X /> : <Menu />}
            </Button>
            <span>
              Administración <span className="breadcrumb-slash">/</span> <strong>{title}</strong>
            </span>
          </div>
          <Link to="/mi-cuenta" className="admin-profile">
            <span className="avatar">{user.first_name.slice(0, 1)}</span>
            <span>{user.first_name}</span>
          </Link>
        </header>
        <main className="admin-content">
          {error && <Notice>{error.message}</Notice>}
          <Outlet />
        </main>
        <footer className="admin-footer">
          English in Five Minutes <span>Un pequeño paso, cada día.</span>
        </footer>
      </div>
    </div>
  );
}
