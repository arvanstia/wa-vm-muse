// WA VM — layanan WhatsApp di VM memakai Baileys (bukan API resmi Meta).
// - Sesi tersimpan di ./sesi (QR hanya dipindai sekali).
// - Pesan masuk dicatat ke log/pesan-masuk.jsonl (hanya di VM ini).
// - Kirim pesan hanya atas perintah lewat CLI kirim.js (HTTP localhost).
// - TIDAK ada auto-reply: balasan tetap persetujuan pemilik per pesan.
import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
} from '@whiskeysockets/baileys';
import QRCode from 'qrcode';
import { HttpsProxyAgent } from 'https-proxy-agent';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const SESI_DIR = path.join(DIR, 'sesi');
const LOG_DIR = path.join(DIR, 'log');
const QR_PNG = path.join(DIR, 'qr-pairing.png');
const QR_INFO = path.join(DIR, 'qr-info.json');
const PAIRING_INFO = path.join(DIR, 'pairing-info.json');
const STATUS_FILE = path.join(DIR, 'status.json');
const PESAN_LOG = path.join(LOG_DIR, 'pesan-masuk.jsonl');
const RIWAYAT_LOG = path.join(LOG_DIR, 'pesan-riwayat.jsonl');
const PORT = 8788;

fs.mkdirSync(LOG_DIR, { recursive: true });

let sock = null;
let status = { keadaan: 'mulai', sejak: new Date().toISOString(), nomor: null, qr_dibuat: null };
// Penjaga pairing code: sekali minta per 10 menit (hindari rate limit WhatsApp).
let pairingTerakhir = 0;
let pairingSedang = false;

function jamWIB(iso) {
  return new Date(iso).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', hour12: false }) + ' WIB';
}

function tulisStatus(patch) {
  status = { ...status, ...patch, diperbarui: new Date().toISOString() };
  fs.writeFileSync(STATUS_FILE, JSON.stringify(status, null, 2));
  console.log(`[status] ${status.keadaan}${status.nomor ? ' nomor=' + status.nomor : ''}`);
}

function teksPesan(msg) {
  const m = msg.message || {};
  return (
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    (m.imageMessage ? '[gambar]' : '') ||
    (m.videoMessage ? '[video]' : '') ||
    (m.audioMessage ? '[audio/voice note]' : '') ||
    (m.documentMessage ? `[dokumen: ${m.documentMessage.fileName || ''}]` : '') ||
    (m.stickerMessage ? '[stiker]' : '') ||
    '[pesan jenis lain]'
  );
}

