# Thanh toán QR PayOS

## 1. Điền cấu hình

Mở `payment_service/config.py`, điền vào ba chuỗi rỗng:

```python
PAYOS_CLIENT_ID = os.getenv("PAYOS_CLIENT_ID", "CLIENT_ID_CUA_BAN")
PAYOS_API_KEY = os.getenv("PAYOS_API_KEY", "API_KEY_CUA_BAN")
PAYOS_CHECKSUM_KEY = os.getenv("PAYOS_CHECKSUM_KEY", "CHECKSUM_KEY_CUA_BAN")
```

Lấy các khóa từ kênh thanh toán trên https://my.payos.vn.
Nếu đã đặt biến môi trường cùng tên, chương trình ưu tiên biến môi trường.
Không điền các khóa vào JavaScript/HTML và không chia sẻ tệp chứa khóa thật.

Đổi `FRONTEND_URL` trong cùng tệp thành URL bạn dùng để mở trang bán hàng.
Ví dụ: `http://localhost:5500/frontend/index.html` nếu dùng Live Server
từ thư mục gốc dự án, hoặc `http://localhost:5500/index.html` nếu mở riêng frontend.
Đây là nơi khách quay về sau thanh toán/hủy, không phải URL nhận webhook.

## 2. Cài thư viện và chạy

Chạy từ thư mục gốc dự án, trong môi trường Python đang dùng:

```powershell
python -m pip install -r payment_service/requirements.txt
python payment_service/app.py
```

Các service khác và frontend chạy như trước. Payment Service dùng cổng 5004;
frontend vẫn gọi API Gateway cổng 5000. Database tự bổ sung cột `checkout_url`
khi Payment Service khởi động, giữ dữ liệu cũ.

## 3. Sử dụng

1. Đăng nhập, chọn sản phẩm và chọn **Quét QR PayOS** khi đặt hàng.
2. Bấm **Mở mã QR trên PayOS**, quét QR bằng ứng dụng ngân hàng.
3. Quay lại cửa hàng, bấm **Kiểm tra thanh toán** để cập nhật.
   Khi PayOS chuyển về cửa hàng, trang cũng tự kiểm tra một lần.
4. Có thể mở lại QR/kiểm tra từ **Lịch sử đơn hàng**.

**Webhook URL: không sử dụng, không cần điền.** Bản này hỏi trực tiếp PayOS
khi khách kiểm tra, nên chạy local được mà không cần public backend/tunnel.
Không có tác vụ đồng bộ nền khi khách đã đóng trang; trạng thái sẽ cập nhật
khi mở lại và kiểm tra. Nếu đã chuyển tiền mà chưa kiểm tra được, hãy kiểm tra
lại giao dịch cũ, không tạo đơn mới hoặc chuyển tiền lần nữa.

Trạng thái thanh toán (`PENDING`, `PAID`, `CANCELLED`...) lưu trong Payment Service,
độc lập trạng thái xử lý đơn hàng. Order Service hiện có vẫn xác nhận đơn ngay
sau khi tạo giao dịch. Hủy trên PayOS chỉ hủy thanh toán, không tự hủy đơn/hoàn kho.
Các giao dịch BANKING cũ trước tích hợp không có QR PayOS.

Chỉ sửa/thêm tệp trong `payment_service` và `frontend`.
Tài liệu SDK: https://payos.vn/docs/sdks/back-end/python/
