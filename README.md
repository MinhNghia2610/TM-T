# TMĐT — Mini E-commerce

Dự án e-commerce mini gồm 3 phần:

```
tmdt/
├── server/     # API Node.js thuần (module http) + MongoDB (driver mongodb)
├── web/        # Web ReactJS (Vite + React Router) — khách hàng + module quản trị
└── mobile/     # Ứng dụng React Native (Expo)
```

## Chức năng

**Khách hàng (web + mobile):** xem sản phẩm theo danh mục, tìm kiếm, sắp xếp, chi tiết sản phẩm (kèm sản phẩm cùng danh mục), giỏ hàng, đặt hàng, thanh toán, xem đơn hàng của mình, đăng ký / đăng nhập.

**Quản trị viên (web):** module quản trị riêng — tổng quan số liệu (doanh thu 7 ngày, doanh thu theo danh mục, đơn gần đây), thêm / sửa / xoá sản phẩm kèm danh mục, quản lý đơn hàng (lọc trạng thái, cập nhật trạng thái), quản lý người dùng (cấp / thu hồi quyền admin).

**Danh mục sản phẩm:** 12 nhóm hàng (âm thanh, điện thoại, laptop, máy ảnh, đồng hồ, làm đẹp, thời trang, nhà cửa, gia dụng, thể thao, thiết bị số, gaming) + "Khác". Danh mục khai báo một lần ở `server/src/lib/danh-muc-san-pham.js`, được seed vào sản phẩm, trả về qua `/api/categories` và dùng chung cho web, mobile và module quản trị. Khi đặt hàng, danh mục được **snapshot vào từng dòng đơn** để báo cáo doanh thu vẫn đúng nếu sản phẩm bị xoá/đổi danh mục sau này.

**Thanh toán:** 5 phương thức (danh mục chung ở `server/src/routes/danh-muc-thanh-toan.js`):

| Mã | Phương thức | Ghi chú |
| -- | ----------- | ------- |
| `COD` | Thanh toán khi nhận hàng | Chưa chốt tiền, đơn chuyển sang "CHỜ GIAO HÀNG" |
| `VNPAY` | VNPay (ATM / QR / thẻ quốc tế) | **Cổng thật**: server tạo URL có chữ ký, đơn chỉ được ghi nhận đã trả khi callback hợp lệ |
| `CASH` | Tiền mặt | Mô phỏng: luôn thành công |
| `BANK_TRANSFER` | Chuyển khoản ngân hàng | Mô phỏng, có thông tin tài khoản nhận (VCB) |
| `CARD` | Thẻ (Visa/Master/NapAS) | Mô phỏng cổng thanh toán |

Gọi `POST /api/orders/:id/pay { method }` để trả tiền cho một đơn (chỉ chủ đơn, không thanh toán lặp — trả `409` nếu đơn đã trả). Với `VNPAY`, API trả `{ paymentUrl }` để client chuyển trình duyệt sang cổng; trả `503` nếu server chưa cấu hình VNPay.

### Cấu hình VNPay (sandbox)

Mã nguồn đã tích hợp sẵn luồng VNPay 2.1.0 (HMAC-SHA512); chỉ cần điền thông tin merchant, **không cần cài thêm thư viện**:

1. Đăng ký merchant sandbox tại <https://sandbox.vnpayment.vn/devreg/> và nhận `vnp_TmnCode` + `vnp_HashSecret`.
2. Điền vào `server/.env` (xem mẫu ở `.env.example`):

   ```bash
   VNPAY_TMN_CODE=XXXXXXXX
   VNPAY_HASH_SECRET=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
   VNPAY_PAY_URL=https://sandbox.vnpayment.vn/paymentv2/vpcpay.html
   VNPAY_RETURN_URL=http://localhost:3000/api/vnpay/return
   WEB_ORIGIN=http://localhost:5173
   ```

3. Khởi động lại server. Phương thức VNPay chỉ hiện khả dụng khi đã có đủ `VNPAY_TMN_CODE` và `VNPAY_HASH_SECRET`; nếu thiếu, nút bị mờ và API trả `503`.
4. Trên trang quản trị VNPay sandbox, khai báo **IPN URL** trỏ tới `https://<tên-miền-công-khai>/api/vnpay/ipn`. IPN là kênh xác nhận chính thức (server-to-server); khi chạy localhost, VNPay không gọi được IPN nên trang Return (cũng có chữ ký và kiểm tra số tiền) sẽ cập nhật đơn — có thể dùng ngrok/cloudflared để thử IPN.

