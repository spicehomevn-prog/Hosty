import { isBlockEvent } from './ical.js';
import { platformColor } from './platforms.js';
import { dm, longDate, wdLong, addDays } from './dates.js';
import { isHourly, at, nightsBlockedByHour } from './hourly.js';

export function roomIndex(state) {
  const map = {};
  for (const loc of state.locations) for (const room of loc.rooms) map[room.id] = { room, location: loc };
  return map;
}

export const allRooms = (state, locationId) =>
  state.locations.filter((l) => !locationId || l.id === locationId).flatMap((l) => l.rooms.map((r) => ({ ...r, location: l })));

/** Sự kiện iCal có tiêu đề chung chung (không có tên khách) – kiểu lịch khoá các sàn trả ngược về */
export const GENERIC = /^\s*(closed\s*-\s*)?(airbnb\s*)?\(?(not available|unavailable|blocked|closed|không khả dụng)\)?(\s*\(hostexa\))?\s*$/i;

/** Mọi đêm trong [start, end) đều nằm trong các đặt phòng trực tiếp `list` (cùng phòng) */
export function coveredByDirect(start, end, list) {
  if (!list?.length) return false;
  for (let d = start; d < end; d = addDays(d, 1)) {
    // lượt theo giờ: đêm bị chặn theo giờ (xem nightsBlockedByHour) cũng là do Hostexa xuất lên sàn
    if (!list.some((m) => (isHourly(m) ? nightsBlockedByHour(m).includes(d) : m.start <= d && m.end > d))) return false;
  }
  return true;
}

/**
 * Gộp tất cả đặt phòng từ iCal + nhập tay, loại trùng giữa các sàn.
 * Sự kiện tên chung chung của sàn mặc định là đặt phòng thật (chủ tự đánh dấu khoá phòng nếu là ngày chặn).
 * Đặt phòng trực tiếp được Hostexa xuất lên các sàn; sàn chặn ngày rồi trả ngược về trong iCal của nó
 * ("Airbnb (Not available)", Booking.com "CLOSED - Not available"). Những sự kiện đó nằm trọn trong
 * đặt phòng trực tiếp của cùng phòng -> ẩn, để không hiện trùng và không tính 2 lần.
 */
export function getBookings(state) {
  const manualByRoom = {};
  for (const m of state.manual) (manualByRoom[m.roomId] ||= []).push(m);
  // Tên chung chung ("Airbnb (Not available)", "CLOSED - Not available", trống…): sàn không cho biết là khách hay ngày chặn.
  // Mặc định coi là ĐẶT PHÒNG THẬT; chỉ khoá khi chủ bấm "Đánh dấu là khoá phòng" (overrides[id].blocked = true).
  const generic = (e) => !e.summary || isBlockEvent(e.summary) || GENERIC.test(e.summary);
  // đặt phòng có tên thật của từng phòng (để nhận ra bản chép ngày chặn của sàn khác)
  const namedByRoom = {};
  for (const cal of state.calendars) {
    for (const e of state.events[cal.id] || []) {
      if (generic(e)) continue;
      (namedByRoom[cal.roomId] ||= []).push({ start: e.start, end: e.end, cal: cal.id });
    }
  }
  const raw = [];
  for (const cal of state.calendars) {
    for (const e of state.events[cal.id] || []) {
      const id = `${cal.id}:${e.uid || e.start}`;
      const ov = state.overrides[id] || {};
      const blocked = ov.blocked === true;
      const isGeneric = generic(e);
      // bản chép: ngày chặn chung chung nằm trọn trong đặt phòng trực tiếp, hoặc trong đặt phòng có tên của sàn khác cùng phòng
      const echo = ov.blocked !== false && isGeneric && (coveredByDirect(e.start, e.end, manualByRoom[cal.roomId])
        || coveredByDirect(e.start, e.end, (namedByRoom[cal.roomId] || []).filter((n) => n.cal !== cal.id)));
      if (echo) continue;
      raw.push({
        id, roomId: cal.roomId, calendarId: cal.id, platform: cal.platform || 'Khác',
        start: e.start, end: e.end, summary: e.summary || '', description: e.description || '',
        checkIn: cal.checkIn || '14:00', checkOut: cal.checkOut || '12:00',
        blocked, source: 'ical', ...(isGeneric ? { generic: true } : {}),
      });
    }
  }
  for (const m of state.manual) {
    raw.push({ ...m, summary: m.guest || 'Khách đặt trực tiếp', description: m.note || '', blocked: false, source: 'manual', platform: m.platform || 'Trực tiếp' });
  }
  // loại trùng: cùng phòng + cùng ngày -> ưu tiên đặt phòng thật hơn lịch khoá, đặt phòng trực tiếp hơn iCal
  const rank = (b) => (b.blocked ? 2 : 0) + (b.source === 'manual' ? 0 : 1) + (b.generic ? 0.5 : 0); // tên thật hơn tên chung chung
  raw.sort((a, b) => rank(a) - rank(b));
  const seen = new Set();
  const out = [];
  for (const b of raw) {
    const k = `${b.roomId}|${b.start}|${b.end}${isHourly(b) ? `|${b.checkIn}` : ''}`; // nhiều lượt giờ cùng ngày
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ ...b, ...(isHourly(b) ? { hourly: true } : {}), color: b.blocked ? '#B7B2C6' : platformColor(b.platform) });
  }
  return out.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
}

