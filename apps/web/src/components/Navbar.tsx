import { Layers, Settings } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';

export function Navbar() {
  const location = useLocation();
  const isAdmin = location.pathname.startsWith('/admin');

  return (
    <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link to="/" className="flex items-center gap-2.5 text-slate-900 hover:opacity-90">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-950 text-orange-400 shadow-sm">
            <Layers className="h-5 w-5" />
          </div>
          <div>
            <span className="text-base font-semibold tracking-tight text-orange-600">Ferresur</span>
            <span className="ml-2 hidden rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-900 sm:inline-block">
              Listas de Precios
            </span>
          </div>
        </Link>

        <nav className="flex items-center gap-2">
          <Link
            to="/"
            className={`rounded-lg px-3.5 py-2 text-sm font-medium transition ${
              !isAdmin
                ? 'bg-blue-50 text-blue-950'
                : 'text-slate-600 hover:bg-blue-50 hover:text-blue-950'
            }`}
          >
            Listas disponibles
          </Link>
          <Link
            to="/admin"
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
              isAdmin
                ? 'bg-blue-950 text-white shadow-sm'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Settings className="h-4 w-4" />
            Administración
          </Link>
        </nav>
      </div>
    </header>
  );
}