Luồng xử lý:

1. `POST /api/orders/:id/pay { method: "VNPAY" }` → server ký và trả URL cổng thanh toán.
2. Khách trả tiền trên VNPay, trình duyệt quay về `VNPAY_RETURN_URL` (`/api/vnpay/return`) → server kiểm tra chữ ký + số tiền, cập nhật đơn rồi redirect sang `/payment/result?status=...` của web.
3. VNPay gọi `GET /api/vnpay/ipn` → server xác thực, cập nhật đơn (idempotent) và trả `{RspCode:"00"}`; các mã `01` (không thấy đơn), `02` (đã xác nhận), `04` (sai số tiền), `97` (sai chữ ký) theo quy ước VNPay.

Đơn VNPay lưu thêm `vnpay.transactionNo`, `vnpay.bankCode`, `vnpay.payDate` để đối soát. Số tiền gửi cổng luôn là `total × 100` và được kiểm tra lại khi callback; chữ ký sai hoặc số tiền lệch sẽ **không** đánh dấu đã trả.

## Yêu cầu

- Node.js 22+
- MongoDB đang chạy ở `localhost:27017` (cài local hoặc dùng MongoDB Atlas)

## 1. Chạy server

```bash
cd server
cp .env.example .env      # sửa TOKEN_SECRET thành chuỗi ngẫu nhiên của bạn
npm install
npm run seed              # 70 sản phẩm (có danh mục), 54 tài khoản và 60 đơn mẫu (không xoá dữ liệu thật)
npm start                 # chạy tại http://localhost:3000
```

## 2. Chạy web

```bash
cd web
npm install
npm run dev               # mở http://localhost:5173
```

Web gọi `/api/*` và Vite tự chuyển tiếp sang `http://localhost:3000` (xem `vite.config.js`).
Các lệnh khác: `npm run build` (build production vào `dist/`), `npm run lint` (oxlint).

## 3. Chạy mobile (Expo)

```bash
cd mobile
npm install
npx expo start            # quét mã QR bằng app Expo Go
```

Địa chỉ API lấy từ biến môi trường `EXPO_PUBLIC_API_URL` (mặc định `http://10.0.2.2:3000/api`). Chạy:

```bash
EXPO_PUBLIC_API_URL=http://192.168.1.10:3000/api npx expo start
```

hoặc sửa giá trị mặc định trong `mobile/src/api.js`:

| Môi trường                  | Giá trị BASE_URL                  |
| --------------------------- | --------------------------------- |
| Máy ảo Android              | `http://10.0.2.2:3000/api`        |
| Máy ảo iOS / web trong Expo | `http://localhost:3000/api`       |
| Điện thoại thật (Expo Go)   | `http://<IP-máy-tính>:3000/api`   |

## Tài khoản demo (tạo bởi `npm run seed`)

| Email | Mật khẩu | Quyền |
| ----- | -------- | ----- |
| `admin@tmdt.vn` | `admin123` | `admin` — vào module quản trị |
| `thanh@tmdt.vn` | `thanh123` | `user` (khách hàng) |
| `minh@tmdt.vn`  | `minh123`  | `user` (khách hàng) |
| `lan@tmdt.vn`   | `lan123`   | `user` (khách hàng) |
| `user01@tmdt.vn` … `user50@tmdt.vn` | `user123` | `user` (50 khách hàng bổ sung) |

Đây là **danh sách quyền gốc chuẩn** của hệ thống: chỉ `admin@tmdt.vn` là admin, các tài khoản còn lại đều là khách hàng. Quản trị viên có thể cấp quyền `staff` cho nhân viên trong trang "Người dùng".

## Module quản trị (web)

Web có **module quản lý riêng** tại `http://localhost:5173/admin`, tách bạch hoàn toàn khỏi giao diện khách hàng. Quản trị viên (`admin`) và nhân viên (`staff`) đều có thể mở khu vực này.

| Trang | Đường dẫn | Chức năng |
| ----- | --------- | --------- |
| Tổng quan  | `/admin`         | Admin và nhân viên xem số liệu, doanh thu, đơn theo trạng thái và sản phẩm bán chạy |
| Sản phẩm   | `/admin/products`| Admin và nhân viên thêm / sửa / xoá sản phẩm, gán danh mục, tìm kiếm và lọc |
| Đơn hàng   | `/admin/orders`  | Admin và nhân viên xem đơn, lọc và cập nhật trạng thái |
| Người dùng | `/admin/users`   | Admin quản lý quyền và xoá tài khoản; nhân viên chỉ xem danh sách, thông tin và đơn hàng gần đây. Xoá tài khoản không xoá lịch sử đơn |

