import { INTERCITY_ROUTES } from '../data/transits';
import {
  BudgetSummary,
  Destination,
  FormulaLocale,
  Hotel,
  PlannedDay,
  TripSettings,
  TripStopSelection,
} from '../types';
import { GOOGLE_APPS_SCRIPT_V2 } from './appsScript';
import { fetchImageAsDataBuffer, getCachedPhotoUrl } from './images';
import {
  googleMapsDayRouteChunks,
  googleMapsSearchUrl,
  travelokaHotelUrl,
} from './links';
import {
  CAR_ACCESS_LABEL,
  CATEGORY_LIST,
  ROAD_SPEED_KMPH,
  downloadBlob,
  formatMinToTime,
  slugifyFilename,
} from './utils';

// Gurun & Laut ARGB colors (clean, readable, print-friendly)
const C = {
  primaryDeep: 'FF17484B',
  primary: 'FF1F7F86',
  primarySoft: 'FFE0F0EF',
  accent: 'FFE0832B',
  accentSoft: 'FFFDDCC4',
  warn: 'FF5C3010',
  cream: 'FFFDEFE3',
  surfaceSoft: 'FFFFF7F0',
  white: 'FFFFFFFF',
  ink: 'FF2E1A17',
  inkSoft: 'FF51605A',
  inputBg: 'FFEFF6FF',
  inputTx: 'FF1D4ED8',
  lineMed: 'FFE8D6C5',
};

const FONT_TITLE = 'Bricolage Grotesque';
const FONT_BODY = 'Plus Jakarta Sans';

function dayFillColor(day: number): string {
  const m = Math.max(0, day) % 3;
  if (m === 1) return C.primarySoft;
  if (m === 2) return C.accentSoft;
  return C.surfaceSoft;
}

export interface ExportXlsxOptions {
  settings: TripSettings;
  days: PlannedDay[];
  budget: BudgetSummary;
  stops: TripStopSelection[];
  destinations: Destination[];
  hotels: Hotel[];
  imageScope: 'none' | 'selected' | 'all';
  formulaLocale: FormulaLocale;
  onProgress?: (label: string) => void;
}

/** Clean TSV export with NO arrow symbols */
export function buildSpreadsheetCopyTSV(
  settings: TripSettings,
  days: PlannedDay[],
  budget: BudgetSummary
): string {
  const rows: (string | number)[][] = [
    [
      'Hari',
      'Tanggal',
      'Jam Mulai',
      'Jam Selesai',
      'Tempat atau Transit',
      'Kota',
      'Kategori',
      'Biaya per orang (IDR)',
      'Jarak (km)',
      'Akses kendaraan',
      'Cadangan (Plan B)',
    ],
  ];

  days.forEach((day) => {
    day.transits.forEach((t) => {
      rows.push([
        `Hari ${day.day}`,
        day.dateLabel ?? '',
        formatMinToTime(t.departMin),
        formatMinToTime(t.arriveMin),
        `Transit: ${t.option.label} (${t.route.fromCity} ke ${t.route.toCity})`,
        `${t.route.fromCity} - ${t.route.toCity}`,
        'Transit',
        Math.round(t.unitCost),
        t.route.distanceKm,
        'Antar-kota',
        t.option.bookingUrl,
      ]);
    });
    day.stops.forEach((s) => {
      rows.push([
        `Hari ${day.day}`,
        day.dateLabel ?? '',
        formatMinToTime(s.arrivalMin),
        formatMinToTime(s.endMin),
        s.destination.name,
        s.destination.city,
        s.destination.category,
        s.destination.costPerPerson,
        s.legKm,
        CAR_ACCESS_LABEL[s.destination.carAccess],
        s.destination.planB,
      ]);
    });
  });

  rows.push([]);
  rows.push([
    'RINGKASAN BIAYA',
    settings.tripTitle,
    `${settings.people} orang`,
    `${settings.days} hari`,
    `${settings.nights} malam`,
  ]);
  rows.push(['Komponen', 'Estimasi (IDR)', 'Hemat (IDR)', 'Puncak (IDR)']);
  budget.rows.forEach((r) => {
    rows.push([r.label, Math.round(r.estimate), Math.round(r.low), Math.round(r.high)]);
  });
  rows.push([
    `Cadangan biaya (${settings.emergencyPct}%)`,
    Math.round(budget.emergencyAmount),
    Math.round(budget.totalLow - budget.totalLow / (1 + settings.emergencyPct / 100)),
    Math.round(budget.totalHigh - budget.totalHigh / (1 + settings.emergencyPct / 100)),
  ]);
  rows.push(['TOTAL', Math.round(budget.total), Math.round(budget.totalLow), Math.round(budget.totalHigh)]);
  rows.push([
    'PATUNGAN PER ORANG',
    Math.round(budget.perPerson),
    Math.round(budget.perPersonLow),
    Math.round(budget.perPersonHigh),
  ]);

  return rows.map((r) => r.join('\t')).join('\n');
}

/**
 * Generates clean Final Boss structured .xlsx workbook:
 * 1_Ringkasan, 2_Catatan_Wisata, 3_Penginapan_Zona, 4_Jadwal_Harian_Final, 5_Budget, Config_Dropdown
 * Strictly exports ONLY relevant/active trip items and ZERO arrow symbols!
 */
