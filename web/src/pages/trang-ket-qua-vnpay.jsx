import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, formatVND } from "../api.js";
import { useAuth } from "../xac-thuc.jsx";

// Trang kết quả sau khi VNPay chuyển trình duyệt về.
// Server đã kiểm tra chữ ký và cập nhật đơn trước khi redirect tới đây;
// trang này chỉ hiển thị kết quả và cho khách xem lại đơn.
const MESSAGES = {
  success: {
    title: "Thanh toán thành công",
    text: "VNPay đã xác nhận giao dịch và đơn hàng của bạn đã được thanh toán.",
    tone: "success",
  },
  failed: {
    title: "Thanh toán chưa hoàn tất",
    text: "Giao dịch đã bị huỷ hoặc không thành công. Bạn có thể thử lại hoặc chọn phương thức khác.",
    tone: "error",
  },
  invalid: {
    title: "Không xác thực được kết quả",
    text: "Dữ liệu VNPay trả về không hợp lệ hoặc đã bị thay đổi. Đơn hàng chưa được ghi nhận thanh toán.",
    tone: "error",
  },
  notfound: {
    title: "Không tìm thấy đơn hàng",
    text: "Đơn hàng tương ứng với giao dịch không còn tồn tại.",
    tone: "error",
  },
  unconfigured: {
    title: "VNPay chưa được cấu hình",
    text: "Server chưa có VNPAY_TMN_CODE / VNPAY_HASH_SECRET nên không thể xác nhận giao dịch.",
    tone: "error",
  },
};

export default function VnpayResult() {
  const [searchParams] = useSearchParams();
  const status = searchParams.get("status") || "invalid";
  const orderId = searchParams.get("orderId") || "";
  const code = searchParams.get("code") || "";
  const { user } = useAuth();
  const [order, setOrder] = useState(null);

  const info = MESSAGES[status] || MESSAGES.invalid;

  useEffect(() => {
    if (!user || !orderId) return;
    api(`/orders/${orderId}`)
      .then((data) => setOrder(data.order))
      .catch(() => setOrder(null));
  }, [user, orderId]);

  return (
    <div className={`payment-result ${info.tone}`}>
      <h1>{info.title}</h1>
      <p>{info.text}</p>

      {order && (
        <div className="order-card">
          <div className="order-head">
            <span>#{String(order._id).slice(-6).toUpperCase()}</span>
            <span className="status">{order.status}</span>
            <span>{new Date(order.createdAt).toLocaleString("vi-VN")}</span>
          </div>
          <ul>
            {order.items.map((i) => (
              <li key={String(i.productId)}>
                {i.name} × {i.qty} — {formatVND(i.price * i.qty)}
              </li>
            ))}
          </ul>
          <p className="total">Tổng: {formatVND(order.total)}</p>
          {order.paymentMethod && (
            <p className="pm-method">
              Phương thức: {order.paymentMethod}
              {order.vnpay && order.vnpay.transactionNo
                ? ` — Mã giao dịch VNPay: ${order.vnpay.transactionNo}`
                : ""}
            </p>
          )}
        </div>
      )}

      {status === "success" && order && !order.paid && (
        <p className="payment-pending">
          VNPay đã báo thành công nhưng hệ thống chưa kịp cập nhật đơn. Vui lòng tải lại
          trang đơn hàng sau ít giây.
        </p>
      )}

      {status === "failed" && code && (
        <p className="payment-code">Mã lỗi VNPay: {code}</p>
      )}

      <div className="payment-actions">
        <Link className="promo-cta" to="/orders">
          Xem đơn hàng của tôi
        </Link>
        {status === "failed" && orderId && (
          <Link to={`/payment/${orderId}`}>Thử thanh toán lại</Link>
        )}
        <Link to="/">Tiếp tục mua sắm</Link>
      </div>
    </div>
  );
}
