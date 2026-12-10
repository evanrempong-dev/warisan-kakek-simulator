# Bot Termux — Warisan Kakek Simulator

Arsitektur: **web di GitHub Pages, database di Firebase Realtime
Database, bot di Termux**. Bot hanya membuat koneksi keluar ke
Firebase, WhatsApp, dan Telegram — tidak perlu tunnel, tidak ada
port terbuka, alamat tidak berubah-ubah.

Alurnya: web menulis kode sambung + save ke Firebase
(`warisanKakek/codes/KODE`) → pemain mengetik `sambung KODE` di
WhatsApp/Telegram → bot mengaitkan chat ke Player Tag dan menulis
`warisanKakek/links/{tag}` → web mendeteksinya. Save yang
dikerjakan di web, WA, dan Telegram adalah save yang sama di
`warisanKakek/players/{tag}`: perintah baca, `kulakan`, dan
`buka/tutup` dieksekusi bot langsung di save; `warung layani`,
`tidur`, dan `misi` diantrekan lalu dieksekusi game di web lewat
handler yang sama saat sinkronisasi berikutnya.

## 1. Firebase (sekali saja)

1. Buat proyek di https://console.firebase.google.com
2. Build > Realtime Database > Create Database.
3. Tab Rules: tempel isi `database.rules.json` dari paket ini, Publish.
4. Salin alamat database, mis.
   `https://warisan-kakek-default-rtdb.firebaseio.com`
5. Di game, isi alamat itu ke `ONLINE_CONFIG.firebase.databaseURL`
   (atau tempel di panel HP > WA & Telegram > Database Firebase).

Catatan rules: rules contoh membuka baca/tulis subtree
`warisanKakek` agar web statis + bot bisa jalan tanpa login.
Save tetap bersegel checksum, tetapi siapa pun yang tahu Player
Tag bisa menimpa save-nya. Untuk produksi, aktifkan Firebase Auth
dan perketat rules per pemilik.

## 2. Bot di Termux

```bash
pkg update && pkg install nodejs unzip
unzip bot-termux.zip
cd bot-termux
cp config.example.json config.json
nano config.json   # isi firebaseUrl + telegramToken (@BotFather)
bash start.sh
```

`start.sh` mengaktifkan wake-lock, `npm install` pertama kali,
lalu menjalankan bot. QR WhatsApp muncul di terminal — pindai
dengan nomor bot (WhatsApp > Perangkat tertaut). Sesi tersimpan
di `auth-wa/`; kaitan chat tersimpan di `db.json`.

## 3. Web di GitHub Pages

Repo > Settings > Pages > Deploy from a branch > `main` / root.
Game terbuka di `https://evanrempong-dev.github.io/warisan-kakek-simulator/`
— alamat inilah yang didaftarkan sebagai Telegram Mini App ke
@BotFather dan dibagikan lewat WhatsApp.
