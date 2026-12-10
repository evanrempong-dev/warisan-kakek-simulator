#!/usr/bin/env node
/* ================================================================
   WARISAN KAKEK SIMULATOR — bot Termux
   Database = Firebase Realtime Database. Web (GitHub Pages)
   menulis kode sambung + save ke Firebase; bot di Termux hanya
   koneksi KELUAR ke Firebase/WA/Telegram — tanpa tunnel,
   tanpa server HTTP, tanpa port terbuka.
   1. Bot WhatsApp (Baileys) — pemain ketik: sambung KODE
   2. Bot Telegram (long polling Bot API) — perintah yang sama.
   Web, WA, dan Telegram mengerjakan save yang SAMA:
   perintah baca/kulakan/buka-tutup dieksekusi bot langsung di
   save; perintah yang butuh simulasi hidup (layani, tidur)
   diantrekan dan dieksekusi web lewat handler game yang sama
   saat sinkronisasi berikutnya.
   ================================================================ */
'use strict';
const fs = require('fs');
const path = require('path');

const DIR = __dirname;
let config = { telegramToken: '', waEnabled: true, firebaseUrl: '', firebaseAuth: '' };
try { config = Object.assign(config, JSON.parse(fs.readFileSync(path.join(DIR, 'config.json'), 'utf8'))); } catch (e) {}

/* ---------- database JSON sederhana ---------- */
const DB_FILE = path.join(DIR, 'db.json');
let db = { byChat: {} }; /* chat WA/Telegram -> Player Tag; save di Firebase */
try { db = Object.assign(db, JSON.parse(fs.readFileSync(DB_FILE, 'utf8'))); } catch (e) {}
let dbTimer = null;
function saveDb() {
  clearTimeout(dbTimer);
  dbTimer = setTimeout(() => fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 1)), 200);
}

/* ---------- Firebase Realtime Database (REST, koneksi keluar) ---------- */
function fbBase() { return String(config.firebaseUrl || '').replace(/\/+$/, ''); }
async function fb(method, p, body) {
  if (!fbBase()) throw new Error('firebaseUrl kosong di config.json');
  const url = fbBase() + '/warisanKakek/' + p + '.json' +
    (config.firebaseAuth ? '?auth=' + encodeURIComponent(config.firebaseAuth) : '');
  const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body) });
  if (!r.ok) throw new Error('Firebase ' + r.status);
  return r.json();
}
const fbGet = p => fb('GET', p);
const fbPut = (p, b) => fb('PUT', p, b);
const fbPatch = (p, b) => fb('PATCH', p, b);
const fbDelete = p => fb('DELETE', p);

/* ---------- save game: decode/encode + segel checksum ---------- */
function checksumSave(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}
function decodeSave(code) {
  try {
    const payload = JSON.parse(Buffer.from(String(code || ''), 'base64').toString('utf8'));
    if (!payload || payload.v !== 1 || !payload.data) return null;
    return payload;
  } catch (e) { return null; }
}
function encodeSave(payload) {
  delete payload.checksum;
  payload.savedAt = new Date().toISOString();
  if (payload.data) payload.data.savedAtMs = Date.now();
  const body = JSON.stringify(payload);
  payload.checksum = checksumSave(body + '|warisan-kakek|' + payload.tag);
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64');
}
const rp = n => 'Rp' + Math.round(Number(n) || 0).toLocaleString('id-ID');
const jamTxt = m => String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(Math.floor(m % 60)).padStart(2, '0');

const ITEMS = [
  { id: 'kopi', nm: 'Kopi Sachet', buy: 1500 }, { id: 'mie', nm: 'Mie Instan', buy: 2500 },
  { id: 'ciki', nm: 'Ciki & Snack', buy: 1000 }, { id: 'minuman', nm: 'Minuman Dingin', buy: 3000 },
  { id: 'sabun', nm: 'Sabun & Odol', buy: 4000 }, { id: 'beras', nm: 'Beras 1 kg', buy: 12000 },
  { id: 'pulsa', nm: 'Pulsa 10 rb', buy: 9500 }, { id: 'token', nm: 'Token Listrik', buy: 20000 },
  { id: 'telur', nm: 'Telur Ayam (butir)', buy: 1800 },
  { id: 'gas', nm: 'Gas LPG 3 kg (titipan)', buy: 16000, izin: true },
  { id: 'galon', nm: 'Galon Air (titipan)', buy: 12000, izin: true },
];
const BIZ = { warung: 'Warung', kos: 'Kos-kosan', angkringan: 'Angkringan', warteg: 'Warteg',
  bengkel: 'Bengkel', empang: 'Empang', ayam: 'Kandang Ayam', warkop: 'Warkop' };
