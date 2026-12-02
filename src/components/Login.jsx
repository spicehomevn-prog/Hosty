import { useEffect, useRef, useState } from 'react';
import { passwordProblem, MIN_PASSWORD } from '../lib/password.js';
import { CalendarPlus, Sparkles, CheckCircle2, LogIn, Eye, EyeOff, Loader2, User, Lock, Building2, Bell } from '../lib/icons.jsx';
import { TRIAL, normPhone } from '../lib/plan.js';
import { SupportLink, openSupport, SUPPORT } from './Support.jsx';
import { useSession } from '../lib/session.jsx';
import { Logo } from './Logo.jsx';
import { LegalLinks } from './Legal.jsx';
import { POLICY_VERSION } from '../lib/legal.js';

/** Đăng ký dùng miễn phí: gửi yêu cầu (họ tên, SĐT Zalo, mật khẩu tự đặt) -> chủ hệ thống duyệt rồi mới đăng nhập được */
function Signup({ onBack, onSent }) {
  const { signup } = useSession();
  const [f, setF] = useState({ wsName: '', name: '', phone: '', password: '', again: '', hourly: false });
  const [agree, setAgree] = useState(false); // đồng ý Điều khoản + Chính sách bảo mật: không tích sẵn
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  // hiện form ngay (không chờ hiệu ứng) và cuộn tới ô đầu tiên
  const formRef = useRef(null);
  useEffect(() => {
    const el = formRef.current;
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(() => el.querySelector('input')?.focus({ preventScroll: true }), 350);
  }, []);
  const submit = async (e) => {
    e.preventDefault();
    if (!f.name.trim()) return setErr('Nhập họ tên của bạn');
    if (!normPhone(f.phone)) return setErr('Số điện thoại chưa đúng (10 số, vd 0912 345 678)');
    { const why = passwordProblem(f.password); if (why) return setErr(why); }
    if (f.password !== f.again) return setErr('Nhập lại mật khẩu chưa khớp');
    if (!agree) return setErr('Vui lòng tích đồng ý Điều khoản sử dụng và Chính sách bảo mật');
    setBusy(true); setErr('');
    try {
      const r = await signup({ wsName: f.wsName.trim(), name: f.name.trim(), phone: f.phone, password: f.password, hourly: f.hourly, consent: true, policyVersion: POLICY_VERSION });
      if (r?.pending) onSent({ name: f.name.trim(), phone: r.phone || f.phone });
    } catch (e2) { setErr(e2.message); setBusy(false); }
  };
  return (
    <form className="login-form signup-form" ref={formRef} onSubmit={submit}>
      <label className="field">
        <span className="field-label">Tên cơ sở (không bắt buộc)</span>
        <span className="input-ico"><Building2 size={16} />
          <input className="input" placeholder="vd: Mây Homestay" value={f.wsName} onChange={set('wsName')} autoComplete="organization" />
        </span>
      </label>
      <label className="field">
        <span className="field-label">Họ tên</span>
        <span className="input-ico"><User size={16} /><input className="input" placeholder="vd: Nguyễn Lan" value={f.name} onChange={set('name')} autoComplete="name" /></span>
      </label>
      <label className="field">
        <span className="field-label">Số điện thoại Zalo (dùng để đăng nhập)</span>
        <span className="input-ico"><Bell size={16} /><input className="input" type="tel" inputMode="tel" placeholder="0912 345 678" value={f.phone} onChange={set('phone')} autoComplete="tel" /></span>
      </label>
      <div className="field">
        <span className="field-label">Cách cho thuê</span>
        <div className="seg wide" role="radiogroup" aria-label="Cách cho thuê">
          <button type="button" role="radio" aria-checked={!f.hourly} className={!f.hourly ? 'on' : ''} onClick={() => setF({ ...f, hourly: false })}>Theo đêm</button>
          <button type="button" role="radio" aria-checked={f.hourly} className={f.hourly ? 'on' : ''} onClick={() => setF({ ...f, hourly: true })}>Có cho thuê theo giờ</button>
        </div>
        {f.hourly && <span className="tiny muted">Gói Theo giờ: đặt phòng theo combo giờ, qua đêm, bảng giá giờ, thẻ dọn sau mỗi lượt.</span>}
      </div>
      <label className="field">
        <span className="field-label">Mật khẩu</span>
        <span className="input-ico pw"><Lock size={16} />
          <input className="input" type={show ? 'text' : 'password'} autoComplete="new-password" placeholder={`Ít nhất ${MIN_PASSWORD} ký tự`} value={f.password} onChange={set('password')} />
          <button type="button" className="pw-toggle" onClick={() => setShow(!show)} aria-label={show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}>{show ? <EyeOff size={18} /> : <Eye size={18} />}</button>
        </span>
      </label>
      <label className="field">
        <span className="field-label">Nhập lại mật khẩu</span>
        <span className="input-ico"><Lock size={16} /><input className="input" type={show ? 'text' : 'password'} autoComplete="new-password" value={f.again} onChange={set('again')} /></span>
      </label>
      <label className="consent-row">
        <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
        <span>Tôi đã đọc và đồng ý với <a href="/dieu-khoan" target="_blank" rel="noopener">Điều khoản sử dụng</a> và <a href="/chinh-sach-bao-mat" target="_blank" rel="noopener">Chính sách bảo mật</a> của Hostexa.</span>
      </label>
      {err && <p className="form-error">{err}</p>}
      <button className="btn primary lg block" type="submit" disabled={busy || !agree}>
        {busy ? <Loader2 size={18} className="spin" /> : <Sparkles size={18} />} Gửi yêu cầu đăng ký
      </button>
      <p className="tiny muted center">Miễn phí, không giới hạn thời gian · tối đa {TRIAL.maxRooms} phòng, {TRIAL.maxLocations} địa điểm, {TRIAL.maxCalendars} lịch đồng bộ · không cần thanh toán</p>
      <button type="button" className="link-btn center-btn" onClick={onBack}>Đã có tài khoản?{" "}<b>Đăng nhập</b></button>
    </form>
  );
}

