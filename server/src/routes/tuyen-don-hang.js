const { ObjectId } = require("mongodb");
const { getDb } = require("../co-so-du-lieu");
const { sendJson } = require("../lib/http");
const { PAYMENT_METHODS, isValidMethod, getMethod } = require("./danh-muc-thanh-toan");
const { isVnpayConfigured, buildPaymentUrl, getClientIp } = require("../lib/vnpay");

module.exports.register = function register(router) {
  // POST /api/orders  { items: [{ productId, qty }] }  (cần đăng nhập)
  router.add(
    "POST",
    "/api/orders",
    async ({ res, body, user }) => {
      const { items } = body || {};
      if (!Array.isArray(items) || items.length === 0) {
        return sendJson(res, 400, { message: "Giỏ hàng trống" });
      }

      const db = getDb();

      // Lấy giá thật từ DB, không tin giá do client gửi lên
      const ids = [];
      for (const item of items) {
        try {
          ids.push(new ObjectId(item.productId));
        } catch {
          // bỏ qua id sai
        }
      }
      const found = await db
        .collection("products")
        .find({ _id: { $in: ids } })
        .toArray();
      const byId = new Map(found.map((p) => [String(p._id), p]));

      const orderItems = [];
      for (const item of items) {
        const product = byId.get(String(item.productId));
        if (!product) continue;
        const qty = Math.max(1, Math.min(99, Number(item.qty) || 1));
        orderItems.push({
          productId: product._id,
          name: product.name,
          price: product.price,
          qty,
          // Snapshot danh mục tại thời điểm mua: báo cáo doanh thu theo danh mục
          // vẫn đúng kể cả khi sản phẩm bị xoá hoặc đổi danh mục sau này.
          category: product.category || "khac",
        });
      }

      if (orderItems.length === 0) {
        return sendJson(res, 400, { message: "Không có sản phẩm hợp lệ trong giỏ" });
      }

      const total = orderItems.reduce((sum, i) => sum + i.price * i.qty, 0);
      const createdAt = new Date();

      const result = await db.collection("orders").insertOne({
        userId: user.userId,
        items: orderItems,
        total,
        status: "MỚI",
        paid: false,
        createdAt,
      });

      sendJson(res, 201, {
        order: {
          _id: String(result.insertedId),
          items: orderItems,
          total,
          status: "MỚI",
          paid: false,
          createdAt,
        },
      });
    },
    { auth: true }
  );

  // GET /api/orders/:id  (cần đăng nhập, chỉ chủ đơn)
  // Dùng cho trang thanh toán chuyên biệt: nạp 1 đơn để hiển thị + trả tiền
  router.add(
    "GET",
    "/api/orders/:id",
    async ({ res, params, user }) => {
      let orderId;
      try {
        orderId = new ObjectId(params.id);
      } catch {
        return sendJson(res, 400, { message: "Id đơn hàng không hợp lệ" });
      }

      const order = await getDb().collection("orders").findOne({
        _id: orderId,
        userId: user.userId, // chỉ chủ đơn được xem
      });
      if (!order) {
        return sendJson(res, 404, { message: "Không tìm thấy đơn hàng" });
      }

      sendJson(res, 200, { order });
    },
    { auth: true }
  );

  // POST /api/orders/:id/pay  { method: "COD" | "CASH" | "BANK_TRANSFER" | "VNPAY" | "CARD" }  (cần đăng nhập)
  // COD: chuyển sang chờ giao hàng. VNPAY: trả URL cổng thanh toán, chỉ cập nhật đơn
  // qua callback có chữ ký. Các phương thức còn lại vẫn mô phỏng như trước.
  router.add(
    "POST",
    "/api/orders/:id/pay",
    async ({ req, res, params, body, user }) => {
      const method = String((body && body.method) || "").toUpperCase();
      if (!isValidMethod(method)) {
        return sendJson(res, 400, {
          message: `Phương thức không hợp lệ (hỗ trợ: ${PAYMENT_METHODS.map((m) => m.code).join(", ")})`,
        });
      }
      const methodMeta = getMethod(method);

      let orderId;
      try {
        orderId = new ObjectId(params.id);
      } catch {
        return sendJson(res, 400, { message: "Id đơn hàng không hợp lệ" });
      }

      const db = getDb();
      const order = await db.collection("orders").findOne({
        _id: orderId,
        userId: user.userId, // chỉ chủ đơn được thanh toán đơn của mình
      });
      if (!order) {
        return sendJson(res, 404, { message: "Không tìm thấy đơn hàng" });
      }
      if (order.paid) {
        return sendJson(res, 409, { message: "Đơn hàng đã được thanh toán rồi" });
      }

      // VNPay: trả về URL để client chuyển trình duyệt sang cổng.
      // Đơn hàng chỉ được đánh dấu đã trả ở /api/vnpay/return hoặc /api/vnpay/ipn
      // sau khi chữ ký và số tiền được kiểm tra.
      if (method === "VNPAY") {
        if (!isVnpayConfigured()) {
          return sendJson(res, 503, {
            message:
              "VNPay chưa được cấu hình trên server (thiếu VNPAY_TMN_CODE / VNPAY_HASH_SECRET)",
          });
        }

        const paymentUrl = buildPaymentUrl(order, getClientIp(req));
        const initiatedAt = new Date();
        await db.collection("orders").updateOne(
          { _id: orderId, userId: user.userId, paid: false },
          {
            $set: {
              paymentMethod: method,
              "vnpay.txnRef": String(order._id),
              "vnpay.initiatedAt": initiatedAt,
            },
          }
        );

        return sendJson(res, 200, {
          paymentUrl,
          order: {
            _id: String(order._id),
            items: order.items,
            total: order.total,
            status: order.status,
            paid: false,
            paymentMethod: method,
          },
        });
      }

      // COD: chưa thu tiền ngay, đơn chuyển sang trạng thái chờ giao hàng.
      // Các phương thức còn lại: mô phỏng cổng thanh toán luôn thành công.
      const paidAt = new Date();

      if (method === "COD") {
        await db.collection("orders").updateOne(
          { _id: orderId, userId: user.userId, paid: false },
          {
            $set: {
              status: "CHỜ GIAO HÀNG",
              paymentMethod: method,
              codSelectedAt: paidAt,
            },
          }
        );

        return sendJson(res, 200, {
          order: {
            _id: String(order._id),
            items: order.items,
            total: order.total,
            status: "CHỜ GIAO HÀNG",
            paid: false,
            paymentMethod: method,
          },
        });
      }

      // Các phương thức mô phỏng: luôn thành công ngay.
      await db
        .collection("orders")
        .updateOne(
          { _id: orderId, userId: user.userId, paid: false },
          { $set: { paid: true, status: "ĐÃ THANH TOÁN", paymentMethod: method, paidAt } }
        );

      sendJson(res, 200, {
        order: {
          _id: String(order._id),
          items: order.items,
          total: order.total,
          status: "ĐÃ THANH TOÁN",
          paid: true,
          paymentMethod: method,
          methodLabel: methodMeta ? methodMeta.label : method,
          paidAt,
        },
      });
    },
    { auth: true }
  );

  // GET /api/payment-methods  (danh mục phương thức thanh toán, công khai)
  router.add(
    "GET",
    "/api/payment-methods",
    async ({ res }) => {
      // available=false: phương thức có trong danh mục nhưng server chưa cấu hình
      // (ví dụ VNPay thiếu khoá) — client hiển thị mờ và không cho chọn.
      const methods = PAYMENT_METHODS.map((method) => ({
        ...method,
        available: method.code === "VNPAY" ? isVnpayConfigured() : true,
      }));
      sendJson(res, 200, { methods });
    }
  );

  // GET /api/orders  (đơn của chính user đang đăng nhập)
  router.add(
    "GET",
    "/api/orders",
    async ({ res, user }) => {
      const orders = await getDb()
        .collection("orders")
        .find({ userId: user.userId })
        .sort({ createdAt: -1 })
        .toArray();

      sendJson(res, 200, { orders });
    },
    { auth: true }
  );
};
