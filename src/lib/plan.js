// Gói dịch vụ của cơ sở (dùng chung app + máy chủ).
// 'trial' = Miễn phí (tự đăng ký, chủ hệ thống duyệt, không thời hạn, giới hạn để chạy được trên Vercel Hobby) · 'basic' Cơ bản · 'advanced' Nâng cao · 'premium' Cao cấp · 'vip' (cơ sở riêng của chủ, đủ tính năng).
// Cơ sở cũ chưa có gói hoặc gói 'pro' cũ = Cao cấp, không hạn (chủ hệ thống đổi sau).
const INF = Infinity;
export const PLANS = {
  // Miễn phí: đủ tính năng như Cơ bản, không thời hạn; giới hạn phòng / lịch iCal / chu kỳ đồng bộ để giữ chi phí máy chủ thấp
  // maxCalendars: số lịch iCal đồng bộ tối đa của cơ sở · syncMin: chu kỳ tự đồng bộ (phút)
  trial: { id: 'trial', name: 'Miễn phí', price: 0, maxRooms: 5, maxLocations: 1, maxMembers: 2, maxCalendars: 9, syncMin: 30, features: ['finance', 'push', 'rates'] },
  basic: { id: 'basic', name: 'Cơ bản', price: 65000, maxRooms: 5, maxLocations: 1, maxMembers: 2, maxCalendars: INF, syncMin: 15, features: ['finance', 'push', 'rates'] },
  advanced: { id: 'advanced', name: 'Nâng cao', price: 129000, maxRooms: 15, maxLocations: INF, maxMembers: 5, maxCalendars: INF, syncMin: 15, features: ['finance', 'push', 'rates'] },
  premium: { id: 'premium', name: 'Cao cấp', price: 199000, maxRooms: 30, maxLocations: INF, maxMembers: 10, maxCalendars: INF, syncMin: 15, features: ['finance', 'push', 'rates'] },
  // Theo giờ: như Miễn phí / Nâng cao + cho thuê theo giờ (combo giờ, qua đêm). VIP không có.
  hourly_free: { id: 'hourly_free', name: 'Theo giờ – Miễn phí', price: 0, maxRooms: 5, maxLocations: 1, maxMembers: 2, maxCalendars: 9, syncMin: 30, features: ['finance', 'push', 'rates', 'hourly'] },
  hourly_adv: { id: 'hourly_adv', name: 'Theo giờ – Nâng cao', price: 129000, maxRooms: 15, maxLocations: INF, maxMembers: 5, maxCalendars: INF, syncMin: 15, features: ['finance', 'push', 'rates', 'hourly'] },
  vip: { id: 'vip', name: 'VIP', price: 0, maxRooms: INF, maxLocations: INF, maxMembers: INF, maxCalendars: INF, syncMin: 15, features: ['finance', 'push', 'rates', 'ota'] },
};
/** Các gói bán (theo thứ tự hiển thị) */
export const PAID = ['basic', 'advanced', 'premium'];
/** Mọi gói trả phí (có hạn dùng paidUntil, gia hạn 1 / 3 / 6 tháng) */
export const PAID_ALL = [...PAID, 'hourly_adv'];
/** Gói miễn phí (không hạn, chủ hệ thống duyệt đăng ký) */
export const FREE = ['trial', 'hourly_free'];
/** Combo trả trước: số tháng + % giảm */
export const COMBOS = [{ months: 1, off: 0 }, { months: 3, off: 5 }, { months: 6, off: 8 }];
/** Giá combo (làm tròn tới nghìn) */
export const comboPrice = (plan, months) => {
  const p = PLANS[plan]?.price || 0;
  const off = COMBOS.find((c) => c.months === months)?.off || 0;
  return Math.round((p * months * (1 - off / 100)) / 1000) * 1000;
};

