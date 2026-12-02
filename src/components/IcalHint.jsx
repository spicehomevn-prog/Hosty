import { icalMismatch, icalMismatchText } from '../lib/platforms.js';

/** Link hướng dẫn lấy link lịch của sàn: chữ có gạch chân, không in cả đường dẫn */
export const GuideLink = ({ m }) => (m?.guide
  ? <a href={m.guide} target="_blank" rel="noopener noreferrer">link hướng dẫn đồng bộ lịch {m.platform}</a>
  : null);

/** Nhắc ngay dưới ô link khi link iCal không khớp sàn đã chọn */
export function IcalHint({ platform, url }) {
  const m = icalMismatch(platform, url);
  if (!m) return null;
  return (
    <p className="ical-warn" role="alert">
      {icalMismatchText(m)} Hãy dán đúng link lịch iCal của {m.platform}
      {m.guide ? <>, xem <GuideLink m={m} />.</> : '.'}
    </p>
  );
}