/**
 * Thẻ dọn phòng trong khoảng [from, to]:
 * - mỗi lượt khách trả phòng (không phải lịch khoá) -> một thẻ, ngày = ngày trả phòng;
 * - admin có thể xoá thẻ (cleanAdj[id].hide) hoặc dời ngày (cleanAdj[id].date);
 * - thẻ admin thêm tay (cleanExtra).
 */
export function getCleanings(state, bookings, from, to, locationId) {
  const idx = roomIndex(state);
  const real = bookings.filter((b) => !b.blocked && idx[b.roomId]);
  const adj = state.cleanAdj || {};
  // khách kế tiếp của phòng sau thời điểm `day` + giờ `time` (time rỗng = cả ngày, như trước khi có lượt giờ)
  const nextAfter = (roomId, day, exceptId, time = '') => real
    .filter((n) => n.roomId === roomId && n.id !== exceptId && (n.start > day || (n.start === day && (!time || at(n.start, n.checkIn) >= at(day, time)))))
    .sort((x, y) => at(x.start, x.checkIn) - at(y.start, y.checkIn))[0] || null;
  const doneOf = (id) => ({ done: !!state.cleanDone[id], doneInfo: typeof state.cleanDone[id] === 'object' ? state.cleanDone[id] : null });
  const map = {};
  for (const b of real) {
    const hourly = isHourly(b);
    const id = hourly ? `${b.end}|${b.roomId}|${b.checkOut}` : `${b.end}|${b.roomId}`; // mỗi lượt giờ một thẻ
    if (map[id]) continue;
    const a = adj[id];
    if (a?.hide) continue;
    const date = a?.date || b.end;
    if (date < from || date > to) continue;
    const loc = idx[b.roomId].location;
    if (locationId && loc.id !== locationId) continue;
    // có lượt giờ trong ngày: khách kế tiếp tính theo giờ trả phòng thật
    const timed = hourly || real.some((n) => n.roomId === b.roomId && isHourly(n) && n.start === b.end);
    const next = nextAfter(b.roomId, b.end, b.id, timed ? b.checkOut : '');
    const sameDay = next && next.start === date;
    map[id] = {
      id, date, origDate: b.end, moved: !!a?.date && a.date !== b.end, roomId: b.roomId, room: idx[b.roomId].room, location: loc,
      outTime: b.checkOut, outPlatform: b.platform, outBooking: b, hourly,
      next, sameDay: !!sameDay, inTime: sameDay ? next.checkIn : null, ...doneOf(id), note: state.cleanNotes?.[id] || '', ord: a?.ord ?? null,
    };
  }
  for (const x of state.cleanExtra || []) {
    if (!idx[x.roomId] || x.date < from || x.date > to) continue;
    const loc = idx[x.roomId].location;
    if (locationId && loc.id !== locationId) continue;
    const next = nextAfter(x.roomId, x.date, null, x.time || '');
    const sameDay = next && next.start === x.date;
    map[x.id] = {
      id: x.id, date: x.date, roomId: x.roomId, room: idx[x.roomId].room, location: loc, custom: true, note: x.note || '',
      outTime: x.time || '', outPlatform: 'Thêm tay', outBooking: null,
      next, sameDay: !!sameDay, inTime: sameDay ? next.checkIn : null, ...doneOf(x.id), ord: adj[x.id]?.ord ?? null,
    };
  }
  const t = (c) => c.outTime || '99:99';
  const o = (c) => (c.ord == null ? Infinity : c.ord); // thứ tự admin kéo thả (thẻ chưa sắp xếp xếp sau)
  return Object.values(map).sort((a, b) =>
    a.date !== b.date ? (a.date < b.date ? -1 : 1)
      : o(a) !== o(b) ? (o(a) < o(b) ? -1 : 1)
      : a.sameDay !== b.sameDay ? (a.sameDay ? -1 : 1)
        : t(a).localeCompare(t(b)),
  );
}

