# RoxyMart - E-Commerce REST API

## Tổng quan

RoxyMart là nền tảng thương mại điện tử hướng dịch vụ được xây dựng với API Gateway sử dụng Python Flask, bốn microservice backend độc lập và giao diện web cửa hàng. Dự án giải quyết bài toán tách biệt các nghiệp vụ cốt lõi—xác thực người dùng, danh mục sản phẩm, xử lý đơn hàng và thanh toán—thành từng dịch vụ riêng biệt với cơ sở dữ liệu SQLite độc lập, đồng thời cung cấp một REST API và giao diện mua sắm thống nhất.

## Tính năng chính

- **Xác thực & Phân quyền (RBAC)**: Đăng ký tài khoản, đăng nhập bằng JWT, xem và cập nhật thông tin cá nhân, đổi mật khẩu với hai vai trò `CUSTOMER` và `ADMIN`.
- **Quản lý danh mục sản phẩm**: Hiển thị danh sách sản phẩm hỗ trợ lọc theo danh mục, tìm kiếm theo từ khóa, sắp xếp và phân trang; hỗ trợ quản trị viên thêm, sửa, xóa sản phẩm và quản lý tồn kho.
- **Xử lý đơn hàng & Hoàn kho bù trừ**: Quy trình tạo đơn hàng xác thực giá bán, giữ và trừ tồn kho thông qua Product Service, khởi tạo giao dịch thanh toán, đồng thời tự động hoàn lại tồn kho nếu khởi tạo thanh toán thất bại hoặc đơn hàng bị hủy.
- **Theo dõi & Vòng đời đơn hàng**: Khách hàng có thể xem lịch sử đơn hàng và tự hủy đơn khi đủ điều kiện; quản trị viên quản lý chuyển đổi trạng thái đơn hàng (`PENDING`, `CONFIRMED`, `SHIPPING`, `COMPLETED`, `CANCELLED`).
- **Thanh toán & Tích hợp QR PayOS**: Hỗ trợ thanh toán khi nhận hàng (`COD`) và chuyển khoản ngân hàng (`BANKING`) thông qua liên kết/mã QR PayOS, kiểm tra trạng thái giao dịch trực tiếp và cho phép quản trị viên xác nhận đã thu tiền thủ công.
- **Giao diện Web Storefront**: Giao diện bán hàng một trang (SPA) giao tiếp hoàn toàn thông qua API Gateway.

## Công nghệ sử dụng

- **Frontend**: HTML, Tailwind CSS (CDN), Vanilla JavaScript, Font Awesome
- **Backend**: Python, Flask, Flask-CORS, Flask-JWT-Extended, Requests
- **Database**: SQLite (mỗi microservice quản lý một cơ sở dữ liệu riêng)
- **Tích hợp thanh toán**: PayOS Python SDK (`payos`)

## Kiến trúc hệ thống

Mọi request từ giao diện web đều đi qua một điểm truy cập duy nhất là API Gateway tại cổng `5000`. Gateway điều hướng yêu cầu đến từng microservice tương ứng và chặn các endpoint nội bộ không cho phép truy cập từ bên ngoài. Các service giao tiếp nội bộ qua HTTP bằng header `X-Internal-Key` để trừ/hoàn tồn kho và đồng bộ trạng thái thanh toán.

```mermaid
flowchart LR
    FE[Web Storefront] -->|HTTP /api/*| GW[API Gateway :5000]
    GW -->|/api/auth/*| AUTH[Auth Service :5001]
    GW -->|/api/products/*| PROD[Product Service :5002]
    GW -->|/api/orders/*| ORD[Order Service :5003]
    GW -->|/api/payments/*| PAY[Payment Service :5004]

    AUTH --> DB1[(users.db)]
    PROD --> DB2[(products.db)]
    ORD --> DB3[(orders.db)]
    PAY --> DB4[(payments.db)]

    ORD -->|Nội bộ: trừ/hoàn tồn kho| PROD
    ORD -->|Nội bộ: khởi tạo thanh toán| PAY
    PAY -->|Nội bộ: đồng bộ trạng thái| ORD
    PAY -->|Tạo & kiểm tra QR| PAYOS[PayOS API]
```

## Cấu trúc dự án

