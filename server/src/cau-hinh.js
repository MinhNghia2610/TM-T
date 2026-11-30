// Đọc cấu hình từ biến môi trường (file .env, nạp bằng --env-file)
module.exports = {
  port: Number(process.env.PORT) || 3000,
  mongoUri: process.env.MONGODB_URI || "mongodb://localhost:27017",
  dbName: process.env.DB_NAME || "tmdt",
  tokenSecret: process.env.TOKEN_SECRET || "dev-secret",

  // Cổng thanh toán VNPay (sandbox mặc định). Chỉ bật khi có đủ TmnCode + HashSecret.
  vnpayTmnCode: process.env.VNPAY_TMN_CODE || "",
  vnpayHashSecret: process.env.VNPAY_HASH_SECRET || "",
  vnpayPayUrl:
    process.env.VNPAY_PAY_URL ||
    "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html",
  vnpayReturnUrl:
    process.env.VNPAY_RETURN_URL || "http://localhost:3000/api/vnpay/return",
  // Trang web hiển thị kết quả sau khi VNPay chuyển khách về
  webOrigin: process.env.WEB_ORIGIN || "http://localhost:5173",
};
