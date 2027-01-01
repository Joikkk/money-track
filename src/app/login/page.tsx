'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Lock, Wallet, AlertCircle } from 'lucide-react';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const configured = isSupabaseConfigured();

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!configured) {
      setError('Konfigurasi Supabase belum diisi. Tambahkan NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_ANON_KEY.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const supabase = createClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (signInError) {
        setError('Email atau kata sandi salah. Periksa kembali kredensial akun pribadi kamu.');
        setLoading(false);
        return;
      }

      router.replace('/');
      router.refresh();
    } catch {
      setError('Gagal terhubung ke layanan autentikasi. Coba lagi beberapa saat.');
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[var(--bg-canvas)] px-4 py-10">
      <div className="w-full max-w-sm rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-7 shadow-xs">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-primary)] text-[var(--accent-on-primary)]">
            <Wallet className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-[var(--ink-primary)]">
              Money Track
            </h1>
            <p className="text-xs text-[var(--ink-muted)]">
              Akses privat satu akun
            </p>
          </div>
        </div>

        {!configured && (
          <div
            role="alert"
            className="mb-5 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-[var(--status-warning-bg)] p-3 text-xs text-[var(--status-warning)]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Variabel lingkungan Supabase belum disetel. Isi{' '}
              <code className="font-mono">NEXT_PUBLIC_SUPABASE_URL</code> dan{' '}
              <code className="font-mono">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> di{' '}
              <code className="font-mono">.env.local</code>.
            </span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <label
              htmlFor="login-email"
              className="mb-1.5 block text-sm font-medium text-[var(--ink-primary)]"
            >
              Email
            </label>
            <input
              id="login-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nama@email.com"
              className="h-11 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] transition-colors hover:bg-[var(--bg-canvas)]"
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="mb-1.5 block text-sm font-medium text-[var(--ink-primary)]"
            >
              Kata sandi
            </label>
            <input
              id="login-password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Masukkan kata sandi"
              className="h-11 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] transition-colors hover:bg-[var(--bg-canvas)]"
            />
          </div>

          <div className="min-h-5" aria-live="polite">
            {error && (
              <p className="text-xs font-medium text-[var(--status-danger)]" role="alert">
                {error}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={loading}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 text-sm font-semibold text-[var(--accent-on-primary)] transition-colors hover:bg-[var(--accent-primary-hover)] disabled:cursor-not-allowed disabled:opacity-55"
          >
            <Lock className="h-4 w-4" aria-hidden="true" />
            <span>{loading ? 'Memverifikasi...' : 'Masuk'}</span>
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-[var(--ink-muted)]">
          Pendaftaran publik dinonaktifkan. Akun dikelola melalui Supabase Dashboard.
        </p>
      </div>
    </main>
  );
}
