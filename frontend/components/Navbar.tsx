'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

export type Me = {
  id: string;
  email: string;
  full_name: string;
  role: 'tenant' | 'admin';
};

export default function Navbar() {
  const [me, setMe] = useState<Me | null>(null);

  // Tanya backend: siapa yang sedang login? (cookie httpOnly tidak bisa dibaca JS)
  useEffect(() => {
    api<Me>('/api/auth/me').then(setMe).catch(() => setMe(null));
  }, []);

  async function logout() {
    await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
    window.location.href = '/'; // muat ulang penuh supaya navbar membaca ulang status login
  }

  return (
    <nav className="border-b bg-white">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
        <Link href="/" className="text-xl font-bold text-slate-900">
          Kamar Santo
        </Link>

        <div className="flex items-center gap-4 text-sm">
          {me ? (
            <>
              {me.role === 'admin' ? (
                <Link href="/admin" className="font-medium text-slate-700 hover:underline">
                  Dashboard Admin
                </Link>
              ) : (
                <Link href="/bookings" className="font-medium text-slate-700 hover:underline">
                  Booking Saya
                </Link>
              )}
              <span className="text-slate-500">Halo, {me.full_name}</span>
              <button onClick={logout} className="rounded-md border px-3 py-1.5 text-slate-700 hover:bg-slate-50">
                Keluar
              </button>
            </>
          ) : (
            <Link href="/login" className="rounded-md bg-slate-900 px-3 py-1.5 font-medium text-white">
              Masuk / Daftar
            </Link>
          )}
        </div>
      </div>
    </nav>
  );
}
