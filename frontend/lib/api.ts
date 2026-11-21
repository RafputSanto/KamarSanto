// Alamat backend. Diambil dari .env.local, kalau kosong pakai localhost:8080.
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8080';

// Pembungkus fetch untuk semua panggilan ke backend:
// - credentials: 'include' → cookie sesi login ikut terkirim (penting untuk fitur login nanti)
// - kalau backend membalas error, pesan errornya kita lempar supaya bisa ditampilkan
export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(options.headers ?? {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `Permintaan gagal (${res.status})`);
  return data as T;
}

// Mengubah angka jadi format rupiah, contoh 950000 → Rp950.000
export function rupiah(n: number | string) {
  return 'Rp' + Number(n).toLocaleString('id-ID');
}