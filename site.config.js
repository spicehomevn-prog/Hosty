// Tên miền chính của Hostexa. Đổi ở đây (hoặc đặt biến môi trường SITE_URL trên Vercel) khi chuyển tên miền.
// Tên miền cũ hosty-rose.vercel.app vẫn được giữ trên Vercel (không chuyển hướng) để link lịch đã dán lên sàn tiếp tục chạy.
export const PRIMARY_DOMAIN = 'hostexa.vercel.app';

/** URL gốc của trang, không có dấu / ở cuối, ví dụ https://hostexa.vercel.app */
export const siteUrl = (env = process.env) => {
  const raw = env.SITE_URL || PRIMARY_DOMAIN;
  return (raw.startsWith('http') ? raw : `https://${raw}`).replace(/\/$/, '');
};

/** Số Zalo nhận yêu cầu nâng cấp gói Pro (để trống = chỉ hiện thông báo). Có thể ghi đè bằng env VITE_UPGRADE_ZALO lúc build. */
export const UPGRADE_ZALO = '0904955479';

/** Số Zalo hỗ trợ khách (hướng dẫn, báo lỗi, đặt lại mật khẩu). Có thể ghi đè bằng env VITE_SUPPORT_ZALO lúc build. */
export const SUPPORT_ZALO = '0904955479';

/** Hiện các gói trả phí và giá cho người dùng. false = giai đoạn demo dùng thử: ẩn gói / giá, nút nâng cấp chỉ mở Zalo hỗ trợ.
 * Màn quản lý của chủ hệ thống vẫn thấy gói. Có thể ghi đè bằng env VITE_SHOW_PLANS=1 lúc build. */
export const SHOW_PLANS = false;
