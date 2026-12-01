import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, LayoutGrid, CalendarDays, ListChecks, Building2, BedDouble, ClipboardPlus, NotebookPen, CloudOff, LogOut, RefreshCw, Revenue, Payments } from './lib/icons.jsx';
import { useFlipNav } from './lib/motion.js';
import { StoreProvider, useStore, demoState } from './lib/store.jsx';
import { useSession } from './lib/session.jsx';
import { FinanceProvider } from './lib/finance.jsx';
import { can, isCleaner, isStaff } from './lib/perm.js';
import { todayKey } from './lib/dates.js';
import Login from './components/Login.jsx';
import WorkspacePicker from './components/WorkspacePicker.jsx';
import Onboarding from './components/Onboarding.jsx';
import Home from './components/Home.jsx';
import CalendarView from './components/CalendarView.jsx';
import Tasks from './components/Tasks.jsx';
import Places from './components/Places.jsx';
import Finance from './components/Finance.jsx';
import { BookingSheet } from './components/BookingSheet.jsx';
import { TaskSheet } from './components/TaskSheet.jsx';
import { ExpenseSheet } from './components/FinanceSheets.jsx';
import { Sheet, Toaster } from './components/ui.jsx';
import { LogoMark } from './components/Logo.jsx';
import { Intro, LoadingRing } from './components/Intro.jsx';
import { UpgradeHost, openUpgrade, LockBadge, SHOW } from './components/Upgrade.jsx';
import CleanerApp from './components/CleanerHome.jsx';
import { InstallGuideHost } from './components/InstallGuide.jsx';

// màn chào chỉ chạy 1 lần mỗi lần mở app (không chạy lại khi đăng nhập / đổi cơ sở)
let introPlayed = false;

const TABS = [
  { id: 'home', label: 'Tổng quan', icon: LayoutGrid },
  { id: 'calendar', label: 'Lịch', icon: CalendarDays },
  { id: 'tasks', label: 'Task', icon: ListChecks },
  { id: 'finance', label: 'Tài chính', icon: Revenue, perm: 'finance' },
  { id: 'places', label: 'Cơ sở', icon: Building2 },
];

export default function App() {
  const s = useSession();
  const [intro, setIntro] = useState(() => !introPlayed);
  useEffect(() => { introPlayed = true; }, []);
  const scope = useMemo(() => {
    if (s.session?.demo) return { cacheKey: 'hosty:demo', cloud: null, initial: demoState };
    if (s.token && s.workspace) {
      // every: chu kỳ tự đồng bộ theo gói (Miễn phí 30 phút, các gói khác 15 phút)
      return { cacheKey: `hosty:data:${s.workspace.id}`, cloud: { token: s.token, ws: s.workspace.id, every: (s.plan.limits.syncMin || 15) * 60e3 }, onAuthError: s.logout };
    }
    return null;
  }, [s.session?.demo, s.token, s.workspace?.id, s.plan.limits.syncMin]); // eslint-disable-line react-hooks/exhaustive-deps

  let body;
  if (!s.session) body = <Login />;
  else if (!scope) body = <WorkspacePicker />;
  else {
    const user = s.session.demo ? { id: 'demo', name: 'Khách xem thử' } : s.user;
    body = (
      <StoreProvider key={scope.cacheKey} scope={scope} role={s.role} user={user}>
        <FinanceProvider enabled={can(s.role, 'finance') && s.plan.has('finance')} pricesOnly={isStaff(s.role, user) && s.plan.has('finance')} cloud={scope.cloud}>
          <Workspace />
        </FinanceProvider>
      </StoreProvider>
    );
  }
  return <>{body}<Toaster /><UpgradeHost />
    {/* lần đăng nhập đầu trên máy này: hướng dẫn cài app ra màn hình chính (sau màn chào) */}
    <InstallGuideHost userId={s.session && !s.session.demo ? s.user?.id : null} enabled={!intro} />
    {intro && <Intro name={s.session?.demo ? '' : s.user?.name} onDone={() => setIntro(false)} />}</>;
}

