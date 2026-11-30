// Tích hợp cổng thanh toán VNPay (phiên bản 2.1.0, chữ ký HMAC-SHA512).
// Tài liệu tham khảo: https://sandbox.vnpayment.vn/apis/docs/thanh-toan-pay/pay.html
// Mọi thông tin merchant đọc từ biến môi trường, không hard-code trong mã nguồn.
const crypto = require("crypto");
const config = require("../cau-hinh");

// Chỉ coi là đã cấu hình khi có đủ mã website và khoá bí mật do VNPay cấp.
function isVnpayConfigured() {
  return Boolean(config.vnpayTmnCode && config.vnpayHashSecret);
}

// VNPay yêu cầu thời gian theo GMT+7, định dạng yyyyMMddHHmmss.
function vnpDate(date = new Date()) {
  const vn = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  const p = (n) => String(n).padStart(2, "0");
  return (
    String(vn.getUTCFullYear()) +
    p(vn.getUTCMonth() + 1) +
    p(vn.getUTCDate()) +
    p(vn.getUTCHours()) +
    p(vn.getUTCMinutes()) +
    p(vn.getUTCSeconds())
  );
}

// VNPay quy ước dấu cách được mã hoá thành "+" (giống urlencode của PHP).
function encodeValue(value) {
  return encodeURIComponent(String(value)).replace(/%20/g, "+");
}

const EXCLUDED_FIELDS = new Set(["vnp_SecureHash", "vnp_SecureHashType"]);

// Chuỗi ký: các tham số vnp_* (trừ chữ ký), sắp xếp theo tên, value đã URL-encode.
function buildSignData(params) {
  return Object.keys(params)
    .filter((key) => key.startsWith("vnp_") && !EXCLUDED_FIELDS.has(key))
    .filter((key) => {
      const value = params[key];
      return value !== undefined && value !== null && String(value) !== "";
    })
    .sort()
    .map((key) => `${encodeURIComponent(key)}=${encodeValue(params[key])}`)
    .join("&");
}

function hmacSha512(data) {
  return crypto
    .createHmac("sha512", config.vnpayHashSecret)
    .update(Buffer.from(data, "utf-8"))
    .digest("hex");
}

// Tạo URL chuyển khách sang cổng VNPay cho một đơn hàng.
// vnp_TxnRef dùng chính _id của đơn để callback tra ngược lại đơn hàng.
function buildPaymentUrl(order, ipAddr) {
  if (!isVnpayConfigured()) {
    throw new Error("VNPay chưa được cấu hình");
  }

  const now = new Date();
  const txnRef = String(order._id);
  const shortCode = txnRef.slice(-6).toUpperCase();

  const params = {
    vnp_Version: "2.1.0",
    vnp_Command: "pay",
    vnp_TmnCode: config.vnpayTmnCode,
    vnp_Locale: "vn",
    vnp_CurrCode: "VND",
    vnp_TxnRef: txnRef,
    // Nội dung không dấu để tránh lỗi encoding khi cổng hiển thị lại.
    vnp_OrderInfo: `Thanh toan don hang ${shortCode}`,
    vnp_OrderType: "other",
    vnp_Amount: String(Math.round(order.total * 100)), // VNPay tính theo đơn vị 1/100 đồng
    vnp_ReturnUrl: config.vnpayReturnUrl,
    vnp_IpAddr: ipAddr,
    vnp_CreateDate: vnpDate(now),
    vnp_ExpireDate: vnpDate(new Date(now.getTime() + 15 * 60 * 1000)),
  };

  const signData = buildSignData(params);
  return `${config.vnpayPayUrl}?${signData}&vnp_SecureHash=${hmacSha512(signData)}`;
}

function toParamObject(query) {
  const params = {};
  if (!query) return params;
  if (typeof query.entries === "function") {
    for (const [key, value] of query.entries()) params[key] = value;
  } else {
    for (const key of Object.keys(query)) params[key] = query[key];
  }
  return params;
}

// Kiểm tra chữ ký của dữ liệu VNPay gửi về (Return URL hoặc IPN).
function verifyVnpayParams(query) {
  const params = toParamObject(query);
  const received = String(params.vnp_SecureHash || "").toLowerCase();
  const expected = isVnpayConfigured() ? hmacSha512(buildSignData(params)) : "";

  let valid = false;
  if (received && expected && received.length === expected.length) {
    valid = crypto.timingSafeEqual(
      Buffer.from(received, "utf-8"),
      Buffer.from(expected, "utf-8")
    );
  }
  return { valid, params };
}

// IP dùng cho vnp_IpAddr: ưu tiên header proxy, chuẩn hoá IPv6 loopback.
function getClientIp(req) {
  const forwarded = String((req.headers && req.headers["x-forwarded-for"]) || "")
    .split(",")[0]
    .trim();
  let ip = forwarded || (req.socket && req.socket.remoteAddress) || "";
  if (ip.startsWith("::ffff:")) ip = ip.slice(7);
  if (ip === "::1") ip = "127.0.0.1";
  return ip || "127.0.0.1";
}

module.exports = {
  isVnpayConfigured,
  buildPaymentUrl,
  verifyVnpayParams,
  getClientIp,
  vnpDate,
};
