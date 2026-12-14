# WA VM Muse — WhatsApp khusus VM Muse

Aplikasi WhatsApp yang berjalan di VM Muse (VM/server Linux) memakai
[Baileys](https://github.com/WhiskeySockets/Baileys). Sekali pairing,
layanan tetap terhubung di latar: pesan masuk dicatat, pesan keluar
dikirim lewat CLI atau HTTP localhost. Dibuat khusus untuk VM Muse;
tetap bisa jalan di VM kecil, VPS, atau komputer Linux yang menyala
terus.

> **Bukan API resmi Meta.** Ini klien WhatsApp Web tidak resmi. Pakai
> hanya untuk nomor milikmu sendiri, jangan spam/kirim massal — nomor
> bisa dibatasi atau diblokir WhatsApp. Sesi juga bisa putus sewaktu-waktu
> (misalnya setelah WhatsApp memperbarui protokolnya).

## Fitur

- **Pairing dua jalur**: kode nomor telepon (pairing code, awet) atau
  pindai QR (`qr-pairing.png`).
- **Pesan masuk dicatat** ke `log/pesan-masuk.jsonl`, riwayat lama hasil
  sinkronisasi ke `log/pesan-riwayat.jsonl`.
- **Kirim pesan** lewat CLI `kirim.js` atau `POST /kirim` di
  `http://127.0.0.1:8788` (localhost saja, tidak terbuka ke internet).
- **Status layanan** di `status.json` dan `GET /status`.
- **Tidak ada auto-reply** — aplikasi ini hanya mencatat dan mengirim
  atas perintahmu.
- Mendukung proxy lewat env `https_proxy` bila jaringanmu mewajibkannya.

## Syarat

- Linux (VM/VPS/PC), Node.js ≥ 20, npm.
- Nomor WhatsApp aktif di HP untuk pairing pertama.

## Pasang & jalankan

```bash
git clone https://github.com/arvanstia/wa-vm-muse.git
cd wa-vm-muse
npm install
bash start.sh
```

`start.sh` menjalankan layanan di latar dan aman dijalankan ulang
(tidak dobel). Log di `log/layanan.log`, status di `status.json`.
Berhenti: `kill $(cat wa.pid)`.

## Pairing

Jalur yang disarankan — pairing code (tidak kedaluwarsa secepat QR):

```bash
node pairing.js 6281234567890   # ganti dengan nomormu, format internasional tanpa +
```

Kode 8 karakter tampil di terminal. Masukkan segera di HP:
**Pengaturan → Perangkat tertaut → Tautkan perangkat → Tautkan dengan
nomor telepon**. Permintaan kode dibatasi sekali per 10 menit supaya
tidak kena rate limit WhatsApp.

Jalur QR: buka `qr-pairing.png` lalu pindai dari HP
(**Perangkat tertaut → Tautkan perangkat**). QR pertama berlaku ±60
detik, berikutnya ±20 detik — pindai cepat, atau pakai pairing code.

Sesudah terhubung, sesi tersimpan di folder `sesi/` dan pairing tidak
perlu diulang. **Jangan pernah membagikan folder `sesi/`** — isinya
kredensial WhatsApp-mu.

## Kirim pesan

```bash
node kirim.js 6281234567890 Halo, ini pesan uji.
```

Atau lewat HTTP localhost:

```bash
curl -X POST http://127.0.0.1:8788/kirim \
  -H 'Content-Type: application/json' \
  -d '{"nomor":"6281234567890","pesan":"Halo, ini pesan uji."}'
```

Cek status: `curl http://127.0.0.1:8788/status`

## Berkas yang dihasilkan saat jalan

| Berkas/folder | Isi |
|---|---|
| `sesi/` | Kredensial sesi WhatsApp — **rahasia, jangan dibagikan** |
| `log/pesan-masuk.jsonl` | Catatan pesan masuk |
| `log/pesan-riwayat.jsonl` | Riwayat lama hasil sinkronisasi |
| `status.json` | Keadaan layanan terakhir |
| `pairing-info.json`, `qr-pairing.png` | Kode/QR pairing terakhir |

Semuanya sudah ditutup `.gitignore` supaya tidak ikut ter-commit.

## Batas jujur

- Bukan API resmi Meta; tidak ada jaminan layanan tetap jalan.
- Spam/kirim massal berisiko nomor dibatasi/diblokir. Gunakan wajar,
  untuk nomor dan keperluanmu sendiri.
- Sesi bisa putus (logout dari HP, perubahan protokol); pairing ulang
  mungkin diperlukan.
- Hanya teks yang dikirim; pesan masuk media dicatat sebagai penanda
  (`[gambar]`, `[video]`, dst.), berkasnya tidak diunduh.

## Lisensi

MIT — lihat [LICENSE](LICENSE).
