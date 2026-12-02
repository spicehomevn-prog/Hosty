// Các sàn và màu nhận diện (file thuần, dùng được cả ở máy chủ)
export const PLATFORMS = [
  { name: 'Airbnb', color: '#EF4F7A' },
  { name: 'Booking.com', color: '#3D7CF5' },
  { name: 'Agoda', color: '#9A6BFF' },
  { name: 'Traveloka', color: '#1FA7D8' },
  { name: 'Expedia', color: '#22A779' },
  { name: 'Trực tiếp', color: '#F0A132' },
];
const EXTRA = ['#E86A4A', '#6C7BEA', '#C25BC9', '#3AA6A0', '#B98A2E'];
export function platformColor(name = '') {
  const p = PLATFORMS.find((x) => x.name.toLowerCase() === name.trim().toLowerCase());
  if (p) return p.color;
  let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return EXTRA[h % EXTRA.length];
}

/* ---------- Kiểm tra link iCal có đúng của sàn đã chọn không (dùng chung app + máy chủ) ---------- */
// Trang hướng dẫn lấy link lịch của sàn (hiện dưới dạng chữ "link hướng dẫn…", không in cả đường dẫn)
export const ICAL_GUIDE = {
  Airbnb: 'https://share.google/yrq62putsRykoKbnb',
  Agoda: 'https://partnerhub.agoda.com/vi-vn/how-do-i-connect-my-agoda-calendar-with-other-websites/',
  'Booking.com': encodeURI('https://partner.booking.com/vi/trợ-giúp/gia-tinh-trang-phong-trong/lich-extranet/cách-đồng-bộ-hóa-lịch-trên-nhiều-kênh'),
};
const SITES = [
  { name: 'Airbnb', host: /(^|\.)airbnb\.[a-z.]+$/i, ok: (u) => /\/calendar\/ical\//i.test(u.pathname) },
  { name: 'Booking.com', host: /(^|\.)booking\.com$/i, ok: (u) => /ical/i.test(u.hostname + u.pathname + u.search) },
  { name: 'Agoda', host: /(^|\.)agoda\.(com|net)$/i, ok: () => true },
  { name: 'Traveloka', host: /(^|\.)traveloka\.com$/i, ok: () => true },
  { name: 'Expedia', host: /(^|\.)(expedia|expediapartnercentral)\.[a-z.]+$/i, ok: () => true },
];
const canonPlatform = (p = '') => {
  const s = p.trim().toLowerCase();
  if (s.includes('airbnb')) return 'Airbnb';
  if (s.includes('booking')) return 'Booking.com';
  if (s.includes('agoda')) return 'Agoda';
  if (s.includes('traveloka')) return 'Traveloka';
  if (s.includes('expedia')) return 'Expedia';
  return p.trim();
};
/**
 * Link iCal `url` có khớp sàn `platform` không. Trả null nếu khớp / không kiểm được (sàn khác, link trống),
 * hoặc { platform, found, guide, reason } nếu sai: link của sàn khác, hoặc (Airbnb / Booking.com / Agoda) không phải link lịch của sàn đó.
 */
export function icalMismatch(platform, url) {
  const want = canonPlatform(platform);
  const raw = String(url || '').trim();
  if (!raw || !want) return null;
  let u;
  try { u = new URL(raw.replace(/^webcal:\/\//i, 'https://')); } catch { return null; } // link hỏng: báo ở chỗ khác
  const site = SITES.find((x) => x.host.test(u.hostname));
  const guide = ICAL_GUIDE[want] || null;
  if (site && site.name !== want) return { platform: want, found: site.name, guide, reason: 'other' };
  if (want === 'Airbnb' || want === 'Booking.com' || want === 'Agoda') {
    if (!site) return { platform: want, found: null, guide, reason: 'notOta' };
    if (!site.ok(u)) return { platform: want, found: site.name, guide, reason: 'notIcal' };
  }
  return null;
}
/** Câu nhắc ngắn cho một link sai */
export const icalMismatchText = (m) => (m.reason === 'other'
  ? `Link này là lịch ${m.found}, không phải lịch ${m.platform}.`
  : m.reason === 'notIcal' ? `Đây chưa phải link lịch iCal (.ics) của ${m.platform}.`
    : `Đây không phải link lịch iCal của ${m.platform}.`);
