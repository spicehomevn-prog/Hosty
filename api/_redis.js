// Lưu trữ JSON trên Upstash Redis (REST). Mỗi "file" là 1 hash { d: nội dung JSON, v: mã phiên bản }.
// - Đọc = 1 lệnh, ghi có điều kiện = 1 lệnh (script so mã phiên bản rồi mới ghi, không ghi chồng được).
// - Lần đầu chạy ở Production sẽ tự chép toàn bộ Vercel Blob sang Redis (migrate), xong mới phục vụ.
//   Blob giữ nguyên làm bản dự phòng, không đọc / ghi nữa.
import { randomUUID } from 'node:crypto';

const PRE = 'hosty:f:';
const MARK = 'hosty:migrated';
const LOCK = 'hosty:migrating';
const conf = () => ({
  url: (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/$/, ''),
  token: process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '',
});
export const redisReady = () => { const c = conf(); return !!(c.url && c.token); };

async function call(cmd, { retry = false } = {}) {
  const { url, token } = conf();
  for (let i = 0; ; i++) {
    let r; let body;
    try {
      r = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(cmd) });
      body = await r.json();
    } catch (e) {
      if (retry && i < 2) { await new Promise((s) => setTimeout(s, 150 * (i + 1))); continue; }
      throw new Error(`Không kết nối được kho dữ liệu (${cmd[0]}): ${String(e.message).slice(0, 80)}`);
    }
    if (r.ok && !body.error) return body.result;
    if (retry && r.status >= 500 && i < 2) { await new Promise((s) => setTimeout(s, 150 * (i + 1))); continue; }
    throw new Error(`Kho dữ liệu báo lỗi (${cmd[0]} ${r.status}): ${String(body?.error || '').slice(0, 120)}`);
  }
}

const PUT = `local v = redis.call('HGET', KEYS[1], 'v')
if ARGV[3] == 'create' then if v then return 0 end
elseif ARGV[3] == 'match' then if v ~= ARGV[4] then return 0 end end
redis.call('HSET', KEYS[1], 'd', ARGV[1], 'v', ARGV[2])
return 1`;

export async function redisGet(name) {
  await migrate();
  const [d, v] = await call(['HMGET', PRE + name, 'd', 'v'], { retry: true });
  return d == null ? null : { data: JSON.parse(d), etag: v };
}
/** Trả { etag } khi ghi được, null khi bị người khác ghi trước (hoặc đã tồn tại với create) */
export async function redisPut(name, obj, { ifMatch, create } = {}) {
  await migrate();
  const etag = randomUUID();
  const mode = create ? 'create' : ifMatch ? 'match' : 'any';
  const ok = await call(['EVAL', PUT, '1', PRE + name, JSON.stringify(obj), etag, mode, ifMatch || '']);
  return Number(ok) === 1 ? { etag } : null;
}
export async function redisDel(name) { await migrate(); await call(['DEL', PRE + name]); }

/* ---------- Chép dữ liệu từ Blob sang (đúng 1 lần) ---------- */
let source = null; // hàm trả [{ name, text }] – _store.js đăng ký để tránh import vòng
export const migrateFrom = (fn) => { source = fn; };
let done = null;
export function migrate() {
  if (!done) done = run().catch((e) => { done = null; throw e; });
  return done;
}
async function run() {
  if (await call(['GET', MARK], { retry: true })) return;
  // Bản Preview dùng chung kho với Production: không được tự chép dữ liệu trước khi Production chuyển
  if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== 'production') throw new Error('Kho dữ liệu chưa được chuyển sang Redis ở Production');
  const me = randomUUID();
  if (await call(['SET', LOCK, me, 'NX', 'EX', '90']) !== 'OK') {
    for (let i = 0; i < 40; i++) { // máy khác đang chép: chờ tối đa 20 giây
      await new Promise((s) => setTimeout(s, 500));
      if (await call(['GET', MARK], { retry: true })) return;
    }
    throw new Error('Máy chủ bận, vui lòng thử lại');
  }
  try {
    if (await call(['GET', MARK], { retry: true })) return;
    const files = source ? await source() : [];
    for (const f of files) {
      JSON.parse(f.text); // file hỏng thì dừng, không đánh dấu đã chuyển
      await call(['HSET', PRE + f.name, 'd', f.text, 'v', randomUUID()]);
    }
    // đọc lại từng file để chắc chắn khớp trước khi đánh dấu xong
    for (const f of files) if (await call(['HGET', PRE + f.name, 'd'], { retry: true }) !== f.text) throw new Error(`Chép chưa khớp: ${f.name}`);
    await call(['SET', MARK, JSON.stringify({ at: new Date().toISOString(), files: files.length })]);
    console.log(`Đã chuyển ${files.length} file (${files.reduce((n, f) => n + f.text.length, 0)} ký tự) từ Blob sang Redis`);
  } finally { await call(['DEL', LOCK]).catch(() => {}); }
}