- Nhân viên không thể đổi quyền hoặc xoá tài khoản; server từ chối các API này kể cả khi gọi trực tiếp. Admin cũng không thể tự đổi quyền hoặc tự xoá tài khoản.
- Guard giao diện nằm ở `web/src/admin/khung-quan-tri.jsx`; server kiểm tra quyền theo từng API (`401` nếu chưa đăng nhập, `403` nếu không đủ quyền).
- Server các API trả 404 khi không tìm thấy đối tượng, 400 khi trạng thái / quyền / dữ liệu không hợp lệ.
- Role nằm trong token nên sau khi thay đổi quyền, người dùng đó cần **đăng nhập lại**.

## API chính

| Method | Đường dẫn            | Mô tả                          | Quyền yêu cầu |
| ------ | -------------------- | ------------------------------ | ------------- |
| POST   | `/api/auth/register` | Đăng ký `{name,email,password}`| Không         |
| POST   | `/api/auth/login`    | Đăng nhập `{email,password}`   | Không         |
| GET    | `/api/products`      | Danh sách sản phẩm (`?search=`, `?category=`, `?sort=newest / price-asc / price-desc / name`, `?limit=`) | Không |
| GET    | `/api/products/:id`  | Chi tiết sản phẩm (kèm `categoryLabel`) | Không |
| GET    | `/api/products/:id/related` | Sản phẩm cùng danh mục (`?limit=`, mặc định 4) | Không |
| GET    | `/api/categories`    | Danh mục sản phẩm kèm số lượng  | Không         |
| GET    | `/api/orders/:id`    | Lấy 1 đơn của mình (cho trang thanh toán) | Đăng nhập |
| POST   | `/api/orders`        | Đặt hàng `{items:[{productId,qty}]}` | Đăng nhập |
| GET    | `/api/orders`        | Đơn hàng của tôi               | Đăng nhập     |
| POST   | `/api/orders/:id/pay`| Thanh toán `{method: "COD"|"VNPAY"|"CASH"|"BANK_TRANSFER"|"CARD"}`; VNPAY trả `paymentUrl` | Đăng nhập |
| GET    | `/api/payment-methods`| Danh mục phương thức thanh toán (kèm `available`) | Không       |
| GET    | `/api/vnpay/return`  | VNPay redirect trình duyệt về; xác thực rồi chuyển sang trang kết quả web | Không |
| GET    | `/api/vnpay/ipn`     | VNPay gọi server-to-server để xác nhận giao dịch | Không |
| GET    | `/api/admin/stats`   | Số liệu tổng quan              | Admin, nhân viên |
| GET    | `/api/admin/orders`  | Tất cả đơn hàng (kèm người mua)| Admin, nhân viên |
| PUT    | `/api/admin/orders/:id/status` | Cập nhật trạng thái đơn | Admin, nhân viên |
| GET    | `/api/admin/users`   | Danh sách người dùng           | Admin, nhân viên |
| GET    | `/api/admin/users/:id` | Thông tin người dùng và đơn hàng gần đây | Admin, nhân viên |
| PUT    | `/api/admin/users/:id/role` | Gán quyền user / staff / admin | Admin |
| DELETE | `/api/admin/users/:id` | Xoá tài khoản, giữ nguyên lịch sử đơn | Admin |
| POST   | `/api/products`      | Thêm sản phẩm (validate giá, URL ảnh, danh mục) | Admin, nhân viên |
| PUT    | `/api/products/:id`  | Sửa sản phẩm                   | Admin, nhân viên |
| DELETE | `/api/products/:id`  | Xoá sản phẩm                   | Admin, nhân viên |

Dữ liệu trả về: giá sản phẩm luôn lấy từ DB khi đặt hàng (không tin client); đơn của riêng mình (lọc theo `userId`); route `/api/orders/:id` chỉ chủ đơn xem được.

## Cấu trúc thư mục

