import { useMemo, useState } from 'react';
import { useFinance } from '../lib/finance.jsx';
import { useStore, platformColor } from '../lib/store.jsx';
import { roomIndex } from '../lib/derive.js';
import { undoImport, importRows, importMonths } from '../lib/fin.js';
import { fmtShort, fmtVND } from '../lib/money.js';
import { dm } from '../lib/dates.js';
import { History, Trash2, ChevronDown, Upload } from '../lib/icons.jsx';
import { Sheet, toast } from './ui.jsx';

const when = (t) => {
  const d = new Date(t);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
};
const mShort = (m) => `T${Number(m.slice(5, 7))}/${m.slice(0, 4)}`;

/** Hoàn tác (xoá) 1 lần nhập file doanh thu, có hộp xác nhận */
function useUndo() {
  const { fin, dispatch } = useFinance();
  return (r) => {
    const { restored, kept } = undoImport(fin.prices || {}, r);
    const msg = `Xoá lần nhập "${r.file || r.platform}" (${r.count} đặt phòng)?\n- Giá cũ của các đặt phòng được khôi phục\n- Đặt phòng chỉ có trong file bị xoá khỏi sổ${kept ? `\n- ${kept} mục bạn đã sửa sau lần nhập được giữ nguyên` : ''}`;
    if (!confirm(msg)) return false;
    dispatch({ type: 'IMPORT_UNDO', id: r.id });
    toast(`Đã xoá lần nhập: khôi phục ${restored} mục${kept ? ` · giữ ${kept} mục đã sửa sau đó` : ''}`);
    return true;
  };
}

/** 1 lần nhập: tiêu đề + chip tháng; bấm để xem từng đặt phòng; nút xoá */
function ImportItem({ r, month, rooms, open, onToggle }) {
  const { fin } = useFinance();
  const undo = useUndo();
  const months = useMemo(() => importMonths(r, fin.prices || {}), [r, fin.prices]);
  const rows = useMemo(() => (open ? importRows(r, fin.prices || {}) : []), [open, r, fin.prices]);
  return (
    <div className={`imp-log-item ${open ? 'open' : ''}`}>
      <button type="button" className="imp-log-head" onClick={onToggle} aria-expanded={open}>
        <span className="imp-log-dot" style={{ '--pc': platformColor(r.platform) }} />
        <span className="imp-log-main">
          <b>{r.file || 'File báo cáo'}</b>
          <small>{[when(r.at), r.platform, `${r.count} đặt phòng`, r.total ? fmtShort(r.total) : '', r.by].filter(Boolean).join(' · ')}</small>
          {months.length > 0 && (
            <span className="imp-log-months">
              {months.map((x) => <em key={x.month} className={month && x.month !== month ? 'other' : ''}>{mShort(x.month)} · {x.count}</em>)}
            </span>
          )}
        </span>
        <ChevronDown size={16} className="imp-log-chev" />
      </button>
      {open && (
        <div className="imp-log-body">
          {rows.map((x) => (
            <div key={x.key} className={`imp-row ${x.changed ? 'muted' : ''}`}>
              <span>
                <b>{rooms[x.roomId] || 'Chưa gắn phòng'} · {x.start ? `${dm(x.start)} → ${dm(x.end)}` : ''}
                  {' '}<em className={`imp-tag ${x.old == null ? 'add' : 'update'}`}>{x.old == null ? 'thêm mới' : 'cập nhật'}</em></b>
                <small>{[x.guest, x.ref].filter(Boolean).join(' · ')}{x.changed ? ' · đã sửa sau, giữ nguyên khi xoá' : ''}</small>
              </span>
              <span className="imp-amt"><b>{fmtVND(x.amount)}</b>{x.old != null && x.old !== x.amount && <small>trước: {fmtVND(x.old)}</small>}</span>
            </div>
          ))}
          {!rows.length && <p className="tiny muted">Không có đặt phòng nào.</p>}
          <button type="button" className="btn tiny danger" onClick={() => undo(r)}><Trash2 size={14} /> Xoá lần nhập này</button>
        </div>
      )}
    </div>
  );
}

function ImportList({ month, limit }) {
  const { fin } = useFinance();
  const { state } = useStore();
  const rooms = useMemo(() => Object.fromEntries(Object.entries(roomIndex(state)).map(([id, v]) => [id, v.room.name])), [state]);
  const [openId, setOpenId] = useState(null);
  const list = (fin.imports || []).slice(0, limit || undefined);
  return list.map((r) => <ImportItem key={r.id} r={r} month={month} rooms={rooms} open={openId === r.id} onToggle={() => setOpenId(openId === r.id ? null : r.id)} />);
}

/** "Lần nhập gần đây" trong sheet nhập file */
export function ImportHistory({ month }) {
  const { fin } = useFinance();
  if (!(fin.imports || []).length) return null;
  return (
    <div className="imp-hist">
      <h4 className="fin-h">Lần nhập gần đây</h4>
      <ImportList month={month} limit={3} />
      <p className="tiny muted">Nhập nhầm file (sai tháng, sai sàn)? Mở lần nhập → Xoá lần nhập này, rồi chọn lại file đúng.</p>
    </div>
  );
}

/** Sheet "Lịch sử file doanh thu" mở từ màn Tài chính */
export function ImportLog({ month, onClose, onImport }) {
  const { fin } = useFinance();
  const n = (fin.imports || []).length;
  return (
    <Sheet open onClose={onClose} title="Lịch sử file doanh thu">
      <p className="fin-note"><History size={14} /> {n ? `${n} lần tải file gần nhất. Bấm từng lần để xem các đặt phòng đã ghi; chip vàng = tháng khác tháng đang xem. Tải nhầm thì bấm "Xoá lần nhập này" để đưa doanh thu về như trước.` : 'Chưa tải file doanh thu nào.'}</p>
      <div className="imp-log"><ImportList month={month} /></div>
      <button type="button" className="btn ghost block" onClick={onImport}><Upload size={16} /> Tải file báo cáo</button>
    </Sheet>
  );
}
