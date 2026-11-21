'use client';

import { useEffect, useState } from 'react';
import { api, rupiah } from '@/lib/api';
import Link from 'next/link';

type Room = {
  id: string;
  room_number: string;
  floor: number;
  monthly_price: string;
  description: string;
};

export default function HomePage() {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  // Saat halaman dibuka, ambil daftar kamar dari backend
  useEffect(() => {
    api<Room[]>('/api/rooms')
      .then(setRooms)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <section className="mx-auto max-w-5xl px-6 py-8">
        <h2 className="mb-4 text-lg font-semibold">Daftar Kamar</h2>

        {loading && <p className="text-slate-500">Memuat kamar...</p>}

        {error && (
          <p className="rounded-md bg-red-50 px-4 py-3 text-red-700">
            Gagal memuat kamar: {error}. Pastikan backend jalan di port 8080.
          </p>
        )}

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {rooms.map((room) => (
            <div key={room.id} className="rounded-lg border bg-white p-5 shadow-sm">
              <div className="flex items-baseline justify-between">
                <h3 className="text-xl font-bold">{room.room_number}</h3>
                <span className="text-xs text-slate-500">Lantai {room.floor}</span>
              </div>
              <p className="mt-2 text-sm text-slate-600">{room.description}</p>
              <p className="mt-4 text-lg font-semibold text-emerald-700">
                {rupiah(room.monthly_price)}
                <span className="text-sm font-normal text-slate-500"> / bulan</span>
              </p>
                            <Link
                href={`/rooms/${room.id}`}
                className="mt-4 block rounded-md bg-slate-900 py-2 text-center text-sm font-medium text-white hover:bg-slate-700"
              >
                Pesan kamar ini
              </Link>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
