'use client';

import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';

export function ThemeToggle() {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  useEffect(() => {
    const saved = localStorage.getItem('sr-theme');
    const initial = saved === 'light' ? 'light' : 'dark';
    setTheme(initial);
    document.documentElement.dataset.theme = initial;
  }, []);

  function toggle() {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    localStorage.setItem('sr-theme', next);
    document.documentElement.dataset.theme = next;
  }

  return (
    <button className="btn btn-sm" onClick={toggle} title={theme === 'dark' ? 'Modo claro' : 'Modo oscuro'}>
      {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
      <span className="desktop-only">{theme === 'dark' ? 'Claro' : 'Oscuro'}</span>
    </button>
  );
}
