'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { api, rupiah } from '@/lib/api';

type Room = { id: string; room_number: string; floor: number; monthly_price: string; description: string };
type Plan = { id: string; name: string; duration_months: number; discount_pct: string };
type Booking = { id: string; status: string; total_price: string; start_date: string; end_date: string };

// Tambah n bulan ke tanggal 'YYYY-MM-DD' (dihitung dalam UTC supaya tidak bergeser zona waktu)
function addMonths(date: string, months: number) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + months, d)).toISOString().slice(0, 10);
}

// Tanggal hari ini dalam format 'YYYY-MM-DD'
function today() {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
}

// '2026-12-01' → '1 Desember 2026'
function fmt(date: string) {
  if (!date) return '-';
  return new Date(date + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
}

function RoomDetail() {
  const { id } = useParams<{ id: string }>();
  const [room, setRoom] = useState<Room | null | undefined>(undefined); // undefined = masih memuat
  const [plans, setPlans] = useState<Plan[]>([]);
  const [loggedIn, setLoggedIn] = useState<boolean | null>(null);
  const [planId, setPlanId] = useState('');
  const [startDate, setStartDate] = useState(today());
  const [availability, setAvailability] = useState<Record<string, boolean>>({});
  const [booking, setBooking] = useState<Booking | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Muat data kamar, daftar paket, dan status login
  useEffect(() => {
    api<Room[]>('/api/rooms')
      .then((rooms) => setRoom(rooms.find((r) => r.id === id) ?? null))
      .catch((e) => setError(e.message));
    api<Plan[]>('/api/rooms/plans').then((p) => {
      setPlans(p);
      if (p[0]) setPlanId(p[0].id);
    });
    api('/api/auth/me')
      .then(() => setLoggedIn(true))
      .catch(() => setLoggedIn(false));
  }, [id]);

  const plan = plans.find((p) => p.id === planId);
  const endDate = plan && startDate ? addMonths(startDate, plan.duration_months) : '';

  // Perkiraan harga HANYA untuk tampilan. Harga final tetap dihitung server (Ancaman #5).
  const estimate =
    room && plan
      ? Math.round(Number(room.monthly_price) * plan.duration_months * (1 - Number(plan.discount_pct) / 100))
      : 0;

  // Hasil cek disimpan per kombinasi tanggal, misalnya "2026-12-01|2027-03-01" → true.
  // Kalau kombinasi yang dipilih belum punya jawaban, available = null (sedang mengecek).
  const checkKey = `${startDate}|${endDate}`;
  const available = availability[checkKey] ?? null;

  // Cek ketersediaan setiap kali paket atau tanggal berubah
  useEffect(() => {
    if (!endDate) return;
    const key = `${startDate}|${endDate}`;
    api<{ available: boolean }>(`/api/rooms/${id}/availability?start=${startDate}&end=${endDate}`)
      .then((r) => setAvailability((prev) => ({ ...prev, [key]: r.available })))
      .catch(() => {});
  }, [id, startDate, endDate]);

  async function handleBook() {
    setError('');
    setBusy(true);
    try {
      // Perhatikan: kita TIDAK mengirim harga. Server yang menghitung.
      const b = await api<Booking>('/api/bookings', {
        method: 'POST',
        body: JSON.stringify({ roomId: Number(id), planId: Number(planId), startDate }),
      });
      setBooking(b);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (room === undefined && !error) {
    return <main className="flex-1 bg-slate-50 p-8 text-slate-500">Memuat kamar...</main>;
  }
  if (!room) {
    return (
      <main className="flex-1 bg-slate-50 p-8">
        <p className="text-red-700">{error || 'Kamar tidak ditemukan.'}</p>
        <Link href="/" className="text-sm text-slate-600 underline">Kembali ke daftar kamar</Link>
      </main>
    );
  }

  return (
    <main className="flex-1 bg-slate-50 text-slate-900">
      <div className="mx-auto max-w-2xl px-6 py-8">
        <Link href="/" className="text-sm text-slate-500 hover:underline">← Kembali ke daftar kamar</Link>

        <div className="mt-4 rounded-lg border bg-white p-6 shadow-sm">
          <div className="flex items-baseline justify-between">
            <h1 className="text-2xl font-bold">Kamar {room.room_number}</h1>
            <span className="text-sm text-slate-500">Lantai {room.floor}</span>
          </div>
          <p className="mt-2 text-slate-600">{room.description}</p>
          <p className="mt-3 text-lg font-semibold text-emerald-700">
            {rupiah(room.monthly_price)} <span className="text-sm font-normal text-slate-500">/ bulan</span>
          </p>
        </div>

        {booking ? (
          <div className="mt-6 rounded-lg border border-emerald-200 bg-emerald-50 p-6">
            <h2 className="text-lg font-semibold text-emerald-800">Kamar berhasil ditahan untukmu!</h2>
            <p className="mt-2 text-sm text-emerald-900">
              Periode: {fmt(booking.start_date)} sampai {fmt(booking.end_date)}
            </p>
            <p className="text-sm text-emerald-900">
              Total (dihitung server): <b>{rupiah(booking.total_price)}</b>
            </p>
            <p className="mt-2 text-sm text-emerald-900">
              Selesaikan pembayaran simulasi dalam <b>15 menit</b>, atau kamar dilepas otomatis.
            </p>
            <Link href="/bookings" className="mt-4 inline-block rounded-md bg-emerald-700 px-4 py-2 text-sm font-medium text-white">
              Lanjut ke Booking Saya untuk membayar
            </Link>
          </div>
        ) : (
          <div className="mt-6 rounded-lg border bg-white p-6 shadow-sm">
            <h2 className="text-lg font-semibold">Pesan kamar</h2>

            <p className="mt-4 text-sm font-medium text-slate-700">Pilih paket</p>
            <div className="mt-2 grid grid-cols-3 gap-3">
              {plans.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPlanId(p.id)}
                  className={`rounded-md border px-3 py-2 text-sm ${
                    p.id === planId ? 'border-slate-900 bg-slate-900 text-white' : 'bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {p.name}
                  {Number(p.discount_pct) > 0 && (
                    <span className="block text-xs opacity-80">hemat {Number(p.discount_pct)}%</span>
                  )}
                </button>
              ))}
            </div>

            <label className="mt-4 block text-sm font-medium text-slate-700">
              Tanggal mulai sewa
              <input
                type="date"
                value={startDate}
                min={today()}
                onChange={(e) => setStartDate(e.target.value)}
                className="mt-1 w-full rounded-md border px-3 py-2 text-slate-900"
              />
            </label>

            {plan && endDate && (
              <div className="mt-4 rounded-md bg-slate-50 p-4 text-sm">
                <p>Periode: <b>{fmt(startDate)}</b> sampai <b>{fmt(endDate)}</b></p>
                <p>
                  Perkiraan total: <b>{rupiah(estimate)}</b>{' '}
                  <span className="text-slate-500">(angka final dihitung ulang oleh server)</span>
                </p>
                <p className="mt-2">
                  Ketersediaan:{' '}
                  {available === null ? (
                    <span className="text-slate-500">mengecek...</span>
                  ) : available ? (
                    <span className="font-medium text-emerald-700">✓ Tersedia</span>
                  ) : (
                    <span className="font-medium text-red-700">✗ Sudah dipesan untuk periode ini</span>
                  )}
                </p>
              </div>
            )}

            {loggedIn === false && (
              <p className="mt-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
                Kamu harus <Link href="/login" className="font-medium underline">masuk</Link> dulu untuk memesan.
              </p>
            )}
            {error && <p className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

            <button
              onClick={handleBook}
              disabled={busy || !available || !loggedIn}
              className="mt-5 w-full rounded-md bg-slate-900 py-2 font-medium text-white disabled:opacity-40"
            >
              {busy ? 'Memproses...' : 'Pesan & tahan kamar 15 menit'}
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
// Halaman sebenarnya: membungkus RoomDetail dengan Suspense,
// karena id kamar dari alamat baru diketahui saat halaman dibuka.
export default function RoomPage() {
  return (
    <Suspense fallback={<main className="flex-1 bg-slate-50 p-8 text-slate-500">Memuat kamar...</main>}>
      <RoomDetail />
    </Suspense>
  );
}