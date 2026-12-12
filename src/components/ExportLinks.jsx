import { useEffect, useState } from 'react';
import { Copy, Loader2, MapPin, AlertCircle } from '../lib/icons.jsx';
import { useSession } from '../lib/session.jsx';
import { useStore, platformColor } from '../lib/store.jsx';
import { copyText } from '../lib/derive.js';
import { Sheet, toast } from './ui.jsx';
import { dm, timeAgo, addDays } from '../lib/dates.js';

/** Nguồn của một khoảng ngày đang gửi cho sàn */
const srcText = (x) => {
  if (x.kind === 'direct') return `Trực tiếp${x.summary ? ` · ${x.summary}` : ''}`;
  if (x.kind === 'hourly') return `Lượt theo giờ ${dm(x.day)} ${x.checkIn}–${x.checkOut} (trùng khung đêm nên chặn đêm này)`;
  return `${x.platform} · ${x.summary ? `«${x.summary}»` : 'không có tên'}${x.real ? '' : ' (sàn không ghi tên khách)'}${x.locked ? ' · đã đánh dấu khoá phòng' : ''}${x.stale ? ` · lịch sàn tải lỗi, dùng bản lưu ${x.stale > 0 ? timeAgo(x.stale) : 'cũ'}` : ''}`;
};

