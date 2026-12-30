// Xuất danh sách đặt phòng (tab Lịch) ra Excel / PDF. File tạo ngay trên trình duyệt, không gửi dữ liệu khách đi đâu.
import { bookingPrice } from './fin.js';
import { diffDays, dmy, pad } from './dates.js';
import { hoursOf, isHourly } from './hourly.js';

const BRAND = '#241A3B';
const time = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())} ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
const nf = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const reserved = (s) => /^\s*reserved\s*$/i.test(s || '');

/** Có ở trong [from, to]. Khách trả phòng đúng ngày `from` chỉ tính khi xuất 1 ngày (cần biết ai trả hôm đó). */
export const inRange = (b, from, to) => b.start <= to && (b.end > from || b.start >= from || (from === to && b.end === from));

/**
 * Các dòng của file. bookings: từ getBookings; rooms: allRooms đã lọc (thứ tự phòng = thứ tự khi xếp theo phòng).
 * Chỉ khi truyền `fin` mới có số tiền (total, deposit, due, estimated) – nhân viên không bao giờ được truyền fin vào đây.
 */
export function exportRows({ bookings, rooms, from, to, sort = 'date', withBlocked = false, fin = null }) {
  const order = new Map(rooms.map((r, i) => [r.id, i]));
  const multiLoc = new Set(rooms.map((r) => r.location?.id)).size > 1;
  const byDate = (a, b) => a.start.localeCompare(b.start) || (a.checkIn || '').localeCompare(b.checkIn || '') || order.get(a.roomId) - order.get(b.roomId);
  return bookings
    .filter((b) => order.has(b.roomId) && inRange(b, from, to) && (withBlocked || !b.blocked))
    .sort((a, b) => (sort === 'room' ? order.get(a.roomId) - order.get(b.roomId) || byDate(a, b) : byDate(a, b)))
    .map((b, i) => {
      const r = rooms[order.get(b.roomId)];
      const hour = isHourly(b);
      const noName = b.source !== 'manual' && (b.generic || !b.summary || reserved(b.summary));
      const row = {
        no: i + 1, id: b.id, room: r.name, location: multiLoc ? r.location?.name || '' : '', blocked: !!b.blocked,
        guest: b.blocked ? 'Khoá phòng' : noName ? `Khách ${b.platform}` : b.summary, platform: b.platform,
        start: b.start, end: b.end, checkIn: b.checkIn || '', checkOut: b.checkOut || '',
        nights: hour ? 0 : diffDays(b.start, b.end), hours: hour ? hoursOf(b) : 0,
        note: b.source === 'manual' ? b.note || '' : '',
      };
      if (!fin) return row;
      const p = b.blocked ? null : bookingPrice(b, fin);
      const has = p?.amount != null;
      return { ...row, total: has ? p.total ?? p.amount : null, deposit: has ? p.deposit || 0 : null, due: has && b.source === 'manual' ? p.due : null, estimated: !!(has && p.estimated) };
    });
}

export function exportSummary(rows) {
  const real = rows.filter((r) => !r.blocked);
  const sum = (k) => real.reduce((a, r) => a + (r[k] || 0), 0);
  return {
    count: real.length, blocked: rows.length - real.length, nights: sum('nights'), hourly: real.filter((r) => r.hours > 0).length,
    ...(rows.some((r) => 'total' in r) ? { total: sum('total'), deposit: sum('deposit'), due: sum('due'), missing: real.filter((r) => r.total == null).length } : {}),
  };
}

export const summaryText = (s) => [
  `${s.count} đặt phòng`, s.nights && `${s.nights} đêm`, s.hourly && `${s.hourly} lượt theo giờ`, s.blocked && `${s.blocked} khoá phòng`,
].filter(Boolean).join(' · ');

const stay = (r) => (r.hours ? `${String(r.hours).replace('.', ',')} giờ` : `${r.nights} đêm`);
const when = (day, t) => `${dmy(day)}${t ? ` ${t}` : ''}`;
const MONEY_NOTE = 'Số tiền là tổng cả kỳ ở của từng khách nên có thể khác doanh thu tháng ở mục Tài chính (chia theo từng đêm). Dấu ~ là giá ước tính.';
const moneyNote = (s) => `${MONEY_NOTE}${s.missing ? ` ${s.missing} đặt phòng chưa có giá.` : ''}`;
export const fileBase = (from, to) => `hostexa-dat-phong-${from}${to !== from ? `_${to}` : ''}`;

