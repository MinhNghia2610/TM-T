import { NavLink, Navigate, Outlet } from "react-router-dom";
import { useAuth } from "../xac-thuc.jsx";

// Khung quản lý: admin và nhân viên có thể vào; API giới hạn từng quyền riêng.
// Mọi trang con (tổng quan, sản phẩm, đơn hàng, người dùng) nằm dưới route /admin/*.
export default function AdminLayout() {
  const { user } = useAuth();

  // Khách hàng hoặc chưa đăng nhập -> về trang chủ; server cũng kiểm tra lại quyền.
  if (!user || !["admin", "staff"].includes(user.role)) {
    return <Navigate to="/" replace />;
  }
  const isAdmin = user.role === "admin";

  const links = [
    { to: "/admin", end: true, label: "Tổng quan" },
    { to: "/admin/products", label: "Sản phẩm" },
    { to: "/admin/orders", label: "Đơn hàng" },
    { to: "/admin/users", label: "Người dùng" },
  ];

  return (
    <div className="admin-shell">
      <aside className="admin-side">
        <div className="admin-side-head">
          <div className="admin-side-title">{isAdmin ? "Module quản trị" : "Khu vực nhân viên"}</div>
          <div className="admin-side-user">{user.email}</div>
        </div>
        <nav className="admin-side-nav">
          {links.map((l) => (
            <NavLink key={l.to} to={l.to} end={l.end} className="admin-side-link">
              {l.label}
            </NavLink>
          ))}
        </nav>
        <div className="admin-side-foot">
          <NavLink to="/" className="admin-side-link">
            ← Về trang khách
          </NavLink>
        </div>
      </aside>
      <section className="admin-content">
        <Outlet />
      </section>
    </div>
  );
}
