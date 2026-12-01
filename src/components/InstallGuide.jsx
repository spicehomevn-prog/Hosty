// Hướng dẫn cài Hostexa ra Màn hình chính (web app), hiện ở lần đăng nhập đầu tiên trên mỗi máy.
// Mỗi bước: hình điện thoại mô phỏng (có điểm chạm nhấp nháy) + hộp chữ chạy hiệu ứng. Tab iOS / Android, nút Bỏ qua.
// Đã xem / bỏ qua -> lưu localStorage theo tài khoản; mở lại bằng openInstallGuide() (Cơ sở → Tài khoản).
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, X } from '../lib/icons.jsx';
import { isAndroid, isInApp, isStandalone } from '../lib/notify.js';
import { PRIMARY_DOMAIN } from '../../site.config.js';

const KEY = (uid) => `hostexa:install-guide:${uid || 'x'}`;
const seen = (uid) => { try { return !!localStorage.getItem(KEY(uid)); } catch { return true; } };
const markSeen = (uid) => { try { localStorage.setItem(KEY(uid), String(Date.now())); } catch { /* bỏ qua */ } };
export const openInstallGuide = () => window.dispatchEvent(new CustomEvent('app-install-guide'));

const HOST = PRIMARY_DOMAIN.replace(/^https?:\/\//, '');

// ---- biểu tượng nhỏ trong hình minh hoạ ----
const ShareIco = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 3v12" /><path d="M8 7l4-4 4 4" /><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" />
  </svg>
);
const PlusSq = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <rect x="4" y="4" width="16" height="16" rx="4" /><path d="M12 8v8M8 12h8" />
  </svg>
);
const Dots = ({ v }) => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
    {v ? <><circle cx="12" cy="5" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="12" cy="19" r="2" /></>
      : <><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></>}
  </svg>
);
const AppIcon = ({ big }) => <img className={`ig-appicon ${big ? 'big' : ''}`} src="/icon-192.png" alt="" />;
const Tap = ({ style }) => <span className="ig-tap" style={style} aria-hidden="true"><i /></span>;

/** Nội dung trang Hostexa giả lập bên trong điện thoại */
const Page = () => (
  <div className="ig-page">
    <div className="ig-page-head"><AppIcon /><b>Hostexa</b></div>
    <div className="ig-tiles"><span className="v" /><span className="y" /><span className="b" /><span className="p" /></div>
    <div className="ig-line" /><div className="ig-line s" />
  </div>
);
/** Màn hình chính có biểu tượng Hostexa vừa thêm */
const HomeScreen = () => (
  <div className="ig-home">
    {Array.from({ length: 11 }, (_, i) => <span key={i} className="ig-app" style={{ '--h': (i * 47) % 360 }} />)}
    <span className="ig-new"><AppIcon big /><small>Hostexa</small></span>
    <Tap style={{ left: '61.5%', top: '33%' }} />
  </div>
);