```
server/
├── package.json            # chỉ 1 dependency: mongodb
├── .env / .env.example     # PORT, MONGODB_URI, DB_NAME, TOKEN_SECRET, VNPAY_*
└── src/
    ├── may-chu.js          # entry: http server, CORS, đọc body JSON, guard token (auth/admin), điều hướng route
    ├── cau-hinh.js         # đọc .env (nạp bằng --env-file)
    ├── co-so-du-lieu.js    # kết nối MongoDB
    ├── du-lieu-mau.js      # seed 70 sản phẩm + 54 tài khoản + 60 đơn mẫu (idempotent)
    ├── lib/                          # hàm tiện ích (giữ tên kỹ thuật):
    │   ├── http.js                   # sendJson, readBody
    │   ├── router.js                 # router mini (hỗ trợ :param)
    │   ├── danh-muc-san-pham.js      # danh mục sản phẩm dùng chung (slug, nhãn, icon)
    │   ├── vnpay.js                  # ký URL thanh toán + xác thực callback VNPay (HMAC-SHA512)
    │   └── auth.js                   # hash mật khẩu (scrypt + timingSafeEqual) + token HMAC-SHA256 (đính role, hết hạn 7 ngày)
    └── routes/                       # các tuyến API qua tiếng Việt:
        ├── tuyen-xac-thuc.js         # đăng ký / đăng nhập
        ├── tuyen-san-pham.js         # GET công khai + POST/PUT/DELETE cho admin
        ├── danh-muc-thanh-toan.js    # danh mục 5 phương thức (dùng chung server + client)
        ├── tuyen-don-hang.js         # đặt hàng, đơn của tôi, thanh toán, danh mục phương thức
        ├── tuyen-vnpay.js            # Return URL + IPN của VNPay (xác thực chữ ký, cập nhật đơn)
        └── tuyen-quan-tri.js         # stats, tất cả đơn, cập nhật trạng thái, danh sách người dùng, cấp quyền

web/
├── vite.config.js          # proxy /api/* -> localhost:3000
└── src/
    ├── diem-vao.jsx        # entry: BrowserRouter + providers (được index.html nạp)
    ├── Ung-dung.jsx        # định tuyến: trang khách + module quản trị /admin/*
    ├── api.js              # hàm gọi API (tự gắn Bearer token) + formatVND
    ├── danh-muc.js         # hook useCategories (cache danh mục dùng chung)
    ├── xac-thuc.jsx        # AuthContext (lưu user + token ở localStorage)
    ├── gio-hang.jsx        # CartContext (giỏ hàng ở localStorage)
    ├── components/
    │   ├── thanh-dieu-huong.jsx  # navbar khách hàng (hiện "Quản trị" nếu là admin)
    │   └── chan-trang.jsx        # footer: danh mục, lối tắt, liên hệ
    ├── pages/              # trang khách
    │   ├── trang-san-pham.jsx              trang-chi-tiet-san-pham.jsx
    │   ├── trang-gio-hang.jsx              trang-don-hang.jsx
    │   ├── trang-thanh-toan.jsx            # chọn phương thức; VNPay chuyển sang cổng
    │   ├── trang-ket-qua-vnpay.jsx         # kết quả sau khi VNPay redirect về
    │   └── trang-dang-nhap.jsx
    └── admin/              # MODULE QUẢN TRỊ (riêng biệt)
        ├── khung-quan-tri.jsx       # khung + guard chỉ admin được vào
        ├── trang-tong-quan.jsx      # /admin          — tổng quan số liệu
        ├── quan-ly-san-pham.jsx     # /admin/products — thêm / sửa / xoá
        ├── quan-ly-don-hang.jsx     # /admin/orders   — mọi đơn + đổi trạng thái
        └── quan-ly-nguoi-dung.jsx   # /admin/users    — cấp / thu hồi quyền

mobile/
├── Ung-dung.js             # điều hướng tab bằng state (không dùng navigation library)
└── src/
    ├── api.js              # hàm gọi API + BASE_URL (EXPO_PUBLIC_API_URL hoặc mặc định)
    ├── luu-tru.js          # StoreContext (đăng nhập + giỏ hàng, AsyncStorage)
    └── screens/            # man-hinh-san-pham, chi-tiet-san-pham, gio-hang, don-hang, thanh-toan, dang-nhap
```

## Ghi chú bảo mật

- CORS hiện mở `*` (tiện khi dev web + mobile); khi deploy nên giới hạn lại nguồn gọi.
- Mặc định `TOKEN_SECRET = "dev-secret"` — **phải** đổi trong `.env` khi chạy thật.
- Token tự ký bằng HMAC-SHA256 (không phải JWT chuẩn) đủ dùng cho demo; nếu mở rộng, cân nhắc dùng thư viện JWT.
- Route quản trị kiểm tra bảo mật **hai lần**: UI (khung-quan-tri.jsx) và server (role trong token) — UI guard không phải lớp bảo vệ duy nhất.
