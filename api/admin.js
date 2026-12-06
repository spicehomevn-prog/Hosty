// Quản lý cơ sở & tài khoản — chỉ chủ hệ thống (owner)
// GET  /api/admin                         -> { workspaces, accounts, requests (yêu cầu dùng thử chờ duyệt) }
// POST /api/admin { action, ... }         (xem các case bên dưới)
import { route, send, readBody, HttpError } from './_http.js';
import { updateJSON } from './_store.js';
import {
  requireUser, requireOwner, loadAccounts, loadWorkspaces, publicAccount, hashPassword, randomPassword, validUsername,
  ACCOUNTS, WORKSPACES,
} from './_auth.js';
import { createAccount, createWorkspace, RESERVED } from './_accounts.js';
import { cleanLocations } from './_scope.js';
import { loadRequests, publicRequest, approveRequest, rejectRequest } from './_trials.js';
import { purgeWorkspace } from './_delete.js';
import { inactiveState } from '../src/lib/inactive.js';
import { PLANS, PAID_ALL, COMBOS, comboPrice, planId } from '../src/lib/plan.js';

/** Cộng n tháng (theo lịch, giờ VN) vào mốc ms */
const addMonthsMs = (t, n) => {
  const d = new Date(t + 7 * 3600e3);
  const day = d.getUTCDate();
  d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.getTime() - 7 * 3600e3;
};