export async function exportSunsetLagoonXlsx(opts: ExportXlsxOptions): Promise<{
  filename: string;
  embeddedImageCount: number;
}> {
  const {
    settings,
    days,
    budget,
    stops,
    destinations,
    hotels,
    imageScope,
    formulaLocale,
    onProgress,
  } = opts;

  onProgress?.('Menyiapkan file Excel...');
  const ExcelJSModule = await import('exceljs');
  const ExcelJS = ExcelJSModule.default ?? ExcelJSModule;

  const wb = new ExcelJS.Workbook();
  wb.creator = 'Street Planner (The Free Planner)';
  wb.created = new Date();
  wb.modified = new Date();

  const sep = formulaLocale === 'id' ? ';' : ',';
  const stopMap = new Map(stops.map((s) => [s.destinationId, s]));
  const selectedIds = new Set(stops.map((s) => s.destinationId));
  const activeCities = new Set<string>();
  days.forEach((d) => d.stops.forEach((s) => activeCities.add(s.destination.city)));

  // Export ONLY relevant spots (scheduled spots + same-city backups if any, or all if none scheduled)
  const relevantDestinations =
    selectedIds.size > 0
      ? destinations.filter((d) => selectedIds.has(d.id))
      : destinations.slice(0, 25);

  const relevantHotels =
    activeCities.size > 0
      ? hotels.filter((h) => activeCities.has(h.city))
      : hotels.slice(0, 12);

  const totalStopsCount = days.reduce((s, d) => s + d.stops.length, 0);
  const totalKm = days.reduce((s, d) => s + d.totalKm, 0);

  const styleBanner = (
    ws: import('exceljs').Worksheet,
    lastColLetter: string,
    title: string,
    subtitle: string,
    bgArgb = C.primaryDeep
  ) => {
    ws.views = [{ showGridLines: false }];
    ws.pageSetup = {
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.35, right: 0.35, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
    };

    ws.mergeCells(`A1:${lastColLetter}1`);
    const titleCell = ws.getCell('A1');
    titleCell.value = title;
    titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgArgb } };
    titleCell.font = { name: FONT_TITLE, size: 18, bold: true, color: { argb: C.white } };
    titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    ws.getRow(1).height = 40;

    ws.mergeCells(`A2:${lastColLetter}2`);
    const subCell = ws.getCell('A2');
    subCell.value = subtitle;
    subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.cream } };
    subCell.font = { name: FONT_BODY, size: 10, italic: true, color: { argb: C.inkSoft } };
    subCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    ws.getRow(2).height = 24;
  };

  const styleHeaderRow = (row: import('exceljs').Row, bgArgb = C.primary) => {
    row.height = 28;
    row.eachCell((cell) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgArgb } };
      cell.font = { name: FONT_BODY, size: 10, bold: true, color: { argb: C.white } };
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    });
  };

  let embeddedImageCount = 0;

  // =========================================================================
  // 1. 1_Ringkasan (Pusat Setelan + Jam Mulai B7)
  // =========================================================================
  const wsRing = wb.addWorksheet('1_Ringkasan', {
    properties: { tabColor: { argb: C.primaryDeep } },
  });
  wsRing.columns = [
    { width: 34 },
    { width: 22 },
    { width: 22 },
    { width: 22 },
    { width: 22 },
  ];
  styleBanner(
    wsRing,
    'E',
    `Street Planner · ${settings.tripTitle}`,
    `Pusat setelan perjalanan · Ubah jam mulai di sel B7 untuk menggeser seluruh jadwal harian`,
    C.primaryDeep
  );

  // KPI strip row 4-5
  wsRing.getRow(4).height = 20;
  wsRing.getRow(5).height = 32;
  const kpis = [
    { col: 'A', label: 'TOTAL ESTIMASI (IDR)', formula: "'5_Budget'!B10", result: budget.total, fmt: '"Rp "#,##0', bg: C.accentSoft, fg: C.warn },
    { col: 'B', label: 'PATUNGAN PER ORANG', formula: "'5_Budget'!B11", result: budget.perPerson, fmt: '"Rp "#,##0', bg: C.primarySoft, fg: C.primaryDeep },
    { col: 'C', label: 'JUMLAH TEMPAT', formula: null, result: `${totalStopsCount} tempat`, fmt: '@', bg: C.surfaceSoft, fg: C.ink },
    { col: 'D', label: 'ESTIMASI JARAK LOKAL', formula: null, result: `${totalKm.toFixed(1)} km`, fmt: '@', bg: C.primarySoft, fg: C.primaryDeep },
    { col: 'E', label: 'LAMA PERJALANAN', formula: null, result: `${settings.days} hari, ${settings.nights} malam`, fmt: '@', bg: C.surfaceSoft, fg: C.ink },
  ];
  kpis.forEach((k) => {
    const lbl = wsRing.getCell(`${k.col}4`);
    lbl.value = k.label;
    lbl.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: k.bg } };
    lbl.font = { name: FONT_BODY, size: 8.5, bold: true, color: { argb: C.inkSoft } };
    lbl.alignment = { vertical: 'bottom', horizontal: 'center' };

    const vc = wsRing.getCell(`${k.col}5`);
    vc.value = k.formula ? { formula: k.formula, result: Math.round(k.result as number) } : k.result;
    vc.numFmt = k.fmt;
    vc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: k.bg } };
    vc.font = { name: FONT_TITLE, size: 14, bold: true, color: { argb: k.fg } };
    vc.alignment = { vertical: 'middle', horizontal: 'center' };
  });

  // Settings Table starting row 7 -> NOTE: B7 = Jam Mulai Harian!
  const [startH, startM] = settings.startTime.split(':').map((n) => Number(n) || 0);
  const startExcelFraction = (startH * 60 + startM) / 1440;

  const settingsRows: [string, string | number, string, boolean][] = [
    ['Jam Mulai Harian (ubah untuk geser jadwal)', startExcelFraction, 'hh:mm', true], // B7!
    ['Jumlah Hari', settings.days, '0', true], // B8
    ['Jumlah Malam', settings.nights, '0', true], // B9
    ['Jumlah Orang', settings.people, '0', true], // B10
    ['Jumlah Kamar', settings.rooms, '0', true], // B11
    ['Waktu Longgar Macet / Spare Time (%)', settings.spareTimePct / 100, '0%', true], // B12
    ['Cadangan Biaya Tak Terduga (%)', settings.emergencyPct / 100, '0%', true], // B13
    ['Makan di Luar Jadwal (IDR / orang / hari)', settings.dailyExtraFood, '"Rp "#,##0', true], // B14
    ['Faktor Tarif Hotel (x)', settings.seasonMultiplier, '0.0"x"', true], // B15
    ['Kondisi Lalu Lintas', settings.roadCondition, '@', true], // B16
    ['Kecepatan Rata-rata (km/jam)', ROAD_SPEED_KMPH[settings.roadCondition], '0', false], // B17
  ];

  // Put table header at row 6, data rows 7..17 so B7 = Jam Mulai Harian!
  wsRing.mergeCells('A6:B6');
  wsRing.getCell('A6').value = 'Setelan Perjalanan (sel biru dapat diedit)';
  styleHeaderRow(wsRing.getRow(6), C.primary);

  settingsRows.forEach(([label, val, fmt, editable], idx) => {
    const r = wsRing.getRow(7 + idx);
    r.height = 25;
    r.getCell(1).value = label;
    r.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: idx % 2 === 0 ? C.white : C.surfaceSoft } };
    r.getCell(1).font = { name: FONT_BODY, size: 10, color: { argb: C.ink } };
    r.getCell(1).alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

    r.getCell(2).value = val;
    r.getCell(2).numFmt = fmt;
    r.getCell(2).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: editable ? C.inputBg : C.primarySoft } };
    r.getCell(2).font = { name: FONT_BODY, size: 10, bold: true, color: { argb: editable ? C.inputTx : C.primaryDeep } };
    r.getCell(2).alignment = { vertical: 'middle', horizontal: 'right' };
  });

  // Clean notes on right side D7:E15
  const notes = [
    '1. Sel B7 (Jam Mulai Harian) terhubung langsung ke tab 4_Jadwal_Harian_Final.',
    '2. Semua rumus di 5_Budget menghitung otomatis dari jadwal terpilih.',
    '3. File ini siap dicetak ke PDF dari menu Print (sudah diatur Landscape Fit to 1 Page).',
    '4. Jika diunggah ke Google Sheets, kolom Preview Foto mendukung rumus =IMAGE().',
  ];
  notes.forEach((txt, idx) => {
    const rowNum = 7 + idx * 2;
    wsRing.mergeCells(`D${rowNum}:E${rowNum + 1}`);
    const cell = wsRing.getCell(`D${rowNum}`);
    cell.value = txt;
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: idx % 2 === 0 ? C.white : C.surfaceSoft } };
    cell.font = { name: FONT_BODY, size: 9.5, color: { argb: C.ink } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true, indent: 1 };
  });

  // =========================================================================
  // 2. 2_Catatan_Wisata (Hanya destinasi terpilih / relevan)
  // =========================================================================
  const wsBank = wb.addWorksheet('2_Catatan_Wisata', {
    properties: { tabColor: { argb: C.primary } },
    views: [{ state: 'frozen', ySplit: 3, showGridLines: false }],
  });
  wsBank.columns = [
    { header: 'Hari', width: 10 },
    { header: 'Urut', width: 7 },
    { header: 'Nama Tempat', width: 32 },
    { header: 'Kota', width: 14 },
    { header: 'Zona / Area', width: 19 },
    { header: 'Kategori', width: 12 },
    { header: 'Biaya / org (IDR)', width: 16 },
    { header: 'Durasi (mnt)', width: 12 },
    { header: 'Jam Buka', width: 14 },
    { header: 'Akses Kendaraan', width: 18 },
    { header: 'Cadangan (Plan B)', width: 24 },
    { header: 'URL Gambar', width: 26 },
    { header: 'Preview Foto', width: 18 },
    { header: 'Google Maps', width: 14 },
  ];
  styleBanner(
    wsBank,
    'N',
    'Daftar Destinasi Terpilih',
    'Hanya memuat tempat yang masuk dalam rencanamu (rapi, fokus, siap cetak)',
    C.primary
  );
  const bankHead = wsBank.getRow(3);
  wsBank.columns.forEach((c, i) => (bankHead.getCell(i + 1).value = c.header as string));
  styleHeaderRow(bankHead, C.primary);

  const sortedRel = [...relevantDestinations].sort((a, b) => {
    const sa = stopMap.get(a.id);
    const sb = stopMap.get(b.id);
    if (sa && sb) return sa.day - sb.day || sa.order - sb.order;
    return a.city.localeCompare(b.city) || a.name.localeCompare(b.name);
  });

  const imageTargets = sortedRel.filter((d) => {
    if (imageScope === 'none') return false;
    if (imageScope === 'selected') return selectedIds.has(d.id);
    return true;
  });

  const fetchedImgs = new Map<string, { buffer: ArrayBuffer; extension: 'jpeg' | 'png' }>();
  if (imageTargets.length > 0) {
    onProgress?.(`Mengambil ${imageTargets.length} foto...`);
    const maxConcurrent = 6;
    for (let i = 0; i < imageTargets.length; i += maxConcurrent) {
      const batch = imageTargets.slice(i, i + maxConcurrent);
      await Promise.all(
        batch.map(async (d) => {
          const url = d.imageUrl || getCachedPhotoUrl(d.id);
          if (!url) return;
          const res = await fetchImageAsDataBuffer(url);
          if (res) fetchedImgs.set(d.id, res);
        })
      );
    }
  }

  sortedRel.forEach((d, idx) => {
    const rowIdx = 4 + idx;
    const row = wsBank.getRow(rowIdx);
    const sel = stopMap.get(d.id);
    const hasImgBytes = fetchedImgs.has(d.id);
    const cachedUrl = d.imageUrl || getCachedPhotoUrl(d.id) || '';
    row.height = hasImgBytes ? 62 : 28;
    const bg = sel ? dayFillColor(sel.day) : idx % 2 === 0 ? C.white : C.surfaceSoft;

    const vals = [
      sel ? `Hari ${sel.day}` : 'Belum',
      sel ? sel.order : '',
      d.name,
      d.city,
      d.area,
      d.category,
      d.costPerPerson,
      sel?.customDurationMin ?? d.durationMin,
      d.is24h ? '24 Jam' : `${d.openTime} - ${d.closeTime}`,
      CAR_ACCESS_LABEL[d.carAccess],
      d.planB,
      cachedUrl,
      '',
      'Buka Maps',
    ];
    vals.forEach((v, cIdx) => {
      const cell = row.getCell(cIdx + 1);
      cell.value = v;
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      cell.font = { name: FONT_BODY, size: 9.5, color: { argb: C.ink }, bold: cIdx === 2 };
      cell.alignment = {
        vertical: 'middle',
        horizontal: cIdx === 6 || cIdx === 7 || cIdx === 1 ? 'right' : cIdx === 0 || cIdx === 5 ? 'center' : 'left',
        wrapText: true,
      };
    });
    row.getCell(7).numFmt = '"Rp "#,##0';
    row.getCell(14).value = { text: 'Buka Maps', hyperlink: googleMapsSearchUrl(d.name, d.city) };
    row.getCell(14).font = { name: FONT_BODY, size: 9.5, bold: true, color: { argb: C.primary }, underline: true };

    const imgCell = row.getCell(13);
    if (hasImgBytes) {
      const data = fetchedImgs.get(d.id)!;
      const imageId = wb.addImage({ buffer: data.buffer, extension: data.extension });
      wsBank.addImage(imageId, {
        tl: { col: 12.08, row: rowIdx - 0.92 },
        ext: { width: 102, height: 54 },
      });
      embeddedImageCount += 1;
    } else if (cachedUrl) {
      imgCell.value = { formula: `IF(L${rowIdx}="","",IMAGE(L${rowIdx},4,58,98))` };
      imgCell.font = { name: FONT_BODY, size: 8, italic: true, color: { argb: C.inkSoft } };
      imgCell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    } else {
      imgCell.value = '-';
      imgCell.alignment = { vertical: 'middle', horizontal: 'center' };
    }
  });

  // =========================================================================
  // 3. 3_Penginapan_Zona
  // =========================================================================
  const wsHot = wb.addWorksheet('3_Penginapan_Zona', {
    properties: { tabColor: { argb: C.accent } },
    views: [{ state: 'frozen', ySplit: 3, showGridLines: false }],
  });
  wsHot.columns = [
    { header: 'Hotel', width: 34 },
    { header: 'Kota', width: 14 },
    { header: 'Zona / Area', width: 20 },
    { header: 'Bintang', width: 10 },
    { header: 'Status', width: 12 },
    { header: 'Tarif Dasar (IDR)', width: 16 },
    { header: 'Est. Musim Ini (IDR)', width: 18 },
    { header: 'Catatan & Parkir', width: 36 },
    { header: 'Google Maps', width: 13 },
    { header: 'Traveloka', width: 13 },
  ];
  styleBanner(
    wsHot,
    'J',
    'Basecamp & Penginapan per Zona',
    `Daftar penginapan sesuai kota yang dipilih (tarif per kamar per malam)`,
    C.accent
  );
  const hotHead = wsHot.getRow(3);
  wsHot.columns.forEach((c, i) => (hotHead.getCell(i + 1).value = c.header as string));
  styleHeaderRow(hotHead, C.primary);

  const selectedHotelIds = new Set([
    settings.defaultHotelId,
    ...Object.values(settings.selectedHotelIdsByCity),
  ]);
  relevantHotels.forEach((h, idx) => {
    const r = wsHot.getRow(4 + idx);
    r.height = 29;
    const isSel = selectedHotelIds.has(h.id);
    const bg = isSel ? C.primarySoft : idx % 2 === 0 ? C.white : C.surfaceSoft;
    r.getCell(1).value = h.name;
    r.getCell(2).value = h.city;
    r.getCell(3).value = h.area;
    r.getCell(4).value = `${h.stars} Bintang`;
    r.getCell(5).value = isSel ? 'Dipilih' : 'Cadangan';
    r.getCell(6).value = h.basePrice;
    r.getCell(7).value = {
      formula: `F${4 + idx}*'1_Ringkasan'!B15`,
      result: Math.round(h.basePrice * settings.seasonMultiplier),
    };
    r.getCell(8).value = `${h.note} (${h.parkingNote})`;
    r.getCell(9).value = { text: 'Buka Maps', hyperlink: googleMapsSearchUrl(h.name, h.city) };
    r.getCell(10).value = {
      text: 'Traveloka',
      hyperlink: travelokaHotelUrl(h, settings.startDate, settings.nights, settings.rooms, settings.people),
    };

    for (let c = 1; c <= 10; c++) {
      const cell = r.getCell(c);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      cell.font = {
        name: FONT_BODY,
        size: 9.5,
        bold: isSel && (c === 1 || c === 5),
        color: { argb: c === 9 || c === 10 ? C.primary : C.ink },
        underline: c === 9 || c === 10,
      };
      cell.alignment = {
        vertical: 'middle',
        horizontal: c === 4 || c === 5 || c === 9 || c === 10 ? 'center' : c === 6 || c === 7 ? 'right' : 'left',
        wrapText: true,
      };
    }
    r.getCell(6).numFmt = '"Rp "#,##0';
    r.getCell(7).numFmt = '"Rp "#,##0';
  });

  // =========================================================================
  // 4. 4_Jadwal_Harian_Final (Live TIME() formulas tied to 1_Ringkasan!B7!)
  // =========================================================================
  const wsItin = wb.addWorksheet('4_Jadwal_Harian_Final', {
    properties: { tabColor: { argb: C.primaryDeep } },
    views: [{ state: 'frozen', ySplit: 3, showGridLines: false }],
  });
  wsItin.columns = [
    { header: 'Hari', width: 10 },
    { header: 'Tanggal', width: 14 },
    { header: 'Jam Mulai', width: 11 },
    { header: 'Jam Selesai', width: 11 },
    { header: 'Kegiatan atau Tempat', width: 34 },
    { header: 'Kota', width: 14 },
    { header: 'Durasi (mnt)', width: 12 },
    { header: 'Jalan (mnt)', width: 11 },
    { header: 'Jarak (km)', width: 10 },
    { header: 'Biaya / org (IDR)', width: 16 },
    { header: 'Catatan & Akses', width: 32 },
    { header: 'Link Rute Maps', width: 16 },
  ];
  styleBanner(
    wsItin,
    'L',
    'Jadwal Harian Final (Otomatis dari Jam Mulai)',
    `Mengikuti Jam Mulai di 1_Ringkasan!B7 (${settings.startTime}) dengan spare time ${settings.spareTimePct}%`,
    C.primaryDeep
  );
  const itinHead = wsItin.getRow(3);
  wsItin.columns.forEach((c, i) => (itinHead.getCell(i + 1).value = c.header as string));
  styleHeaderRow(itinHead, C.primary);

  let rowCursor = 4;
  days.forEach((day) => {
    const bandColor = dayFillColor(day.day);
    const routeChunks = googleMapsDayRouteChunks(day);

    // Day Header Strip (NO arrows!)
    wsItin.mergeCells(`A${rowCursor}:K${rowCursor}`);
    const divCell = wsItin.getCell(`A${rowCursor}`);
    divCell.value = `Hari ${day.day}${day.dateLabel ? ' (' + day.dateLabel + ')' : ''} - ${day.cityLabel} | Hotel: ${
      day.hotel ? day.hotel.name : 'Belum dipilih'
    }`;
    divCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bandColor } };
    divCell.font = { name: FONT_TITLE, size: 11, bold: true, color: { argb: C.ink } };
    divCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

    const routeCell = wsItin.getCell(`L${rowCursor}`);
    routeCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bandColor } };
    if (routeChunks[0]) {
      routeCell.value = { text: 'Buka Rute', hyperlink: routeChunks[0].url };
      routeCell.font = { name: FONT_BODY, size: 9.5, bold: true, color: { argb: C.primary }, underline: true };
      routeCell.alignment = { vertical: 'middle', horizontal: 'center' };
    }
    wsItin.getRow(rowCursor).height = 28;
    rowCursor++;

    // Transits
    day.transits.forEach((t) => {
      const r = wsItin.getRow(rowCursor++);
      r.height = 28;
      const depFrac = t.departMin / 1440;
      const arrFrac = t.arriveMin / 1440;
      r.getCell(1).value = `Hari ${day.day}`;
      r.getCell(2).value = day.dateLabel ?? '';
      r.getCell(3).value = depFrac;
      r.getCell(4).value = arrFrac;
      r.getCell(5).value = `Transit: ${t.option.label} (${t.route.fromCity} ke ${t.route.toCity})`;
      r.getCell(6).value = `${t.route.fromCity} - ${t.route.toCity}`;
      r.getCell(7).value = t.option.railOrDriveMin + t.option.doorToDoorBufferMin;
      r.getCell(8).value = t.option.railOrDriveMin;
      r.getCell(9).value = t.route.distanceKm;
      r.getCell(10).value = Math.round(t.unitCost);
      r.getCell(11).value = t.option.feederNote ?? '';
      r.getCell(12).value = { text: 'Cek Tiket', hyperlink: t.option.bookingUrl };
      for (let c = 1; c <= 12; c++) {
        const cell = r.getCell(c);
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.accentSoft } };
        cell.font = { name: FONT_BODY, size: 9.5, bold: c === 5, color: { argb: c === 12 ? C.primary : C.ink }, underline: c === 12 };
        cell.alignment = { vertical: 'middle', horizontal: c === 3 || c === 4 || c >= 7 && c <= 10 ? 'right' : 'left', wrapText: true };
      }
      r.getCell(3).numFmt = 'hh:mm';
      r.getCell(4).numFmt = 'hh:mm';
      r.getCell(10).numFmt = '"Rp "#,##0';
    });

    if (day.stops.length === 0) {
      wsItin.mergeCells(`A${rowCursor}:L${rowCursor}`);
      const ec = wsItin.getCell(`A${rowCursor}`);
      ec.value = 'Belum ada destinasi di hari ini.';
      ec.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.white } };
      ec.font = { name: FONT_BODY, size: 9.5, italic: true, color: { argb: C.inkSoft } };
      wsItin.getRow(rowCursor).height = 24;
      rowCursor++;
    } else {
      let prevEndRow: number | null = null;
      day.stops.forEach((s, idx) => {
        const rNum = rowCursor++;
        const r = wsItin.getRow(rNum);
        r.height = 29;
        const arrFrac = (s.arrivalMin % 1440) / 1440;
        const endFrac = (s.endMin % 1440) / 1440;

        r.getCell(1).value = `Hari ${day.day}`;
        r.getCell(2).value = day.dateLabel ?? '';

        // Live shifting Excel formula tied to 1_Ringkasan!B7 unless user set a fixed custom start time!
        if (s.customStartTime) {
          r.getCell(3).value = arrFrac;
        } else if (idx === 0 || prevEndRow === null) {
          r.getCell(3).value = { formula: "'1_Ringkasan'!$B$7", result: arrFrac };
        } else {
          r.getCell(3).value = {
            formula: `D${prevEndRow}+TIME(0,H${rNum}+ROUND(H${rNum}*'1_Ringkasan'!$B$12,0),0)`,
            result: arrFrac,
          };
        }
        r.getCell(4).value = {
          formula: `C${rNum}+TIME(0,G${rNum},0)`,
          result: endFrac,
        };

        r.getCell(5).value = s.destination.name;
        r.getCell(6).value = s.destination.city;
        r.getCell(7).value = s.effectiveDurationMin;
        r.getCell(8).value = s.driveMin;
        r.getCell(9).value = s.legKm;
        r.getCell(10).value = s.destination.costPerPerson;
        r.getCell(11).value = s.customNote
          ? `${s.customNote} (${CAR_ACCESS_LABEL[s.destination.carAccess]})`
          : `${CAR_ACCESS_LABEL[s.destination.carAccess]}. Cadangan: ${s.destination.planB}`;
        r.getCell(12).value = {
          text: 'Buka Maps',
          hyperlink: googleMapsSearchUrl(s.destination.name, s.destination.city),
        };

        for (let c = 1; c <= 12; c++) {
          const cell = r.getCell(c);
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: idx % 2 === 0 ? C.white : bandColor } };
          cell.font = {
            name: FONT_BODY,
            size: 9.5,
            bold: c === 5,
            color: { argb: c === 12 ? C.primary : C.ink },
            underline: c === 12,
          };
          cell.alignment = {
            vertical: 'middle',
            horizontal: c === 3 || c === 4 || (c >= 7 && c <= 10) ? 'right' : c === 12 ? 'center' : 'left',
            wrapText: true,
          };
        }
        r.getCell(3).numFmt = 'hh:mm';
        r.getCell(4).numFmt = 'hh:mm';
        r.getCell(10).numFmt = '"Rp "#,##0';
        prevEndRow = rNum;
      });

      // Return to hotel row
      if (day.returnArrivalMin !== null && day.hotel && prevEndRow !== null) {
        const rr = wsItin.getRow(rowCursor++);
        rr.height = 24;
        wsItin.mergeCells(`A${rr.number}:B${rr.number}`);
        rr.getCell(1).value = 'Kembali ke hotel';
        rr.getCell(3).value = {
          formula: `D${prevEndRow}+TIME(0,${day.returnToHotelMin},0)`,
          result: (day.returnArrivalMin % 1440) / 1440,
        };
        rr.getCell(3).numFmt = 'hh:mm';
        rr.getCell(5).value = day.hotel.name;
        rr.getCell(9).value = day.returnToHotelKm;
        for (let c = 1; c <= 12; c++) {
          rr.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.cream } };
          rr.getCell(c).font = { name: FONT_BODY, size: 9, italic: true, color: { argb: C.inkSoft } };
        }
      }
    }
    wsItin.getRow(rowCursor++).height = 8;
  });

  // =========================================================================
  // 5. 5_Budget
  // =========================================================================
  const wsBud = wb.addWorksheet('5_Budget', {
    properties: { tabColor: { argb: C.ink } },
    views: [{ showGridLines: false }],
  });
  wsBud.columns = [
    { header: 'Komponen Biaya', width: 32 },
    { header: 'Estimasi (IDR)', width: 20 },
    { header: 'Hemat (IDR)', width: 20 },
    { header: 'Musim Puncak (IDR)', width: 20 },
    { header: 'Porsi (%)', width: 12 },
    { header: 'Grafik Porsi', width: 24 },
    { header: 'Keterangan', width: 34 },
  ];
  styleBanner(
    wsBud,
    'G',
    'Rekapitulasi Budget Final (IDR)',
    `${settings.people} orang, ${settings.days} hari, ${settings.nights} malam, cadangan biaya ${settings.emergencyPct}%`,
    C.ink
  );
  const budHead = wsBud.getRow(3);
  wsBud.columns.forEach((c, i) => (budHead.getCell(i + 1).value = c.header as string));
  styleHeaderRow(budHead, C.primary);

  let bRow = 4;
  const firstCompRow = bRow;
  budget.rows.forEach((item, idx) => {
    const r = wsBud.getRow(bRow);
    r.height = 28;
    const bg = idx % 2 === 0 ? C.white : C.surfaceSoft;
    r.getCell(1).value = item.label;
    r.getCell(2).value = Math.round(item.estimate);
    r.getCell(3).value = Math.round(item.low);
    r.getCell(4).value = Math.round(item.high);
    r.getCell(5).value = {
      formula: `IFERROR(B${bRow}/$B$10,0)`,
      result: budget.total > 0 ? item.estimate / budget.total : 0,
    };
    const barBlocks = budget.total > 0 ? Math.max(1, Math.round((item.estimate / budget.total) * 16)) : 0;
    r.getCell(6).value = {
      formula: `REPT("█",ROUND(E${bRow}*16,0))`,
      result: '█'.repeat(barBlocks),
    };
    r.getCell(7).value = item.detail;
    for (let c = 1; c <= 7; c++) {
      const cell = r.getCell(c);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      cell.font = {
        name: FONT_BODY,
        size: 10,
        bold: c === 1 || c === 2,
        color: { argb: c === 6 ? C.primary : c === 7 ? C.inkSoft : C.ink },
      };
      cell.alignment = { vertical: 'middle', horizontal: c >= 2 && c <= 5 ? 'right' : 'left', indent: c === 1 || c === 7 ? 1 : 0 };
    }
    [2, 3, 4].forEach((c) => (r.getCell(c).numFmt = '"Rp "#,##0'));
    r.getCell(5).numFmt = '0.0%';
    bRow++;
  });
  const lastCompRow = bRow - 1;
  while (bRow < 9) {
    wsBud.getRow(bRow++).height = 10;
  }

  const emgR = wsBud.getRow(9);
  emgR.height = 28;
  emgR.getCell(1).value = `Cadangan biaya (${settings.emergencyPct}%)`;
  emgR.getCell(2).value = { formula: `SUM(B${firstCompRow}:B${lastCompRow})*'1_Ringkasan'!B13`, result: Math.round(budget.emergencyAmount) };
  emgR.getCell(3).value = { formula: `SUM(C${firstCompRow}:C${lastCompRow})*'1_Ringkasan'!B13`, result: Math.round(budget.totalLow - budget.totalLow / (1 + settings.emergencyPct / 100)) };
  emgR.getCell(4).value = { formula: `SUM(D${firstCompRow}:D${lastCompRow})*'1_Ringkasan'!B13`, result: Math.round(budget.totalHigh - budget.totalHigh / (1 + settings.emergencyPct / 100)) };
  emgR.getCell(5).value = { formula: 'IFERROR(B9/$B$10,0)', result: budget.total > 0 ? budget.emergencyAmount / budget.total : 0 };
  emgR.getCell(6).value = { formula: 'REPT("█",ROUND(E9*16,0))', result: '█' };
  emgR.getCell(7).value = 'Cadangan tak terduga';
  for (let c = 1; c <= 7; c++) {
    emgR.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.accentSoft } };
    emgR.getCell(c).font = { name: FONT_BODY, size: 10, bold: c === 1 || c === 2, color: { argb: c === 6 ? C.accent : C.warn } };
    emgR.getCell(c).alignment = { vertical: 'middle', horizontal: c >= 2 && c <= 5 ? 'right' : 'left', indent: c === 1 || c === 7 ? 1 : 0 };
  }
  [2, 3, 4].forEach((c) => (emgR.getCell(c).numFmt = '"Rp "#,##0'));
  emgR.getCell(5).numFmt = '0.0%';

  const totR = wsBud.getRow(10);
  totR.height = 34;
  totR.getCell(1).value = 'TOTAL ESTIMASI (IDR)';
  totR.getCell(2).value = { formula: `SUM(B${firstCompRow}:B${lastCompRow})+B9`, result: Math.round(budget.total) };
  totR.getCell(3).value = { formula: `SUM(C${firstCompRow}:C${lastCompRow})+C9`, result: Math.round(budget.totalLow) };
  totR.getCell(4).value = { formula: `SUM(D${firstCompRow}:D${lastCompRow})+D9`, result: Math.round(budget.totalHigh) };
  totR.getCell(5).value = 1;
  totR.getCell(6).value = 'Total seluruh rombongan';
  totR.getCell(7).value = 'Termasuk cadangan biaya';
  for (let c = 1; c <= 7; c++) {
    totR.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.primaryDeep } };
    totR.getCell(c).font = { name: FONT_TITLE, size: 11.5, bold: true, color: { argb: C.white } };
    totR.getCell(c).alignment = { vertical: 'middle', horizontal: c >= 2 && c <= 5 ? 'right' : 'left', indent: c === 1 || c === 7 ? 1 : 0 };
  }
  [2, 3, 4].forEach((c) => (totR.getCell(c).numFmt = '"Rp "#,##0'));
  totR.getCell(5).numFmt = '0%';

  const ppR = wsBud.getRow(11);
  ppR.height = 30;
  ppR.getCell(1).value = 'PATUNGAN PER ORANG (IDR)';
  ppR.getCell(2).value = { formula: "IFERROR(B10/'1_Ringkasan'!B10,0)", result: Math.round(budget.perPerson) };
  ppR.getCell(3).value = { formula: "IFERROR(C10/'1_Ringkasan'!B10,0)", result: Math.round(budget.perPersonLow) };
  ppR.getCell(4).value = { formula: "IFERROR(D10/'1_Ringkasan'!B10,0)", result: Math.round(budget.perPersonHigh) };
  ppR.getCell(7).value = `Dibagi rata ${settings.people} orang`;
  for (let c = 1; c <= 7; c++) {
    ppR.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.primarySoft } };
    ppR.getCell(c).font = { name: FONT_TITLE, size: 11, bold: true, color: { argb: C.primaryDeep } };
    ppR.getCell(c).alignment = { vertical: 'middle', horizontal: c >= 2 && c <= 4 ? 'right' : 'left', indent: c === 1 || c === 7 ? 1 : 0 };
  }
  [2, 3, 4].forEach((c) => (ppR.getCell(c).numFmt = '"Rp "#,##0'));

  // =========================================================================
  // 6. Config_Dropdown
  // =========================================================================
  const wsCfg = wb.addWorksheet('Config_Dropdown', {
    properties: { tabColor: { argb: C.inkSoft } },
    views: [{ showGridLines: false }],
  });
  wsCfg.columns = [
    { width: 16 },
    { width: 16 },
    { width: 18 },
    { width: 18 },
    { width: 76 },
  ];
  styleBanner(
    wsCfg,
    'E',
    'Config Dropdown & Google Apps Script',
    `Referensi pilihan dropdown & kode Apps Script untuk Google Sheets (locale ${formulaLocale === 'id' ? 'Indonesia ";"' : 'English ","'})`,
    C.inkSoft
  );
  const cfgHead = wsCfg.getRow(3);
  ['Jam Mulai', 'Kategori', 'Kondisi Jalan', 'Prioritas', 'Kode Apps Script (Opsional untuk Google Sheets)'].forEach((h, i) => {
    cfgHead.getCell(i + 1).value = h;
  });
  styleHeaderRow(cfgHead, C.ink);

  ['06:00', '06:30', '07:00', '07:30', '08:00', '08:30', '09:00', '09:30', '10:00'].forEach((t, i) => {
    wsCfg.getCell(4 + i, 1).value = t;
  });
  CATEGORY_LIST.forEach((c, i) => {
    wsCfg.getCell(4 + i, 2).value = c;
  });
  ['Lancar', 'Normal', 'Padat'].forEach((rc, i) => {
    wsCfg.getCell(4 + i, 3).value = rc;
  });
  ['Wajib', 'Opsional', 'Cadangan Hujan'].forEach((pr, i) => {
    wsCfg.getCell(4 + i, 4).value = pr;
  });

  wsCfg.mergeCells('E4:E20');
  const scriptCell = wsCfg.getCell('E4');
  scriptCell.value = GOOGLE_APPS_SCRIPT_V2;
  scriptCell.font = { name: 'Consolas', size: 8.5, color: { argb: C.ink } };
  scriptCell.alignment = { vertical: 'top', horizontal: 'left' };

  // Include active intercity transit summary in Config_Dropdown below if used
  if (budget.transitTotal > 0) {
    wsCfg.getCell('A15').value = 'Koridor Antar-Kota:';
    INTERCITY_ROUTES.forEach((rt, idx) => {
      wsCfg.getCell(16 + idx, 1).value = `${rt.fromCity} - ${rt.toCity}`;
    });
  }

  // Silence unused sep warning while keeping it for future formula variants
  void sep;

  onProgress?.('Menyimpan file .xlsx...');
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const filename = `${slugifyFilename(settings.tripTitle)}-street-planner.xlsx`;
  downloadBlob(blob, filename);
  return { filename, embeddedImageCount };
}
