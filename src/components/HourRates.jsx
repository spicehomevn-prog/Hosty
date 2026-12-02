import { useState } from 'react';
import { Plus, Trash2, ChevronLeft, Copy } from '../lib/icons.jsx';
import { useFinance } from '../lib/finance.jsx';
import { useStore, uid } from '../lib/store.jsx';
import { MoneyInput, Sheet, toast } from './ui.jsx';
import { roomIsHourly } from '../lib/hourly.js';

const empty = () => ({
  combos: [{ id: uid(), hours: 2, price: null, weekend: null }, { id: uid(), hours: 3, price: null, weekend: null }],
  extra: null, extraWeekend: null, night: { from: '22:00', to: '10:00', price: null, weekend: null },
});
const clone = (r) => JSON.parse(JSON.stringify(r));
const num = (v) => (Number(v) > 0 ? Math.round(Number(v)) : null);

/**
 * Bảng giá theo giờ (Bảng giá → Giá theo giờ; phòng bật "Theo giờ", mặc định mọi phòng).
 * Mỗi phòng: combo N giờ (giá thường / cuối tuần T6–CN), giá mỗi giờ thêm, gói qua đêm. Lưu ở fin.hourRates.
 */
export function HourRates({ onClose, onBack }) {
  const { state } = useStore();
  const { fin, dispatch } = useFinance();
  const rooms = state.locations.flatMap((l) => l.rooms.filter(roomIsHourly).map((r) => ({ ...r, loc: l.name })));
  const [all, setAll] = useState(() => {
    const out = {};
    for (const r of rooms) out[r.id] = fin.hourRates?.[r.id] ? clone(fin.hourRates[r.id]) : empty();
    return out;
  });
  const [roomId, setRoomId] = useState(rooms[0]?.id || '');
  const [copyTo, setCopyTo] = useState(false);
  const cur = all[roomId];
  const upd = (patch) => setAll({ ...all, [roomId]: { ...cur, ...patch } });
  const updCombo = (id, patch) => upd({ combos: cur.combos.map((c) => (c.id === id ? { ...c, ...patch } : c)) });
  const updNight = (patch) => upd({ night: { ...cur.night, ...patch } });

  const tidy = (r) => {
    const combos = (r.combos || []).filter((c) => Number(c.hours) > 0 && num(c.price))
      .map((c) => ({ id: c.id, hours: Number(c.hours), price: num(c.price), ...(num(c.weekend) ? { weekend: num(c.weekend) } : {}) }))
      .sort((a, b) => a.hours - b.hours);
    const out = {
      combos, ...(num(r.extra) ? { extra: num(r.extra) } : {}), ...(num(r.extraWeekend) ? { extraWeekend: num(r.extraWeekend) } : {}),
      ...(num(r.night?.price) ? { night: { from: r.night.from || '22:00', to: r.night.to || '10:00', price: num(r.night.price), ...(num(r.night.weekend) ? { weekend: num(r.night.weekend) } : {}) } } : {}),
    };
    return combos.length || out.extra || out.night ? out : null;
  };
  const dupHours = cur && new Set(cur.combos.filter((c) => c.hours).map((c) => Number(c.hours))).size !== cur.combos.filter((c) => c.hours).length;
  const save = () => {
    const next = { ...(fin.hourRates || {}) };
    for (const r of rooms) { const t = tidy(all[r.id]); if (t) next[r.id] = t; else delete next[r.id]; }
    dispatch({ type: 'SET_HOUR_RATES', hourRates: next });
    toast('Đã lưu giá theo giờ');
    onBack();
  };
  const applyOthers = (ids) => {
    const next = { ...all };
    for (const id of ids) next[id] = { ...clone(cur), combos: cur.combos.map((c) => ({ ...c, id: uid() })) };
    setAll(next); setCopyTo(false);
    toast(`Đã chép sang ${ids.length} phòng · bấm Lưu để áp dụng`);
  };

  if (!rooms.length) {
    return (
      <Sheet open onClose={onClose} title="Giá theo giờ">
        <button type="button" className="link svc-back" onClick={onBack}><ChevronLeft size={16} /> Bảng giá phòng</button>
        <p className="tiny muted">Mọi phòng đang tắt <b>Theo giờ</b>. Vào Cơ sở → Sửa phòng & lịch, bật "Theo giờ" cho phòng cho thuê theo giờ.</p>
      </Sheet>
    );
  }
  return (
    <Sheet open onClose={onClose} title="Giá theo giờ"
      footer={<button className="btn primary block" onClick={save} disabled={dupHours}>Lưu giá theo giờ</button>}>
      <button type="button" className="link svc-back" onClick={onBack}><ChevronLeft size={16} /> Bảng giá phòng</button>
      <div className="chip-row hr-rooms">
        {rooms.map((r) => (
          <button key={r.id} type="button" className={`mini-chip ${r.id === roomId ? 'on' : ''}`} style={{ '--pc': 'var(--violet-ink)' }} onClick={() => setRoomId(r.id)}>{r.name}</button>
        ))}
      </div>

      <h4 className="hr-h">Combo giờ</h4>
      <p className="tiny muted">Giá cuối tuần áp cho lượt bắt đầu vào Thứ 6, Thứ 7, Chủ nhật. Để trống thì dùng giá thường.</p>
      <div className="hr-table" role="table" aria-label="Combo giờ">
        <div className="hr-row head" role="row"><span>Số giờ</span><span>Giá thường</span><span>Cuối tuần</span><span /></div>
        {cur.combos.map((c) => (
          <div key={c.id} className="hr-row" role="row">
            <input className="input sm" type="number" min="0.5" step="0.5" inputMode="decimal" value={c.hours ?? ''} onChange={(e) => updCombo(c.id, { hours: e.target.value === '' ? '' : Number(e.target.value) })} aria-label="Số giờ" />
            <MoneyInput value={c.price} onChange={(v) => updCombo(c.id, { price: v })} placeholder="Giá" />
            <MoneyInput value={c.weekend} onChange={(v) => updCombo(c.id, { weekend: v })} placeholder="Như thường" />
            <button type="button" className="icon-btn sm danger" aria-label={`Xoá combo ${c.hours} giờ`} onClick={() => upd({ combos: cur.combos.filter((x) => x.id !== c.id) })}><Trash2 size={16} /></button>
          </div>
        ))}
      </div>
      {dupHours && <p className="field-error">Có 2 combo trùng số giờ</p>}
      <button type="button" className="mini-chip hr-add" onClick={() => upd({ combos: [...cur.combos, { id: uid(), hours: (Math.max(0, ...cur.combos.map((c) => Number(c.hours) || 0)) || 1) + 1, price: null, weekend: null }] })}><Plus size={12} /> Thêm combo</button>

      <h4 className="hr-h">Mỗi giờ thêm</h4>
      <p className="tiny muted">Khách ở quá combo thì cộng thêm theo giờ.</p>
      <div className="hr-row two">
        <label><span className="tiny muted">Giá thường</span><MoneyInput value={cur.extra} onChange={(v) => upd({ extra: v })} placeholder="VD: 50.000" /></label>
        <label><span className="tiny muted">Cuối tuần</span><MoneyInput value={cur.extraWeekend} onChange={(v) => upd({ extraWeekend: v })} placeholder="Như thường" /></label>
      </div>

      <h4 className="hr-h">Gói qua đêm</h4>
      <div className="hr-row two">
        <label><span className="tiny muted">Từ</span><input className="input sm" type="time" value={cur.night?.from || '22:00'} onChange={(e) => updNight({ from: e.target.value })} /></label>
        <label><span className="tiny muted">Đến (hôm sau)</span><input className="input sm" type="time" value={cur.night?.to || '10:00'} onChange={(e) => updNight({ to: e.target.value })} /></label>
        <label><span className="tiny muted">Giá thường</span><MoneyInput value={cur.night?.price} onChange={(v) => updNight({ price: v })} placeholder="VD: 350.000" /></label>
        <label><span className="tiny muted">Cuối tuần</span><MoneyInput value={cur.night?.weekend} onChange={(v) => updNight({ weekend: v })} placeholder="Như thường" /></label>
      </div>

      {rooms.length > 1 && (
        copyTo ? (
          <div className="hr-copy">
            <span className="tiny muted">Chép giá của {rooms.find((r) => r.id === roomId)?.name} sang:</span>
            <div className="chip-row">
              {rooms.filter((r) => r.id !== roomId).map((r) => <button key={r.id} type="button" className="mini-chip" onClick={() => applyOthers([r.id])}>{r.name}</button>)}
              <button type="button" className="mini-chip" onClick={() => applyOthers(rooms.filter((r) => r.id !== roomId).map((r) => r.id))}>Tất cả phòng theo giờ</button>
            </div>
          </div>
        ) : <button type="button" className="link hr-copy-btn" onClick={() => setCopyTo(true)}><Copy size={14} /> Áp cùng giá cho phòng khác</button>
      )}
    </Sheet>
  );
}
