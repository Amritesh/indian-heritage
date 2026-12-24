import { useId, useRef, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { cn } from '@/shared/lib/cn';

const navItems = [
  { to: '/', label: 'Home' },
  { to: '/collections', label: 'Explore' },
  { to: '/search', label: 'Search' },
  { to: '/about', label: 'About' },
];

export function Header() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const mobileNavId = useId();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const navigate = useNavigate();

  return (
    <header className="sticky top-0 z-40 bg-[#fdfcf0]/95 backdrop-blur-xl border-b border-outline-variant/30"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && mobileOpen) {
          setMobileOpen(false);
          toggleRef.current?.focus();
        }
      }}
    >
      <div className="flex justify-between items-center gap-3 px-4 sm:px-6 py-4 w-full max-w-7xl mx-auto">
        <Link to="/" className="flex min-w-0 items-center gap-2 sm:gap-4" onClick={() => setMobileOpen(false)}>
          <span aria-hidden="true" className="material-symbols-outlined text-primary text-2xl shrink-0">account_balance</span>
          <span className="font-headline text-primary italic text-base sm:text-xl tracking-tight font-semibold">
            Indian Heritage Gallery
          </span>
        </Link>
        <div className="hidden md:flex items-center gap-8">
          <nav aria-label="Main navigation" className="flex items-center gap-8">
            {navItems.map((item) => (
              <NavLink key={item.to} to={item.to} className={({ isActive }) => cn(
                'font-label text-sm font-medium uppercase tracking-wider py-3 transition-colors',
                isActive ? 'text-primary underline underline-offset-8' : 'text-on-surface/70 hover:text-primary',
              )}>{item.label}</NavLink>
            ))}
          </nav>
          <div className="h-6 w-px bg-primary/20" />
          <button type="button" onClick={() => navigate('/search')} className="text-primary hover:bg-primary/5 p-3 rounded-full transition-colors" aria-label="Search">
            <span aria-hidden="true" className="material-symbols-outlined">search</span>
          </button>
        </div>
        <button ref={toggleRef} type="button" className="md:hidden shrink-0 text-primary hover:bg-primary/5 p-3 rounded-full transition-colors"
          onClick={() => setMobileOpen(!mobileOpen)} aria-label="Toggle menu" aria-expanded={mobileOpen} aria-controls={mobileNavId}>
          <span aria-hidden="true" className="material-symbols-outlined">{mobileOpen ? 'close' : 'menu'}</span>
        </button>
      </div>
      {mobileOpen && (
        <nav id={mobileNavId} aria-label="Mobile navigation" className="md:hidden border-t border-outline-variant/20 bg-surface-container-lowest px-6 py-3 max-h-[70vh] overflow-y-auto">
          {navItems.map((item) => (
            <NavLink key={item.to} to={item.to} onClick={() => setMobileOpen(false)} className={({ isActive }) => cn(
              'block font-label text-sm font-semibold uppercase tracking-widest py-4 border-b border-outline-variant/20 transition-colors',
              isActive ? 'text-primary underline underline-offset-4' : 'text-on-surface/70 hover:text-primary',
            )}>{item.label}</NavLink>
          ))}
        </nav>
      )}
    </header>
  );
}
