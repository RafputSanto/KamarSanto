'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { api, rupiah } from '@/lib/api';

type AdminBooking = {
  id: string;
  email: string;
  room_id: string;
  status: string;
  total_price: string;
  start_date: string;
  end_date: string;
};
type Room = { id: string; room_number: string; floor: number; monthly_price: string };
type AuditLog = {
  id: string;
  actor_email: string | null;
  action: string;
  object_type: string | null;
  object_id: string | null;
  ip: string | null;
  created_at: string;
};

const STATUS: Record<string, { label: string; cls: string }> = {
  PENDING_PAYMENT: { label: 'Menunggu bayar', cls: 'bg-amber-100 text-amber-800' },
  CONFIRMED: { label: 'Terkonfirmasi', cls: 'bg-emerald-100 text-emerald-800' },
  EXPIRED: { label: 'Kedaluwarsa', cls: 'bg-slate-200 text-slate-600' },
  CANCELLED: { label: 'Dibatalkan', cls: 'bg-red-100 text-red-700' },
};

function fmt(date: string) {
  return new Date(date + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function AdminPage() {
  const [role, setRole] = useState<string | null>(null); // null = memuat
  const [tab, setTab] = useState<'bookings' | 'rooms' | 'audit'>('bookings');
  const [bookings, setBookings] = useState<AdminBooking[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({}); // harga baru yang sedang diketik
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadAll = useCallback(() => {
    api<AdminBooking[]>('/api/admin/bookings').then(setBookings).catch((e) => setError(e.message));
    api<Room[]>('/api/rooms').then(setRooms);
    api<AuditLog[]>('/api/admin/audit-logs').then(setLogs).catch(() => {});
  }, []);

  // Cek siapa yang login. Data admin hanya dimuat kalau role-nya admin.
  useEffect(() => {
    api<{ role: string }>('/api/auth/me')
      .then((me) => {
        setRole(me.role);
        if (me.role === 'admin') loadAll();
      })
      .catch(() => setRole('guest'));
  }, [loadAll]);

  async function savePrice(room: Room) {
    setMessage('');
    setError('');
    const value = Number(drafts[room.id]);
    try {
      await api(`/api/admin/rooms/${room.id}/price`, {
        method: 'PATCH',
        body: JSON.stringify({ monthlyPrice: value }),
      });
      setMessage(`Harga ${room.room_number} diubah menjadi ${rupiah(value)} per bulan.`);
      setDrafts((d) => {
        const next = { ...d };
        delete next[room.id];
        return next;
      });
      loadAll();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (role === null) {
    return <main className="flex-1 bg-slate-50 p-8 text-slate-500">Memuat...</main>;
  }

  // Tampilan ini cuma kenyamanan. Penjaga sebenarnya: backend menolak non-admin dengan 403.
  if (role !== 'admin') {
    return (
      <main className="flex-1 bg-slate-50 p-8">
        <div className="mx-auto max-w-xl rounded-lg border border-red-200 bg-red-50 p-6 text-red-800">
          <h1 className="text-lg font-semibold">Akses ditolak</h1>
          <p className="mt-1 text-sm">Halaman ini khusus admin.</p>
          <Link href="/" className="mt-3 inline-block text-sm underline">Kembali ke beranda</Link>
        </div>
      </main>
    );
  }

  const roomName = Object.fromEntries(rooms.map((r) => [r.id, r.room_number]));
  const confirmed = bookings.filter((b) => b.status === 'CONFIRMED');
  const pending = bookings.filter((b) => b.status === 'PENDING_PAYMENT').length;
  const revenue = confirmed.reduce((sum, b) => sum + Number(b.total_price), 0);

  const stats = [
    { label: 'Total booking', value: String(bookings.length) },
    { label: 'Terkonfirmasi', value: String(confirmed.length) },
    { label: 'Menunggu bayar', value: String(pending) },
    { label: 'Pendapatan (simulasi)', value: rupiah(revenue) },
  ];

  const tabs = [
    { key: 'bookings', label: 'Semua Booking' },
    { key: 'rooms', label: 'Harga Kamar' },
    { key: 'audit', label: 'Audit Log' },
  ] as const;

  return (
    <main className="flex-1 bg-slate-50 text-slate-900">
      <div className="mx-auto max-w-5xl px-6 py-8">
        <h1 className="text-2xl font-bold">Dashboard Admin</h1>

        <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4">
          {stats.map((s) => (
            <div key={s.label} className="rounded-lg border bg-white p-4 shadow-sm">
              <p className="text-xs text-slate-500">{s.label}</p>
              <p className="mt-1 text-xl font-bold">{s.value}</p>
            </div>
          ))}
        </div>

        <div className="mt-8 flex gap-2 border-b">
          {tabs.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${
                tab === t.key ? 'border-slate-900 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-700'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {message && <p className="mt-4 rounded-md bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{message}</p>}
        {error && <p className="mt-4 rounded-md bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

        {tab === 'bookings' && (
          <div className="mt-4 overflow-x-auto rounded-lg border bg-white shadow-sm">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-100 text-slate-600">
                <tr>
                  <th className="px-4 py-2">#</th>
                  <th className="px-4 py-2">Penyewa</th>
                  <th className="px-4 py-2">Kamar</th>
                  <th className="px-4 py-2">Periode</th>
                  <th className="px-4 py-2">Total</th>
                  <th className="px-4 py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {bookings.map((b) => {
                  const st = STATUS[b.status] ?? { label: b.status, cls: 'bg-slate-100' };
                  return (
                    <tr key={b.id} className="border-t">
                      <td className="px-4 py-2 text-slate-500">{b.id}</td>
                      <td className="px-4 py-2">{b.email}</td>
                      <td className="px-4 py-2 font-medium">{roomName[b.room_id] ?? b.room_id}</td>
                      <td className="px-4 py-2">{fmt(b.start_date)} – {fmt(b.end_date)}</td>
                      <td className="px-4 py-2">{rupiah(b.total_price)}</td>
                      <td className="px-4 py-2">
                        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${st.cls}`}>{st.label}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'rooms' && (
          <div className="mt-4 overflow-x-auto rounded-lg border bg-white shadow-sm">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-100 text-slate-600">
                <tr>
                  <th className="px-4 py-2">Kamar</th>
                  <th className="px-4 py-2">Lantai</th>
                  <th className="px-4 py-2">Harga sekarang</th>
                  <th className="px-4 py-2">Harga baru / bulan</th>
                  <th className="px-4 py-2"></th>
                </tr>
              </thead>
              <tbody>
                {rooms.map((r) => (
                  <tr key={r.id} className="border-t">
                    <td className="px-4 py-2 font-medium">{r.room_number}</td>
                    <td className="px-4 py-2">{r.floor}</td>
                    <td className="px-4 py-2">{rupiah(r.monthly_price)}</td>
                    <td className="px-4 py-2">
                      <input
                        type="number"
                        min={1}
                        placeholder="contoh: 1000000"
                        value={drafts[r.id] ?? ''}
                        onChange={(e) => setDrafts((d) => ({ ...d, [r.id]: e.target.value }))}
                        className="w-40 rounded-md border px-2 py-1"
                      />
                    </td>
                    <td className="px-4 py-2">
                      <button
                        onClick={() => savePrice(r)}
                        disabled={!drafts[r.id]}
                        className="rounded-md bg-slate-900 px-3 py-1 text-xs font-medium text-white disabled:opacity-30"
                      >
                        Simpan
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'audit' && (
          <div className="mt-4 overflow-x-auto rounded-lg border bg-white shadow-sm">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-100 text-slate-600">
                <tr>
                  <th className="px-4 py-2">Waktu</th>
                  <th className="px-4 py-2">Pelaku</th>
                  <th className="px-4 py-2">Aksi</th>
                  <th className="px-4 py-2">Objek</th>
                  <th className="px-4 py-2">IP</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((l) => (
                  <tr key={l.id} className="border-t">
                    <td className="whitespace-nowrap px-4 py-2 text-slate-500">
                      {new Date(l.created_at).toLocaleString('id-ID')}
                    </td>
                    <td className="px-4 py-2">{l.actor_email ?? '-'}</td>
                    <td className={`px-4 py-2 font-mono text-xs ${l.action === 'LOGIN_FAILED' ? 'text-red-700' : ''}`}>
                      {l.action}
                    </td>
                    <td className="px-4 py-2 text-slate-600">
                      {l.object_type ? `${l.object_type} #${l.object_id}` : '-'}
                    </td>
                    <td className="px-4 py-2 font-mono text-xs text-slate-500">{l.ip ?? '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </main>
  );
}
