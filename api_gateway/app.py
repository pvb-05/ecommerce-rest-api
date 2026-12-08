import os
from flask import Flask, request, jsonify, Response
from flask_cors import CORS
import requests

app = Flask(__name__)
CORS(app)

# Danh sách các Service
SERVICES = {
    "auth": os.getenv("AUTH_SERVICE_URL", "http://localhost:5001"),
    "products": os.getenv("PRODUCT_SERVICE_URL", "http://localhost:5002"),
    "orders": os.getenv("ORDER_SERVICE_URL", "http://localhost:5003"),
    "payments": os.getenv("PAYMENT_SERVICE_URL", "http://localhost:5004"),
}

# Các route nội bộ chỉ dành cho giao tiếp giữa các service, không cho phép gọi từ bên ngoài qua Gateway
INTERNAL_BLOCKED_ROUTES = {
    ("products", "reduce-stock"),
    ("products", "restore-stock"),
}


# Chuyển tiếp yêu cầu đến Service
@app.route("/api/<service>", methods=["GET", "POST", "PUT", "PATCH", "DELETE"])
@app.route("/api/<service>/<path:path>", methods=["GET", "POST", "PUT", "PATCH", "DELETE"])
def gateway(service, path=""):
    if service not in SERVICES:
        return jsonify({"error": "Dịch vụ không tồn tại"}), 404

    normalized_path = path.strip("/")
    if (service, normalized_path) in INTERNAL_BLOCKED_ROUTES or (
        service == "payments" and normalized_path == "" and request.method == "POST"
    ) or (
        service == "orders" and normalized_path.endswith("/payment-status")
    ):
        return jsonify({"error": "Không có quyền truy cập endpoint nội bộ"}), 403

    url = f"{SERVICES[service]}/api/{service}"
    if path:
        url += f"/{path}"

    try:
        response = requests.request(
            method=request.method,
            url=url,
            params=request.args,
            data=request.get_data(),
            headers={
                "Content-Type": request.headers.get("Content-Type", "application/json"),
                "Authorization": request.headers.get("Authorization", ""),
            },
            timeout=15,
        )

        return Response(
            response.content,
            status=response.status_code,
            content_type=response.headers.get("Content-Type", "application/json"),
        )

    except requests.exceptions.RequestException:
        return jsonify({"error": "Không thể kết nối đến dịch vụ"}), 503


if __name__ == "__main__":
    app.run(port=5000, debug=True)