// công suất tính theo đêm: lượt giờ không tính (xem hourlyOn)
export const occupiedOn = (bookings, day) => bookings.filter((b) => !b.blocked && !isHourly(b) && b.start <= day && b.end > day);
/** Lượt theo giờ bắt đầu trong ngày */
export const hourlyOn = (bookings, day) => bookings.filter((b) => !b.blocked && isHourly(b) && b.start === day)
  .sort((a, b) => (a.checkIn || '').localeCompare(b.checkIn || ''));
export const arrivalsOn = (bookings, day) => bookings.filter((b) => !b.blocked && b.start === day);
export const departuresOn = (bookings, day) => bookings.filter((b) => !b.blocked && b.end === day);

export function cleaningStatus(c) {
  if (c.sameDay) return { tone: 'pink', label: `Gấp · khách mới nhận ${c.inTime}` };
  if (c.next) {
    const d = c.next.start;
    return { tone: 'violet', label: d === addDays(c.date, 1) ? `Khách tiếp theo: ngày mai ${c.next.checkIn}` : `Khách tiếp theo: ${dm(d)}` };
  }
  return { tone: 'blue', label: 'Chưa có khách tiếp theo' };
}

/** Nội dung copy thẻ dọn phòng để gửi Zalo/Messenger cho nhân viên */
/** Tên phòng khi copy gửi người khác: thêm chữ "Phòng" nếu tên chưa có (101 -> Phòng 101, Phòng 202 giữ nguyên) */
export const roomLabel = (name = '') => {
  const n = String(name).trim();
  return /^ph[òo]ng\b/i.test(n) ? n : `Phòng ${n}`.trim();
};

export function cleaningText(state, cards, { title, notes = {} } = {}) {
  // mẫu copy gọn: không icon, chỉ giữ ⚠️ (gấp) và 📝 (ghi chú); mỗi ngày ghi đúng 1 lần
  const lines = [];
  if (title) lines.push(title);
  if (state.property?.name) lines.push(state.property.name);
  const byDate = {};
  for (const c of cards) (byDate[c.date] ||= []).push(c);
  const dates = Object.keys({ ...byDate }).sort();
  for (const date of dates) {
    lines.push('', longDate(date));
    const byLoc = {};
    for (const c of byDate[date]) (byLoc[c.location.name] ||= []).push(c);
    for (const [locName, list] of Object.entries(byLoc)) {
      if (state.locations.length > 1) lines.push(locName);
      for (const c of list) {
        // gọn: chỉ nhắc khách tiếp theo khi họ nhận phòng ngay trong ngày (gấp)
        const urgent = c.sameDay ? ` ⚠️ Gấp, khách nhận ${c.inTime}` : '';
        const what = c.custom ? `dọn${c.outTime ? ` lúc ${c.outTime}` : ''}` : `trả ${c.outTime}`;
        lines.push(`- ${roomLabel(c.room.name)}: ${what}${c.done ? ' (đã dọn)' : ''}${urgent}`);
        if (c.note) lines.push(`   📝 ${c.note}`);
      }
    }
    if (notes[date]) lines.push(`📝 Ghi chú: ${notes[date].trim()}`);
  }
  if (!cards.length) lines.push('', 'Không có phòng cần dọn.');
  return lines.join('\n');
}

export const weekdayName = wdLong;

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}