// ---- iPhone (Safari) ----
const iosBar = (hl) => (
  <div className="ig-safari-bar">
    <span className={`ig-url ${hl === 'url' ? 'hl' : ''}`}>{HOST}</span>
    <div className="ig-safari-tools">
      <span>‹</span><span>›</span>
      <span className={hl === 'share' ? 'hl' : ''}><ShareIco /></span>
      <span>▢</span><span className={hl === 'more' ? 'hl' : ''}><Dots /></span>
    </div>
  </div>
);
const IOS = [
  {
    title: 'Mở Hostexa bằng Safari',
    text: <>Mở <b>{HOST}</b> bằng trình duyệt <b>Safari</b>. Nếu đang xem trong Zalo / Facebook: bấm <b>•••</b> → <b>Mở bằng trình duyệt</b>.</>,
    scene: () => <div className="ig-screen"><Page />{iosBar('url')}<Tap style={{ left: '50%', top: '84%' }} /></div>,
  },
  {
    title: 'Bấm nút Chia sẻ',
    text: <>Bấm nút <b>Chia sẻ</b> <ShareIco /> ở thanh dưới. iPhone đời mới: bấm <b>•••</b> cạnh thanh địa chỉ rồi chọn <b>Chia sẻ</b>.</>,
    scene: () => <div className="ig-screen"><Page />{iosBar('share')}<Tap style={{ left: '50%', top: '93%' }} /></div>,
  },
  {
    title: 'Chọn “Thêm vào MH chính”',
    text: <>Kéo bảng chia sẻ lên, chọn <b>Thêm vào MH chính</b> <PlusSq />.</>,
    scene: () => (
      <div className="ig-screen dim"><Page />
        <div className="ig-sheet">
          <div className="ig-sheet-app"><AppIcon /><span><b>Hostexa</b><small>{HOST}</small></span></div>
          <div className="ig-row">Sao chép <span>⧉</span></div>
          <div className="ig-row">Thêm vào Danh sách đọc <span>◎</span></div>
          <div className="ig-row hl">Thêm vào MH chính <PlusSq /></div>
          <div className="ig-row">In <span>⎙</span></div>
        </div>
        <Tap style={{ left: '60%', top: '73%' }} />
      </div>
    ),
  },
  {
    title: 'Bấm “Thêm”',
    text: <>Giữ tên <b>Hostexa</b>, bấm <b>Thêm</b> ở góc trên bên phải.</>,
    scene: () => (
      <div className="ig-screen soft">
        <div className="ig-dialog-top"><span>Huỷ</span><b>Thêm vào MH chính</b><span className="hl">Thêm</span></div>
        <div className="ig-dialog-body"><AppIcon big /><span><b>Hostexa</b><small>{HOST}</small></span></div>
        <Tap style={{ left: '87%', top: '8%' }} />
      </div>
    ),
  },
  {
    title: 'Mở Hostexa từ Màn hình chính',
    text: <>Biểu tượng <b>Hostexa</b> đã nằm ngoài Màn hình chính. Mở từ biểu tượng này và <b>đăng nhập lại một lần</b>. Từ đây Hostexa chạy toàn màn hình và nhận được thông báo.</>,
    scene: () => <div className="ig-screen wall"><HomeScreen /></div>,
  },
];

// ---- Android (Chrome) ----
const chromeBar = (hl) => (
  <div className="ig-chrome-bar">
    <span className="ig-url">{HOST}</span>
    <span className={`ig-more ${hl ? 'hl' : ''}`}><Dots v /></span>
  </div>
);
const ANDROID = [
  {
    title: 'Mở Hostexa bằng Chrome',
    text: <>Mở <b>{HOST}</b> bằng <b>Chrome</b>. Nếu đang xem trong Zalo / Facebook: bấm <b>⋮</b> → <b>Mở bằng trình duyệt</b>.</>,
    scene: () => <div className="ig-screen">{chromeBar()}<Page /><Tap style={{ left: '42%', top: '7%' }} /></div>,
  },
  {
    title: 'Bấm nút ⋮',
    text: <>Bấm nút <b>⋮</b> (ba chấm dọc) ở góc trên bên phải.</>,
    scene: () => <div className="ig-screen">{chromeBar(true)}<Page /><Tap style={{ left: '91%', top: '7%' }} /></div>,
  },
  {
    title: 'Chọn “Thêm vào màn hình chính”',
    text: <>Trong menu, chọn <b>Thêm vào màn hình chính</b> (có máy ghi <b>Cài đặt ứng dụng</b>).</>,
    scene: () => (
      <div className="ig-screen">{chromeBar(true)}<Page />
        <div className="ig-menu">
          <div className="ig-row">Thẻ mới</div>
          <div className="ig-row">Dấu trang</div>
          <div className="ig-row">Lịch sử</div>
          <div className="ig-row hl">Thêm vào màn hình chính</div>
          <div className="ig-row">Cài đặt</div>
        </div>
        <Tap style={{ left: '70%', top: '44%' }} />
      </div>
    ),
  },
  {
    title: 'Bấm “Cài đặt”',
    text: <>Hộp xác nhận hiện ra, bấm <b>Cài đặt</b> (hoặc <b>Thêm</b>).</>,
    scene: () => (
      <div className="ig-screen dim"><Page />
        <div className="ig-adialog">
          <b>Cài đặt ứng dụng</b>
          <div className="ig-dialog-body"><AppIcon /><span><b>Hostexa</b><small>{HOST}</small></span></div>
          <div className="ig-abtns"><span>Huỷ</span><span className="hl">Cài đặt</span></div>
        </div>
        <Tap style={{ left: '78%', top: '60%' }} />
      </div>
    ),
  },
  {
    title: 'Mở Hostexa từ Màn hình chính',
    text: <>Biểu tượng <b>Hostexa</b> xuất hiện ở Màn hình chính (hoặc trong danh sách ứng dụng). Mở từ biểu tượng này để dùng toàn màn hình.</>,
    scene: () => <div className="ig-screen wall"><HomeScreen /></div>,
  },
];

