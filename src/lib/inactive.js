// Cơ sở gói Miễn phí không hoạt động (dùng chung app + máy chủ).
// Hoạt động của cơ sở = lần mở app mới nhất của BẤT KỲ tài khoản nào trong cơ sở (lastSeen, chỉ máy chủ ghi).
import { isTrial } from './plan.js';

export const INACTIVE_DAYS = 30; // đủ ngày này -> chủ hệ thống xoá thủ công
export const WARN_DAYS = 28;     // nhắc trước 2 ngày
const DAY = 864e5;

/** Mốc hoạt động gần nhất (ms) của một nhóm tài khoản cùng cơ sở */
export const lastActive = (accounts) => Math.max(0, ...(accounts || []).map((a) => Number(a.lastSeen) || Number(a.createdAt) || 0));
/** Số ngày tròn kể từ lần hoạt động gần nhất */
export const inactiveDays = (accounts, now = Date.now()) => Math.floor(Math.max(0, now - lastActive(accounts)) / DAY);
/** Chỉ cơ sở gói Miễn phí bị xét; gói trả phí / VIP thì không */
export const isFreeTier = (ws) => isTrial(ws);
/** 'warn' (còn ≤ 2 ngày) | 'due' (đủ 30 ngày) | null */
export const inactiveState = (ws, accounts, now = Date.now()) => {
  if (!isFreeTier(ws) || !(accounts || []).length) return null;
  const d = inactiveDays(accounts, now);
  return d >= INACTIVE_DAYS ? 'due' : d >= WARN_DAYS ? 'warn' : null;
};
