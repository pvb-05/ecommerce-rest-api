import time
import uuid
import requests
from flask import Flask, request, jsonify
from flask_jwt_extended import JWTManager, jwt_required, get_jwt_identity, get_jwt
from payos import PayOS
from payos.types import CreatePaymentLinkRequest
import services.payment_service.config as config
import services.payment_service.database as db

app = Flask(__name__)
app.config["JWT_SECRET_KEY"] = config.JWT_SECRET_KEY

jwt = JWTManager(app)
db.init()


def get_payos_client():
    if not config.PAYOS_CLIENT_ID or not config.PAYOS_API_KEY or not config.PAYOS_CHECKSUM_KEY:
        return None
    return PayOS(
        client_id=config.PAYOS_CLIENT_ID,
        api_key=config.PAYOS_API_KEY,
        checksum_key=config.PAYOS_CHECKSUM_KEY,
    )


def has_order_access(payment_row):
    user_id = get_jwt_identity()
    role = get_jwt().get("role")
    return role == "ADMIN" or str(payment_row["user_id"]) == str(user_id)


def sync_order_paid(order_id):
    try:
        requests.patch(
            f"{config.ORDER_SERVICE_URL}/{order_id}/payment-status",
            json={"payment_status": "PAID"},
            headers={"X-Internal-Key": config.INTERNAL_API_KEY},
            timeout=5,
        )
    except requests.exceptions.RequestException:
        pass


# 1. Tạo bản ghi thanh toán (API nội bộ được gọi từ Order Service)
@app.route("/api/payments", methods=["POST"])
def process_payment():
    if request.headers.get("X-Internal-Key") != config.INTERNAL_API_KEY:
        return jsonify({"error": "Truy cập nội bộ không hợp lệ"}), 403

    data = request.get_json(silent=True) or {}
    order_id = data.get("order_id")
    user_id = data.get("user_id")
    method = (data.get("method") or "COD").strip().upper()

    try:
        amount = float(data.get("amount"))
    except (TypeError, ValueError):
        return jsonify({"error": "Số tiền thanh toán không hợp lệ"}), 400

    if not order_id or not user_id or amount <= 0:
        return jsonify({"error": "Thông tin thanh toán không hợp lệ"}), 400

    if method not in ["COD", "BANKING"]:
        return jsonify({"error": "Phương thức thanh toán không hợp lệ"}), 400

    status = "PENDING"
    transaction_code = "BAC-" + uuid.uuid4().hex[:8].upper()

    conn = db.connect()
    try:
        cursor = conn.cursor()
        cursor.execute(
            """INSERT INTO payments
            (order_id, user_id, amount, method, status, transaction_code)
            VALUES (?, ?, ?, ?, ?, ?)""",
            (order_id, str(user_id), amount, method, status, transaction_code)
        )
        conn.commit()
        return jsonify({
            "message": "Khởi tạo thanh toán thành công",
            "payment_id": cursor.lastrowid,
            "status": status,
            "transaction_code": transaction_code,
        }), 201
    finally:
        conn.close()


# 2. Tạo link & mã QR payOS cho đơn hàng BANKING
@app.route("/api/payments/create-payos", methods=["POST"])
@jwt_required()
def create_payos_link():
    data = request.get_json(silent=True) or {}
    order_id = data.get("order_id")

    if not order_id:
        return jsonify({"error": "Thiếu mã đơn hàng"}), 400

    conn = db.connect()
    try:
        payment = conn.execute("SELECT * FROM payments WHERE order_id = ?", (order_id,)).fetchone()
        if not payment:
            return jsonify({"error": "Không tìm thấy giao dịch"}), 404

        if not has_order_access(payment):
            return jsonify({"error": "Bạn không có quyền thao tác giao dịch này"}), 403

        if payment["method"] != "BANKING":
            return jsonify({"error": "Đơn hàng này thanh toán COD, không hỗ trợ tạo QR payOS"}), 400

        if payment["status"] == "PAID":
            return jsonify({"error": "Giao dịch này đã được thanh toán"}), 400

        payos_client = get_payos_client()
        if not payos_client:
            return jsonify({"error": "Chưa cấu hình khóa payOS trên máy chủ"}), 500

        order_code = int(f"{order_id}{int(time.time()) % 100000}")
        return_url = f"{config.FRONTEND_URL}?payos_order_id={order_id}"

        payment_data = CreatePaymentLinkRequest(
            order_code=order_code,
            amount=int(round(payment["amount"])),
            description=f"Don hang #{order_id}",
            return_url=return_url,
            cancel_url=return_url,
        )

        res = payos_client.payment_requests.create(payment_data=payment_data)
        conn.execute(
            "UPDATE payments SET transaction_code = ?, checkout_url = ? WHERE id = ?",
            (str(order_code), res.checkout_url, payment["id"])
        )
        conn.commit()

        return jsonify({
            "order_code": order_code,
            "qr_code": res.qr_code,
            "checkout_url": res.checkout_url,
        }), 200
    except Exception as e:
        return jsonify({"error": f"Lỗi payOS: {str(e)}"}), 500
    finally:
        conn.close()