async function sambung() {
  const { state, saveCreds } = await useMultiFileAuthState(SESI_DIR);
  let version;
  try {
    ({ version } = await fetchLatestBaileysVersion());
  } catch {
    version = undefined; // pakai versi bawaan library
  }
  // Bila jaringanmu wajib lewat proxy, set env https_proxy sebelum menjalankan.
  const proxyUrl = process.env.https_proxy || process.env.HTTPS_PROXY;
  const agent = proxyUrl ? new HttpsProxyAgent(proxyUrl) : undefined;
  sock = makeWASocket({
    auth: state,
    version,
    agent,
    fetchAgent: agent,
    printQRInTerminal: false,
    browser: ['WA VM', 'Chrome', '1.0'],
    syncFullHistory: true,
    markOnlineOnConnect: false,
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', async (u) => {
    const { connection, lastDisconnect, qr } = u;
    if (qr) {
      // QR besar + kontras penuh supaya mudah dipindai dari layar lain.
      await QRCode.toFile(QR_PNG, qr, {
        width: 1024,
        margin: 4,
        errorCorrectionLevel: 'M',
        color: { dark: '#000000', light: '#FFFFFF' },
      });
      const dibuat = new Date().toISOString();
      fs.writeFileSync(
        QR_INFO,
        JSON.stringify(
          {
            dibuat,
            dibuat_wib: jamWIB(dibuat),
            berkas: 'qr-pairing.png',
            ukuran_px: 1024,
            catatan:
              'QR pertama berlaku ±60 detik, QR berikutnya hanya ±20 detik, lalu koneksi putus & menyambung ulang. Gambar yang dikirim ke chat hampir pasti kedaluwarsa — jalur awet: pairing code (POST /pairing-code).',
          },
          null,
          2,
        ),
      );
      tulisStatus({ keadaan: 'menunggu_pindai_qr', qr_dibuat: dibuat });
      console.log(`[qr] QR pairing baru disimpan ke qr-pairing.png pada ${jamWIB(dibuat)} (QR pertama ±60 dtk, berikutnya ±20 dtk)`);
    }
    if (connection === 'open') {
      const nomor = sock.user?.id?.split(':')[0]?.split('@')[0] || null;
      tulisStatus({ keadaan: 'terhubung', nomor });
      console.log(`[ok] Terhubung sebagai ${nomor}`);
    }
    if (connection === 'close') {
      const kode = lastDisconnect?.error?.output?.statusCode;
      const keluar = kode === DisconnectReason.loggedOut;
      tulisStatus({ keadaan: keluar ? 'keluar_perlu_pindai_ulang' : 'terputus_menyambung_ulang' });
      console.log(`[putus] kode=${kode} ${keluar ? '— sesi keluar, perlu pindai QR ulang (hapus folder sesi bila perlu)' : '— menyambung ulang dalam 5 detik'}`);
      if (!keluar) setTimeout(() => sambung().catch(console.error), 5000);
    }
  });

  sock.ev.on('messages.upsert', ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const msg of messages) {
      if (!msg.message || msg.key.fromMe) continue;
      const catatan = {
        waktu: new Date((msg.messageTimestamp || Date.now() / 1000) * 1000).toISOString(),
        dari: msg.key.remoteJid,
        nama: msg.pushName || null,
        isi: teksPesan(msg),
      };
      fs.appendFileSync(PESAN_LOG, JSON.stringify(catatan) + '\n');
      console.log(`[masuk] ${catatan.waktu} ${catatan.nama || catatan.dari}: ${catatan.isi.slice(0, 120)}`);
    }
  });

  // Riwayat lama dari sinkronisasi WhatsApp (history sync saat pairing /
  // reconnect). Tanpa penangan ini pesan lama dibuang diam-diam — itu sebab
  // pesan sebelum VM tersambung tidak pernah tercatat. Dicatat terpisah dari
  // pesan baru, lengkap dengan arahnya, supaya bisa dicek mana yang belum
  // dibalas. Dedup per id pesan agar chunk yang terkirim ulang tidak dobel.
  const riwayatTercatat = new Set();
  try {
    for (const baris of fs.readFileSync(RIWAYAT_LOG, 'utf8').split('\n')) {
      if (!baris.trim()) continue;
      try {
        const id = JSON.parse(baris).id;
        if (id) riwayatTercatat.add(id);
      } catch {}
    }
  } catch {}
  sock.ev.on('messaging-history.set', ({ chats, messages, syncType, progress, isLatest }) => {
    let baru = 0;
    for (const msg of messages || []) {
      if (!msg.message || !msg.key?.id || riwayatTercatat.has(msg.key.id)) continue;
      riwayatTercatat.add(msg.key.id);
      const ts = Number(msg.messageTimestamp) || Math.floor(Date.now() / 1000);
      const catatan = {
        id: msg.key.id,
        waktu: new Date(ts * 1000).toISOString(),
        chat: msg.key.remoteJid,
        dari_saya: !!msg.key.fromMe,
        pengirim: msg.key.participant || msg.key.remoteJid,
        nama: msg.pushName || null,
        isi: teksPesan(msg),
      };
      fs.appendFileSync(RIWAYAT_LOG, JSON.stringify(catatan) + '\n');
      baru++;
    }
    console.log(
      `[riwayat] syncType=${syncType} progress=${progress} isLatest=${isLatest} chat=${(chats || []).length} pesan=${(messages || []).length} baru_dicatat=${baru} total=${riwayatTercatat.size}`,
    );
  });
  sock.ev.on('messaging-history.status', ({ syncType, status: st, explicit }) => {
    console.log(`[riwayat-status] syncType=${syncType} status=${st} explicit=${explicit}`);
  });
}

