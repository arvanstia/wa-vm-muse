#!/usr/bin/env node
// Minta pairing code WA (jalur awet pengganti QR).
// Pakai: node pairing.js 6281234567890
// Kode tampil sekali di terminal ini + tersimpan di pairing-info.json.
// Jangan minta berulang-ulang: layanan menolak bila <10 menit dari permintaan terakhir.
const nomor = (process.argv[2] || '').replace(/[^0-9]/g, '');
if (!/^\d{10,15}$/.test(nomor)) {
  console.error('Pakai: node pairing.js 6281234567890  (format internasional tanpa +)');
  process.exit(1);
}
const res = await fetch('http://127.0.0.1:8788/pairing-code', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ nomor }),
});
const hasil = await res.json();
if (!hasil.ok) {
  console.error('Gagal:', hasil.galat);
  process.exit(1);
}
console.log(`Pairing code: ${hasil.kode}`);
console.log(`Diterbitkan: ${hasil.dibuat_wib} untuk ${hasil.nomor}`);
console.log('Masukkan segera di WA HP: Pengaturan > Perangkat tertaut > Tautkan perangkat > Tautkan dengan nomor telepon.');