/** Mã gói của cơ sở (cơ sở cũ / 'pro' -> Cao cấp) */
export const planId = (ws) => (ws?.plan && PLANS[ws.plan] ? ws.plan : 'premium');
export const planOf = (ws) => PLANS[planId(ws)];
export const hasFeature = (ws, f) => planOf(ws).features.includes(f);

/** Tên tính năng (hộp nâng cấp) */
export const PRO_FEATURES = {
  finance: 'Tài chính & doanh thu',
  push: 'Thông báo đẩy',
  rates: 'Bảng giá phòng',
  ota: 'Cập nhật giá tự động từ sàn',
  rooms: 'Thêm phòng',
  locations: 'Thêm địa điểm',
  members: 'Thêm nhân viên',
  hourly: 'Cho thuê theo giờ',
  calendars: 'Thêm lịch đồng bộ',
};

/** Gói miễn phí (Miễn phí hoặc Theo giờ – Miễn phí) */
export const isTrial = (ws) => FREE.includes(ws?.plan);
export const isHourlyPlan = (ws) => hasFeature(ws, 'hourly');
export const isVip = (ws) => ws?.plan === 'vip';
/** Hạn dùng (ms) của gói: gói trả phí theo paidUntil (thiếu = không hạn); Miễn phí và VIP không hạn (trialEnds cũ bỏ qua) */
export const planEnds = (ws) => {
  const id = planId(ws);
  if (FREE.includes(id) || id === 'vip') return null;
  return ws?.paidUntil || null;
};
export const planExpired = (ws, now = Date.now()) => { const e = planEnds(ws); return !!e && now > e; };
export const planDaysLeft = (ws, now = Date.now()) => { const e = planEnds(ws); return e ? Math.max(0, Math.ceil((e - now) / 864e5)) : null; };
// tên cũ (dùng thử)
export const trialExpired = (ws, now = Date.now()) => isTrial(ws) && planExpired(ws, now);
export const trialDaysLeft = (ws, now = Date.now()) => (isTrial(ws) ? planDaysLeft(ws, now) : null);
export const TRIAL = PLANS.trial;

/** Đếm phòng / địa điểm của dữ liệu cơ sở */
export const countRooms = (locations = []) => locations.reduce((n, l) => n + (l.rooms || []).length, 0);
/**
 * Lỗi vượt giới hạn gói (null nếu hợp lệ). Chỉ chặn khi TĂNG vượt giới hạn so với dữ liệu đang có
 * -> cơ sở cũ đã có sẵn nhiều phòng vẫn sửa được, chỉ không thêm được nữa.
 */
export function limitError(ws, locations = [], prev = null, calendars = null, prevCalendars = null) {
  const p = planOf(ws);
  const nL = locations.length; const nR = countRooms(locations);
  const pL = prev ? prev.length : 0; const pR = prev ? countRooms(prev) : 0;
  if (nL > p.maxLocations && nL > pL) return `Gói ${p.name} tối đa ${p.maxLocations} địa điểm`;
  if (nR > p.maxRooms && nR > pR) return `Gói ${p.name} tối đa ${p.maxRooms} phòng`;
  if (calendars) {
    const nC = countCalendars(calendars); const pC = countCalendars(prevCalendars || []);
    if (nC > p.maxCalendars && nC > pC) return `Gói ${p.name} tối đa ${p.maxCalendars} lịch đồng bộ`;
  }
  return null;
}
/** Số lịch iCal đang đồng bộ (có link) */
export const countCalendars = (calendars = []) => calendars.filter((c) => c.url || c.hasUrl).length;
export const trialLimitError = (locations = []) => limitError({ plan: 'trial' }, locations);

/** SĐT Việt Nam -> dạng 0xxxxxxxxx (null nếu không hợp lệ) */
export function normPhone(v) {
  let s = String(v || '').replace(/[\s.()-]/g, '');
  if (s.startsWith('+84')) s = `0${s.slice(3)}`;
  else if (s.startsWith('84') && s.length >= 11) s = `0${s.slice(2)}`;
  return /^0\d{9,10}$/.test(s) ? s : null;
}
