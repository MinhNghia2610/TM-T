// Callback của VNPay: Return URL (trình duyệt quay về) và IPN (server-to-server).
// Cả hai đều phải xác thực chữ ký + số tiền trước khi đánh dấu đơn đã thanh toán.
const { ObjectId } = require("mongodb");
const { getDb } = require("../co-so-du-lieu");
const { sendJson } = require("../lib/http");
const config = require("../cau-hinh");
const { isVnpayConfigured, verifyVnpayParams } = require("../lib/vnpay");

function redirect(res, location) {
  res.writeHead(302, { Location: location });
  res.end();
}

function resultUrl(params) {
  const base = config.webOrigin.replace(/\/$/, "");
  const q = new URLSearchParams({ status: params.status });
  if (params.orderId) q.set("orderId", params.orderId);
  if (params.code) q.set("code", params.code);
  return `${base}/payment/result?${q.toString()}`;
}

// Áp dụng kết quả VNPay vào đơn hàng. Hàm này idempotent: IPN và Return URL
// có thể cùng gọi, đơn chỉ được đánh dấu đã trả một lần.
async function applyVnpayResult(vnp) {
  const txnRef = String(vnp.vnp_TxnRef || "");
  if (!/^[0-9a-f]{24}$/i.test(txnRef)) {
    return { status: "notfound" };
  }

  const db = getDb();
  const orderId = new ObjectId(txnRef);
  const order = await db.collection("orders").findOne({ _id: orderId });
  if (!order) return { status: "notfound" };

  // Số tiền VNPay trả về phải khớp chính xác tổng đơn (đơn vị 1/100 đồng).
  const returnedAmount = Number(vnp.vnp_Amount);
  const expectedAmount = Math.round(Number(order.total) * 100);
  if (!Number.isFinite(returnedAmount) || returnedAmount !== expectedAmount) {
    return { status: "invalid", order };
  }

  const succeeded =
    vnp.vnp_ResponseCode === "00" && vnp.vnp_TransactionStatus === "00";

  if (order.paid) {
    return { status: "success", order, alreadyPaid: true };
  }

  if (!succeeded) {
    await db.collection("orders").updateOne(
      { _id: orderId, paid: { $ne: true } },
      {
        $set: {
          paymentMethod: "VNPAY",
          "vnpay.lastResponseCode": String(vnp.vnp_ResponseCode || ""),
          "vnpay.lastAttemptAt": new Date(),
        },
      }
    );
    return { status: "failed", order, code: String(vnp.vnp_ResponseCode || "") };
  }

  const paidAt = new Date();
  const updated = await db.collection("orders").updateOne(
    { _id: orderId, paid: { $ne: true } },
    {
      $set: {
        paid: true,
        status: "ĐÃ THANH TOÁN",
        paymentMethod: "VNPAY",
        paidAt,
        vnpay: {
          txnRef,
          transactionNo: String(vnp.vnp_TransactionNo || ""),
          bankCode: String(vnp.vnp_BankCode || ""),
          payDate: String(vnp.vnp_PayDate || ""),
          responseCode: String(vnp.vnp_ResponseCode || ""),
          confirmedAt: paidAt,
        },
      },
    }
  );

  if (updated.modifiedCount === 0) {
    // Một callback khác vừa cập nhật xong (IPN/Return chạy song song).
    return { status: "success", order, alreadyPaid: true };
  }

  return {
    status: "success",
    order: await db.collection("orders").findOne({ _id: orderId }),
  };
}

module.exports.register = function register(router) {
  // GET /api/vnpay/return — VNPay chuyển trình duyệt về đây sau khi khách trả tiền.
  // Luôn redirect về trang web để khách thấy kết quả, kể cả khi dữ liệu sai.
  router.add("GET", "/api/vnpay/return", async ({ res, query }) => {
    if (!isVnpayConfigured()) {
      return redirect(res, resultUrl({ status: "unconfigured" }));
    }

    const { valid, params } = verifyVnpayParams(query);
    if (!valid) {
      return redirect(res, resultUrl({ status: "invalid" }));
    }

    const result = await applyVnpayResult(params);
    redirect(
      res,
      resultUrl({
        status: result.status,
        orderId: params.vnp_TxnRef,
        code: result.code,
      })
    );
  });

  // GET /api/vnpay/ipn — VNPay gọi trực tiếp vào server (nguồn xác nhận chính thức).
  // Trả JSON theo đúng quy ước mã lỗi của VNPay để cổng không gọi lại vô hạn.
  router.add("GET", "/api/vnpay/ipn", async ({ res, query }) => {
    if (!isVnpayConfigured()) {
      return sendJson(res, 200, {
        RspCode: "99",
        Message: "VNPay chua duoc cau hinh",
      });
    }

    const { valid, params } = verifyVnpayParams(query);
    if (!valid) {
      return sendJson(res, 200, {
        RspCode: "97",
        Message: "Invalid signature",
      });
    }

    const result = await applyVnpayResult(params);

    if (result.status === "notfound") {
      return sendJson(res, 200, { RspCode: "01", Message: "Order not found" });
    }
    if (result.status === "invalid") {
      return sendJson(res, 200, { RspCode: "04", Message: "Invalid amount" });
    }
    if (result.alreadyPaid) {
      return sendJson(res, 200, {
        RspCode: "02",
        Message: "Order already confirmed",
      });
    }

    sendJson(res, 200, { RspCode: "00", Message: "Confirm Success" });
  });
};
