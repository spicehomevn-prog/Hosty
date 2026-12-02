import { useEffect, useState } from 'react';
import { Trash2, LogIn, LogOut, Moon, Ban, Revenue, Pencil, Clock } from '../lib/icons.jsx';
import { useStore, uid, PLATFORMS, platformColor } from '../lib/store.jsx';
import { roomIndex, getBookings } from '../lib/derive.js';
import { isHourly, hoursOf, endOf, overlaps, hourPrice, combosOf, fromMin, roomIsHourly } from '../lib/hourly.js';
import { todayKey, addDays, diffDays, longDate } from '../lib/dates.js';
import { Sheet, Field, toast, MoneyInput, DiscountInput } from './ui.jsx';
import { can } from '../lib/perm.js';
import { useFinance } from '../lib/finance.jsx';
import { bookingPrice, SOURCE_LABEL, feePct, applyDiscount, directEstimate, directNights } from '../lib/fin.js';
import { dm as dmShort, toKey } from '../lib/dates.js';
import { fmtVND } from '../lib/money.js';
import { PriceSheet } from './FinanceSheets.jsx';
import { PaymentFields } from './PaymentFields.jsx';
import { LockedRow } from './Upgrade.jsx';
import { useSession } from '../lib/session.jsx';

export function BookingSheet({ mode, data, onClose }) {
  if (mode === 'new' || (mode === 'edit')) return <ManualForm data={data} onClose={onClose} />;
  return <BookingDetail b={data} onClose={onClose} />;
}

