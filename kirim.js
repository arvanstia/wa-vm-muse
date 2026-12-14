#!/usr/bin/env node
// CLI kirim WA: node kirim.js <nomor> <pesan...>
// Contoh: node kirim.js 6281234567890 Halo, ini pesan uji.
// Nomor format internasional tanpa + (62...). Mengirim lewat layanan wa.js
// yang sedang berjalan (HTTP localhost), bukan sesi baru.
const [, , nomor, ...sisa] = process.argv;
const pesan = sisa.join(' ');
if (!nomor || !pesan) {
  console.error('Pakai: node kirim.js <nomor> <pesan...>');
  process.exit(2);
}
try {
  const r = await fetch('http://127.0.0.1:8788/kirim', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nomor, pesan }),
  });
  const j = await r.json();
  console.log(JSON.stringify(j, null, 2));
  process.exit(j.ok ? 0 : 1);
} catch (e) {
  console.error('Layanan WA tidak terjangkau — jalankan dulu: bash start.sh');
  console.error(String(e?.message || e));
  process.exit(1);
}
