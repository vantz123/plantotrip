# Jalanin — Smart Travel Planner Pulau Jawa

Web travel planner ringan & santai bertema **Sunset Lagoon** buat merencanakan liburan di Pulau Jawa (**Jakarta, Bandung + Whoosh, Surabaya, Yogyakarta, Malang & Batu**) plus opsi tambah destinasi/hotel/kota custom sendiri.

## Fitur Utama
- **Tanpa drag-and-drop** — semua atur hari & urutan pakai dropdown + tombol `↑ / ↓` + `Rapikan urutan` (nearest-neighbor).
- **Koridor Jakarta ↔ Bandung via Whoosh** — lengkap pilihan kelas (Premium Economy, Business, First Class), catatan KA Feeder Padalarang–Bandung, dan perbandingan vs KAI Parahyangan, Shuttle, & Mobil Pribadi (Tol MBZ + Cipularang).
- **Multi-kota & Custom** — 5 kota utama Pulau Jawa + modal tambah destinasi/hotel di kota mana pun (paste koordinat dari Google Maps + URL gambar).
- **Hotel Bintang 3–5 per kota** — otomatis diurutkan paling dekat ke destinasi pilihanmu, lengkap deep-link **Traveloka**, **Tiket.com**, dan **Google Maps**.
- **Peta Interaktif & Koneksi Gratis** — Leaflet + OpenStreetMap, route polyline per hari, Google Maps rute otomatis terpecah jika >9 titik, prakiraan cuaca **Open-Meteo** (≤16 hari ke depan) dengan tombol tukar Plan B hujan, dan opsi cek jarak asli **OSRM**.
- **Budget Expert** — anti double-count makan (mode otomatis/tetap), persentase dana darurat bebas diatur, perbandingan transport lokal otomatis hitung armada sesuai jumlah orang, skenario Hemat–Peak, dan **Split Bill** + copy ringkasan WhatsApp.
- **Export `.xlsx` Sunset Lagoon (8 Tab)** — di-generate langsung di browser via `exceljs` (lazy-load):
  1. `Dashboard` (KPI cards + input setelan)
  2. `Bank` (multi-kota + thumbnail foto tertanam / rumus `=IMAGE()` Google Sheets + link Maps)
  3. `Itinerary` (band warna selang-seling Sunset Lagoon + highlight Whoosh + jam pulang hotel)
  4. `Rute` (auto-split Google Maps bagian 1–3)
  5. `Budget` (rumus aktif + bar porsi + split bill)
  6. `Penginapan` (bintang 3–5 + Traveloka & Maps)
  7. `Transport & Whoosh` (perbandingan & link resmi)
  8. `Config & Script` (dropdown + **Google Apps Script v2** yang sudah fix multi-kota & `Hari 10+`)

## Cara Deploy ke Vercel (2 Menit)
1. Extract folder ini, lalu jalankan lokal kalau mau coba dulu:
   ```bash
   npm install
   npm run dev
   ```
2. Push folder ini ke repository GitHub (tanpa `node_modules`).
3. Buka [vercel.com](https://vercel.com) → **Add New Project** → pilih repo.
4. Framework otomatis terdeteksi **Vite**, build command `npm run build`, output `dist`. Tidak butuh environment variable (`.env`) apa pun!
5. Klik **Deploy** — selesai.

## Cara Pakai Export `.xlsx` di Google Sheets
1. Di tab **Jadwal & Export**, pilih opsi foto & locale rumus (`;` Indonesia atau `,` English), lalu klik **Download .xlsx**.
2. Upload file `.xlsx` ke Google Drive → klik kanan → **Buka dengan Google Sheets**.
3. (Opsional) Kalau ingin tombol otomatis rapikan urutan / split link rute / hitung waktu tempuh Google Maps asli di Sheets, buka **Ekstensi > Apps Script**, salin kode dari tab `Config & Script` sel `F9`, simpan, lalu muat ulang Sheets.

## Catatan
Semua harga hotel, tiket wisata, dan tarif Whoosh/KAI di aplikasi ini adalah **estimasi referensi** yang bisa kamu ubah langsung. Cek ulang jam operasional & harga terbaru di aplikasi resmi sebelum berangkat.
