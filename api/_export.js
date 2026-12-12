// Tính các khoảng ngày Hostexa gửi cho một sàn qua link xuất lịch (dùng chung cho /cal/<token>.ics và công cụ
// "Xem ngày đang chặn"), kèm nguồn của từng khoảng để giải thích được vì sao một ngày bị chặn.
import { getJSON } from './_store.js';
import { eventsOf } from './_feeds.js';
import { isBlockEvent } from '../src/lib/ical.js';
import { GENERIC } from '../src/lib/derive.js';
import { isHourly, nightsBlockedByHour } from '../src/lib/hourly.js';

export const echoFile = (ws) => `feedecho/${ws}.json`;
export const nextDay = (k) => { const d = new Date(`${k}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
/** Mọi ngày trong [s, e) đều nằm trong ít nhất một khoảng [a, b) */
function covered(ranges, s, e) {
  if (!ranges.length || !s || !e || e <= s) return false;
  for (let d = s; d < e; d = nextDay(d)) if (!ranges.some(([a, b]) => a <= d && d < b)) return false;
  return true;
}
const generic = (summary) => !summary || isBlockEvent(summary) || GENERIC.test(summary);

/** Lịch sàn của phòng + sự kiện (tải mới) + bộ nhớ chống vòng lặp */
export async function exportInputs(ws, data, roomId) {
  const cals = (data.calendars || []).filter((c) => c.roomId === roomId && c.url);
  const lists = await Promise.all(cals.map(async (c) => ({ cal: c, events: await eventsOf(c) })));
  const memo = (await getJSON(echoFile(ws), { etag: false }).catch(() => null))?.data || {};
  return { cals, lists, mem: memo[roomId] || {} };
}

/**
 * p = { w, r, x? }: cơ sở, phòng, id lịch của sàn nhận link (không có = link chung, gồm mọi nguồn).
 * Trả { ranges: Map('start|end' -> { start, end, src: [...] }), newEcho, skipped: [...] }.
 * Quy tắc:
 *  - bỏ lịch của chính sàn nhận link, và sự kiện sàn khác trùng hệt đặt phòng thật của sàn đó (bản chép ngược);
 *  - bỏ bản chép ngày chặn của Hostexa trên sàn khác (feedecho: khoảng đã gửi cho sàn đó / UID đã nhận ra);
 *  - bỏ khách sàn đã bỏ khỏi iCal (`kept`, chỉ giữ cho thông báo trả phòng) – mở lại ngay theo sàn;
 *  - bỏ ngày chặn chung chung chủ đã đánh dấu "khoá phòng" (không phải khách);
 *  - đặt phòng trực tiếp luôn gửi; lượt theo giờ chỉ chặn đêm bị trùng giờ.
 */
export function buildExport({ data, p, lists, mem, cals, now = Date.now() }) {
  const ovOf = (calId, e) => data.overrides?.[`${calId}:${e.uid || e.start}`];
  // đặt phòng thật (không gồm lịch khoá / ngày sàn chặn theo link Hostexa)
  const isReal = (calId, e) => {
    const ov = ovOf(calId, e);
    if (ov?.blocked === false) return true;
    if (ov?.blocked === true || !e.summary) return false; // bản đệm cũ không có tiêu đề -> coi là lịch khoá
    return !generic(e.summary);
  };
  const own = new Set((lists.find((l) => l.cal.id === p.x)?.events || []).filter((e) => isReal(p.x, e)).map((e) => `${e.start}|${e.end}`));
  const sentTo = (calId) => [...(mem.sent?.[calId]?.r || []), ...(mem.sent?.['*']?.r || [])].map((k) => k.split('|'));
  const newEcho = {};
  const isEcho = (calId, e) => {
    // chỉ ngày chặn chung chung mới có thể là bản chép; đặt phòng có tên thật (kể cả chủ đã đánh dấu khoá) thì không
    if (isReal(calId, e) || (e.summary && !generic(e.summary))) return false;
    const k = e.uid || `${e.start}|${e.end}`;
    if (mem.echo?.[calId]?.[k]) return true;
    if (covered(sentTo(calId), e.start, e.end)) { (newEcho[calId] ||= {})[k] = e.end; return true; }
    return false;
  };
  const cutoff = new Date(now - 30 * 864e5).toISOString().slice(0, 10);
  const ranges = new Map();
  const skipped = [];
  const add = (start, end, src, { skipOwn = true } = {}) => {
    if (!start || !end || end <= start || end < cutoff) return;
    const k = `${start}|${end}`;
    if (skipOwn && own.has(k)) { skipped.push({ start, end, why: 'own', ...src }); return; } // bản chép ngược đặt phòng của chính sàn nhận link
    const r = ranges.get(k) || { start, end, src: [] };
    r.src.push(src);
    ranges.set(k, r);
  };
  for (const l of lists) {
    if (l.cal.id === p.x) continue;
    for (const e of l.events) {
      const src = { kind: 'ota', calId: l.cal.id, platform: l.cal.platform || 'Khác', summary: e.summary || '', real: isReal(l.cal.id, e), ...(l.events.stale ? { stale: l.events.stale } : {}) };
      if (e.kept) { skipped.push({ start: e.start, end: e.end, why: 'kept', ...src }); continue; }
      if (ovOf(l.cal.id, e)?.blocked === true && generic(e.summary)) { skipped.push({ start: e.start, end: e.end, why: 'locked', ...src }); continue; }
      if (isEcho(l.cal.id, e)) { skipped.push({ start: e.start, end: e.end, why: 'echo', ...src }); continue; }
      add(e.start, e.end, { ...src, ...(ovOf(l.cal.id, e)?.blocked === true ? { locked: true } : {}) });
    }
  }
  const ref = cals.find((c) => c.id === p.x) || cals[0] || {};
  for (const m of data.manual || []) {
    if (m.roomId !== p.r) continue;
    const src = { kind: isHourly(m) ? 'hourly' : 'direct', platform: m.platform || 'Trực tiếp', summary: m.guest || '', ...(isHourly(m) ? { day: m.start, checkIn: m.checkIn, checkOut: m.checkOut } : {}) };
    if (isHourly(m)) for (const d of nightsBlockedByHour(m, ref.checkIn || '14:00', ref.checkOut || '12:00')) add(d, nextDay(d), src, { skipOwn: false });
    else add(m.start, m.end, src, { skipOwn: false });
  }
  return { ranges, newEcho, cutoff };
}