function Splash({ cloud, onLogout }) {
  const failed = cloud.status === 'offline' || cloud.status === 'error';
  return (
    <div className="splash loading">
      <span className="splash-logo"><LogoMark size={72} animated /></span>
      {failed ? (
        <>
          <p className="splash-msg"><CloudOff size={18} /> {cloud.error || 'Không tải được dữ liệu'}</p>
          <div className="row gap8">
            <button className="btn primary" onClick={() => cloud.syncNow()}><RefreshCw size={16} /> Thử lại</button>
            <button className="btn ghost" onClick={onLogout}><LogOut size={16} /> Đăng xuất</button>
          </div>
        </>
      ) : (
        <LoadingRing />
      )}
    </div>
  );
}

function NotSetup() {
  const { workspace, logout, workspaces, selectWs } = useSession();
  const { cloud } = useStore();
  return (
    <div className="splash">
      <LogoMark size={64} />
      <h2>{workspace?.name}</h2>
      <p className="splash-msg center">Cơ sở chưa được admin thiết lập phòng và lịch.<br />Khi admin thiết lập xong, dữ liệu sẽ tự xuất hiện ở đây.</p>
      <div className="row gap8 wrap">
        <button className="btn primary" onClick={() => cloud.syncNow()}><RefreshCw size={16} className={cloud.status === 'syncing' ? 'spin' : ''} /> Kiểm tra lại</button>
        {workspaces.length > 1 && <button className="btn ghost" onClick={() => selectWs(null)}>Đổi cơ sở</button>}
        <button className="btn ghost" onClick={logout}><LogOut size={16} /> Đăng xuất</button>
      </div>
    </div>
  );
}

