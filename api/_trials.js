// Yêu cầu dùng thử: người dùng tự đăng ký (họ tên, SĐT Zalo, tên cơ sở, mật khẩu tự đặt) -> chờ chủ hệ thống duyệt.
// Duyệt: tạo cơ sở gói 'trial' (TRIAL.days ngày tính từ lúc duyệt) + tài khoản admin đăng nhập bằng SĐT, dùng đúng mật khẩu đã đặt.
// Từ chối: xoá yêu cầu (kể cả mật khẩu đã băm).
// File: trial-requests.json { list: [{ id, at, name, phone, wsName, salt, passHash, consent }] }
import { randomBytes } from 'node:crypto';
import { getJSON, updateJSON } from './_store.js';
import { HttpError } from './_http.js';
import { createAccount, createWorkspace } from './_accounts.js';
import { loadWorkspaces } from './_auth.js';
import { TRIAL, isTrial } from '../src/lib/plan.js';

export const TRIAL_REQUESTS = 'trial-requests.json';
const MAX_PENDING = 100;
const MAX_TRIALS = 200;

/** Yêu cầu đang chờ (bản đầy đủ, chỉ dùng ở máy chủ) */
export async function loadRequests() {
  return (await getJSON(TRIAL_REQUESTS, { etag: false }))?.data?.list || [];
}
/** Bản gửi cho chủ hệ thống (không có mật khẩu băm) */
export const publicRequest = ({ salt, passHash, ...r }) => r; // eslint-disable-line no-unused-vars

export async function addRequest(r) {
  let out;
  await updateJSON(TRIAL_REQUESTS, (d) => {
    const list = d?.list || [];
    if (list.some((x) => x.phone === r.phone)) throw new HttpError(409, 'Số điện thoại này đã gửi yêu cầu dùng thử, vui lòng chờ duyệt');
    if (list.length >= MAX_PENDING) throw new HttpError(503, 'Đang có nhiều yêu cầu chờ duyệt, vui lòng thử lại sau hoặc liên hệ Zalo hỗ trợ');
    out = { id: randomBytes(6).toString('hex'), at: Date.now(), ...r };
    return { list: [...list, out] };
  }, { list: [] });
  return out;
}

async function takeRequest(id) {
  let req = null;
  await updateJSON(TRIAL_REQUESTS, (d) => {
    const list = d?.list || [];
    req = list.find((x) => x.id === id) || null;
    if (!req) throw new HttpError(404, 'Không tìm thấy yêu cầu (có thể đã được xử lý)');
    return { list: list.filter((x) => x.id !== id) };
  }, { list: [] });
  return req;
}

/** Duyệt: tạo cơ sở dùng thử + tài khoản admin (mật khẩu người dùng đã đặt) */
export async function approveRequest(id) {
  const { workspaces } = await loadWorkspaces({ fresh: true });
  if (workspaces.filter(isTrial).length >= MAX_TRIALS) throw new HttpError(503, `Đã đủ ${MAX_TRIALS} cơ sở dùng thử`);
  const r = (await loadRequests()).find((x) => x.id === id);
  if (!r) throw new HttpError(404, 'Không tìm thấy yêu cầu (có thể đã được xử lý)');
  const now = Date.now();
  const ws = await createWorkspace({
    name: r.wsName || r.name, extra: { plan: 'trial', trialEnds: now + TRIAL.days * 864e5, contact: { name: r.name, phone: r.phone }, signupAt: r.at, approvedAt: now },
  });
  const { account } = await createAccount({
    ws: ws.id, role: 'admin', name: r.name, username: r.phone,
    extra: { salt: r.salt, passHash: r.passHash, ...(r.consent ? { consent: r.consent } : {}) },
  });
  await takeRequest(id);
  return { workspace: ws, account, phone: r.phone, name: r.name };
}

export async function rejectRequest(id) {
  const r = await takeRequest(id);
  return { phone: r.phone, name: r.name };
}