export default route(async (req, res) => {
  const user = await requireUser(req);
  requireOwner(user);

  if (req.method === 'GET') {
    const [{ workspaces }, { accounts }, requests] = await Promise.all([loadWorkspaces({ fresh: true }), loadAccounts({ fresh: true }), loadRequests()]);
    return send(res, 200, { workspaces, accounts: accounts.map((a) => ({ ...publicAccount(a), lastSeen: a.lastSeen || 0 })), requests: requests.map(publicRequest) });
  }
  if (req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); throw new HttpError(405, 'Method not allowed'); }

  const b = await readBody(req);
  switch (b.action) {
    // yêu cầu dùng thử: duyệt -> tạo cơ sở dùng thử + tài khoản (mật khẩu người dùng tự đặt); từ chối -> xoá yêu cầu
    case 'approve-request': return send(res, 200, await approveRequest(String(b.id || '')));
    case 'reject-request': return send(res, 200, await rejectRequest(String(b.id || '')));
    case 'create-ws': {
      const name = String(b.name || '').trim();
      if (!name) throw new HttpError(400, 'Vui lòng nhập tên cơ sở');
      const ws = await createWorkspace({ name });
      const admin = await createAccount({ ws: ws.id, role: 'admin' });
      return send(res, 200, { workspace: ws, ...admin });
    }
    case 'rename-ws': {
      const name = String(b.name || '').trim();
      if (!name) throw new HttpError(400, 'Vui lòng nhập tên cơ sở');
      let ws;
      await updateJSON(WORKSPACES, (d) => {
        ws = d.workspaces.find((w) => w.id === b.id);
        if (!ws) throw new HttpError(404, 'Không tìm thấy cơ sở');
        ws.name = name;
        return d;
      }, { workspaces: [] });
      return send(res, 200, { workspace: ws });
    }
    case 'delete-ws': {
      await purgeWorkspace(String(b.id || ''));
      return send(res, 200, { ok: true });
    }
    // cơ sở gói Miễn phí không hoạt động đủ 30 ngày: chủ hệ thống xoá thủ công (chặn xoá nhầm cơ sở còn hoạt động / gói khác)
    case 'purge-ws': {
      const id = String(b.id || '');
      const [{ workspaces }, { accounts }] = await Promise.all([loadWorkspaces({ fresh: true }), loadAccounts({ fresh: true })]);
      const w = workspaces.find((x) => x.id === id);
      if (!w) throw new HttpError(404, 'Không tìm thấy cơ sở');
      if (inactiveState(w, accounts.filter((a) => a.ws === id)) !== 'due') throw new HttpError(400, 'Chỉ xoá được cơ sở gói Miễn phí không hoạt động đủ 30 ngày');
      return send(res, 200, await purgeWorkspace(id));
    }
    // đã nhắn người dùng (Zalo) trước khi xoá
    case 'mark-inactive-notified': {
      let ws;
      await updateJSON(WORKSPACES, (d) => {
        ws = d.workspaces.find((w) => w.id === b.id);
        if (!ws) throw new HttpError(404, 'Không tìm thấy cơ sở');
        ws.inactiveNotifiedAt = Date.now();
        return d;
      }, { workspaces: [] });
      return send(res, 200, { workspace: ws });
    }
    // gói của cơ sở: { id, plan: trial | basic | advanced | premium | vip }
    case 'set-plan': {
      if (!PLANS[b.plan]) throw new HttpError(400, 'Gói không hợp lệ');
      let ws;
      await updateJSON(WORKSPACES, (d) => {
        ws = d.workspaces.find((w) => w.id === b.id);
        if (!ws) throw new HttpError(404, 'Không tìm thấy cơ sở');
        ws.plan = b.plan;
        ws.planAt = Date.now();
        // gói trả phí lần đầu: 1 tháng
        if (PAID_ALL.includes(b.plan) && !ws.paidUntil) ws.paidUntil = addMonthsMs(Date.now(), 1);
        return d;
      }, { workspaces: [] });
      return send(res, 200, { workspace: ws });
    }
    // gia hạn gói trả phí: { id, months: 1 | 3 | 6 } – cộng từ hạn hiện tại (hoặc từ hôm nay nếu đã hết hạn), ghi lịch sử thanh toán
    case 'extend-paid': {
      const months = Number(b.months);
      if (!COMBOS.some((c) => c.months === months)) throw new HttpError(400, 'Kỳ hạn không hợp lệ');
      let ws;
      await updateJSON(WORKSPACES, (d) => {
        ws = d.workspaces.find((w) => w.id === b.id);
        if (!ws) throw new HttpError(404, 'Không tìm thấy cơ sở');
        const plan = PAID_ALL.includes(planId(ws)) ? planId(ws) : PAID_ALL.includes(b.plan) ? b.plan : null;
        if (!plan) throw new HttpError(400, 'Chọn gói Cơ bản / Nâng cao / Cao cấp trước khi gia hạn');
        ws.plan = plan;
        ws.paidUntil = addMonthsMs(Math.max(Date.now(), ws.paidUntil || 0), months);
        ws.payments = [{ at: Date.now(), plan, months, amount: comboPrice(plan, months) }, ...(ws.payments || [])].slice(0, 24);
        return d;
      }, { workspaces: [] });
      return send(res, 200, { workspace: ws });
    }
    case 'add-account': {
      const r = await createAccount({ ws: b.ws, role: b.role || 'member', kind: b.kind, name: b.name, username: b.username });
      return send(res, 200, r);
    }
    case 'update-account': {
      let acc;
      let locations;
      if (b.locations !== undefined) {
        const { accounts } = await loadAccounts({ fresh: true });
        const a = accounts.find((x) => x.id === b.id);
        if (!a) throw new HttpError(404, 'Không tìm thấy tài khoản');
        locations = await cleanLocations(a.ws, b.locations);
      }
      await updateJSON(ACCOUNTS, (d) => {
        acc = d.accounts.find((a) => a.id === b.id);
        if (!acc) throw new HttpError(404, 'Không tìm thấy tài khoản');
        if (b.name !== undefined) acc.name = String(b.name).trim() || acc.name;
        if (b.username !== undefined) {
          const u = String(b.username).trim().toLowerCase();
          if (u !== acc.username) {
            if (!validUsername(u)) throw new HttpError(400, 'Tên đăng nhập chỉ gồm chữ thường không dấu, số, dấu - _ . (3–40 ký tự)');
            if (d.accounts.some((a) => a.username === u) || u === RESERVED()) throw new HttpError(409, 'Tên đăng nhập đã được dùng');
            acc.username = u;
          }
        }
        if (b.role !== undefined && ['admin', 'member'].includes(b.role) && b.role !== acc.role) {
          acc.role = b.role;
          acc.tokenVersion = (acc.tokenVersion || 0) + 1;
        }
        if (b.kind !== undefined && ['cleaner', 'staff'].includes(b.kind) && acc.role === 'member') acc.kind = b.kind;
        if (locations !== undefined && acc.role === 'member') acc.locations = locations;
        if (b.disabled !== undefined && !!b.disabled !== !!acc.disabled) {
          acc.disabled = !!b.disabled;
          acc.tokenVersion = (acc.tokenVersion || 0) + 1;
        }
        return d;
      }, { accounts: [] });
      return send(res, 200, { account: publicAccount(acc) });
    }
    case 'reset-password': {
      const password = randomPassword();
      const h = await hashPassword(password);
      let acc;
      await updateJSON(ACCOUNTS, (d) => {
        acc = d.accounts.find((a) => a.id === b.id);
        if (!acc) throw new HttpError(404, 'Không tìm thấy tài khoản');
        Object.assign(acc, h);
        acc.tokenVersion = (acc.tokenVersion || 0) + 1;
        return d;
      }, { accounts: [] });
      return send(res, 200, { account: publicAccount(acc), password });
    }
    case 'delete-account': {
      await updateJSON(ACCOUNTS, (d) => ({ ...d, accounts: d.accounts.filter((a) => a.id !== b.id) }), { accounts: [] });
      return send(res, 200, { ok: true });
    }
    default:
      throw new HttpError(400, 'Thao tác không hợp lệ');
  }
});
