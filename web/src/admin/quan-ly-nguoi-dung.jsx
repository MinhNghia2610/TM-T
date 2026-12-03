import { useEffect, useState } from "react";
import { api } from "../api.js";
import { useAuth } from "../xac-thuc.jsx";

const ROLE_LABELS = {
  user: "Người dùng",
  staff: "Nhân viên",
  admin: "Quản trị viên",
};

export default function AdminUsers() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const [users, setUsers] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [roleSelection, setRoleSelection] = useState({});
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");

  function load() {
    api("/admin/users")
      .then((data) => {
        setUsers(data.users);
        setRoleSelection({});
        setError("");
      })
      .catch((err) => setError(err.message));
  }

  useEffect(load, []);

  async function updateRole(u) {
    const nextRole = roleSelection[u._id];
    if (!nextRole || nextRole === u.role) return;
    setError("");
    setNotice("");
    try {
      await api(`/admin/users/${u._id}/role`, { method: "PUT", body: { role: nextRole } });
      setNotice(`Đã cập nhật ${u.name} thành ${ROLE_LABELS[nextRole]}. Người đó cần đăng nhập lại để nhận quyền mới.`);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function viewDetails(u) {
    setDetail(null);
    setDetailLoading(true);
    setDetailError("");
    try {
      setDetail(await api(`/admin/users/${u._id}`));
    } catch (err) {
      setDetailError(err.message);
    } finally {
      setDetailLoading(false);
    }
  }

  async function removeUser(u) {
    if (
      !window.confirm(
        `Xoá tài khoản ${u.name} (${u.email})? Lịch sử đơn hàng sẽ được giữ lại. Thao tác này không thể hoàn tác.`
      )
    ) {
      return;
    }
    setError("");
    setNotice("");
    try {
      await api(`/admin/users/${u._id}`, { method: "DELETE" });
      setNotice(`Đã xoá tài khoản ${u.name}. Lịch sử đơn hàng được giữ lại.`);
      if (detail?.user?._id === u._id) setDetail(null);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  if (error && !users) return <p className="error">{error}</p>;
  if (!users) return <p>Đang tải...</p>;

  return (
    <div>
      <h1>Người dùng</h1>
      <p className="admin-sub">
        {isAdmin
          ? "Xem thông tin, quản lý quyền nhân viên/quản trị và xoá tài khoản. Không thể thay đổi tài khoản của chính mình."
          : "Nhân viên chỉ có thể xem danh sách và thông tin người dùng."}
      </p>
      {error && <p className="error">{error}</p>}
      {notice && <p className="notice">{notice}</p>}

      {detailLoading && <p>Đang tải thông tin người dùng...</p>}
      {detailError && <p className="error">{detailError}</p>}
      {detail && (
        <section className="user-detail-panel" aria-labelledby="user-detail-title">
          <div className="user-detail-heading">
            <h2 id="user-detail-title">Thông tin người dùng</h2>
            <button type="button" onClick={() => setDetail(null)}>Đóng</button>
          </div>
          <dl className="user-detail-grid">
            <div><dt>Họ tên</dt><dd>{detail.user.name}</dd></div>
            <div><dt>Email</dt><dd>{detail.user.email}</dd></div>
            <div>
              <dt>Quyền</dt>
              <dd>{ROLE_LABELS[detail.user.role] || ROLE_LABELS.user}</dd>
            </div>
            <div>
              <dt>Ngày tạo</dt>
              <dd>{new Date(detail.user.createdAt).toLocaleString("vi-VN")}</dd>
            </div>
            <div><dt>Tổng số đơn</dt><dd>{detail.orderStats.totalOrders}</dd></div>
            <div><dt>Đơn đã thanh toán</dt><dd>{detail.orderStats.paidOrders}</dd></div>
            <div>
              <dt>Tổng tiền đã thanh toán</dt>
              <dd>{Number(detail.orderStats.totalSpent).toLocaleString("vi-VN")} ₫</dd>
            </div>
          </dl>

          <h3>Đơn hàng gần đây</h3>
          {detail.orders.length ? (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr><th>Mã đơn</th><th>Ngày tạo</th><th>Trạng thái</th><th>Thanh toán</th><th>Tổng tiền</th></tr>
                </thead>
                <tbody>
                  {detail.orders.map((order) => (
                    <tr key={order._id}>
                      <td>#{order._id.slice(-6).toUpperCase()}</td>
                      <td>{new Date(order.createdAt).toLocaleDateString("vi-VN")}</td>
                      <td>{order.status || "—"}</td>
                      <td>{order.paid ? (order.paymentMethod || "Đã thanh toán") : "Chưa thanh toán"}</td>
                      <td>{Number(order.total || 0).toLocaleString("vi-VN")} ₫</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p>Người dùng chưa có đơn hàng.</p>
          )}
        </section>
      )}

      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Tên</th>
              <th>Email</th>
              <th>Quyền</th>
              <th>Ngày tạo</th>
              <th className="admin-actions-col">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u._id}>
                <td className="admin-name">{u.name}</td>
                <td>{u.email}</td>
                <td>
                  <span className={`role-badge ${u.role === "admin" ? "role-admin" : u.role === "staff" ? "role-staff" : ""}`}>
                    {ROLE_LABELS[u.role] || ROLE_LABELS.user}
                  </span>
                </td>
                <td>{new Date(u.createdAt).toLocaleDateString("vi-VN")}</td>
                <td className="admin-actions-col">
                  <div className="user-admin-actions">
                    <button type="button" onClick={() => viewDetails(u)}>Xem</button>
                    {!isAdmin ? (
                      <em className="admin-self-note">(chỉ xem)</em>
                    ) : user && String(user.id) === String(u._id) ? (
                      <em className="admin-self-note">(bạn)</em>
                    ) : (
                      <>
                        <select
                          aria-label={`Quyền của ${u.name}`}
                          value={roleSelection[u._id] || u.role || "user"}
                          onChange={(e) =>
                            setRoleSelection((current) => ({ ...current, [u._id]: e.target.value }))
                          }
                        >
                          {Object.entries(ROLE_LABELS).map(([role, label]) => (
                            <option key={role} value={role}>{label}</option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className="primary"
                          disabled={!roleSelection[u._id] || roleSelection[u._id] === u.role}
                          onClick={() => updateRole(u)}
                        >
                          Cập nhật quyền
                        </button>
                        <button type="button" className="danger" onClick={() => removeUser(u)}>
                          Xoá
                        </button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