// HTTP localhost saja: POST /kirim {nomor, pesan} · GET /status
const server = http.createServer((req, res) => {
  const jawab = (kode, obj) => {
    res.writeHead(kode, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(obj));
  };
  if (req.method === 'GET' && req.url === '/status') return jawab(200, status);
  // Pairing code nomor telepon: jalur awet pengganti QR.
  // POST /pairing-code {nomor:"6281234567890"} -> {ok, kode, dibuat_wib}
  // Sekali minta per 10 menit; kode dicatat ke pairing-info.json (chmod 600).
  if (req.method === 'POST' && req.url === '/pairing-code') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', async () => {
      try {
        const { nomor } = JSON.parse(body || '{}');
        const bersih = String(nomor || '').replace(/[^0-9]/g, '');
        if (!/^\d{10,15}$/.test(bersih))
          return jawab(400, { ok: false, galat: 'nomor format internasional tanpa + wajib, mis. 6281234567890' });
        if (status.keadaan === 'terhubung')
          return jawab(409, { ok: false, galat: 'sudah terhubung, pairing tidak perlu' });
        if (!sock) return jawab(409, { ok: false, galat: 'socket belum siap, coba lagi beberapa detik' });
        const sisaJeda = 10 * 60 * 1000 - (Date.now() - pairingTerakhir);
        if (pairingSedang) return jawab(409, { ok: false, galat: 'permintaan pairing code sedang berjalan' });
        if (pairingTerakhir && sisaJeda > 0)
          return jawab(429, {
            ok: false,
            galat: `baru saja diminta; tunggu ${Math.ceil(sisaJeda / 1000)} detik lagi (hindari rate limit WhatsApp)`,
          });
        pairingSedang = true;
        pairingTerakhir = Date.now();
        try {
          const kode = await sock.requestPairingCode(bersih);
          const dibuat = new Date().toISOString();
          const info = {
            kode,
            nomor: bersih,
            dibuat,
            dibuat_wib: jamWIB(dibuat),
            catatan:
              'Masukkan segera di WA HP: Pengaturan > Perangkat tertaut > Tautkan perangkat > Tautkan dengan nomor telepon. Kode sesaat; bila kedaluwarsa, tunggu 10 menit sebelum minta lagi.',
          };
          fs.writeFileSync(PAIRING_INFO, JSON.stringify(info, null, 2), { mode: 0o600 });
          tulisStatus({ keadaan: 'menunggu_pairing_code' });
          console.log(`[pairing] kode diterbitkan untuk ${bersih} pada ${jamWIB(dibuat)} (kode tidak dicetak ke log)`);
          return jawab(200, { ok: true, ...info });
        } finally {
          pairingSedang = false;
        }
      } catch (e) {
        return jawab(500, { ok: false, galat: String(e?.message || e) });
      }
    });
    return;
  }
  if (req.method === 'POST' && req.url === '/kirim') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', async () => {
      try {
        const { nomor, pesan } = JSON.parse(body);
        if (!nomor || !pesan) return jawab(400, { ok: false, galat: 'nomor dan pesan wajib' });
        if (status.keadaan !== 'terhubung' || !sock)
          return jawab(409, { ok: false, galat: `belum terhubung (keadaan: ${status.keadaan})` });
        const bersih = String(nomor).replace(/[^0-9]/g, '');
        const jid = bersih.includes('@') ? nomor : `${bersih}@s.whatsapp.net`;
        const hasil = await sock.sendMessage(jid, { text: String(pesan) });
        console.log(`[kirim] ke ${jid}: ${String(pesan).slice(0, 120)}`);
        return jawab(200, { ok: true, id: hasil?.key?.id || null, ke: jid });
      } catch (e) {
        return jawab(500, { ok: false, galat: String(e?.message || e) });
      }
    });
    return;
  }
  return jawab(404, { ok: false, galat: 'tidak ditemukan' });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[http] kendali lokal di http://127.0.0.1:${PORT} (POST /kirim, GET /status)`);
});

tulisStatus({ keadaan: 'mulai' });
sambung().catch((e) => {
  console.error('[gagal]', e);
  tulisStatus({ keadaan: 'gagal_mulai' });
});
