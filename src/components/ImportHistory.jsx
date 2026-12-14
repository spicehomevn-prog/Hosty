import { useFinance } from '../lib/finance.jsx';
import { undoImport } from '../lib/fin.js';
import { fmtShort } from '../lib/money.js';
import { History } from '../lib/icons.jsx';
import { toast } from './ui.jsx';

const when = (t) => {
  const d = new Date(t);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

/** "Lần nhập gần đây" trong sheet nhập file: hoàn tác lần nhập nhầm (fin.imports) rồi nhập lại file đúng. */
export function ImportHistory() {
  const { fin, dispatch } = useFinance();
  const list = fin.imports || [];
  if (!list.length) return null;
  const undo = (r) => {
    const { restored, kept } = undoImport(fin.prices || {}, r);
    const msg = `Đưa doanh thu về như trước lần nhập này?\n${r.file || r.platform} · ${r.count} đặt phòng\n- Giá cũ của các booking được khôi phục\n- Đặt phòng chỉ có trong file bị xoá khỏi sổ${kept ? `\n- ${kept} mục bạn đã sửa sau lần nhập được giữ nguyên` : ''}`;
    if (!confirm(msg)) return;
    dispatch({ type: 'IMPORT_UNDO', id: r.id });
    toast(`Đã hoàn tác: khôi phục ${restored} mục${kept ? ` · giữ ${kept} mục đã sửa sau đó` : ''}`);
  };
  return (
    <div className="imp-hist">
      <h4 className="fin-h">Lần nhập gần đây</h4>
      {list.map((r) => (
        <div key={r.id} className="imp-hist-row">
          <span>
            <b>{r.file || 'File báo cáo'}</b>
            <small>{[when(r.at), r.platform, `${r.count} đặt phòng`, r.total ? fmtShort(r.total) : '', r.by].filter(Boolean).join(' · ')}</small>
          </span>
          <button type="button" className="btn tiny" onClick={() => undo(r)}><History size={14} /> Hoàn tác</button>
        </div>
      ))}
      <p className="tiny muted">Nhập nhầm file (sai tháng, sai sàn)? Bấm Hoàn tác rồi chọn lại file đúng.</p>
    </div>
  );
}
