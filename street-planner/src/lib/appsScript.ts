/**
 * Upgraded Google Apps Script (fixes multi-city Bank column + Hari 10+ ordering).
 * Included inside the Config & Script sheet of the exported .xlsx so users
 * can paste it right into Google Sheets > Extensions > Apps Script.
 */
export const GOOGLE_APPS_SCRIPT_V2 = `// Jalanin Smart Travel Planner v2 - tempel di Extensions > Apps Script
// Sudah support multi-kota (kolom Kota di tab Bank) dan Hari 10+
const TAB = { BANK: 'Bank', ITIN: 'Itinerary', RUTE: 'Rute', DASH: 'Dashboard' };
const MAKS_TITIK = 9;

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Travel Planner')
    .addItem('Rapikan urutan per hari', 'rapikanUrutan')
    .addItem('Buat link rute multi-kota (auto split)', 'buatLinkRute')
    .addItem('Hitung waktu tempuh asli (Google Maps)', 'hitungWaktuAsli')
    .addItem('Ekspor itinerary ke file baru', 'eksporItinerary')
    .addSeparator()
    .addItem('Reset itinerary', 'resetItinerary')
    .addToUi();
}

// Otomatis isi Urutan berikutnya ketika memilih Hari di tab Bank (kolom N, mulai baris 4)
function onEdit(e) {
  const sh = e.range.getSheet();
  if (sh.getName() !== TAB.BANK || e.range.getColumn() !== 14 || e.range.getRow() < 4) return;
  const baris = e.range.getRow();
  const hari = String(e.value || '').trim();
  if (!hari || hari === 'Belum') { sh.getRange(baris, 15).clearContent(); return; }
  const n = Math.max(sh.getLastRow() - 3, 1);
  const nilai = sh.getRange(4, 14, n, 2).getValues();
  let maks = 0;
  nilai.forEach((r, i) => {
    if (i + 4 !== baris && String(r[0]).trim() === hari && Number(r[1]) > maks) maks = Number(r[1]);
  });
  sh.getRange(baris, 15).setValue(maks + 1);
}

function grupHariMultiKota_() {
  const sh = SpreadsheetApp.getActive().getSheetByName(TAB.ITIN);
  const n = Math.max(sh.getLastRow() - 3, 1);
  const grup = {};
  sh.getRange(4, 1, n, 6).getValues().forEach(r => {
    const hari = String(r[0] || '').trim();
    const nama = String(r[3] || '').trim();
    const kota = String(r[4] || '').trim();
    if (hari && nama && hari.startsWith('Hari ')) {
      (grup[hari] = grup[hari] || []).push(kota ? nama + ', ' + kota : nama);
    }
  });
  return grup;
}

function rapikanUrutan() {
  const sh = SpreadsheetApp.getActive().getSheetByName(TAB.BANK);
  const n = sh.getLastRow() - 3;
  if (n < 1) return;
  const data = sh.getRange(4, 14, n, 2).getValues();
  const grup = {};
  data.forEach((r, i) => {
    const hari = String(r[0]).trim();
    if (!hari || hari === 'Belum') return;
    (grup[hari] = grup[hari] || []).push({ i, urut: r[1] === '' ? 9999 : Number(r[1]) });
  });
  const hasil = data.map(() => ['']);
  Object.keys(grup).forEach(h => {
    grup[h].sort((a, b) => a.urut - b.urut || a.i - b.i).forEach((x, k) => { hasil[x.i][0] = k + 1; });
  });
  sh.getRange(4, 15, n, 1).setValues(hasil);
  SpreadsheetApp.getActive().toast('Urutan semua hari dirapikan.', 'Travel Planner', 3);
}

function buatLinkRute() {
  const ss = SpreadsheetApp.getActive();
  const rute = ss.getSheetByName(TAB.RUTE);
  const lastRow = Math.max(rute.getLastRow(), 4);
  const label = rute.getRange(4, 1, lastRow - 3, 1).getValues().map(r => String(r[0]).trim());
  const grup = grupHariMultiKota_();
  Object.keys(grup).forEach(hari => {
    const idx = label.indexOf(hari);
    if (idx < 0) return;
    const titik = grup[hari];
    const bagian = [];
    for (let mulai = 0; mulai < titik.length - 1; mulai += MAKS_TITIK - 1) {
      const potong = titik.slice(mulai, mulai + MAKS_TITIK);
      if (potong.length > 1) bagian.push(urlRute_(potong));
    }
    if (titik.length === 1) {
      bagian.push('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(titik[0]));
    }
    bagian.slice(0, 3).forEach((url, k) => {
      const teks = SpreadsheetApp.newRichTextValue().setText('Rute Bagian ' + (k + 1)).setLinkUrl(url).build();
      rute.getRange(idx + 4, 7 + k).setRichTextValue(teks);
    });
  });
  ss.toast('Link rute multi-kota selesai dibuat.', 'Travel Planner', 3);
}

function urlRute_(titik) {
  const enc = encodeURIComponent;
  const singgah = titik.slice(1, -1).map(enc).join('%7C');
  return 'https://www.google.com/maps/dir/?api=1&travelmode=driving'
    + '&origin=' + enc(titik[0])
    + '&destination=' + enc(titik[titik.length - 1])
    + (singgah ? '&waypoints=' + singgah : '');
}

function hitungWaktuAsli() {
  const ss = SpreadsheetApp.getActive();
  const rute = ss.getSheetByName(TAB.RUTE);
  const cache = CacheService.getScriptCache();
  const lastRow = Math.max(rute.getLastRow(), 4);
  const label = rute.getRange(4, 1, lastRow - 3, 1).getValues().map(r => String(r[0]).trim());
  const grup = grupHariMultiKota_();
  Object.keys(grup).forEach(hari => {
    const idx = label.indexOf(hari);
    if (idx < 0) return;
    const tempat = grup[hari];
    let menit = 0, km = 0, gagal = 0;
    for (let i = 0; i < tempat.length - 1; i++) {
      const r = tempuh_(tempat[i], tempat[i + 1], cache);
      if (r) { menit += r.menit; km += r.km; } else { gagal++; }
    }
    rute.getRange(idx + 4, 10, 1, 3).setValues([[
      Math.round(menit), Math.round(km * 10) / 10, gagal ? gagal + ' leg gagal' : 'OK'
    ]]);
  });
  ss.toast('Waktu tempuh asli Google Maps diperbarui.', 'Travel Planner', 4);
}

function tempuh_(dari, ke, cache) {
  const kunci = 'tp2_' + Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, dari + '>' + ke));
  const ada = cache.get(kunci);
  if (ada) return JSON.parse(ada);
  try {
    const hasil = Maps.newDirectionFinder().setOrigin(dari).setDestination(ke)
      .setMode(Maps.DirectionFinder.Mode.DRIVING).getDirections();
    const leg = hasil.routes[0].legs[0];
    const out = { menit: leg.duration.value / 60, km: leg.distance.value / 1000 };
    cache.put(kunci, JSON.stringify(out), 21600);
    return out;
  } catch (err) {
    return null;
  }
}

function eksporItinerary() {
  const ss = SpreadsheetApp.getActive();
  const sh = ss.getSheetByName(TAB.ITIN);
  const data = sh.getDataRange().getValues();
  const baru = SpreadsheetApp.create('Itinerary Jalanin ' + Utilities.formatDate(new Date(), ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd'));
  baru.getSheets()[0].getRange(1, 1, data.length, data[0].length).setValues(data);
  SpreadsheetApp.getUi().alert('Ekspor selesai', baru.getUrl(), SpreadsheetApp.getUi().ButtonSet.OK);
}

function resetItinerary() {
  const ui = SpreadsheetApp.getUi();
  if (ui.alert('Reset itinerary', 'Semua pilihan Hari di tab Bank dikembalikan ke Belum. Lanjut?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  const sh = SpreadsheetApp.getActive().getSheetByName(TAB.BANK);
  const n = sh.getLastRow() - 3;
  if (n < 1) return;
  sh.getRange(4, 14, n, 1).setValues(Array(n).fill(['Belum']));
  sh.getRange(4, 15, n, 1).clearContent();
}
`;