function Workspace() {
  const { state, cloud, role } = useStore();
  const s = useSession();
  const [tab, setTab] = useState(() => {
    // mở từ thông báo nhắc task: /?tab=tasks
    const t = new URLSearchParams(location.search).get('tab');
    if (t) history.replaceState(null, '', location.pathname);
    return t === 'tasks' ? 'tasks' : 'home'; // ?tab=home: thông báo tổng quan / trả / nhận phòng
  });
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return undefined;
    const onMsg = (e) => {
      if (e.data?.type !== 'open') return;
      const t = new URL(e.data.url || '/', location.origin).searchParams.get('tab');
      if (t === 'tasks' || t === 'home') setTab(t);
    };
    navigator.serviceWorker.addEventListener('message', onMsg);
    return () => navigator.serviceWorker.removeEventListener('message', onMsg);
  }, []);
  const [calFocus, setCalFocus] = useState({ date: todayKey(), selected: null, nonce: 0 });
  const [createOpen, setCreateOpen] = useState(false);
  const [booking, setBooking] = useState(null); // {mode:'new'|'view', data}
  const [task, setTask] = useState(null);
  const [expense, setExpense] = useState(null);
  const [editing, setEditing] = useState(false);
  // inSetup: đang làm các câu hỏi thiết lập trên máy này (giữ màn thiết lập tới khi bấm "Vào ứng dụng")
  const [inSetup, setInSetup] = useState(false);
  const navRef = useRef(null);
  const showMain = cloud.loaded && state.setupDone && !inSetup && !editing;
  const blob = useFlipNav(navRef, tab, showMain);

  useEffect(() => { if (cloud.loaded && !state.setupDone && can(role, 'setup')) setInSetup(true); }, [cloud.loaded, state.setupDone, role]);
  useEffect(() => { window.scrollTo(0, 0); }, [tab]);

  if (!cloud.loaded) return <Splash cloud={cloud} onLogout={s.logout} />;

  if (!state.setupDone && !can(role, 'setup')) return <NotSetup />;

  // Dọn phòng: màn riêng to, rõ, chỉ việc dọn phòng + việc được giao
  if (isCleaner(role, s.user)) return <CleanerApp />;

  if (!state.setupDone || inSetup || editing) {
    return (
      <Onboarding
        editing={editing}
        initialName={s.workspace?.name || ''}
        onDone={() => { setEditing(false); setInSetup(false); setTab('home'); }}
        onCancel={editing ? () => setEditing(false) : (s.workspaces.length > 1 ? () => s.selectWs(null) : null)}
      />
    );
  }

  const openDay = (date, opt = {}) => { setCalFocus({ date, selected: date, nonce: Date.now(), section: opt.section || '' }); setTab('calendar'); };
  const api = {
    openDay,
    openNote: (date) => openDay(date, { section: 'note' }),
    openBooking: (b) => setBooking({ mode: 'view', data: b }),
    newBooking: (preset) => setBooking({ mode: 'new', data: preset || {} }),
    newTask: (preset) => setTask(preset || {}),
    editTask: (t) => setTask(t),
    newExpense: (preset) => setExpense(preset || {}),
    editSetup: () => setEditing(true),
    goto: setTab,
  };
  const canCreate = can(role, 'booking');
  // gói không có Tài chính: hiện nhưng khoá
  const finLocked = !s.plan.has('finance') && can(role, 'finance');

  return (
    <div className="app">
      {s.plan.expired && (
        <button className="expired-bar" onClick={() => openUpgrade(null)}>
          {s.plan.trial ? 'Tài khoản đã khoá' : SHOW ? `Gói ${s.plan.name} đã hết hạn` : 'Đã hết hạn'} – dữ liệu chỉ xem. <b>{!SHOW ? 'Liên hệ gia hạn' : s.plan.trial ? 'Chọn gói' : 'Gia hạn'}</b>
        </button>
      )}
      <main key={tab} className={`page page-${tab}`}>
        {tab === 'home' && <Home api={api} />}
        {tab === 'calendar' && <CalendarView api={api} focus={calFocus} />}
        {tab === 'tasks' && <Tasks api={api} />}
        {tab === 'finance' && can(role, 'finance') && !finLocked && <Finance api={api} />}
        {tab === 'places' && <Places api={api} />}
      </main>

      <nav className={`bottom-nav ${can(role, 'finance') ? 'crowded' : ''}`} aria-label="Điều hướng" ref={navRef}>
        {blob && (
          <span
            className={`nav-blob ${blob.animate ? (blob.dir > 0 ? 'to-right' : 'to-left') : ''}`}
            style={{ left: blob.left, right: blob.right }}
            aria-hidden="true"
          />
        )}
        {canCreate && <button className="nav-plus" data-flip="plus" onClick={() => setCreateOpen(true)} aria-label="Tạo mới"><Plus size={22} /></button>}
        {TABS.filter((t) => !t.perm || can(role, t.perm)).map(({ id, label, icon: Icon }) => (
          <button key={id} data-flip={id} className={`nav-item ${tab === id ? 'active' : ''}`} onClick={() => (id === 'finance' && finLocked ? openUpgrade('finance') : setTab(id))} aria-label={label} aria-current={tab === id ? 'page' : undefined}>
            <span className="nav-ico"><Icon size={19} />{id === 'finance' && finLocked && <LockBadge className="nav-lock" />}</span>
            {tab === id && <span className="nav-label">{label}</span>}
          </button>
        ))}
      </nav>

      {canCreate && (
        <Sheet open={createOpen} onClose={() => setCreateOpen(false)} title="Tạo mới">
          <div className={`create-grid ${can(role, 'finance') ? 'four' : ''}`}>
            <button className="create-tile violet" onClick={() => { setCreateOpen(false); api.newBooking(); }}>
              <span className="tile-ico"><BedDouble size={22} /></span><b>Đặt phòng</b><small>Khách đặt trực tiếp</small>
            </button>
            <button className="create-tile yellow" onClick={() => { setCreateOpen(false); api.newTask(); }}>
              <span className="tile-ico"><ClipboardPlus size={22} /></span><b>Task</b><small>Việc cần làm</small>
            </button>
            <button className="create-tile pink" onClick={() => { setCreateOpen(false); openDay(todayKey(), { section: 'note' }); }}>
              <span className="tile-ico"><NotebookPen size={22} /></span><b>Ghi chú</b><small>Cho hôm nay</small>
            </button>
            {can(role, 'finance') && (
              <button className={`create-tile blue ${finLocked ? 'locked' : ''}`} onClick={() => { setCreateOpen(false); if (finLocked) openUpgrade('finance'); else api.newExpense(); }}>
                {finLocked && <LockBadge className="tile-lock" />}
                <span className="tile-ico"><Payments size={22} /></span><b>Chi phí</b><small>{finLocked ? (SHOW ? 'Cần gói trả phí' : 'Chưa mở') : 'Lương, điện nước…'}</small>
              </button>
            )}
          </div>
        </Sheet>
      )}

      {booking && <BookingSheet {...booking} onClose={() => setBooking(null)} />}
      {task && <TaskSheet task={task} onClose={() => setTask(null)} />}
      {expense && can(role, 'finance') && !finLocked && <ExpenseSheet expense={expense} onClose={() => setExpense(null)} />}
    </div>
  );
}
