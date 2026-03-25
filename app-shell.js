// ==================== middleware.js ====================
// filepath: middleware.js

import { NextResponse } from 'next/server';

const PUBLIC = ['/login', '/setup', '/api/auth', '/api/setup', '/api/health', '/_next', '/favicon.ico'];

export function middleware(request) {
  const { pathname } = request.nextUrl;

  if (PUBLIC.some((p) => pathname.startsWith(p))) {
    return NextResponse.next();
  }

  // Session cookie existence check (cryptographic validation happens in route handlers)
  const session = request.cookies.get('nvs-session');
  if (!session?.value) {
    return NextResponse.redirect(new URL('/login', request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|public/).*)'],
};


// ==================== app/globals.css ====================
// filepath: app/globals.css

@import "tailwindcss";

/* Class-based dark mode: applies when .dark is on <html> or any ancestor */
@custom-variant dark (&:is(.dark *));

@theme {
  --color-surface:    #111827;   /* gray-900 */
  --color-surface-2:  #1f2937;   /* gray-800 */
  --color-border:     #374151;   /* gray-700 */
  --color-primary:    #3b82f6;   /* blue-500 */
  --color-danger:     #ef4444;   /* red-500 */
  --color-success:    #22c55e;   /* green-500 */
  --color-warning:    #f59e0b;   /* amber-500 */
}

html {
  color-scheme: dark light;
}

html.dark {
  color-scheme: dark;
}

body {
  @apply bg-white text-gray-900;
}

html.dark body {
  @apply bg-gray-950 text-gray-100;
}

/* Scrollbar styling */
::-webkit-scrollbar       { width: 6px; height: 6px; }
::-webkit-scrollbar-track { @apply bg-gray-900; }
::-webkit-scrollbar-thumb { @apply bg-gray-600 rounded; }


// ==================== app/layout.jsx ====================
// filepath: app/layout.jsx

import './globals.css';
import { ThemeProvider } from '@/context/ThemeContext';

export const metadata = {
  title: 'Network Vulnerability Scanner',
  description: 'Internal network vulnerability scanning dashboard — Stratix',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head />
      <body>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}


// ==================== app/page.jsx ====================
// filepath: app/page.jsx
// Root redirect — first-run → /setup, else → /assets

import { redirect } from 'next/navigation';
import { checkFirstRun } from '@/lib/auth/firstRun';

export default function RootPage() {
  const isFirstRun = checkFirstRun();
  redirect(isFirstRun ? '/setup' : '/assets');
}


// ==================== context/ThemeContext.jsx ====================
// filepath: context/ThemeContext.jsx
'use client';

import { createContext, useContext, useEffect, useState } from 'react';

const ThemeContext = createContext({ theme: 'dark', toggleTheme: () => {} });

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState('dark');

  useEffect(() => {
    const stored = localStorage.getItem('nvs-theme') || 'dark';
    setTheme(stored);
    document.documentElement.classList.toggle('dark', stored === 'dark');
  }, []);

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    localStorage.setItem('nvs-theme', next);
    document.documentElement.classList.toggle('dark', next === 'dark');
  };

  return <ThemeContext.Provider value={{ theme, toggleTheme }}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}


// ==================== context/AuthContext.jsx ====================
// filepath: context/AuthContext.jsx
'use client';

import { createContext, useContext, useState } from 'react';

const AuthContext = createContext({ user: null, setUser: () => {} });

export function AuthProvider({ children, initialUser = null }) {
  const [user, setUser] = useState(initialUser);
  return <AuthContext.Provider value={{ user, setUser }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}


// ==================== hooks/useAssets.js ====================
// filepath: hooks/useAssets.js
'use client';

import useSWR from 'swr';

const fetcher = (url) => fetch(url).then((r) => r.json());

export function useAssets() {
  const { data, error, mutate, isLoading } = useSWR('/api/assets', fetcher);

  async function createAsset(payload) {
    const res = await fetch('/api/assets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw await res.json();
    await mutate();
    return res.json();
  }

  async function updateAsset(id, payload) {
    const res = await fetch(`/api/assets/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw await res.json();
    await mutate();
    return res.json();
  }

  async function deleteAsset(id) {
    const res = await fetch(`/api/assets/${id}`, { method: 'DELETE' });
    if (!res.ok) throw await res.json();
    await mutate();
  }

  return { assets: data || [], error, isLoading, createAsset, updateAsset, deleteAsset, mutate };
}


// ==================== hooks/useUnsavedChanges.js ====================
// filepath: hooks/useUnsavedChanges.js
'use client';

import { useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';

export function useUnsavedChanges(isDirty) {
  const router = useRouter();
  const isDirtyRef = useRef(isDirty);

  useEffect(() => {
    isDirtyRef.current = isDirty;
  }, [isDirty]);

  useEffect(() => {
    const handleBeforeUnload = (e) => {
      if (isDirtyRef.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  const guardedNavigate = useCallback(
    (href) => {
      if (!isDirtyRef.current) {
        router.push(href);
        return;
      }
      const ok = window.confirm('You have unsaved changes. Leave anyway?');
      if (ok) router.push(href);
    },
    [router]
  );

  return { guardedNavigate };
}