function BookingDetail({ b, onClose }) {
  const { state, dispatch, role } = useStore();
  const finance = useFinance();
  const { plan: pl, role: rl } = useSession();
  const finLocked = !pl.has('finance') && can(rl, 'finance');
  const [edit, setEdit] = useState(false);
  const [priceOpen, setPriceOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const canEdit = can(role, 'booking');
  const info = roomIndex(state)[b.roomId];
  if (edit) return <ManualForm data={state.manual.find((m) => m.id === b.id) || b} onClose={onClose} />;
  const nights = diffDays(b.start, b.end);
  return (
    <Sheet open onClose={onClose} title="Chi tiết đặt phòng"
      footer={!canEdit ? null : b.source === 'manual' ? (
        <>
          <button className="icon-btn danger" title="Xoá (nhập nhầm)" onClick={() => { if (!confirm('Xoá đặt phòng này (nhập nhầm)? Nếu khách huỷ, hãy dùng "Huỷ đặt phòng" để giữ lại tiền cọc / phí huỷ.')) return; dispatch({ type: 'DELETE_MANUAL', id: b.id }); finance?.dispatch({ type: 'PRICE', id: b.id, entry: null }); toast('Đã xoá đặt phòng'); onClose(); }} aria-label="Xoá đặt phòng (nhập nhầm)"><Trash2 size={18} /></button>
          <button className="btn ghost danger" onClick={() => setCancelOpen(true)}><Ban size={16} /> Huỷ</button>
          <button className="btn primary block" onClick={() => setEdit(true)}>Sửa đặt phòng</button>
        </>
      ) : (
        <button className="btn ghost block" onClick={() => { dispatch({ type: 'SET_OVERRIDE', id: b.id, patch: { blocked: !b.blocked } }); onClose(); }}>
          <Ban size={16} /> {b.blocked ? 'Đây là đặt phòng thật (cần dọn)' : 'Đánh dấu là khoá phòng (không dọn)'}
        </button>
      )}>
      <div className="bk-head" style={{ '--bc': b.color }}>
        <span className="bk-platform">{b.blocked ? 'Khoá phòng' : b.platform}</span>
        <h3>{info?.room.name}</h3>
        <p>{info?.location.name}{info?.location.address ? ` · ${info.location.address}` : ''}</p>
      </div>
      {isHourly(b) ? (
        <div className="bk-grid">
          <div><LogIn size={16} /><span>Ngày</span><b>{longDate(b.start)}</b><em>{b.checkIn} – {b.checkOut}{b.end > b.start ? ' (hôm sau)' : ''}</em></div>
          <div><Clock size={16} /><span>Theo giờ</span><b>{b.combo === 'night' ? 'Qua đêm' : `${hoursOf(b)} giờ`}</b></div>
        </div>
      ) : (
        <div className="bk-grid">
          <div><LogIn size={16} /><span>Nhận phòng</span><b>{longDate(b.start)}</b><em>{b.checkIn}</em></div>
          <div><LogOut size={16} /><span>Trả phòng</span><b>{longDate(b.end)}</b><em>{b.checkOut}</em></div>
          <div><Moon size={16} /><span>Số đêm</span><b>{nights} đêm</b></div>
        </div>
      )}
      {b.source === 'ical' && (b.generic || b.blocked) && (
        <div className="bk-generic" role="note">
          {b.blocked
            ? <><b>Bạn đã đánh dấu khoá phòng</b><span>Không tính công suất, không tạo thẻ dọn, không tính doanh thu{b.summary ? `. Sàn gửi về: «${b.summary}»` : ''}.</span></>
            : <><b>Sàn gửi về: «{b.summary || 'không có tên'}»</b><span>Hostexa tính là <b>đặt phòng thật</b>: có công suất, thẻ dọn và doanh thu ước tính. Nếu đây là ngày bạn tự chặn (không có khách), bấm <b>Đánh dấu là khoá phòng</b> ở dưới.</span></>}
        </div>
      )}
      {finance && !b.blocked && <PriceBlock b={b} finance={finance} onEdit={() => (b.source === 'manual' ? setEdit(true) : setPriceOpen(true))} />}
      {!finance && !b.blocked && finLocked && <LockedRow feature="finance" title="Giá & thanh toán" sub="Giá phòng, phí sàn, đặt cọc, còn phải thu" />}
      {priceOpen && <PriceSheet b={b} onClose={() => setPriceOpen(false)} />}
      {cancelOpen && <CancelSheet b={b} finance={finance} onClose={() => setCancelOpen(false)} onDone={onClose} />}
      {(b.summary || b.description) && (
        <div className="bk-desc">
          {b.summary && <b>{b.summary}</b>}
          {b.description && <pre>{b.description}</pre>}
        </div>
      )}
    </Sheet>
  );
}

function PriceBlock({ b, finance, onEdit }) {
  const p = bookingPrice(b, finance.fin);
  const ro = !!finance.readOnly; // nhân viên: chỉ xem giá
  if (p.missing) {
    if (ro) return <div className="bk-price missing"><span className="bk-price-ico"><Revenue size={20} /></span><span><b>Chưa có giá</b><small>Admin chưa nhập giá cho đặt phòng này</small></span></div>;
    return (
      <button className="bk-price missing" onClick={onEdit}>
        <span className="bk-price-ico"><Revenue size={20} /></span>
        <span><b>Chưa có giá</b><small>Phòng chưa có bảng giá cho các đêm này · bấm để nhập</small></span>
        <span className="btn tiny">Nhập giá</span>
      </button>
    );
  }
  return (
    <div className="bk-price">
      {p.discountTotal > 0 && (
        <div className="bk-price-disc">
          <span>Giá gốc <s>{fmtVND(p.base)}</s></span>
          <span>Giảm <b>−{fmtVND(p.discountTotal)}</b>{p.entry?.discount?.type === 'pct' ? ` (${p.entry.discount.value}%)` : ''}</span>
        </div>
      )}
      <div className="bk-price-grid">
        <div><span>{p.discountTotal > 0 ? 'Sau giảm' : 'Giá phòng'}</span><b>{fmtVND(p.amount)}</b></div>
        <div><span>Phí sàn{p.entry?.fee == null ? ` (${feePct(finance.fin, b.platform)}%)` : ''}</span><b>{p.fee ? `−${fmtVND(p.fee)}` : fmtVND(0)}</b></div>
        <div className="net"><span>Thực nhận{p.extras > 0 ? ' (gồm DV)' : ''}</span><b>{fmtVND(p.net)}</b></div>
      </div>
      {p.entry?.changed?.from && (
        <p className="redate-note">Sàn đã đổi ngày ({diffDays(p.entry.changed.from.start, p.entry.changed.from.end)} → {diffDays(b.start, b.end)} đêm, trước đây {dmShort(p.entry.changed.from.start)} → {dmShort(p.entry.changed.from.end)}). Giá đã tính lại từ {fmtVND(p.entry.changed.from.amount)}.</p>
      )}
      {b.source === 'manual' && p.entry && <PayBlock p={p} b={b} finance={finance} />}
      <div className="bk-price-foot">
        <small>{SOURCE_LABEL[p.source]}{p.estimated ? ' · ước tính' : ''}{ro ? ' · chỉ xem' : ''}</small>
        {!ro && <button className="link" onClick={onEdit}><Pencil size={14} /> Sửa giá</button>}
      </div>
    </div>
  );
}

/**
 * Huỷ đặt phòng trực tiếp: phòng được trả lại lịch (xoá khỏi lịch, thẻ dọn, link xuất lên sàn);
 * số tiền giữ lại (cọc / phí huỷ) tính vào doanh thu tháng huỷ. Giữ lại 0 -> như xoá.
 */
export function CancelSheet({ b, finance, onClose, onDone }) {
  const { dispatch } = useStore();
  const e = finance?.fin.prices?.[b.id] || null;
  const edit = !!e?.cancelled; // sửa số tiền giữ lại của đặt phòng đã huỷ (từ Tài chính)
  const [keep, setKeep] = useState(() => (edit ? e.cancelled.keep : Number(e?.deposit) || 0));
  const [note, setNote] = useState(() => e?.cancelled?.note || '');
  const total = e ? (Number(e.amount) || 0) : 0;
  const go = () => {
    if (!edit) dispatch({ type: 'DELETE_MANUAL', id: b.id });
    if (finance && !finance.readOnly) {
      finance.dispatch({
        type: 'PRICE', id: b.id,
        entry: keep > 0 && e ? { ...e, roomId: e.roomId || b.roomId, platform: e.platform || b.platform, guest: e.guest || b.summary || '', start: e.start || b.start, end: e.end || b.end, cancelled: { at: e.cancelled?.at || Date.now(), date: e.cancelled?.date || todayKey(), keep: Math.round(keep), ...(note.trim() ? { note: note.trim() } : {}) } } : null,
      });
    }
    toast(edit ? 'Đã lưu' : keep > 0 ? `Đã huỷ · giữ lại ${fmtVND(keep)}` : 'Đã huỷ đặt phòng');
    onClose(); onDone?.();
  };
  return (
    <Sheet open onClose={onClose} title={edit ? 'Đặt phòng đã huỷ' : 'Huỷ đặt phòng'}
      footer={<button className={`btn block ${edit ? 'primary' : 'danger-solid'}`} onClick={go} disabled={keep > total && total > 0}>{edit ? 'Lưu' : 'Xác nhận huỷ'}</button>}>
      {!edit && <p className="tiny muted">Phòng sẽ được trả lại lịch (bỏ chặn trên các sàn, bỏ thẻ dọn phòng).</p>}
      {finance && e ? (
        <>
          <Field label="Số tiền giữ lại (cọc / phí huỷ)" hint={`Tính vào doanh thu ${edit ? 'tháng huỷ' : 'tháng này'} · để 0 nếu hoàn hết cho khách`}>
            <MoneyInput value={keep} onChange={(v) => setKeep(v || 0)} placeholder="0" invalid={keep > total && total > 0} />
            {keep > total && total > 0 && <span className="field-error">Lớn hơn tiền phòng ({fmtVND(total)})</span>}
          </Field>
          <Field label="Ghi chú (không bắt buộc)"><input className="input" value={note} onChange={(ev) => setNote(ev.target.value)} placeholder="VD: khách huỷ trước 3 ngày, giữ cọc" /></Field>
          {edit && <button type="button" className="link danger" onClick={() => { finance.dispatch({ type: 'PRICE', id: b.id, entry: null }); toast('Đã xoá khỏi sổ'); onClose(); }}><Trash2 size={14} /> Xoá khỏi sổ (không tính tiền)</button>}
        </>
      ) : <p>Huỷ đặt phòng của <b>{b.summary || 'khách'}</b> ({dmShort(b.start)} → {dmShort(b.end)})?</p>}
    </Sheet>
  );
}

function PayBlock({ p, b, finance }) {
  const e = p.entry;
  const toggle = () => finance.dispatch({ type: 'PRICE', id: b.id, entry: e.paidAt ? (({ paidAt, ...r }) => r)(e) : { ...e, paidAt: Date.now() } }); // eslint-disable-line no-unused-vars
  return (
    <div className="pay-block">
      {(e.extras || []).map((x) => (
        <div key={x.id} className="pay-line"><span>{x.name}{x.qty > 1 ? ` × ${x.qty}` : ''}</span><b>{fmtVND(x.price * (x.qty || 1))}</b></div>
      ))}
      <div className="pay-line sum"><span>Tổng tiền</span><b>{fmtVND(p.total)}</b></div>
      {p.deposit > 0 && <div className="pay-line"><span>Đã cọc{e.depositNote ? ` (${e.depositNote.toLowerCase()})` : ''}</span><b>−{fmtVND(p.deposit)}</b></div>}
      <div className={`pay-line due ${e.paidAt ? 'paid' : ''}`}>
        <span>{e.paidAt ? `Đã thu đủ ${dmShort(toKey(new Date(e.paidAt)))}` : 'Còn phải thu'}</span>
        <b>{fmtVND(e.paidAt ? 0 : p.due)}</b>
      </div>
      {!finance.readOnly && (p.due > 0 || e.paidAt) && (
        <button className={`btn tiny pay-toggle ${e.paidAt ? '' : 'go'}`} onClick={toggle}>{e.paidAt ? 'Bỏ đánh dấu đã thu' : '✓ Đã thu đủ'}</button>
      )}
    </div>
  );
}

function ManualForm({ data, onClose }) {
  const { state, dispatch, user } = useStore();
  const finance = useFinance();
  const { plan: pl, role: rl } = useSession();
  const finLocked = !pl.has('finance') && can(rl, 'finance');
  const oldEntry = data?.id ? finance?.fin.prices?.[data.id] : null;
  const [price, setPrice] = useState(() => (oldEntry ? oldEntry.base ?? oldEntry.amount ?? null : null));
  const [discount, setDiscount] = useState(() => oldEntry?.discount || null);
  const pay = applyDiscount(price, discount);
  const [extras, setExtras] = useState(() => oldEntry?.extras || []);
  const [deposit, setDeposit] = useState(() => oldEntry?.deposit ?? null);
  const [method, setMethod] = useState(() => oldEntry?.depositNote || '');
  const firstRoom = state.locations[0]?.rooms[0]?.id || '';
  const t = todayKey();
  const [f, setF] = useState({
    roomId: firstRoom, platform: 'Trực tiếp', guest: '', start: t, end: addDays(t, 1), checkIn: '14:00', checkOut: '12:00', note: '',
    ...data,
  });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const needPrice = !!finance;
  // ---- cho thuê theo giờ (gói Theo giờ, phòng bật "Theo giờ") ----
  const room = roomIndex(state)[f.roomId]?.room;
  const canHour = (pl.has('hourly') && roomIsHourly(room)) || isHourly(data);
  const hourly = canHour && f.unit === 'hour';
  const combos = combosOf(finance?.fin, f.roomId);
  const comboChips = combos.length ? combos.map((c) => ({ id: c.id, hours: c.hours, label: `${c.hours} giờ` }))
    : [2, 3, 4].map((h) => ({ id: `h${h}`, hours: h, label: `${h} giờ` }));
  const night = finance?.fin.hourRates?.[f.roomId]?.night || { from: '22:00', to: '10:00' };
  const nowSlot = () => { const d = new Date(); return fromMin(Math.ceil((d.getHours() * 60 + d.getMinutes()) / 30) * 30); };
  const setHour = (patch) => setF((x) => {
    const n = { ...x, ...patch };
    if (n.combo === 'night') {
      const fromM = Number(night.from.split(':')[0]) * 60 + Number(night.from.split(':')[1] || 0);
      const toM = Number(night.to.split(':')[0]) * 60 + Number(night.to.split(':')[1] || 0);
      const len = (toM - fromM + 1440) % 1440 || 720;
      return { ...n, checkIn: night.from, ...endOf(n.start, night.from, len / 60), hours: len / 60 };
    }
    return { ...n, ...endOf(n.start, n.checkIn, n.hours) };
  });
  const toHourly = () => {
    const c = comboChips[0];
    setHour({ unit: 'hour', start: f.start || t, checkIn: nowSlot(), combo: c.id, hours: c.hours });
  };
  const toNightly = () => setF({ ...f, unit: undefined, combo: undefined, hours: undefined, end: f.end > f.start ? f.end : addDays(f.start, 1), checkIn: '14:00', checkOut: '12:00' });
  const typeEnd = (time) => setF((x) => {
    const n = { ...x, checkOut: time, end: time > x.checkIn ? x.start : addDays(x.start, 1) };
    const h = hoursOf(n);
    const hit = comboChips.find((c) => c.hours === h);
    return { ...n, hours: h, combo: hit ? hit.id : 'custom' };
  });
  const hourEst = hourly && finance ? hourPrice(finance.fin, f.roomId, f.start, { combo: combos.some((c) => c.id === f.combo) || f.combo === 'night' ? f.combo : 'custom', hours: f.hours }) : null;
  // trùng giờ với khách khác của phòng (cảnh báo, không chặn)
  const clash = hourly ? getBookings(state).filter((b) => !b.blocked && b.roomId === f.roomId && b.id !== f.id && overlaps(b, f)) : [];
  // Giá tự điền theo bảng giá Trực tiếp (Bảng giá → Trực tiếp) cho tới khi người dùng tự gõ giá
  const [auto, setAuto] = useState(!oldEntry);
  const est = hourly ? (hourEst?.amount ?? null) : needPrice && f.platform === 'Trực tiếp' ? directEstimate(finance.fin, f.roomId, f.start, f.end) : null;
  useEffect(() => { if (auto) setPrice(est); }, [auto, est]);
  const typePrice = (v) => { setAuto(false); setPrice(v); };
  // sửa ngày đặt phòng đã có giá -> gợi ý giá theo ngày mới (bảng giá Trực tiếp, không có thì chia theo số đêm); không tự đổi
  const oldN = data?.start && data?.end ? diffDays(data.start, data.end) : 0;
  const newN = f.end > f.start ? diffDays(f.start, f.end) : 0;
  const redated = !hourly && !isHourly(data) && !!oldEntry && !!oldN && newN > 0 && (f.start !== data.start || f.end !== data.end);
  const oldBase = oldEntry ? Number(oldEntry.base ?? oldEntry.amount) || 0 : 0;
  const suggest = !redated ? null
    : (f.platform === 'Trực tiếp' && directEstimate(finance?.fin, f.roomId, f.start, f.end)) || (oldBase ? Math.round((oldBase * newN) / oldN) : null);
  const priceOk = !needPrice || (price != null && price > 0);
  // bảng giá Trực tiếp thiếu giá một số đêm -> giá không tự điền; nhắc nhập TỔNG tiền cả kỳ ở (hay bị gõ nhầm giá 1 đêm)
  const dn = !hourly && needPrice && f.platform === 'Trực tiếp' ? directNights(finance.fin, f.roomId, f.start, f.end) : null;
  const gap = dn && dn.nights > 0 && dn.missing.length > 0 ? dn : null;
  const valid = f.roomId && f.start && f.end && (hourly ? hoursOf(f) > 0 : f.end > f.start) && priceOk;
  const save = () => {
    if (!valid) return;
    const { summary, description, blocked, source, color, calendarId, hourly: _h, ...all } = f; // eslint-disable-line no-unused-vars
    const clean = hourly ? { ...all, unit: 'hour', hours: hoursOf(f) } : (({ unit, combo, hours, ...x }) => x)(all); // eslint-disable-line no-unused-vars
    const id = f.id || uid();
    dispatch({ type: 'SAVE_MANUAL', booking: { ...clean, id } });
    if (finance) {
      const old = finance.fin.prices?.[id];
      const { base, discount: _d, extras: _x, deposit: _p, depositNote: _n, ...rest } = old || {}; // eslint-disable-line no-unused-vars
      const disc = discount?.value ? discount : null;
      const ex = extras.filter((x) => x.name.trim() && x.price > 0).map((x) => ({ ...x, name: x.name.trim(), qty: x.qty || 1 }));
      finance.dispatch({
        type: 'PRICE', id,
        entry: {
          ...rest, roomId: f.roomId, platform: f.platform, guest: f.guest, start: f.start, end: f.end, amount: pay,
          ...(disc ? { base: price, discount: disc } : {}), ...(ex.length ? { extras: ex } : {}),
          ...(deposit > 0 ? { deposit, ...(method ? { depositNote: method } : {}) } : {}),
          source: 'manual', at: Date.now(), by: user?.name || '',
        },
      });
    }
    toast('Đã lưu đặt phòng');
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title={f.id ? 'Sửa đặt phòng' : 'Thêm đặt phòng'}
      footer={<button className="btn primary block" onClick={save} disabled={!valid}>Lưu đặt phòng</button>}>
      <Field label="Phòng">
        <select className="input" value={f.roomId} onChange={set('roomId')}>
          {state.locations.map((l) => (
            <optgroup key={l.id} label={l.name}>{l.rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</optgroup>
          ))}
        </select>
      </Field>
      <Field label="Tên khách / SĐT"><input className="input" value={f.guest} onChange={set('guest')} placeholder="VD: Anh Minh – 0909 123 456" /></Field>
      <Field label="Nguồn">
        <div className="chip-row">
          {PLATFORMS.map((p) => (
            <button key={p.name} type="button" className={`mini-chip ${f.platform === p.name ? 'on' : ''}`} style={{ '--pc': platformColor(p.name) }} onClick={() => setF({ ...f, platform: p.name })}>{p.name}</button>
          ))}
        </div>
      </Field>
      {!needPrice && finLocked && <LockedRow feature="finance" title="Giá & thanh toán" sub="Giá phòng, giảm giá, dịch vụ, đặt cọc, còn phải thu" />}
      {needPrice && (
        <>
        <Field label={<>Giá phòng ({!hourly && diffDays(f.start, f.end) > 1 ? `tổng ${diffDays(f.start, f.end)} đêm, ` : ''}trước giảm giá) <em className="req">*</em></>} hint={!priceOk ? null : `${hourly ? `${f.combo === 'night' ? 'Qua đêm' : `${hoursOf(f)} giờ`} · ` : diffDays(f.start, f.end) > 0 ? `${diffDays(f.start, f.end)} đêm · ` : ''}${f.platform !== 'Trực tiếp' ? `phí sàn ${feePct(finance.fin, f.platform)}%` : 'không mất phí sàn'}`}>
          <MoneyInput value={price} onChange={typePrice} placeholder="VD: 1.200.000" invalid={!priceOk} />
          {auto && est != null && <span className="tiny muted auto-note">{hourly ? `Tự điền theo bảng giá giờ (${hourEst?.label}) · sửa được` : 'Tự điền theo bảng giá Trực tiếp · sửa được'}</span>}
          {hourly && est == null && <span className="tiny muted auto-note">Chưa có bảng giá giờ cho phòng này (Tài chính → Bảng giá → Giá theo giờ)</span>}
          {!priceOk && <span className="field-error">Bắt buộc nhập giá phòng để tạo đặt phòng</span>}
          {gap && (
            <div className="price-gap" role="note">
              <b>Bảng giá Trực tiếp thiếu giá {gap.missing.length === gap.nights ? `cả ${gap.nights} đêm` : `đêm ${gap.missing.map((d) => dmShort(d)).join(', ')}`}</b>
              <span>{gap.priced.length ? `Bảng giá có ${gap.priced.length}/${gap.nights} đêm (${fmtVND(gap.sum)}). ` : ''}Nhập <b>tổng tiền {gap.nights} đêm</b>, không phải giá 1 đêm{price > 0 && gap.nights > 1 ? ` (đang là ${fmtVND(Math.round(price / gap.nights))}/đêm)` : ''}. Hoặc điền giá ở Tài chính → Bảng giá phòng → dòng Trực tiếp.</span>
            </div>
          )}
        </Field>
        <Field label="Giảm giá (không bắt buộc)"><DiscountInput value={discount} onChange={setDiscount} /></Field>
        {priceOk && price !== pay && <p className="tiny muted pay-note">Đã giảm {fmtVND(price - pay)} · tiền phòng còn {fmtVND(pay)}</p>}
        <PaymentFields room={priceOk ? pay : 0} extras={extras} setExtras={setExtras} deposit={deposit} setDeposit={setDeposit} method={method} setMethod={setMethod}
          services={f.platform === 'Trực tiếp' ? finance.fin.services : null} />
        </>
      )}
      {canHour && (
        <div className="seg wide unit-seg" role="radiogroup" aria-label="Cách thuê">
          <button type="button" role="radio" aria-checked={!hourly} className={!hourly ? 'on' : ''} onClick={toNightly}><Moon size={15} /> Theo đêm</button>
          <button type="button" role="radio" aria-checked={hourly} className={hourly ? 'on' : ''} onClick={toHourly}><Clock size={15} /> Theo giờ</button>
        </div>
      )}
      {hourly ? (
        <>
          <Field label="Gói giờ">
            <div className="chip-row">
              {comboChips.map((c) => <button key={c.id} type="button" className={`mini-chip ${f.combo === c.id ? 'on' : ''}`} style={{ '--pc': 'var(--violet-ink)' }} onClick={() => setHour({ combo: c.id, hours: c.hours })}>{c.label}</button>)}
              <button type="button" className={`mini-chip ${f.combo === 'night' ? 'on' : ''}`} style={{ '--pc': 'var(--violet-ink)' }} onClick={() => setHour({ combo: 'night' })}>Qua đêm {night.from}–{night.to}</button>
              <button type="button" className={`mini-chip ${f.combo === 'custom' ? 'on' : ''}`} style={{ '--pc': 'var(--violet-ink)' }} onClick={() => setF({ ...f, combo: 'custom' })}>Tuỳ chọn</button>
            </div>
          </Field>
          <div className="grid2">
            <Field label="Ngày"><input type="date" className="input" value={f.start} onChange={(e) => setHour({ start: e.target.value })} /></Field>
            <Field label="Giờ nhận"><input type="time" className="input" value={f.checkIn} onChange={(e) => (f.combo === 'custom' ? setF({ ...f, checkIn: e.target.value, end: e.target.value < f.checkOut ? f.start : addDays(f.start, 1), hours: hoursOf({ ...f, checkIn: e.target.value, end: e.target.value < f.checkOut ? f.start : addDays(f.start, 1) }) }) : setHour({ checkIn: e.target.value }))} /></Field>
            <Field label="Giờ trả" hint={f.end > f.start ? 'hôm sau' : null}><input type="time" className="input" value={f.checkOut} onChange={(e) => typeEnd(e.target.value)} /></Field>
            <Field label="Số giờ"><div className="input static">{f.combo === 'night' ? 'Qua đêm' : `${hoursOf(f)} giờ`}</div></Field>
          </div>
          {hoursOf(f) <= 0 && <p className="form-error">Giờ trả phải sau giờ nhận.</p>}
          {clash.length > 0 && <p className="form-error">Trùng giờ với {clash.map((b) => (isHourly(b) ? `lượt ${b.checkIn}–${b.checkOut}` : `khách ${b.platform} ${dmShort(b.start)}→${dmShort(b.end)}`)).join(', ')}.</p>}
        </>
      ) : (<>
      <div className="grid2">
        <Field label="Ngày nhận"><input type="date" className="input" value={f.start} onChange={set('start')} /></Field>
        <Field label="Ngày trả"><input type="date" className="input" value={f.end} min={addDays(f.start, 1)} onChange={set('end')} /></Field>
        <Field label="Giờ nhận"><input type="time" className="input" value={f.checkIn} onChange={set('checkIn')} /></Field>
        <Field label="Giờ trả"><input type="time" className="input" value={f.checkOut} onChange={set('checkOut')} /></Field>
      </div>
      {f.end <= f.start && <p className="form-error">Ngày trả phải sau ngày nhận.</p>}
      </>)}
      {needPrice && suggest != null && suggest !== price && (
        <div className="redate-hint">
          <span>Ngày đã đổi ({oldN} → {newN} đêm). Giá phòng theo ngày mới: <b>{fmtVND(suggest)}</b></span>
          <button type="button" className="btn tiny" onClick={() => typePrice(suggest)}>Dùng giá này</button>
        </div>
      )}
      <Field label="Ghi chú"><textarea className="input" rows={2} value={f.note} onChange={set('note')} placeholder="Yêu cầu đặc biệt, tiền cọc…" /></Field>
    </Sheet>
  );
}
