import os
import requests
from flask import Flask, request, jsonify
from flask_jwt_extended import JWTManager, jwt_required, get_jwt_identity, get_jwt
import services.order_service.database as db

app = Flask(__name__)
app.config["JWT_SECRET_KEY"] = os.getenv("JWT_SECRET_KEY", "15112005")
INTERNAL_API_KEY = os.getenv("INTERNAL_API_KEY", "roxymart-internal-key")

jwt = JWTManager(app)
db.init()

PRODUCT_SERVICE_URL = os.getenv("PRODUCT_SERVICE_URL", "http://localhost:5002/api/products")
PAYMENT_SERVICE_URL = os.getenv("PAYMENT_SERVICE_URL", "http://localhost:5004/api/payments")

ALLOWED_TRANSITIONS = {
    "PENDING": {"CONFIRMED", "CANCELLED"},
    "CONFIRMED": {"SHIPPING", "CANCELLED"},
    "SHIPPING": {"COMPLETED", "CANCELLED"},
    "COMPLETED": set(),
    "CANCELLED": set(),
}


def internal_headers():
    return {"X-Internal-Key": INTERNAL_API_KEY}


def safe_restore_stock(items):
    try:
        resp = requests.patch(
            f"{PRODUCT_SERVICE_URL}/restore-stock",
            json={"items": items},
            headers=internal_headers(),
            timeout=5,
        )
        return resp.status_code == 200
    except requests.exceptions.RequestException:
        return False


