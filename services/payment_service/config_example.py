import os

# Điền 3 khóa của kênh PayOS vào chuỗi bên dưới hoặc đặt biến môi trường cùng tên.
PAYOS_CLIENT_ID = os.getenv("PAYOS_CLIENT_ID", "your-payos-client-id")
PAYOS_API_KEY = os.getenv("PAYOS_API_KEY", "your-payos-api-key")
PAYOS_CHECKSUM_KEY = os.getenv("PAYOS_CHECKSUM_KEY", "your-payos-checksum-key")

# Địa chỉ frontend đang chạy (PayOS đưa khách về đây sau khi thanh toán/hủy).
FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:3000/index.html")

ORDER_SERVICE_URL = os.getenv("ORDER_SERVICE_URL", "http://localhost:5003/api/orders")
JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY", "your-jwt-secret-key")
INTERNAL_API_KEY = os.getenv("INTERNAL_API_KEY", "your-internal-api-key")