/** -> Blob .xlsx */
export async function exportXlsx({ rows, from, to, name = '', money = false, now = new Date() }) {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const multiLoc = rows.some((r) => r.location);
  const s = exportSummary(rows);
  const text = (v) => (v ? { value: String(v), type: String, wrap: true, alignVertical: 'top' } : null);
  const num = (v, format = '#,##0') => (v == null ? null : { value: v, type: Number, format, alignVertical: 'top' });
  const cols = [
    { h: 'STT', w: 6, v: (r) => num(r.no) },
    { h: 'Phòng', w: 20, v: (r) => text(r.room) },
    multiLoc && { h: 'Địa điểm', w: 20, v: (r) => text(r.location) },
    { h: 'Khách', w: 26, v: (r) => text(r.guest) },
    { h: 'Nguồn', w: 14, v: (r) => text(r.platform) },
    { h: 'Ngày nhận', w: 12, v: (r) => text(dmy(r.start)) },
    { h: 'Giờ nhận', w: 9, v: (r) => text(r.checkIn) },
    { h: 'Ngày trả', w: 12, v: (r) => text(dmy(r.end)) },
    { h: 'Giờ trả', w: 9, v: (r) => text(r.checkOut) },
    { h: 'Số đêm', w: 9, v: (r) => (r.nights ? num(r.nights) : null), sum: s.nights },
    { h: 'Số giờ', w: 9, v: (r) => (r.hours ? num(r.hours, '0.0') : null) },
    money && { h: 'Tổng tiền (₫)', w: 16, v: (r) => num(r.total), sum: s.total },
    money && { h: 'Đã cọc (₫)', w: 14, v: (r) => num(r.deposit), sum: s.deposit },
    money && { h: 'Còn thu (₫)', w: 14, v: (r) => num(r.due), sum: s.due },
    money && { h: 'Loại giá', w: 11, v: (r) => text(r.blocked ? '' : r.total == null ? 'Chưa có' : r.estimated ? 'Ước tính' : 'Đã chốt') },
    { h: 'Ghi chú', w: 36, v: (r) => text(r.note) },
  ].filter(Boolean);
  const head = cols.map((c) => ({ value: c.h, fontWeight: 'bold', color: '#FFFFFF', backgroundColor: BRAND, wrap: true }));
  const total = cols.map((c, i) => (i === 1 ? { value: `Tổng: ${s.count} đặt phòng`, fontWeight: 'bold' } : c.sum != null ? { value: c.sum, type: Number, format: '#,##0', fontWeight: 'bold' } : null));
  const data = [
    [{ value: `Danh sách đặt phòng${name ? ` – ${name}` : ''}`, fontWeight: 'bold', fontSize: 14 }],
    [{ value: `Từ ${dmy(from)} đến ${dmy(to)} · xuất lúc ${time(now)}` }],
    head, ...rows.map((r) => cols.map((c) => c.v(r))), total,
    ...(money ? [[{ value: moneyNote(s) }]] : []),
  ];
  return writeXlsxFile([{ data, sheet: 'Đặt phòng', columns: cols.map((c) => ({ width: c.w })), stickyRowsCount: 3 }]).toBlob();
}

const b64 = (buf) => { const a = new Uint8Array(buf); let s = ''; for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode(...a.subarray(i, i + 8192)); return btoa(s); };
async function loadFont(style) {
  const r = await fetch(`/fonts/BeVietnamPro-${style}.ttf`);
  if (!r.ok) throw new Error('Không tải được font chữ cho PDF, kiểm tra mạng rồi thử lại');
  return b64(await r.arrayBuffer());
}