```text
ecommerce-rest-api/
├── api_gateway/
│   └── app.py                  # API Gateway thống nhất (cổng 5000)
├── frontends/
│   ├── css/style.css           # CSS tùy chỉnh cho giao diện cửa hàng
│   ├── js/
│   │   ├── api.js              # Module gọi REST API qua API Gateway
│   │   └── app.js              # Logic xử lý giao diện cửa hàng
│   ├── templates/index.html    # Trang chính của giao diện web
│   └── logo.png
├── services/
│   ├── auth_service/
│   │   ├── app.py              # Dịch vụ xác thực & hồ sơ người dùng (cổng 5001)
│   │   └── database.py         # Khởi tạo SQLite & tài khoản admin mặc định
│   ├── product_service/
│   │   ├── app.py              # Dịch vụ sản phẩm & tồn kho (cổng 5002)
│   │   ├── database.py         # Khởi tạo schema SQLite
│   │   └── seed_data.py        # Script tạo dữ liệu sản phẩm mẫu
│   ├── order_service/
│   │   ├── app.py              # Dịch vụ quản lý & điều phối đơn hàng (cổng 5003)
│   │   └── database.py         # Khởi tạo schema SQLite
│   └── payment_service/
│       ├── app.py              # Dịch vụ thanh toán & tích hợp PayOS (cổng 5004)
│       ├── config.py           # Cấu hình biến môi trường Payment Service
│       ├── database.py         # Khởi tạo schema SQLite
│       └── README.md           # Ghi chú tích hợp thanh toán PayOS
└── requirements.txt            # Danh sách thư viện Python
```

## Hướng dẫn cài đặt và chạy dự án

### Yêu cầu môi trường

- Python 3.x và `pip`
- Tài khoản và thông tin kênh thanh toán PayOS (chỉ cần thiết khi sử dụng phương thức thanh toán QR `BANKING`)

### Cài đặt

1. Tải mã nguồn và di chuyển vào thư mục gốc của dự án:

   ```bash
   git clone <repository-url>
   cd ecommerce-rest-api
   ```

2. Tạo và kích hoạt môi trường ảo (khuyến nghị), sau đó cài đặt các thư viện phụ thuộc:

   ```bash
   python -m venv .venv
   # Windows PowerShell
   .\.venv\Scripts\Activate.ps1
   # Linux/macOS
   source .venv/bin/activate

   pip install -r requirements.txt
   ```

### Cấu hình

Các service đọc cấu hình từ biến môi trường với giá trị mặc định phục vụ phát triển cục bộ. Có thể thiết lập các biến môi trường sau trước khi khởi chạy nếu cần tùy chỉnh:

| Biến môi trường | Mô tả | Giá trị mặc định |
|---|---|---|
| `JWT_SECRET_KEY` | Khóa bí mật dùng chung giữa các service để ký và xác thực JWT token | Cấu hình trong mã nguồn service |
| `INTERNAL_API_KEY` | Khóa xác thực nội bộ (`X-Internal-Key`) cho giao tiếp giữa các service | Cấu hình trong mã nguồn service |
| `AUTH_SERVICE_URL` | URL gốc của Auth Service dùng cho API Gateway | `http://localhost:5001` |
| `PRODUCT_SERVICE_URL` | URL của Product Service | `http://localhost:5002` (Gateway) / `http://localhost:5002/api/products` (Order Service) |
| `ORDER_SERVICE_URL` | URL của Order Service | `http://localhost:5003` (Gateway) / `http://localhost:5003/api/orders` (Payment Service) |
| `PAYMENT_SERVICE_URL` | URL của Payment Service | `http://localhost:5004` (Gateway) / `http://localhost:5004/api/payments` (Order Service) |
| `PAYOS_CLIENT_ID` | Client ID của kênh thanh toán PayOS | Cấu hình trong `services/payment_service/config.py` |
| `PAYOS_API_KEY` | API Key của kênh thanh toán PayOS | Cấu hình trong `services/payment_service/config.py` |
| `PAYOS_CHECKSUM_KEY` | Checksum Key của kênh thanh toán PayOS | Cấu hình trong `services/payment_service/config.py` |
| `FRONTEND_URL` | URL chuyển hướng về cửa hàng sau khi thanh toán/hủy trên PayOS | `http://localhost:3000/index.html` |

> **Lưu ý bảo mật**: Cần thay thế các khóa mặc định trong `services/payment_service/config.py` và các tệp `app.py` bằng biến môi trường riêng trước khi triển khai ngoài môi trường phát triển cục bộ.

### Khởi chạy ứng dụng

Mở các cửa sổ terminal riêng biệt tại thư mục gốc của dự án (đã kích hoạt môi trường ảo) và chạy từng microservice dưới dạng Python module:

1. **Auth Service (cổng 5001)**:

   ```bash
   python -m services.auth_service.app
   ```

2. **Product Service (cổng 5002)**:

   ```bash
   python -m services.product_service.app
   ```

3. **Order Service (cổng 5003)**:

   ```bash
   python -m services.order_service.app
   ```

4. **Payment Service (cổng 5004)**:

   ```bash
   python -m services.payment_service.app
   ```

5. **API Gateway (cổng 5000)**:

   ```bash
   python api_gateway/app.py
   ```