/** Đã gửi yêu cầu đăng ký: chờ chủ hệ thống duyệt */
function SignupSent({ sent, onBack }) {
  return (
    <div className="login-form signup-sent">
      <span className="sent-ico"><CheckCircle2 size={40} /></span>
      <h2>Đã gửi yêu cầu đăng ký</h2>
      <p>Cảm ơn <b>{sent.name}</b>! Chúng tôi sẽ duyệt và nhắn Zalo tới số <b>{sent.phone}</b> khi tài khoản được kích hoạt (thường trong ngày).</p>
      <p className="muted">Sau đó, đăng nhập bằng <b>số điện thoại</b> và <b>mật khẩu bạn vừa đặt</b>. Dùng miễn phí, không giới hạn thời gian.</p>
      <button type="button" className="btn primary lg block" onClick={onBack}><LogIn size={18} /> Về màn đăng nhập</button>
      {SUPPORT && <button type="button" className="link-btn center-btn" onClick={() => openSupport(`Xin chào, tôi vừa gửi yêu cầu đăng ký Hostexa.\nHọ tên: ${sent.name}\nSĐT: ${sent.phone}`)}>Cần kích hoạt sớm? <b>Nhắn Zalo</b></button>}
    </div>
  );
}

export default function Login() {
  const { login, startDemo } = useSession();
  const [mode, setMode] = useState('login');
  const [sent, setSent] = useState(null); // đã gửi yêu cầu dùng thử
  // chế độ xem thử với dữ liệu mẫu chỉ còn qua đường dẫn /?demo (làm video, ảnh hướng dẫn)
  const demoLink = typeof location !== 'undefined' && new URLSearchParams(location.search).has('demo');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    if (!username.trim() || !password) { setErr('Nhập tên đăng nhập và mật khẩu'); return; }
    setBusy(true); setErr('');
    try { await login(username.trim(), password); } catch (e2) { setErr(e2.message); setBusy(false); }
  };

  return (
    <div className="onb onb-welcome login">
      <div className="welcome-logo"><Logo size={48} animated /></div>
      <div className="welcome-art compact" aria-hidden="true">
        <div className="wa-card violet" style={{ '--d': '.45s' }}><CalendarPlus size={24} /><span>Lịch đặt phòng</span></div>
        <div className="wa-card yellow" style={{ '--d': '.58s' }}><Sparkles size={24} /><span>Thẻ dọn phòng</span></div>
        <div className="wa-card pink" style={{ '--d': '.71s' }}><CheckCircle2 size={24} /><span>Task mỗi ngày</span></div>
      </div>
      <h1 className={mode === 'signup' ? '' : 'rise'} style={{ '--i': 9 }}>{sent ? 'Hostexa' : mode === 'signup' ? 'Dùng Hostexa miễn phí' : 'Đăng nhập Hostexa'}</h1>
      <p className={`muted ${mode === 'signup' ? '' : 'rise'}`} style={{ '--i': 10 }}>{sent ? '' : mode === 'signup' ? 'Gửi yêu cầu trong 1 phút. Sau khi được duyệt, dùng miễn phí, không giới hạn thời gian.' : 'Dữ liệu tự đồng bộ giữa các máy.'}</p>

      {sent ? <SignupSent sent={sent} onBack={() => { setSent(null); setMode('login'); }} />
        : mode === 'signup' ? <Signup onBack={() => setMode('login')} onSent={setSent} /> : <>
      <form className="login-form rise" style={{ '--i': 11 }} onSubmit={submit}>
        <label className="field">
          <span className="field-label">Tên đăng nhập</span>
          <span className="input-ico"><User size={16} />
            <input className="input" autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="Tên đăng nhập hoặc số điện thoại"
              value={username} onChange={(e) => setUsername(e.target.value)} />
          </span>
        </label>
        <label className="field">
          <span className="field-label">Mật khẩu</span>
          <span className="input-ico pw"><Lock size={16} />
            <input className="input" type={show ? 'text' : 'password'} autoComplete="current-password" placeholder="••••••••"
              value={password} onChange={(e) => setPassword(e.target.value)} />
            <button type="button" className="pw-toggle" onClick={() => setShow(!show)} aria-label={show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}>
              {show ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </span>
        </label>
        {err && <p className="form-error">{err}</p>}
        <button className="btn primary lg block" type="submit" disabled={busy}>
          {busy ? <Loader2 size={18} className="spin" /> : <LogIn size={18} />} Đăng nhập
        </button>
        <p className="tiny muted center">Quên mật khẩu? Liên hệ quản trị viên để đặt lại.</p>
      </form>

      <button className="btn signup-btn lg block rise" style={{ '--i': 12 }} onClick={() => setMode('signup')}>
        <Sparkles size={18} /> Đăng ký tài khoản miễn phí
      </button>
      {demoLink && <button className="link-btn center-btn" onClick={startDemo}>Xem thử với dữ liệu mẫu</button>}
      <SupportLink />
      <LegalLinks newTab />
      </>}
    </div>
  );
}
