// Cho thuê theo giờ (chỉ gói Theo giờ): dùng chung app + máy chủ.
// Lượt giờ = đặt trực tiếp trong `manual` có unit: 'hour', start (ngày), end (cùng ngày, hoặc ngày sau nếu qua đêm),
// checkIn / checkOut (giờ HH:MM), combo (id combo | 'night' | 'custom'), hours.
// Bảng giá giờ (tiền, nằm trong fin): fin.hourRates[roomId] = {
//   combos: [{ id, hours, price, weekend }], extra, extraWeekend, night: { from, to, price, weekend } }
import { addDays } from './dates.js';

export const isHourly = (b) => b?.unit === 'hour';
/** Phòng cho thuê theo giờ được: bật sẵn, chỉ tắt khi lưu hourly: false */
export const roomIsHourly = (room) => !!room && room.hourly !== false;

const toMin = (t) => { const [h, m] = String(t || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
export const fromMin = (n) => {
  const x = ((Math.round(n) % 1440) + 1440) % 1440;
  return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`;
};
const dayIndex = (k) => Math.round(Date.UTC(...k.split('-').map((v, i) => Number(v) - (i === 1 ? 1 : 0))) / 864e5);
/** Thời điểm tuyệt đối (phút) của ngày + giờ, để so sánh / chồng lấn */
export const at = (day, time) => dayIndex(day) * 1440 + toMin(time);
/** Khoảng [bắt đầu, kết thúc) theo phút của một đặt phòng (lượt giờ hoặc khách qua đêm) */
export const span = (b) => [at(b.start, b.checkIn || '14:00'), at(b.end, b.checkOut || '12:00')];
/** Số giờ của lượt (làm tròn lên 0,5 giờ) */
export function hoursOf(b) {
  const [a, z] = span(b);
  return Math.max(0, Math.ceil(((z - a) / 60) * 2) / 2);
}
/** Giờ kết thúc + ngày kết thúc khi bắt đầu lúc `time` ngày `day` và thuê `hours` giờ */
export function endOf(day, time, hours) {
  const z = toMin(time) + Math.round(Number(hours || 0) * 60);
  return { end: addDays(day, Math.floor(z / 1440)), checkOut: fromMin(z) };
}
export const overlaps = (a, b) => { const [a1, a2] = span(a); const [b1, b2] = span(b); return a1 < b2 && b1 < a2; };

/** Cuối tuần = T6, T7, CN (theo ngày bắt đầu) */
export const isWeekend = (day) => { const w = new Date(`${day}T00:00:00`).getDay(); return w === 5 || w === 6 || w === 0; };
const pick = (wk, normal, weekend) => (wk && Number(weekend) ? Number(weekend) : Number(normal) || 0);

/** Combo của phòng, sắp theo số giờ tăng dần */
export const combosOf = (fin, roomId) => [...(fin?.hourRates?.[roomId]?.combos || [])]
  .filter((c) => Number(c.hours) > 0).sort((a, b) => a.hours - b.hours);

/**
 * Giá gợi ý của lượt giờ -> { amount, label } hoặc null khi chưa có bảng giá.
 * combo: id combo -> giá combo + giờ vượt × giá giờ thêm; 'night' -> giá gói qua đêm;
 * 'custom' -> combo lớn nhất ≤ số giờ (không có thì combo nhỏ nhất) + giờ vượt.
 */
export function hourPrice(fin, roomId, day, { combo, hours }) {
  const r = fin?.hourRates?.[roomId];
  if (!r) return null;
  const wk = isWeekend(day);
  if (combo === 'night') {
    const p = pick(wk, r.night?.price, r.night?.weekend);
    return p ? { amount: p, label: 'Qua đêm' } : null;
  }
  const list = combosOf(fin, roomId);
  const h = Number(hours) || 0;
  let c = list.find((x) => x.id === combo);
  if (!c) c = [...list].reverse().find((x) => x.hours <= h) || list[0];
  if (!c) {
    const per = pick(wk, r.extra, r.extraWeekend);
    return per && h ? { amount: Math.round(per * h), label: `${h} giờ` } : null;
  }
  const extraH = Math.max(0, h - c.hours);
  const per = pick(wk, r.extra, r.extraWeekend);
  const amount = pick(wk, c.price, c.weekend) + Math.round(extraH * per);
  return amount ? { amount, label: `Combo ${c.hours} giờ${extraH ? ` + ${extraH} giờ` : ''}` } : null;
}

/**
 * Các đêm D (khoá theo ngày nhận YYYY-MM-DD) mà lượt giờ chạm khung đêm [D checkIn, D+1 checkOut):
 * dùng khi xuất lịch cho các sàn (sàn chỉ bán theo đêm).
 * Ví dụ checkIn 14:00 / checkOut 12:00: 15:00–18:00 chặn đêm hôm đó; 12:30–14:00 không chặn;
 * 09:00–11:00 chặn đêm hôm trước (khách qua đêm còn ở tới 12:00).
 */
export function nightsBlockedByHour(b, checkIn = '14:00', checkOut = '12:00') {
  const [a, z] = span(b);
  if (!(z > a)) return [];
  const out = [];
  for (let d = addDays(b.start, -1); d <= b.end; d = addDays(d, 1)) {
    const n1 = at(d, checkIn); const n2 = at(addDays(d, 1), checkOut);
    if (a < n2 && n1 < z) out.push(d);
  }
  return out;
}

/** Nhãn ngắn "14:00–17:00 · 3 giờ" */
export const hourLabel = (b) => `${b.checkIn}–${b.checkOut}${b.end > b.start ? ' (hôm sau)' : ''} · ${b.combo === 'night' ? 'Qua đêm' : `${hoursOf(b)} giờ`}`;