# 3. Kiểm tra trạng thái giao dịch từ payOS & cập nhật PAID
@app.route("/api/payments/check/<int:order_id>", methods=["GET"])
@jwt_required()
def check_payos_status(order_id):
    conn = db.connect()
    try:
        payment = conn.execute("SELECT * FROM payments WHERE order_id = ?", (order_id,)).fetchone()
        if not payment:
            return jsonify({"error": "Không tìm thấy giao dịch"}), 404

        if not has_order_access(payment):
            return jsonify({"error": "Bạn không có quyền xem giao dịch này"}), 403

        if payment["status"] == "PAID":
            return jsonify({"status": "PAID"}), 200

        if payment["method"] != "BANKING":
            return jsonify({"status": payment["status"]}), 200

        tx_code = str(payment["transaction_code"] or "")
        if not tx_code.isdigit():
            return jsonify({"status": payment["status"], "message": "Chưa tạo liên kết thanh toán payOS"}), 200

        payos_client = get_payos_client()
        if not payos_client:
            return jsonify({"error": "Chưa cấu hình khóa payOS trên máy chủ"}), 500

        info = payos_client.payment_requests.get(int(tx_code))
        if info.status == "PAID":
            conn.execute("UPDATE payments SET status = 'PAID' WHERE id = ?", (payment["id"],))
            conn.commit()
            sync_order_paid(order_id)
            return jsonify({"status": "PAID"}), 200

        return jsonify({"status": info.status}), 200
    except Exception as e:
        return jsonify({"error": str(e)}), 500
    finally:
        conn.close()


# 4. Tra cứu thanh toán theo đơn hàng
@app.route("/api/payments/order/<int:order_id>", methods=["GET"])
@jwt_required()
def get_payment_by_order(order_id):
    conn = db.connect()
    try:
        payment = conn.execute("SELECT * FROM payments WHERE order_id = ?", (order_id,)).fetchone()
        if not payment:
            return jsonify({"error": "Không tìm thấy giao dịch"}), 404

        if not has_order_access(payment):
            return jsonify({"error": "Bạn không có quyền xem giao dịch này"}), 403

        return jsonify({"payment": dict(payment)}), 200
    finally:
        conn.close()


# 5. Xác nhận đã thu tiền (dành cho ADMIN với đơn COD hoặc xác nhận thủ công)
@app.route("/api/payments/order/<int:order_id>/mark-paid", methods=["PATCH"])
@jwt_required()
def mark_payment_paid(order_id):
    if get_jwt().get("role") != "ADMIN":
        return jsonify({"error": "Chỉ quản trị viên mới có quyền xác nhận thanh toán"}), 403

    conn = db.connect()
    try:
        payment = conn.execute("SELECT * FROM payments WHERE order_id = ?", (order_id,)).fetchone()
        if not payment:
            return jsonify({"error": "Không tìm thấy giao dịch"}), 404

        conn.execute("UPDATE payments SET status = 'PAID' WHERE id = ?", (payment["id"],))
        conn.commit()
        sync_order_paid(order_id)
        return jsonify({"message": f"Đã xác nhận thanh toán cho đơn #{order_id}"}), 200
    finally:
        conn.close()


if __name__ == "__main__":
    app.run(port=5004, debug=True)
