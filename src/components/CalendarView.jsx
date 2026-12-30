import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, RefreshCw, MapPin, Clock, Download } from '../lib/icons.jsx';
import { useStore } from '../lib/store.jsx';
import { reducedMotion } from '../lib/motion.js';
import { getBookings, getCleanings, allRooms, roomIndex } from '../lib/derive.js';
import {
  todayKey, addDays, startOfWeek, startOfMonth, endOfMonth, addMonths, rangeKeys, diffDays,
  WD_SHORT, wdShort, monthTitle, dm, timeAgo,
} from '../lib/dates.js';
import CleaningPanel from './CleaningPanel.jsx';
import { ExportBookings } from './ExportBookings.jsx';
import { at, span, endOf, roomIsHourly } from '../lib/hourly.js';
import { useSession } from '../lib/session.jsx';
import { can } from '../lib/perm.js';

const MAX_LANES = 3;

function layoutSegments(bookings, weekStart, days = 7) {
  const weekEnd = addDays(weekStart, days - 1);
  const segs = [];
  for (const b of bookings) {
    if (b.end < weekStart || b.start > weekEnd) continue;
    const s = diffDays(weekStart, b.start) + 0.5;
    const e = diffDays(weekStart, b.end) + 0.5;
    const cs = Math.max(s, 0);
    const ce = Math.min(e, days);
    if (ce <= cs) continue;
    segs.push({ b, cs, ce, openL: s < 0, openR: e > days });
  }
  segs.sort((x, y) => x.cs - y.cs || y.ce - x.ce);
  const laneEnds = [];
  for (const sg of segs) {
    let lane = laneEnds.findIndex((end) => end <= sg.cs + 0.001);
    if (lane < 0) { lane = laneEnds.length; laneEnds.push(0); }
    laneEnds[lane] = sg.ce;
    sg.lane = lane;
  }
  return { segs, lanes: laneEnds.length };
}

const pct = (v, days = 7) => `${(v / days) * 100}%`;

function Bar({ sg, label, top, onClick }) {
  const { b } = sg;
  const delay = `${Math.round(sg.cs * 45 + (sg.lane || 0) * 30)}ms`;
  return (
    <button
      className={`bar ${b.blocked ? 'blocked' : ''} ${sg.openL ? 'open-l' : ''} ${sg.openR ? 'open-r' : ''}`}
      style={{ left: `calc(${pct(sg.cs)} + 2px)`, width: `calc(${pct(sg.ce - sg.cs)} - 4px)`, top, '--bc': b.color, animationDelay: delay }}
      onClick={(e) => { e.stopPropagation(); onClick(b); }}
      title={`${label} · ${b.platform} · ${dm(b.start)} → ${dm(b.end)}`}
    >
      <span>{label}</span>
    </button>
  );
}

function MonthGrid({ anchor, bookings, hourly = [], selected, onSelect, onBooking, cleanDays, noteDays, labelFor }) {
  const hourCount = {};
  for (const b of hourly) hourCount[b.start] = (hourCount[b.start] || 0) + 1;
  const first = startOfWeek(startOfMonth(anchor));
  const last = addDays(startOfWeek(endOfMonth(anchor)), 6);
  const all = rangeKeys(first, last);
  const weeks = [];
  for (let i = 0; i < all.length; i += 7) weeks.push(all.slice(i, i + 7));
  const month = anchor.slice(0, 7);
  const today = todayKey();

  return (
    <div className="month">
      <div className="month-head">{WD_SHORT.map((d) => <span key={d}>{d}</span>)}</div>
      {weeks.map((week) => {
        const { segs, lanes } = layoutSegments(bookings, week[0]);
        const hidden = Array(7).fill(0);
        for (const sg of segs) if (sg.lane >= MAX_LANES) for (let d = Math.floor(sg.cs); d < Math.ceil(sg.ce); d++) hidden[d]++;
        const shown = Math.min(lanes, MAX_LANES);
        const height = 40 + shown * 20 + (hidden.some(Boolean) ? 16 : 6);
        return (
          <div className="month-week" key={week[0]} style={{ height }}>
            {week.map((d) => (
              <button
                key={d}
                className={`mday ${d.slice(0, 7) !== month ? 'out' : ''} ${d === today ? 'today' : ''} ${d === selected ? 'sel' : ''}`}
                onClick={() => onSelect(d)}
                aria-label={`Ngày ${dm(d)}`}
                aria-pressed={d === selected}
              >
                <span className="mnum">{Number(d.slice(8))}</span>
                {hourCount[d] > 0 && <span className="mhour" title={`${hourCount[d]} lượt theo giờ`}><Clock size={10} />{hourCount[d]}</span>}
                <span className="mdots">
                  {cleanDays.has(d) && <i className="dot clean" title="Có phòng cần dọn" />}
                  {noteDays.has(d) && <i className="dot note" title="Có ghi chú" />}
                </span>
                {hidden[week.indexOf(d)] > 0 && <span className="mmore">+{hidden[week.indexOf(d)]}</span>}
              </button>
            ))}
            {segs.filter((sg) => sg.lane < MAX_LANES).map((sg) => (
              <Bar key={sg.b.id} sg={sg} label={labelFor(sg.b)} top={36 + sg.lane * 20} onClick={onBooking} />
            ))}
          </div>
        );
      })}
    </div>
  );
}

