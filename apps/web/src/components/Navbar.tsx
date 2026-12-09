import { Layers, Settings } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';

export function Navbar() {
  const location = useLocation();
  const isAdmin = location.pathname.startsWith('/admin');

  return (
    <header className="sticky top-0 z-20 border-b border-blue-900 bg-blue-950 text-white shadow-sm">
      <div className="flex h-16 w-full items-center justify-between px-4 sm:px-6 lg:px-10 2xl:px-14">
        <Link to="/" className="flex items-center gap-2.5 text-white hover:opacity-90">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 text-orange-400 shadow-sm">
            <Layers className="h-5 w-5" />
          </div>
          <div>
            <span className="text-base font-semibold tracking-tight text-orange-400">Ferresur</span>
            <span className="ml-2 hidden rounded-full bg-white/10 px-2 py-0.5 text-xs font-medium text-blue-50 sm:inline-block">
              Listas de Precios
            </span>
          </div>
        </Link>

        <nav className="flex items-center gap-1 sm:gap-2">
          <Link
            to="/"
            aria-current={!isAdmin ? 'page' : undefined}
            className={`rounded-lg px-2.5 py-2 text-xs font-medium transition sm:px-3.5 sm:text-sm ${
              !isAdmin
                ? 'bg-orange-400 text-blue-950 shadow-sm'
                : 'text-blue-100 hover:bg-blue-900 hover:text-white'
            }`}
          >
            <span className="sm:hidden">Listas</span>
            <span className="hidden sm:inline">Listas disponibles</span>
          </Link>
          <Link
            to="/admin"
            aria-current={isAdmin ? 'page' : undefined}
            aria-label="Administración"
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium transition sm:px-3.5 sm:text-sm ${
              isAdmin
                ? 'bg-orange-400 text-blue-950 shadow-sm'
                : 'text-blue-100 hover:bg-blue-900 hover:text-white'
            }`}
          >
            <Settings className="h-4 w-4" />
            <span className="hidden sm:inline">Administración</span>
          </Link>
        </nav>
      </div>
    </header>
  );
}
