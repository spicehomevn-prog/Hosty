import { useEffect, useMemo, useState } from 'react';
import { Download, Loader2, AlertCircle, CheckCircle2 } from '../lib/icons.jsx';
import { useStore } from '../lib/store.jsx';
import { useFinance } from '../lib/finance.jsx';
import { useSession } from '../lib/session.jsx';
import { can } from '../lib/perm.js';
import { getBookings, allRooms } from '../lib/derive.js';
import { todayKey, startOfMonth, endOfMonth, addMonths } from '../lib/dates.js';
import { exportRows, exportSummary, summaryText, exportXlsx, exportPdf, fileBase } from '../lib/bookingExport.js';
import { Sheet, Field, toast } from './ui.jsx';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
// điện thoại / máy tính bảng: app mở từ Màn hình chính thường không tải thẳng file được -> dùng bảng chia sẻ của máy
const canShare = (file) => !!window.matchMedia?.('(pointer: coarse)').matches && !!navigator.canShare?.({ files: [file] });
function download(file) {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url; a.download = file.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60e3);
}

/** Sheet "Xuất danh sách đặt phòng" (PDF / Excel) mở từ tab Lịch */
export function ExportBookings({ from: from0, to: to0, locId: loc0, onClose }) {
  const { state, role } = useStore();
  const { workspace, plan } = useSession();
  const finance = useFinance();
  // nhân viên cũng có finance (chỉ xem giá) -> phải xét quyền, không chỉ xét finance có hay không
  const mayMoney = can(role, 'finance') && plan.has('finance') && !!finance;
  const [from, setFrom] = useState(from0);
  const [to, setTo] = useState(to0);
  const [where, setWhere] = useState(loc0 ? `l:${loc0}` : '');
  const [sort, setSort] = useState('date');
  const [withBlocked, setWithBlocked] = useState(false);
  const [withMoney, setWithMoney] = useState(false);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [ready, setReady] = useState(null); // file đã tạo, chờ bấm Lưu / Chia sẻ (điện thoại)

  const money = mayMoney && withMoney;
  const rooms = useMemo(() => allRooms(state).filter((r) => !where || (where[0] === 'l' ? r.location.id : r.id) === where.slice(2)), [state, where]);
  const bookings = useMemo(() => getBookings(state), [state]);
  const badRange = !from || !to || from > to;
  const rows = useMemo(() => (badRange ? [] : exportRows({ bookings, rooms, from, to, sort, withBlocked, fin: money ? finance.fin : null })),
    [badRange, bookings, rooms, from, to, sort, withBlocked, money, finance?.fin]);
  useEffect(() => { setReady(null); setErr(''); }, [rows]);

  const m0 = startOfMonth(todayKey());
  const quick = [['Đang xem', from0, to0], ['Tháng này', m0, endOfMonth(m0)], ['Tháng sau', addMonths(m0, 1), endOfMonth(addMonths(m0, 1))]]
    .filter(([, a, z], i, all) => i === 0 || a !== all[0][1] || z !== all[0][2]); // đang xem đúng tháng này thì không hiện 2 chip trùng

  const make = async (kind) => {
    setBusy(kind); setErr(''); setReady(null);
    try {
      const opt = { rows, from, to, money, name: workspace?.name || state.property?.name || '' };
      const { blob, lost } = kind === 'pdf' ? await exportPdf(opt) : { blob: await exportXlsx(opt) };
      const file = new File([blob], `${fileBase(from, to)}.${kind}`, { type: kind === 'pdf' ? 'application/pdf' : XLSX });
      if (canShare(file)) setReady({ file, lost });
      else { download(file); toast(`Đã tải ${file.name}`); if (lost) setReady({ file, lost, done: true }); }
    } catch (e) { setErr(e.message || 'Không tạo được file'); }
    setBusy('');
  };
  const share = async () => {
    try { await navigator.share({ files: [ready.file] }); } catch (e) { if (e.name !== 'AbortError') download(ready.file); }
  };
  const btn = (kind, label, cls) => (
    <button type="button" className={`btn ${cls}`} disabled={!!busy || !rows.length} onClick={() => make(kind)}>
      {busy === kind ? <Loader2 size={17} className="spin" /> : <Download size={17} />} {label}
    </button>
  );

  return (
    <Sheet open onClose={onClose} title="Xuất danh sách đặt phòng"
      footer={ready && !ready.done
        ? <div className="exp-btns"><button type="button" className="btn primary" onClick={share}><Download size={17} /> Lưu / Chia sẻ</button><button type="button" className="btn ghost" onClick={() => setReady(null)}>Chọn file khác</button></div>
        : <div className="exp-btns">{btn('pdf', 'Tải PDF', 'primary')}{btn('xlsx', 'Tải Excel', 'ghost')}</div>}>
      <Field label="Khoảng ngày">
        <div className="chip-row">
          {quick.map(([l, a, z]) => (
            <button key={l} type="button" className={`mini-chip ${from === a && to === z ? 'on' : ''}`} style={{ '--pc': '#6B4FD8' }} aria-pressed={from === a && to === z} onClick={() => { setFrom(a); setTo(z); }}>{l}</button>
          ))}
        </div>
      </Field>
      <div className="exp-dates">
        <label className="wk-date"><span>Từ ngày</span><input type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="wk-date"><span>Đến ngày</span><input type="date" className="input" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></label>
      </div>
      <Field label="Phòng">
        <select className="input" value={where} onChange={(e) => setWhere(e.target.value)}>
          <option value="">Tất cả phòng</option>
          {state.locations.map((l) => (
            <optgroup key={l.id} label={l.name}>
              {state.locations.length > 1 && <option value={`l:${l.id}`}>Cả {l.name}</option>}
              {l.rooms.map((r) => <option key={r.id} value={`r:${r.id}`}>{r.name}</option>)}
            </optgroup>
          ))}
        </select>
      </Field>
      <Field label="Sắp xếp">
        <select className="input" value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="date">Theo ngày nhận phòng</option>
          <option value="room">Theo phòng</option>
        </select>
      </Field>
      {mayMoney && (
        <label className="exp-opt">
          <span><b>Kèm số tiền</b><small>Tổng tiền, đã cọc, còn thu. Tắt nếu gửi file cho người khác.</small></span>
          <input type="checkbox" className="switch" checked={withMoney} onChange={(e) => setWithMoney(e.target.checked)} />
        </label>
      )}
      <label className="exp-opt">
        <span><b>Kèm ngày khoá phòng</b><small>Những ngày bạn đã đánh dấu khoá</small></span>
        <input type="checkbox" className="switch" checked={withBlocked} onChange={(e) => setWithBlocked(e.target.checked)} />
      </label>
      <p className="exp-sum" role="status">
        {badRange ? 'Ngày kết thúc phải từ ngày bắt đầu trở đi' : rows.length ? summaryText(exportSummary(rows)) : 'Không có đặt phòng nào trong khoảng này'}
      </p>
      {ready && !ready.done && <p className="tiny muted"><CheckCircle2 size={14} /> Đã tạo xong {ready.file.name}</p>}
      {ready?.lost && <p className="price-gap">Một số chữ không phải tiếng Việt / Latin (ví dụ tên Hàn, Trung) hiện thành dấu "?" trong PDF. File Excel giữ đủ.</p>}
      {err && <p className="form-error"><AlertCircle size={15} /> {err}</p>}
    </Sheet>
  );
}