# Tạo đơn hàng mới
@app.route("/api/orders", methods=["POST"])
@jwt_required()
def create_order():
    user_id = get_jwt_identity()
    data = request.get_json(silent=True) or {}

    customer_name = (data.get("customer_name") or "").strip()
    customer_phone = (data.get("customer_phone") or "").strip()
    shipping_address = (data.get("shipping_address") or "").strip()
    payment_method = (data.get("payment_method") or "COD").strip().upper()
    items = data.get("items", [])

    if not customer_name or not shipping_address or not isinstance(items, list) or not items:
        return jsonify({"error": "Vui lòng nhập đầy đủ thông tin đơn hàng"}), 400

    if payment_method not in ["COD", "BANKING"]:
        return jsonify({"error": "Phương thức thanh toán không hợp lệ"}), 400

    # 1. Gọi Product Service để kiểm tra giá & trừ tồn kho
    try:
        stock_resp = requests.patch(
            f"{PRODUCT_SERVICE_URL}/reduce-stock",
            json={"items": items},
            headers=internal_headers(),
            timeout=5,
        )
    except requests.exceptions.RequestException:
        return jsonify({"error": "Không thể kết nối tới Product Service"}), 503

    if stock_resp.status_code != 200:
        try:
            return jsonify(stock_resp.json()), stock_resp.status_code
        except ValueError:
            return jsonify({"error": "Lỗi từ Product Service"}), stock_resp.status_code

    verified_items = stock_resp.json()["items"]
    total_amount = sum(item["price"] * item["quantity"] for item in verified_items)

    # 2. Lưu đơn hàng vào orders.db với trạng thái PENDING
    conn = db.connect()
    try:
        cursor = conn.cursor()
        cursor.execute(
            """INSERT INTO orders (user_id, customer_name, customer_phone, shipping_address, total_amount, payment_method, payment_status, status)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
            (user_id, customer_name, customer_phone, shipping_address, total_amount, payment_method, "PENDING", "PENDING")
        )
        order_id = cursor.lastrowid

        for item in verified_items:
            cursor.execute(
                """INSERT INTO order_items (order_id, product_id, product_name, price, quantity)
                   VALUES (?, ?, ?, ?, ?)""",
                (order_id, item["product_id"], item["product_name"], item["price"], item["quantity"])
            )
        conn.commit()
    except Exception as e:
        conn.rollback()
        conn.close()
        safe_restore_stock(verified_items)
        return jsonify({"error": f"Không thể lưu đơn hàng: {str(e)}"}), 500

    # 3. Gọi Payment Service để khởi tạo giao dịch
    payment_success = False
    payment_info = {}
    try:
        pay_resp = requests.post(
            PAYMENT_SERVICE_URL,
            json={
                "order_id": order_id,
                "user_id": user_id,
                "amount": total_amount,
                "method": payment_method,
            },
            headers=internal_headers(),
            timeout=5,
        )
        payment_info = pay_resp.json()
        if pay_resp.status_code == 201:
            payment_success = True
    except requests.exceptions.RequestException:
        payment_info = {"error": "Payment Service không phản hồi"}
    except ValueError:
        payment_info = {"error": "Phản hồi Payment Service không hợp lệ"}

    # 4. Cập nhật trạng thái đơn hoặc thực hiện hoàn kho bù trừ
    try:
        if payment_success:
            # COD xác nhận ngay để giao; BANKING giữ PENDING cho đến khi thanh toán PAID
            initial_order_status = "CONFIRMED" if payment_method == "COD" else "PENDING"
            cursor.execute("UPDATE orders SET status = ? WHERE id = ?", (initial_order_status, order_id))
            conn.commit()
            return jsonify({
                "message": "Đặt hàng thành công",
                "order_id": order_id,
                "total_amount": total_amount,
                "status": initial_order_status,
                "payment_status": "PENDING",
                "payment": payment_info,
            }), 201
        else:
            cursor.execute("UPDATE orders SET status = 'CANCELLED' WHERE id = ?", (order_id,))
            conn.commit()
            restored = safe_restore_stock(verified_items)
            msg = (
                "Đặt hàng thất bại do lỗi thanh toán, hệ thống đã hoàn lại tồn kho"
                if restored
                else "Đặt hàng thất bại do lỗi thanh toán (cảnh báo: chưa hoàn kho được tự động)"
            )
            return jsonify({
                "error": msg,
                "order_id": order_id,
                "payment_detail": payment_info,
            }), 400
    finally:
        conn.close()


# Lấy danh sách đơn hàng (Khách xem đơn của mình, Admin xem tất cả)
@app.route("/api/orders", methods=["GET"])
@jwt_required()
def get_orders():
    user_id = get_jwt_identity()
    role = get_jwt().get("role")

    conn = db.connect()
    try:
        if role == "ADMIN":
            orders = conn.execute("SELECT * FROM orders ORDER BY id DESC").fetchall()
        elif role == "CUSTOMER":
            orders = conn.execute(
                "SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC", (user_id,)
            ).fetchall()
        else:
            return jsonify({"error": "Vai trò không hợp lệ"}), 403

        result = []
        for o in orders:
            order_dict = dict(o)
            items = conn.execute(
                "SELECT * FROM order_items WHERE order_id = ?", (o["id"],)
            ).fetchall()
            order_dict["items"] = [dict(i) for i in items]
            result.append(order_dict)

        return jsonify({"orders": result}), 200
    finally:
        conn.close()


# Xem chi tiết 1 đơn hàng
@app.route("/api/orders/<int:order_id>", methods=["GET"])
@jwt_required()
def get_order_detail(order_id):
    user_id = get_jwt_identity()
    role = get_jwt().get("role")

    conn = db.connect()
    try:
        order = conn.execute("SELECT * FROM orders WHERE id = ?", (order_id,)).fetchone()
        if not order:
            return jsonify({"error": "Không tìm thấy đơn hàng"}), 404

        if role != "ADMIN" and str(order["user_id"]) != str(user_id):
            return jsonify({"error": "Bạn không có quyền xem đơn hàng này"}), 403

        order_dict = dict(order)
        items = conn.execute("SELECT * FROM order_items WHERE order_id = ?", (order_id,)).fetchall()
        order_dict["items"] = [dict(i) for i in items]
        return jsonify({"order": order_dict}), 200
    finally:
        conn.close()


# Khách hàng tự hủy đơn (chỉ khi chưa giao và chưa thanh toán)
@app.route("/api/orders/<int:order_id>/cancel", methods=["PATCH"])
@jwt_required()
def cancel_order(order_id):
    user_id = get_jwt_identity()
    role = get_jwt().get("role")

    conn = db.connect()
    try:
        cursor = conn.cursor()
        order = cursor.execute("SELECT * FROM orders WHERE id = ?", (order_id,)).fetchone()
        if not order:
            return jsonify({"error": "Không tìm thấy đơn hàng"}), 404

        if role != "ADMIN" and str(order["user_id"]) != str(user_id):
            return jsonify({"error": "Bạn không có quyền hủy đơn hàng này"}), 403

        if order["status"] not in ("PENDING", "CONFIRMED"):
            return jsonify({"error": f"Không thể hủy đơn ở trạng thái {order['status']}"}), 400

        if order["payment_status"] == "PAID" and role != "ADMIN":
            return jsonify({"error": "Đơn hàng đã thanh toán, vui lòng liên hệ quản trị viên để hỗ trợ hủy"}), 400

        items = cursor.execute(
            "SELECT product_id, quantity FROM order_items WHERE order_id = ?", (order_id,)
        ).fetchall()
        restore_payload = [{"product_id": i["product_id"], "quantity": i["quantity"]} for i in items]

        cursor.execute("UPDATE orders SET status = 'CANCELLED' WHERE id = ?", (order_id,))
        conn.commit()

        if restore_payload:
            safe_restore_stock(restore_payload)

        return jsonify({"message": f"Đã hủy đơn hàng #{order_id}"}), 200
    finally:
        conn.close()


# Cập nhật trạng thái đơn hàng (ADMIN)
@app.route("/api/orders/<int:order_id>/status", methods=["PATCH"])
@jwt_required()
def update_order_status(order_id):
    if get_jwt().get("role") != "ADMIN":
        return jsonify({"error": "Chỉ quản trị viên mới có quyền cập nhật trạng thái đơn"}), 403

    data = request.get_json(silent=True) or {}
    new_status = (data.get("status") or "").strip().upper()
    valid_statuses = ["CONFIRMED", "SHIPPING", "COMPLETED", "CANCELLED"]

    if new_status not in valid_statuses:
        return jsonify({"error": f"Trạng thái không hợp lệ. Chọn một trong: {valid_statuses}"}), 400

    conn = db.connect()
    try:
        cursor = conn.cursor()
        order = cursor.execute("SELECT * FROM orders WHERE id = ?", (order_id,)).fetchone()
        if not order:
            return jsonify({"error": "Không tìm thấy đơn hàng"}), 404

        current_status = order["status"]
        if current_status == new_status:
            return jsonify({"message": f"Đơn #{order_id} đang ở trạng thái {new_status}"}), 200

        if new_status not in ALLOWED_TRANSITIONS.get(current_status, set()):
            return jsonify({
                "error": f"Không thể chuyển trạng thái từ {current_status} sang {new_status}"
            }), 400

        cursor.execute("UPDATE orders SET status = ? WHERE id = ?", (new_status, order_id))
        conn.commit()

        if new_status == "CANCELLED":
            items = cursor.execute(
                "SELECT product_id, quantity FROM order_items WHERE order_id = ?", (order_id,)
            ).fetchall()
            restore_payload = [{"product_id": i["product_id"], "quantity": i["quantity"]} for i in items]
            if restore_payload:
                safe_restore_stock(restore_payload)

        return jsonify({"message": f"Đã cập nhật đơn #{order_id} sang trạng thái {new_status}"}), 200
    finally:
        conn.close()


# API nội bộ: Đồng bộ trạng thái thanh toán từ Payment Service
@app.route("/api/orders/<int:order_id>/payment-status", methods=["PATCH"])
def update_payment_status(order_id):
    if request.headers.get("X-Internal-Key") != INTERNAL_API_KEY:
        return jsonify({"error": "Truy cập nội bộ không hợp lệ"}), 403

    data = request.get_json(silent=True) or {}
    payment_status = (data.get("payment_status") or "").strip().upper()
    if payment_status not in ("PENDING", "PAID"):
        return jsonify({"error": "Trạng thái thanh toán không hợp lệ"}), 400

    conn = db.connect()
    try:
        cursor = conn.cursor()
        order = cursor.execute("SELECT * FROM orders WHERE id = ?", (order_id,)).fetchone()
        if not order:
            return jsonify({"error": "Không tìm thấy đơn hàng"}), 404

        if payment_status == "PAID" and order["status"] == "PENDING":
            cursor.execute(
                "UPDATE orders SET payment_status = 'PAID', status = 'CONFIRMED' WHERE id = ?",
                (order_id,)
            )
        else:
            cursor.execute(
                "UPDATE orders SET payment_status = ? WHERE id = ?",
                (payment_status, order_id)
            )
        conn.commit()
        return jsonify({"message": "Đã đồng bộ trạng thái thanh toán"}), 200
    finally:
        conn.close()


if __name__ == "__main__":
    app.run(port=5003, debug=True)