function Guide({ onClose }) {
  const [os, setOs] = useState(() => (isAndroid() ? 'android' : 'ios'));
  const [i, setI] = useState(0);
  const steps = os === 'ios' ? IOS : ANDROID;
  const st = steps[i];
  const last = i === steps.length - 1;
  const touch = useRef(null);
  const pickOs = (v) => { setOs(v); setI(0); };
  const go = (d) => setI((x) => Math.min(steps.length - 1, Math.max(0, x + d)));

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') go(1);
      if (e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="ig" role="dialog" aria-modal="true" aria-labelledby="ig-title"
      onTouchStart={(e) => { touch.current = e.touches[0].clientX; }}
      onTouchEnd={(e) => { const dx = e.changedTouches[0].clientX - (touch.current ?? 0); if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1); touch.current = null; }}>
      <div className="ig-top">
        <AppIcon />
        <h2 id="ig-title">Cài Hostexa ra màn hình chính</h2>
        <button className="ig-skip" onClick={onClose}>Bỏ qua <X size={14} /></button>
      </div>
      <p className="ig-sub">Mở nhanh như app, toàn màn hình{os === 'ios' ? ' và nhận được thông báo (iPhone bắt buộc cài mới nhận được)' : ', nhận thông báo ổn định hơn'}.</p>
      <div className="seg wide ig-tabs" role="tablist">
        <button role="tab" aria-selected={os === 'ios'} className={os === 'ios' ? 'on' : ''} onClick={() => pickOs('ios')}>iPhone · iPad</button>
        <button role="tab" aria-selected={os === 'android'} className={os === 'android' ? 'on' : ''} onClick={() => pickOs('android')}>Android</button>
      </div>
      {isInApp() && <p className="ig-warn">Bạn đang mở trong Zalo / Facebook: hãy mở bằng {os === 'ios' ? 'Safari' : 'Chrome'} trước (bước 1).</p>}

      <div className="ig-stage" key={`${os}-${i}`}>
        <div className={`ig-phone ${os}`}>{st.scene()}</div>
        <div className="ig-card">
          <span className="ig-num">{i + 1}</span>
          <div>
            <b className="ig-title">{st.title}</b>
            <p>{st.text}</p>
          </div>
        </div>
      </div>

      <div className="ig-foot">
        <button className="btn ghost" onClick={() => go(-1)} disabled={i === 0} aria-label="Bước trước"><ArrowLeft size={18} /></button>
        <div className="ig-dots">{steps.map((_, k) => <button key={k} className={k === i ? 'on' : ''} onClick={() => setI(k)} aria-label={`Bước ${k + 1}`} />)}</div>
        {last
          ? <button className="btn primary" onClick={onClose}><Check size={18} /> Đã hiểu</button>
          : <button className="btn primary" onClick={() => go(1)}>Tiếp <ArrowRight size={18} /></button>}
      </div>
    </div>
  );
}

/**
 * Tự hiện ở lần đăng nhập đầu tiên của tài khoản trên máy này (không hiện khi đã mở từ biểu tượng ngoài Màn hình chính).
 * enabled = false trong lúc màn chào đang chạy.
 */
export function InstallGuideHost({ userId, enabled }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (enabled && userId && !isStandalone() && !seen(userId)) setOpen(true);
  }, [enabled, userId]);
  useEffect(() => {
    const on = () => setOpen(true);
    window.addEventListener('app-install-guide', on);
    return () => window.removeEventListener('app-install-guide', on);
  }, []);
  if (!open) return null;
  return <Guide onClose={() => { markSeen(userId); setOpen(false); }} />;
}