function WeekTimeline({ start, rooms, bookings, hourly = [], selected, onSelect, onBooking, cleanDays, noteDays }) {
  const days = rangeKeys(start, addDays(start, 6));
  const today = todayKey();
  const multiLoc = new Set(rooms.map((r) => r.location.id)).size > 1;
  let lastLoc = null;
  return (
    <div className="week">
      <div className="week-pills">
        <div className="week-corner" />
        {days.map((d) => (
          <button key={d} className={`wpill ${d === selected ? 'sel' : ''} ${d === today ? 'today' : ''}`} onClick={() => onSelect(d)} aria-pressed={d === selected}>
            <span>{wdShort(d)}</span>
            <b>{Number(d.slice(8))}</b>
            <span className="mdots">
              {cleanDays.has(d) && <i className="dot clean" />}
              {noteDays.has(d) && <i className="dot note" />}
            </span>
          </button>
        ))}
      </div>
      <div className="week-rows">
        {rooms.map((room) => {
          const { segs, lanes } = layoutSegments(bookings.filter((b) => b.roomId === room.id), start);
          // lượt theo giờ: một dòng riêng dưới các đặt phòng theo đêm, mỗi ngày một chip
          const hourDays = days.map((d) => hourly.filter((b) => b.roomId === room.id && b.start === d));
          const hasHour = hourDays.some((l) => l.length);
          const showLoc = multiLoc && lastLoc !== room.location.id;
          lastLoc = room.location.id;
          return (
            <div key={room.id}>
              {showLoc && <div className="week-loc"><MapPin size={14} /> {room.location.name}</div>}
              <div className="week-row">
                <div className="week-room" title={room.name}>{room.name}</div>
                <div className="week-track" style={{ height: Math.max(1, lanes) * 30 + 10 + (hasHour ? 26 : 0) }}>
                  {days.map((d, i) => (
                    <div key={d} className={`wcol ${d === selected ? 'sel' : ''} ${d === today ? 'today' : ''}`} style={{ left: pct(i), width: pct(1) }} onClick={() => onSelect(d)} />
                  ))}
                  {segs.map((sg) => (
                    <Bar key={sg.b.id} sg={sg} label={sg.b.source === 'manual' ? sg.b.summary : sg.b.blocked ? `Khoá · ${sg.b.platform}` : sg.b.platform} top={6 + sg.lane * 30} onClick={onBooking} />
                  ))}
                  {hourDays.map((list, i) => list.length > 0 && (
                    <button key={days[i]} type="button" className="hour-chip" style={{ left: `calc(${pct(i)} + 2px)`, width: `calc(${pct(1)} - 4px)`, top: 6 + Math.max(1, lanes) * 30 }}
                      title={list.map((b) => `${b.checkIn}–${b.checkOut} ${b.summary}`).join('\n')}
                      onClick={(e) => { e.stopPropagation(); if (list.length === 1) onBooking(list[0]); else onSelect(days[i]); }}>
                      {list.length === 1 ? `${list[0].checkIn.replace(':00', 'h')}–${list[0].checkOut.replace(':00', 'h')}` : <><Clock size={10} /> {list.length}</>}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
        {rooms.length === 0 && <p className="empty">Chưa có phòng nào.</p>}
      </div>
    </div>
  );
}

const HOUR_W = 46; // px mỗi giờ trên dòng thời gian ngày
const hh = (n) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;

/**
 * Dòng thời gian 1 ngày (0:00 – 24:00) theo từng phòng: lượt theo giờ, khách qua đêm (trả / nhận / ở qua ngày),
 * vạch giờ hiện tại. Bấm vào chỗ trống của phòng theo giờ để thêm lượt giờ bắt đầu từ giờ đó.
 */
function DayTimeline({ day, rooms, bookings, onBooking, onNew }) {
  const d0 = at(day, '00:00');
  const today = todayKey();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 60000); return () => clearInterval(t); }, []);
  const nowMin = day === today ? now.getHours() * 60 + now.getMinutes() : null;
  const scrollRef = useRef(null);
  const rows = rooms.map((room) => {
    const segs = [];
    for (const b of bookings) {
      if (b.roomId !== room.id) continue;
      const [a, z] = span(b);
      const s1 = Math.max(a, d0); const s2 = Math.min(z, d0 + 1440);
      if (s2 <= s1) continue;
      const from = s1 - d0; const to = s2 - d0;
      let label;
      if (b.hourly) label = `${b.checkIn}–${b.checkOut}`;
      else if (a >= d0 && z <= d0 + 1440) label = `${b.checkIn}–${b.checkOut}`;
      else if (a >= d0) label = `Nhận ${b.checkIn}`;
      else if (z <= d0 + 1440) label = `Trả ${b.checkOut}`;
      else label = 'Ở qua ngày';
      const who = b.blocked ? 'Khoá phòng' : b.source === 'manual' ? (b.summary || b.platform) : b.platform;
      segs.push({ b, from, to, label, who });
    }
    return { room, segs: segs.sort((x, y) => x.from - y.from) };
  });
  // cuộn tới giờ đáng xem: giờ hiện tại (hôm nay) hoặc lượt sớm nhất, lùi 1 giờ
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const first = Math.min(...rows.flatMap((r) => r.segs.filter((x) => x.b.hourly || x.from > 0).map((x) => x.from)), 24 * 60);
    const target = nowMin != null ? nowMin : first < 24 * 60 ? first : 8 * 60;
    el.scrollLeft = Math.max(0, (target / 60 - 1) * HOUR_W);
  }, [day]); // eslint-disable-line react-hooks/exhaustive-deps
  const width = 24 * HOUR_W;
  const pick = (room, e) => {
    if (!onNew || !roomIsHourly(room)) return;
    const r = e.currentTarget.getBoundingClientRect();
    const m = Math.max(0, Math.min(23 * 60 + 30, Math.floor(((e.clientX - r.left) / HOUR_W) * 2) * 30));
    onNew(room, hh(m));
  };
  return (
    <div className="dayline">
      <div className="dayline-scroll" ref={scrollRef}>
        <div className="dayline-grid" style={{ width: width + 96 }}>
          <div className="dl-head">
            <div className="dl-corner" />
            <div className="dl-hours" style={{ width }}>
              {Array.from({ length: 24 }, (_, h) => <span key={h} style={{ left: h * HOUR_W }}>{h}h</span>)}
            </div>
          </div>
          {rows.map(({ room, segs }) => (
            <div key={room.id} className="dl-row">
              <div className="dl-room" title={room.name}>{roomIsHourly(room) && <Clock size={11} />}<span>{room.name}</span></div>
              <div className={`dl-track ${roomIsHourly(room) && onNew ? 'can-add' : ''}`} style={{ width }} onClick={(e) => pick(room, e)}>
                {Array.from({ length: 24 }, (_, h) => <i key={h} className={`dl-tick ${h % 6 === 0 ? 'major' : ''}`} style={{ left: h * HOUR_W }} />)}
                {segs.map(({ b, from, to, label, who }) => (
                  <button key={b.id} type="button" className={`dl-bar ${b.hourly ? 'hour' : 'night'} ${b.blocked ? 'blocked' : ''} ${from === 0 && to < 1440 ? 'end' : ''}`}
                    style={{ left: (from / 60) * HOUR_W + 1, width: Math.max(18, ((to - from) / 60) * HOUR_W - 2), '--bc': b.color }}
                    title={`${label} · ${who}`} onClick={(e) => { e.stopPropagation(); onBooking(b); }}>
                    <b>{label}</b><small>{who}</small>
                  </button>
                ))}
                {nowMin != null && <i className="dl-now" style={{ left: (nowMin / 60) * HOUR_W }} />}
              </div>
            </div>
          ))}
          {rooms.length === 0 && <p className="empty">Chưa có phòng nào.</p>}
        </div>
      </div>
      {rooms.some(roomIsHourly) && onNew && <p className="tiny muted dl-hint">Bấm vào chỗ trống của phòng theo giờ để thêm lượt giờ bắt đầu từ giờ đó.</p>}
    </div>
  );
}

export default function CalendarView({ api, focus }) {
  const { state, dispatch, sync, syncing, role } = useStore();
  const { plan } = useSession();
  // xem theo Ngày (dòng thời gian giờ): có phòng bật "Theo giờ" (mặc định mọi phòng)
  const hasDay = plan.has('hourly') && state.locations.some((l) => l.rooms.some(roomIsHourly));
  const view0 = state.settings.calView || 'month';
  const view = view0 === 'day' && !hasDay ? 'week' : view0;
  const [anchor, setAnchor] = useState(focus.date);
  const [selected, setSelected] = useState(focus.selected);
  const [locId, setLocId] = useState('');
  const [exporting, setExporting] = useState(false);

  useEffect(() => { setAnchor(focus.date); setSelected(focus.selected); }, [focus.nonce]); // eslint-disable-line react-hooks/exhaustive-deps
  // Mở từ nút "Ghi chú": cuộn tới ô ghi chú của ngày (sau khi trang render xong và đã cuộn lên đầu)
  useEffect(() => {
    if (focus.section !== 'note') return undefined;
    const t = setTimeout(() => {
      const box = document.querySelector('.note-box');
      const ta = document.getElementById('day-note');
      if (!box) return;
      box.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'center' });
      box.classList.remove('flash'); void box.offsetWidth; box.classList.add('flash');
      if (ta && !ta.readOnly) setTimeout(() => ta.focus({ preventScroll: true }), 450);
    }, 380);
    return () => clearTimeout(t);
  }, [focus.nonce]); // eslint-disable-line react-hooks/exhaustive-deps

  const bookings = useMemo(() => getBookings(state), [state]);
  const idx = useMemo(() => roomIndex(state), [state]);
  const rooms = allRooms(state, locId);
  const roomIds = new Set(rooms.map((r) => r.id));
  const inRooms = bookings.filter((b) => roomIds.has(b.roomId));
  // lượt theo giờ không vẽ thành thanh theo đêm: hiện chip giờ riêng
  const visible = inRooms.filter((b) => !b.hourly);
  const hourly = inRooms.filter((b) => b.hourly);
  const dayHours = selected ? hourly.filter((b) => b.start === selected).sort((a, b) => a.checkIn.localeCompare(b.checkIn)) : [];

  const from = view === 'day' ? anchor : view === 'week' ? startOfWeek(anchor) : startOfMonth(anchor);
  const to = view === 'day' ? anchor : view === 'week' ? addDays(from, 6) : endOfMonth(anchor);
  const gridFrom = view === 'month' ? startOfWeek(from) : from;
  const gridTo = view === 'month' ? addDays(startOfWeek(to), 6) : to;

  const gridCleanings = useMemo(() => getCleanings(state, bookings, gridFrom, gridTo, locId), [state, bookings, gridFrom, gridTo, locId]);
  const cleanDays = new Set(gridCleanings.map((c) => c.date));
  const noteDays = new Set(Object.keys(state.notes));

  const shift = (n) => { setSelected(null); setAnchor(view === 'day' ? addDays(anchor, n) : view === 'week' ? addDays(anchor, 7 * n) : addMonths(anchor, n)); };
  const setView = (v) => { dispatch({ type: 'SETTINGS', patch: { calView: v } }); if (selected) setAnchor(selected); };
  const onSelect = (d) => setSelected((s) => (s === d ? null : d));
  const goToday = () => { setAnchor(todayKey()); setSelected(todayKey()); };

  const title = view === 'day' ? `${wdShort(anchor)}, ${dm(anchor)}` : view === 'week' ? `${dm(from)} – ${dm(to)}` : monthTitle(anchor);
  // hiện theo giờ: phòng theo giờ lên đầu
  const dayRooms = [...rooms].sort((a, b) => (roomIsHourly(b) ? 1 : 0) - (roomIsHourly(a) ? 1 : 0));
  const newHour = can(role, 'booking') ? (room, time) => api.newBooking({ roomId: room.id, unit: 'hour', start: anchor, checkIn: time, combo: 'custom', hours: 2, ...endOf(anchor, time, 2) }) : null;
  const multiRoom = rooms.length > 1;
  const labelFor = (b) => (multiRoom ? idx[b.roomId]?.room.name || b.platform : b.source === 'manual' ? b.summary : b.platform);

  return (
    <div className="cal-page">
      <div className="cal-main">
        <header className="page-head">
          <div>
            <h1>Lịch đặt phòng</h1>
            <p className="sub">Đồng bộ {timeAgo(state.lastSync)}</p>
          </div>
          <div className="row gap8">
            <button className="icon-btn" onClick={() => setExporting(true)} aria-label="Xuất danh sách đặt phòng" title="Xuất PDF / Excel"><Download size={19} /></button>
            <button className="icon-btn" onClick={() => sync()} aria-label="Đồng bộ lại" disabled={syncing}><RefreshCw size={19} className={syncing ? 'spin' : ''} /></button>
          </div>
        </header>

        {state.locations.length > 1 && (
          <div className="chips scroll-x">
            <button className={`chip ${!locId ? 'on' : ''}`} onClick={() => setLocId('')}>Tất cả</button>
            {state.locations.map((l) => (
              <button key={l.id} className={`chip ${locId === l.id ? 'on' : ''}`} onClick={() => setLocId(l.id)}><MapPin size={14} />{l.name}</button>
            ))}
          </div>
        )}

        <div className="cal-toolbar">
          <div className="seg" role="tablist">
            {hasDay && <button role="tab" aria-selected={view === 'day'} className={view === 'day' ? 'on' : ''} onClick={() => { dispatch({ type: 'SETTINGS', patch: { calView: 'day' } }); setAnchor(selected || (anchor.slice(0, 7) === todayKey().slice(0, 7) ? todayKey() : anchor)); setSelected(null); }}>Ngày</button>}
            <button role="tab" aria-selected={view === 'week'} className={view === 'week' ? 'on' : ''} onClick={() => setView('week')}>Tuần</button>
            <button role="tab" aria-selected={view === 'month'} className={view === 'month' ? 'on' : ''} onClick={() => setView('month')}>Tháng</button>
          </div>
          <div className="cal-nav">
            <button className="icon-btn sm" onClick={() => shift(-1)} aria-label="Trước"><ChevronLeft size={18} /></button>
            <b className="cal-title">{title}</b>
            <button className="icon-btn sm" onClick={() => shift(1)} aria-label="Sau"><ChevronRight size={18} /></button>
          </div>
          <button className="btn tiny" onClick={goToday}>Hôm nay</button>
        </div>

        <div className="cal-card">
          {view === 'day' ? (
            <DayTimeline key={`d${anchor}${locId}`} day={anchor} rooms={dayRooms} bookings={inRooms} onBooking={api.openBooking} onNew={newHour} />
          ) : view === 'month' ? (
            <MonthGrid key={`m${anchor.slice(0, 7)}${locId}`} anchor={anchor} bookings={visible} hourly={hourly} selected={selected} onSelect={onSelect} onBooking={api.openBooking} cleanDays={cleanDays} noteDays={noteDays} labelFor={labelFor} />
          ) : (
            <WeekTimeline key={`w${from}${locId}`} start={from} rooms={rooms} bookings={visible} hourly={hourly} selected={selected} onSelect={onSelect} onBooking={api.openBooking} cleanDays={cleanDays} noteDays={noteDays} />
          )}
          <Legend bookings={visible} hourly={hourly.length > 0} />
        </div>
        {view !== 'day' && dayHours.length > 0 && (
          <section className="hour-day">
            <h3><Clock size={16} /> Lượt theo giờ · {dm(selected)}</h3>
            {dayHours.map((b) => (
              <button key={b.id} type="button" className="hour-row" onClick={() => api.openBooking(b)}>
                <b>{b.checkIn} – {b.checkOut}{b.end > b.start ? ' (hôm sau)' : ''}</b>
                <span>{idx[b.roomId]?.room.name}{b.summary ? ` · ${b.summary}` : ''}</span>
              </button>
            ))}
          </section>
        )}
      </div>

      <aside className="cal-side">
        <CleaningPanel
          api={api}
          bookings={bookings}
          locId={locId}
          from={from}
          to={to}
          view={view}
          anchor={anchor}
          selected={view === 'day' ? anchor : selected}
          clearSelected={() => setSelected(null)}
          selectDay={(d) => setSelected(d)}
        />
      </aside>
      {exporting && <ExportBookings from={from} to={to} locId={locId} onClose={() => setExporting(false)} />}
    </div>
  );
}

function Legend({ bookings, hourly }) {
  const seen = new Map();
  for (const b of bookings) if (!b.blocked && !seen.has(b.platform)) seen.set(b.platform, b.color);
  const hasBlocked = bookings.some((b) => b.blocked);
  if (!seen.size && !hasBlocked) return <p className="legend muted">Chưa có đặt phòng nào. Thêm link iCal ở mục Cơ sở hoặc tạo đặt phòng thủ công.</p>;
  return (
    <div className="legend">
      {[...seen].map(([p, c]) => <span key={p}><i style={{ background: c }} />{p}</span>)}
      {hasBlocked && <span><i className="hatch" />Khoá phòng</span>}
      {hourly && <span><Clock size={11} /> Theo giờ</span>}
      <span><i className="dot clean" />Dọn phòng</span>
      <span><i className="dot note" />Ghi chú</span>
    </div>
  );
}
