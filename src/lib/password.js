// Quy định mật khẩu mới (dùng chung app + máy chủ). Tài khoản cũ đặt mật khẩu ngắn hơn vẫn đăng nhập bình thường.
export const MIN_PASSWORD = 8;
const COMMON = new Set([
  '12345678', '123456789', '1234567890', '87654321', '11111111', '00000000', '88888888', '66666666', '12341234', '11223344',
  'password', 'password1', 'matkhau1', 'matkhau123', 'qwerty123', 'abc12345', 'abcd1234', 'iloveyou', 'hostexa1', 'hostexa123',
]);
/** Lý do mật khẩu chưa đạt (chuỗi tiếng Việt) hoặc '' nếu dùng được */
export function passwordProblem(pw) {
  const p = String(pw || '');
  if (p.length < MIN_PASSWORD) return `Mật khẩu cần ít nhất ${MIN_PASSWORD} ký tự`;
  if (COMMON.has(p.toLowerCase()) || /^(.)\1+$/.test(p) || /^\d+$/.test(p) && '01234567890123456789'.includes(p)) return 'Mật khẩu quá dễ đoán, hãy chọn mật khẩu khác';
  return '';
}