6. **Web Storefront**:

   Phục vụ thư mục `frontends` bằng một HTTP server tĩnh (ví dụ `http.server` của Python hoặc VS Code Live Server):

   ```bash
   python -m http.server 3000 --directory frontends
   ```

   Sau đó truy cập `http://localhost:3000/templates/index.html` trên trình duyệt (điều chỉnh `FRONTEND_URL` nếu sử dụng cổng hoặc đường dẫn khác).

## Hướng dẫn sử dụng

1. **Mua sắm & Đặt hàng**: Mở giao diện cửa hàng trên trình duyệt, tìm kiếm hoặc lọc sản phẩm, thêm vào giỏ hàng và đăng ký hoặc đăng nhập để đặt hàng.
2. **Phương thức thanh toán**:
   - **COD**: Đơn hàng được chuyển ngay sang trạng thái `CONFIRMED` và có thể được quản trị viên xác nhận đã thanh toán sau khi thu tiền.
   - **BANKING (QR PayOS)**: Tạo liên kết thanh toán và mã QR PayOS. Sau khi quét mã thanh toán, sử dụng chức năng kiểm tra thanh toán trên giao diện để đối soát với PayOS và cập nhật trạng thái đơn hàng.
3. **Tài khoản quản trị viên (Admin)**: Trong lần khởi chạy đầu tiên, `services/auth_service/database.py` tự động tạo tài khoản quản trị mặc định:
   - **Email**: `admin@shop.com`
   - **Mật khẩu**: `123456`

## Tài liệu API

Tất cả các endpoint công khai đều được gọi thông qua API Gateway tại `http://localhost:5000`. Các endpoint yêu cầu xác thực cần truyền header `Authorization: Bearer <access_token>`.

### Authentication (`/api/auth`)

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/auth/register` | Đăng ký tài khoản khách hàng mới |
| `POST` | `/api/auth/login` | Đăng nhập và nhận JWT access token |
| `GET` | `/api/auth/profile` | Lấy thông tin cá nhân của người dùng hiện tại (Yêu cầu đăng nhập) |
| `PUT` | `/api/auth/profile` | Cập nhật họ tên hoặc đổi mật khẩu (Yêu cầu đăng nhập) |

### Products (`/api/products`)

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/products` | Lấy danh sách sản phẩm theo `category`, `search`, `sort`, `page`, `limit` |
| `GET` | `/api/products/<product_id>` | Xem chi tiết một sản phẩm |
| `POST` | `/api/products` | Thêm sản phẩm mới (Chỉ Admin) |
| `PUT` | `/api/products/<product_id>` | Cập nhật thông tin sản phẩm (Chỉ Admin) |
| `DELETE` | `/api/products/<product_id>` | Xóa sản phẩm (Chỉ Admin) |

### Orders (`/api/orders`)

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/orders` | Tạo đơn hàng mới, trừ tồn kho và khởi tạo thanh toán (Yêu cầu đăng nhập) |
| `GET` | `/api/orders` | Lấy danh sách đơn hàng (Khách hàng xem đơn của mình, Admin xem tất cả) |
| `GET` | `/api/orders/<order_id>` | Xem chi tiết đơn hàng (Chủ đơn hoặc Admin) |
| `PATCH` | `/api/orders/<order_id>/cancel` | Hủy đơn hàng hợp lệ và hoàn lại tồn kho (Chủ đơn hoặc Admin) |
| `PATCH` | `/api/orders/<order_id>/status` | Cập nhật trạng thái đơn hàng (`CONFIRMED`, `SHIPPING`, `COMPLETED`, `CANCELLED`) (Chỉ Admin) |

### Payments (`/api/payments`)

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/payments/create-payos` | Tạo liên kết và mã QR PayOS cho đơn hàng `BANKING` (Chủ đơn hoặc Admin) |
| `GET` | `/api/payments/check/<order_id>` | Kiểm tra trạng thái giao dịch từ PayOS và đồng bộ `PAID` về Order Service (Chủ đơn hoặc Admin) |
| `GET` | `/api/payments/order/<order_id>` | Tra cứu thông tin thanh toán theo mã đơn hàng (Chủ đơn hoặc Admin) |
| `PATCH` | `/api/payments/order/<order_id>/mark-paid` | Xác nhận đã thanh toán thủ công cho đơn hàng (Chỉ Admin) |

> **Ghi chú**: Các endpoint nội bộ (`/api/products/reduce-stock`, `/api/products/restore-stock`, `POST /api/payments` và `/api/orders/<order_id>/payment-status`) bị chặn tại API Gateway (`403 Forbidden`) và chỉ dành cho giao tiếp giữa các service.

## Đóng góp

- **Phan Văn Bắc** — `hello.bacphan@gmail.com`
