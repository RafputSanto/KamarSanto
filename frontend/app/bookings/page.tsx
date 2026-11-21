'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, rupiah } from '@/lib/api';

type Booking = {
  id: string;
  room_id: string;
  plan_id: string;
  start_date: string;
  end_date: string;
  status: string;
  total_price: string;
  expires_at: string;
};

// Label dan warna untuk tiap status booking
const STATUS: Record<string, { label: string; cls: string }> = {
  PENDING_PAYMENT: { label: 'Menunggu pembayaran', cls: 'bg-amber-100 text-amber-800' },
  CONFIRMED: { label: 'Terkonfirmasi', cls: 'bg-emerald-100 text-emerald-800' },
  EXPIRED: { label: 'Kedaluwarsa', cls: 'bg-slate-200 text-slate-600' },
  CANCELLED: { label: 'Dibatalkan', cls: 'bg-red-100 text-red-700' },
};

// '2026-12-01' → '1 Desember 2026'
function fmt(date: string) {
  return new Date(date + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
}

// Sisa waktu hold dalam format "mm:ss", atau null kalau sudah habis
function sisaWaktu(expiresAt: string, now: number) {
  const ms = new Date(expiresAt).getTime() - now;
  if (ms <= 0) return null;
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export default function BookingsPage() {
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [rooms, setRooms] = useState<Record<string, string>>({}); // id kamar → "K01"
  const [plans, setPlans] = useState<Record<string, string>>({}); // id paket → "3 Bulan"
  const [loggedIn, setLoggedIn] = useState<boolean | null>(null);
  const [now, setNow] = useState(0);
  const [payingId, setPayingId] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // Satu idempotency key per booking. Ditekan berkali-kali pun kuncinya tetap sama,
  // jadi server hanya mencatat SATU pembayaran (Ancaman #6).
  const payKeys = useRef<Record<string, string>>({});

  const load = useCallback(() => {
    return api<Booking[]>('/api/bookings')
      .then((b) => {
        setBookings(b);
        setLoggedIn(true);
      })
      .catch(() => setLoggedIn(false));
  }, []);

  // Muat booking + nama kamar + nama paket
  useEffect(() => {
    load();
    api<{ id: string; room_number: string }[]>('/api/rooms').then((r) =>
      setRooms(Object.fromEntries(r.map((x) => [x.id, x.room_number])))
    );
    api<{ id: string; name: string }[]>('/api/rooms/plans').then((p) =>
      setPlans(Object.fromEntries(p.map((x) => [x.id, x.name])))
    );
  }, [load]);

  // Jam yang berdetak tiap detik untuk hitung mundur hold 15 menit
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, []);

  async function pay(b: Booking) {
    setError('');
    setMessage('');
    setPayingId(b.id);
    // buat kunci sekali saja untuk booking ini, lalu pakai ulang
    const key = (payKeys.current[b.id] ??= crypto.randomUUID());
    try {
      const r = await api<{ status: string; message?: string }>(`/api/payments/${b.id}/simulate`, {
        method: 'POST',
        body: JSON.stringify({ idempotencyKey: key }),
      });
      setMessage(`Booking #${b.id}: ${r.message ?? 'Pembayaran simulasi berhasil, booking terkonfirmasi.'}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPayingId(null);
      await load(); // ambil ulang status terbaru dari server
    }
  }

  if (loggedIn === false) {
    return (
      <main className="flex-1 bg-slate-50 p-8 text-slate-700">
        <div className="mx-auto max-w-3xl">
          Kamu harus <Link href="/login" className="font-medium underline">masuk</Link> dulu untuk melihat booking.
        </div>
      </main>
    );
  }

  return (
    <main className="flex-1 bg-slate-50 text-slate-900">
      <div className="mx-auto max-w-3xl px-6 py-8">
        <h1 className="text-2xl font-bold">Booking Saya</h1>
        <p className="text-sm text-slate-500">Riwayat reservasi dan pembayaran simulasi.</p>

        {message && <p className="mt-4 rounded-md bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{message}</p>}
        {error && <p className="mt-4 rounded-md bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

        {bookings === null && <p className="mt-6 text-slate-500">Memuat...</p>}
        {bookings?.length === 0 && (
          <p className="mt-6 text-slate-500">
            Belum ada booking. <Link href="/" className="underline">Pilih kamar</Link>
          </p>
        )}

        <div className="mt-6 space-y-4">
          {bookings?.map((b) => {
            const st = STATUS[b.status] ?? { label: b.status, cls: 'bg-slate-100 text-slate-700' };
            const sisa = now > 0 ? sisaWaktu(b.expires_at, now) : null;
            const bisaBayar = b.status === 'PENDING_PAYMENT' && sisa !== null;

            return (
              <div key={b.id} className="rounded-lg border bg-white p-5 shadow-sm">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 className="text-lg font-semibold">
                      Kamar {rooms[b.room_id] ?? `#${b.room_id}`} · {plans[b.plan_id] ?? ''}
                    </h2>
                    <p className="text-sm text-slate-600">
                      {fmt(b.start_date)} sampai {fmt(b.end_date)}
                    </p>
                  </div>
                  <span className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium ${st.cls}`}>
                    {st.label}
                  </span>
                </div>

                <p className="mt-3 text-lg font-semibold text-emerald-700">{rupiah(b.total_price)}</p>

                {b.status === 'PENDING_PAYMENT' && (
                  <div className="mt-3 flex items-center justify-between gap-4">
                    <p className="text-sm text-amber-700">
                      {sisa ? (
                        <>
                          Selesaikan pembayaran dalam <b>{sisa}</b>
                        </>
                      ) : (
                        'Waktu pembayaran habis, kamar akan dilepas.'
                      )}
                    </p>
                    <button
                      onClick={() => pay(b)}
                      disabled={!bisaBayar || payingId === b.id}
                      className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
                    >
                      {payingId === b.id ? 'Memproses...' : 'Bayar (simulasi)'}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </main>
  );
}