/** "Xem ngày đang chặn": mỗi link của phòng đang gửi ngày nào cho sàn, do nguồn nào, sàn đọc lần cuối khi nào */
function RoomWhy({ roomId }) {
  const { call, workspace } = useSession();
  const [open, setOpen] = useState(false);
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const load = async () => {
    setOpen(true); setD(null); setErr('');
    try { setD(await call(`/api/data?ws=${workspace.id}&explain=${encodeURIComponent(roomId)}`)); } catch (e) { setErr(e.message); }
  };
  if (!open) return <button type="button" className="link xl-why-btn" onClick={load}>Xem ngày đang chặn</button>;
  return (
    <div className="xl-why">
      <div className="row gap8"><b>Ngày Hostexa đang gửi cho sàn</b><button type="button" className="link" onClick={() => setOpen(false)}>Ẩn</button></div>
      {err && <p className="form-error">{err}</p>}
      {!d && !err && <p className="tiny muted"><Loader2 className="spin" size={14} /> Đang đọc lịch các sàn…</p>}
      {d?.warnAll && (
        <div className="xl-warn"><AlertCircle size={16} /><span>Link chung của phòng này đang được một sàn đọc. Nếu bạn đã dán link chung vào Airbnb / Booking.com đã kết nối ở trên, hãy thay bằng link riêng "Dán vào &lt;sàn&gt;", nếu không sàn đó sẽ bị chặn lại chính ngày của mình.</span></div>
      )}
      {d?.kept?.length > 0 && <p className="tiny muted">Sàn đã bỏ khỏi lịch (không còn chặn): {d.kept.map((k) => `${k.platform} ${dm(k.start)}–${dm(k.end)}`).join(', ')}</p>}
      {d?.links.map((l) => (
        <div key={l.key} className="xl-why-link">
          <div className="xl-why-head">
            <b>{l.key === '*' ? 'Link chung' : `Link dán vào ${l.platform}`}</b>
            <small className={l.lastRead ? 'muted' : 'xl-unread'}>{l.lastRead ? `Sàn đọc lần cuối ${timeAgo(l.lastRead)}` : 'Chưa có sàn nào đọc link này'}</small>
          </div>
          {l.ranges.length === 0 && <p className="tiny muted">Không chặn ngày nào sắp tới.</p>}
          <ul>
            {l.ranges.map((r) => (
              <li key={`${r.start}|${r.end}`}>
                <b>{dm(r.start)} → {dm(r.end)}</b> <span className="muted">(đêm {dm(r.start)}{addDays(r.start, 1) < r.end ? ` – ${dm(addDays(r.end, -1))}` : ''})</span>
                {r.src.map((x, i) => <div key={i} className="tiny">{srcText(x)}</div>)}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

const GUIDE = [
  { name: 'Airbnb', steps: 'Lịch → chọn chỗ ở → Tình trạng còn phòng → Kết nối lịch → Nhập lịch → dán link, đặt tên "Hostexa".' },
  { name: 'Booking.com', steps: 'Extranet → Giá & Tình trạng phòng → Đồng bộ lịch → chọn phòng → Nhập lịch → dán link.' },
  { name: 'Agoda', steps: 'YCS → Lịch → Đồng bộ lịch iCal → Nhập lịch → dán link.' },
  { name: 'Traveloka', steps: 'Tera → Phòng & Giá → Đồng bộ lịch (iCal) → Nhập lịch → dán link.' },
];

function LinkRow({ label, hint, url, color }) {
  return (
    <div className="xl-row" style={{ '--pc': color }}>
      <div className="xl-main">
        <b><span className="pdot" style={{ background: color }} />{label}</b>
        <small>{hint}</small>
        <code className="xl-url">{url}</code>
      </div>
      <button className="btn tiny" onClick={async () => toast((await copyText(url)) ? 'Đã copy link' : 'Không copy được')}>
        <Copy size={14} /> Copy
      </button>
    </div>
  );
}

/** Link xuất lịch iCal từ Hostexa để dán vào mục "Nhập lịch" của từng sàn */
export function ExportLinksSheet({ onClose }) {
  const { call, workspace } = useSession();
  const { cloud } = useStore();
  const [links, setLinks] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    (async () => {
      try {
        if (cloud.dirty) await cloud.syncNow(); // đảm bảo đặt phòng trực tiếp mới nhất đã lên máy chủ
        const r = await call(`/api/data?ws=${workspace.id}&links=1`);
        setLinks(r.links);
      } catch (e) { setErr(e.message); }
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  let lastLoc = null;
  return (
    <Sheet open onClose={onClose} title="Đồng bộ ngược lên sàn">
      <p className="tiny muted">
        Dán link của từng phòng vào mục <b>Nhập lịch</b> trên sàn. Sàn sẽ tự chặn những ngày phòng đã có khách
        <b> đặt trực tiếp</b> hoặc khách từ <b>sàn khác</b>. Mỗi sàn dùng đúng link mang tên sàn đó (link đã loại khách của chính sàn để không bị chặn vòng).
      </p>
      <div className="xl-warn"><AlertCircle size={16} /><span>Sàn tự đọc lại lịch theo chu kỳ của sàn (thường vài giờ một lần). Khách đặt trực tiếp sát ngày nên chặn tay trên sàn cho chắc.</span></div>

      {err && <p className="form-error">{err}</p>}
      {!links && !err && <div className="empty-card"><Loader2 className="spin" size={20} /><p>Đang tạo link…</p></div>}
      {links && links.length === 0 && <p className="tiny muted">Cơ sở chưa có phòng nào.</p>}
      {links && links.map((r) => {
        const head = r.locationName !== lastLoc;
        lastLoc = r.locationName;
        return (
          <div key={r.roomId}>
            {head && <h4 className="xl-loc"><MapPin size={16} /> {r.locationName}</h4>}
            <section className="xl-room">
              <h5>{r.roomName}</h5>
              <RoomWhy roomId={r.roomId} />
              {r.calendars.map((c) => (
                <LinkRow key={c.id} label={`Dán vào ${c.platform}`} color={platformColor(c.platform)}
                  hint={`Gồm khách đặt trực tiếp + các sàn khác, trừ ${c.platform}`} url={c.url} />
              ))}
              <LinkRow label={r.calendars.length ? 'Sàn khác (chưa kết nối với Hostexa)' : 'Dán vào các sàn'} color="#7C5CE6"
                hint="Gồm mọi đặt phòng của phòng này" url={r.all} />
            </section>
          </div>
        );
      })}

      <details className="help">
        <summary>Dán link vào sàn ở đâu?</summary>
        <ul>{GUIDE.map((g) => <li key={g.name}><b>{g.name}:</b> {g.steps}</li>)}</ul>
      </details>
    </Sheet>
  );
}