/** -> { blob, lost } (lost: có ký tự font không vẽ được, vd chữ Hàn / Trung, đã thay bằng "?") */
export async function exportPdf({ rows, from, to, name = '', money = false, now = new Date(), fonts = null }) {
  const [{ jsPDF }, { autoTable }, reg, bold] = await Promise.all([
    import('jspdf'), import('jspdf-autotable'), fonts?.regular || loadFont('Regular'), fonts?.bold || loadFont('Bold'),
  ]);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
  for (const [file, data, style] of [['bvn.ttf', reg, 'normal'], ['bvn-b.ttf', bold, 'bold']]) { doc.addFileToVFS(file, data); doc.addFont(file, 'BVN', style); }
  doc.setFont('BVN', 'normal');
  const map = doc.getFont().metadata.cmap.unicode.codeMap;
  let lost = false;
  // font chỉ có chữ Latin / tiếng Việt: bỏ emoji, ký tự khác thay bằng "?"
  const t = (v) => [...String(v ?? '').normalize('NFC').replace(/[\p{Extended_Pictographic}\u200d\ufe0f]/gu, '')]
    .map((c) => (c === '\n' || map[c.codePointAt(0)] ? c : /\s/.test(c) ? ' ' : ((lost = true), '?'))).join('');
  const s = exportSummary(rows);
  const M = 12; const W = doc.internal.pageSize.getWidth(); const H = doc.internal.pageSize.getHeight();

  doc.setFont('BVN', 'bold').setFontSize(16).setTextColor(BRAND);
  const title = doc.splitTextToSize(t(`Danh sách đặt phòng${name ? ` – ${name}` : ''}`), W - 2 * M);
  doc.text(title, M, 17);
  const y = 17 + title.length * 6.5;
  doc.setFont('BVN', 'normal').setFontSize(9.5).setTextColor('#5E5672');
  doc.text(t(`Từ ${dmy(from)} đến ${dmy(to)} · ${summaryText(s)}`), M, y);

  const amt = (r) => (r.total == null ? (r.blocked ? '' : 'Chưa có') : `${r.estimated ? '~' : ''}${nf(r.total)}`);
  const cols = [
    { h: 'STT', w: 10, v: (r) => r.no, right: true },
    { h: 'Phòng', w: money ? 32 : 44, v: (r) => r.room + (r.location ? `\n${r.location}` : '') },
    { h: 'Khách', w: money ? 38 : 52, v: (r) => r.guest },
    { h: 'Nguồn', w: 22, v: (r) => r.platform },
    { h: 'Nhận phòng', w: 22, v: (r) => when(r.start, '') + (r.checkIn ? `\n${r.checkIn}` : '') },
    { h: 'Trả phòng', w: 22, v: (r) => when(r.end, '') + (r.checkOut ? `\n${r.checkOut}` : '') },
    { h: 'Thời gian', w: 17.5, v: stay, foot: `${s.nights} đêm`, right: true },
    money && { h: 'Tổng tiền (₫)', w: 24, v: amt, foot: nf(s.total || 0), right: true },
    money && { h: 'Đã cọc (₫)', w: 20, v: (r) => (r.deposit ? nf(r.deposit) : ''), foot: nf(s.deposit || 0), right: true },
    money && { h: 'Còn thu (₫)', w: 22, v: (r) => (r.due == null ? '' : nf(r.due)), foot: nf(s.due || 0), right: true },
    { h: 'Ghi chú', w: 'auto', v: (r) => r.note },
  ].filter(Boolean);
  autoTable(doc, {
    startY: y + 4, margin: { left: M, right: M, top: 14, bottom: 14 }, theme: 'plain', rowPageBreak: 'avoid', showFoot: 'lastPage',
    styles: { font: 'BVN', fontSize: 8.5, cellPadding: { top: 1.8, bottom: 1.8, left: 1.6, right: 1.6 }, textColor: BRAND, lineColor: '#E6E1F2', lineWidth: { bottom: 0.2 }, overflow: 'linebreak', valign: 'top' },
    headStyles: { fillColor: BRAND, textColor: '#FFFFFF', fontStyle: 'bold' },
    footStyles: { fillColor: '#F1ECFF', fontStyle: 'bold' },
    alternateRowStyles: { fillColor: '#FAF8FE' },
    columnStyles: Object.fromEntries(cols.map((c, i) => [i, { cellWidth: c.w }])),
    head: [cols.map((c) => c.h)],
    body: rows.map((r) => cols.map((c) => t(c.v(r)))),
    foot: [cols.map((c, i) => c.foot ?? (i === 1 ? 'Tổng cộng' : i === 2 ? `${s.count} đặt phòng` : ''))],
    didParseCell: (d) => {
      if (cols[d.column.index]?.right) d.cell.styles.halign = 'right';
      if (d.section === 'body' && rows[d.row.index].blocked) d.cell.styles.textColor = '#8A829C';
    },
  });
  if (money) {
    doc.setFont('BVN', 'normal').setFontSize(8).setTextColor('#5E5672');
    const lines = doc.splitTextToSize(moneyNote(s), W - 2 * M);
    let ny = doc.lastAutoTable.finalY + 6;
    if (ny + lines.length * 4 > H - 12) { doc.addPage(); ny = 16; }
    doc.text(lines, M, ny);
  }
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i).setFont('BVN', 'normal').setFontSize(8).setTextColor('#8A829C');
    doc.text(`Hostexa · xuất lúc ${time(now)}`, M, H - 6);
    doc.text(`Trang ${i}/${n}`, W - M, H - 6, { align: 'right' });
  }
  return { blob: doc.output('blob'), lost };
}