const COMMANDS = [
  ['menu', 'Daftar perintah ini'], ['status', 'Profil: saldo, hari, utang, reputasi'],
  ['stok', 'Stok warung & peringatan menipis/habis'],
  ['kulakan [barang] [jumlah]', 'Belanja stok warung (mis. kulakan mie 10)'],
  ['warung buka / warung tutup', 'Buka/tutup warung hari ini'],
  ['warung layani', 'Layani pelanggan antre berikutnya'],
  ['buka <usaha> / tutup <usaha>', 'Keputusan harian usaha yang sudah terbuka'],
  ['kasbon', 'Buku hutang warga'], ['cuaca', 'Cuaca & prakiraan'],
  ['peta', 'Distrik & lokasi usaha'], ['tidur', 'Tidur / lanjut hari'],
  ['sambung <KODE>', 'Kaitkan WA/Telegram dengan kode dari panel web'],
];

/* ---------- handler perintah bot (save yang sama dengan web) ---------- */
async function handleCommand(raw, channel, chatId) {
  const text = String(raw || '').replace(/[<>"'`;\\]/g, '').trim().slice(0, 120);
  const t = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (!t.length) return 'Ketik "menu" untuk melihat perintah.';
  const cmd = t[0];

  if (cmd === 'menu' || cmd === 'bantuan' || cmd === 'help' || cmd === '/start')
    return 'Perintah Warisan Kakek:\n' + COMMANDS.map(c => '• ' + c[0] + ' — ' + c[1]).join('\n');

  if (cmd === 'sambung') {
    const code = (t[1] || '').toUpperCase();
    let pend = null;
    try { pend = code ? await fbGet('codes/' + code) : null; } catch (e) {
      return 'Bot belum terhubung ke Firebase. Hubungi pemilik ya.';
    }
    if (!pend || Date.now() > pend.exp) {
      if (pend) fbDelete('codes/' + code).catch(() => {});
      return 'Kode tidak cocok atau sudah kedaluwarsa. Buat kode baru di web: HP > WA & Telegram (berlaku 10 menit).';
    }
    await fbDelete('codes/' + code).catch(() => {});
    db.byChat[channel + ':' + chatId] = pend.tag; saveDb();
    const prev = await fbGet('links/' + pend.tag).catch(() => null);
    const channels = Object.assign({}, prev && prev.channels, { [channel]: true });
    await fbPut('links/' + pend.tag, { tag: pend.tag, name: pend.name, channels, at: Date.now() });
    const player = await fbGet('players/' + pend.tag).catch(() => null);
    if (!player || !player.saveCode)
      await fbPut('players/' + pend.tag, { saveCode: pend.saveCode, updatedAt: Date.now(), botUpdatedAt: 0, queue: null });
    return 'Berhasil tersambung! Akun ' + pend.name + ' (' + pend.tag + ') kini terhubung ke ' +
      (channel === 'tg' ? 'Telegram' : 'WhatsApp') + ' ini. Ketik "menu" untuk mulai — ' +
      'yang kamu kerjakan di sini sama dengan di web.';
  }

  const tag = db.byChat[channel + ':' + chatId];
  if (!tag)
    return 'Belum tersambung. Buka game di web > HP > WA & Telegram, buat kode sambung, lalu ketik: sambung KODE';
  let player = null;
  try { player = await fbGet('players/' + tag); } catch (e) {
    return 'Bot belum terhubung ke Firebase. Hubungi pemilik ya.';
  }
  if (!player || !player.saveCode)
    return 'Save belum ada di Firebase. Buka web sekali untuk sinkronisasi.';
  const link = { tag, name: (decodeSave(player.saveCode) || {}).name || tag };
  const payload = decodeSave(player.saveCode);
  if (!payload) return 'Save tidak terbaca. Buka web sekali untuk sinkronisasi ulang.';
  const S = payload.data;
  const money = () => (S.tunai || 0) + (S.qris || 0);
  const commit = () => fbPatch('players/' + tag, {
    saveCode: encodeSave(payload), updatedAt: Date.now(), botUpdatedAt: Date.now() });
  const queueForWeb = async () => {
    const cur = await fbGet('players/' + tag + '/queue').catch(() => null);
    const queue = Array.isArray(cur) ? cur : [];
    queue.push({ text, channel, at: Date.now() });
    await fbPut('players/' + tag + '/queue', queue);
    return 'Perintah "' + text + '" masuk antrean dan dieksekusi game di web saat sinkronisasi berikutnya (buka web-nya sebentar ya).';
  };

  if (cmd === 'status' || cmd === 'profil')
    return link.name + ' (' + link.tag + ')\nHari ' + S.day + '/90 • ' + jamTxt(S.clock || 360) +
      '\nSaldo ' + rp(money()) + ' (tunai ' + rp(S.tunai) + ' • QRIS ' + rp(S.qris) + ')' +
      '\nUtang Kakek ' + rp(S.debt) + ' • Reputasi ' + (S.rep || 3).toFixed(1) + '★' +
      ' • Kepercayaan ' + Math.round(S.trust || 50);
  if (cmd === 'stok') {
    const low = ITEMS.filter(it => (S.stock[it.id] || 0) <= 3);
    return 'Stok warung:\n' + ITEMS.map(it => '• ' + it.nm + ': ' + (S.stock[it.id] || 0)).join('\n') +
      (low.length ? '\n⚠ Perhatian: ' + low.map(it => it.nm + ((S.stock[it.id] || 0) === 0 ? ' HABIS' : ' menipis')).join(', ') : '\nStok aman.');
  }
  if (cmd === 'kasbon') {
    if (!S.kasbon || !S.kasbon.length) return 'Buku hutang kosong. Semua warga lunas!';
    return 'Buku hutang (' + S.kasbon.length + '):\n' +
      S.kasbon.slice(0, 8).map(k => '• ' + k.name + ': ' + rp(k.amount) + ' (jatuh tempo hari ' + k.due + ')').join('\n');
  }
  if (cmd === 'cuaca') return 'Cuaca di kampung: ' + (S.weather || 'cerah') + ', prakiraan: ' + (S.forecast || 'cerah') + '.';
  if (cmd === 'peta')
    return 'Peta Kampung Jaya:\n' + Object.keys(BIZ).map(k =>
      '• ' + BIZ[k] + ' — ' + ((S.unlocked && S.unlocked[k]) ? 'terbuka' : 'terkunci')).join('\n');
  if (cmd === 'kulakan') {
    const qty = Math.max(1, Math.min(100, parseInt(t[t.length - 1], 10) || 10));
    const q = t.slice(1).join(' ').replace(/\d+$/, '').trim();
    const item = ITEMS.find(it => q && it.nm.toLowerCase().includes(q)) ||
      ITEMS.find(it => (S.stock[it.id] || 0) <= 3 && !it.izin);
    if (!item) return 'Stok sudah aman, tidak ada yang perlu dikulak. Contoh: kulakan mie 10';
    if (item.izin && !(S.flags && S.flags.izinDistributor))
      return item.nm + ' masih titipan — izin distributor belum terbit, belum boleh direstock.';
    const cost = item.buy * qty;
    if (money() < cost) return 'Kulakan gagal — saldo tidak cukup untuk ' + item.nm + ' ×' + qty + ' (' + rp(cost) + ').';
    const tunai = Math.min(S.tunai || 0, cost);
    S.tunai -= tunai; S.qris -= (cost - tunai);
    if (S.today) S.today.keluar = (S.today.keluar || 0) + cost;
    S.kurirOrders = S.kurirOrders || [];
    S.kurirOrders.push({ kind: 'warung', id: item.id, qty, nm: item.nm, t: 14 });
    await commit();
    return 'Kulakan ' + item.nm + ' ×' + qty + ' dibayar ' + rp(cost) +
      '. Kurir mengantar ke warung… Saldo kini ' + rp(money()) + '.';
  }
  const setBuka = async (kind, buka) => {
    if (!(S.unlocked && S.unlocked[kind]) && kind !== 'warung')
      return BIZ[kind] + ' masih terkunci. Selesaikan cerita Kakek di web dulu ya.';
    S.bukaHari = S.bukaHari || {};
    S.bukaHari[kind] = buka;
    await commit();
    return BIZ[kind] + (buka ? ' dibuka hari ini. Pelanggan akan datang!' : ' ditutup hari ini.');
  };
  if (cmd === 'warung' && (t[1] === 'buka' || t[1] === 'tutup')) return setBuka('warung', t[1] === 'buka');
  if ((cmd === 'buka' || cmd === 'tutup') && t[1]) {
    const kind = { warung: 'warung', kos: 'kos', angkringan: 'angkringan', warteg: 'warteg',
      bengkel: 'bengkel', empang: 'empang', ayam: 'ayam', warkop: 'warkop' }[t[1]];
    if (!kind) return 'Usaha tidak dikenal. Pilihan: warung, kos, angkringan, warteg, bengkel, empang, ayam, warkop.';
    return setBuka(kind, cmd === 'buka');
  }
  if (cmd === 'warung' && t[1] === 'layani') return queueForWeb();
  if (cmd === 'tidur' || cmd === 'misi') return queueForWeb();
  return 'Perintah tidak dikenal. Ketik "menu" untuk daftar perintah.';
}

/* ---------- bot Telegram (long polling, tanpa library) ---------- */
async function telegramLoop() {
  if (!config.telegramToken) { console.log('[telegram] token kosong di config.json — bot Telegram nonaktif'); return; }
  const api = 'https://api.telegram.org/bot' + config.telegramToken;
  let offset = 0;
  console.log('[telegram] bot aktif');
  for (;;) {
    try {
      const r = await fetch(api + '/getUpdates?timeout=30&offset=' + offset);
      const j = await r.json();
      for (const upd of (j.result || [])) {
        offset = upd.update_id + 1;
        const msg = upd.message;
        if (!msg || !msg.text) continue;
        const reply = await handleCommand(msg.text.replace(/^\//, ''), 'tg', String(msg.chat.id));
        await fetch(api + '/sendMessage', { method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_id: msg.chat.id, text: reply }) });
      }
    } catch (e) {
      console.log('[telegram] error:', e.message);
      await new Promise(r => setTimeout(r, 5000));
    }
  }
}
telegramLoop();

/* ---------- bot WhatsApp (Baileys) ---------- */
async function whatsappBot() {
  if (!config.waEnabled) { console.log('[whatsapp] nonaktif di config.json'); return; }
  let baileys, qrcode;
  try {
    baileys = require('@whiskeysockets/baileys');
    qrcode = require('qrcode-terminal');
  } catch (e) {
    console.log('[whatsapp] Baileys belum terpasang. Jalankan: npm install');
    return;
  }
  const { default: makeWASocket, useMultiFileAuthState, DisconnectReason } = baileys;
  const { state, saveCreds } = await useMultiFileAuthState(path.join(DIR, 'auth-wa'));
  const sock = makeWASocket({ auth: state, printQRInTerminal: false,
    logger: require('pino')({ level: 'silent' }) });
  sock.ev.on('creds.update', saveCreds);
  sock.ev.on('connection.update', u => {
    if (u.qr) { console.log('[whatsapp] pindai QR ini dengan nomor bot:'); qrcode.generate(u.qr, { small: true }); }
    if (u.connection === 'open') console.log('[whatsapp] bot terhubung');
    if (u.connection === 'close') {
      const code = u.lastDisconnect && u.lastDisconnect.error &&
        u.lastDisconnect.error.output && u.lastDisconnect.error.output.statusCode;
      if (code !== DisconnectReason.loggedOut) whatsappBot();
      else console.log('[whatsapp] logout — hapus folder auth-wa lalu jalankan lagi');
    }
  });
  sock.ev.on('messages.upsert', async ({ messages }) => {
    for (const msg of messages) {
      if (!msg.message || msg.key.fromMe) continue;
      const jid = msg.key.remoteJid;
      if (!jid || jid.endsWith('@g.us')) continue; /* hanya chat pribadi */
      const text = msg.message.conversation ||
        (msg.message.extendedTextMessage && msg.message.extendedTextMessage.text) || '';
      if (!text.trim()) continue;
      const reply = await handleCommand(text, 'wa', jid);
      await sock.sendMessage(jid, { text: reply });
    }
  });
}
whatsappBot();

/* mode uji lokal: node server.js --test  (baris: tg 999 sambung KODE) */
if (process.argv.includes('--test')) {
  const rl = require('readline').createInterface({ input: process.stdin });
  rl.on('line', async line => {
    const [channel, chatId, ...rest] = line.trim().split(/\s+/);
    if (!rest.length) return;
    console.log(await handleCommand(rest.join(' '), channel === 'wa' ? 'wa' : 'tg', chatId || 'test'));
  });
}
console.log('[firebase]', fbBase() || 'firebaseUrl kosong di config.json');
