import os
import math
from flask import Flask, request, jsonify
from flask_jwt_extended import JWTManager, jwt_required, get_jwt
import services.product_service.database as db

app = Flask(__name__)
app.config["JWT_SECRET_KEY"] = os.getenv("JWT_SECRET_KEY", "15112005")
INTERNAL_API_KEY = os.getenv("INTERNAL_API_KEY", "roxymart-internal-key")

jwt = JWTManager(app)
db.init()

SORT_MAP = {
    "default": "id DESC",
    "price-asc": "price ASC, id DESC",
    "price-desc": "price DESC, id DESC",
    "name-asc": "name ASC",
    "name-desc": "name DESC",
}


def is_internal_request():
    return request.headers.get("X-Internal-Key") == INTERNAL_API_KEY


# Lấy danh sách sản phẩm (hỗ trợ lọc, tìm kiếm, sắp xếp, phân trang)
@app.route("/api/products", methods=["GET"])
def get_products():
    category = request.args.get("category", "").strip()
    search = request.args.get("search", "").strip()
    sort_by = request.args.get("sort", "default").strip()

    try:
        page = max(1, int(request.args.get("page", 1)))
        limit = min(100, max(1, int(request.args.get("limit", 12))))
    except (TypeError, ValueError):
        return jsonify({"error": "Tham số phân trang không hợp lệ"}), 400

    where_clause = "WHERE 1=1"
    params = []

    if category:
        where_clause += " AND category = ?"
        params.append(category)
    if search:
        where_clause += " AND name LIKE ?"
        params.append(f"%{search}%")

    order_clause = SORT_MAP.get(sort_by, SORT_MAP["default"])

    conn = db.connect()
    try:
        cursor = conn.cursor()
        total = cursor.execute(
            f"SELECT COUNT(*) FROM products {where_clause}", params
        ).fetchone()[0]

        total_pages = max(1, math.ceil(total / limit)) if total > 0 else 1
        if page > total_pages:
            page = total_pages
        offset = (page - 1) * limit

        rows = cursor.execute(
            f"SELECT * FROM products {where_clause} ORDER BY {order_clause} LIMIT ? OFFSET ?",
            params + [limit, offset],
        ).fetchall()

        return jsonify({
            "products": [dict(row) for row in rows],
            "pagination": {
                "page": page,
                "limit": limit,
                "total": total,
                "total_pages": total_pages,
            },
        }), 200
    finally:
        conn.close()


# Xem chi tiết một sản phẩm
@app.route("/api/products/<int:product_id>", methods=["GET"])
def get_product_detail(product_id):
    conn = db.connect()
    cursor = conn.cursor()
    product = cursor.execute("SELECT * FROM products WHERE id = ?", (product_id,)).fetchone()
    conn.close()

    if not product:
        return jsonify({"error": "Không tìm thấy sản phẩm"}), 404
    return jsonify({"product": dict(product)}), 200


# Thêm sản phẩm mới (ADMIN)
@app.route("/api/products", methods=["POST"])
@jwt_required()
def create_product():
    if get_jwt().get("role") != "ADMIN":
        return jsonify({"error": "Chỉ quản trị viên mới có quyền thêm sản phẩm"}), 403

    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()
    category = (data.get("category") or "Khác").strip() or "Khác"
    image_url = (data.get("image_url") or "").strip()
    description = (data.get("description") or "").strip()

    try:
        price = float(data.get("price"))
        stock = int(data.get("stock", 0))
    except (TypeError, ValueError):
        return jsonify({"error": "Giá bán và tồn kho phải là số hợp lệ"}), 400

    if not name or price < 0 or stock < 0:
        return jsonify({"error": "Tên sản phẩm bắt buộc, giá và tồn kho không được âm"}), 400

    conn = db.connect()
    try:
        cursor = conn.cursor()
        cursor.execute(
            "INSERT INTO products (name, category, price, stock, image_url, description) VALUES (?, ?, ?, ?, ?, ?)",
            (name, category, price, stock, image_url, description)
        )
        conn.commit()
        return jsonify({"message": "Thêm sản phẩm thành công", "product_id": cursor.lastrowid}), 201
    finally:
        conn.close()


# Cập nhật sản phẩm (ADMIN)
@app.route("/api/products/<int:product_id>", methods=["PUT"])
@jwt_required()
def update_product(product_id):
    if get_jwt().get("role") != "ADMIN":
        return jsonify({"error": "Chỉ quản trị viên mới có quyền sửa sản phẩm"}), 403

    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()
    category = (data.get("category") or "Khác").strip() or "Khác"
    image_url = (data.get("image_url") or "").strip()
    description = (data.get("description") or "").strip()

    try:
        price = float(data.get("price"))
        stock = int(data.get("stock", 0))
    except (TypeError, ValueError):
        return jsonify({"error": "Giá bán và tồn kho phải là số hợp lệ"}), 400

    if not name or price < 0 or stock < 0:
        return jsonify({"error": "Tên sản phẩm bắt buộc, giá và tồn kho không được âm"}), 400

    conn = db.connect()
    try:
        cursor = conn.cursor()
        existing = cursor.execute("SELECT id FROM products WHERE id = ?", (product_id,)).fetchone()
        if not existing:
            return jsonify({"error": "Không tìm thấy sản phẩm"}), 404

        cursor.execute(
            """UPDATE products
               SET name = ?, category = ?, price = ?, stock = ?, image_url = ?, description = ?
               WHERE id = ?""",
            (name, category, price, stock, image_url, description, product_id)
        )
        conn.commit()
        return jsonify({"message": "Cập nhật sản phẩm thành công"}), 200
    finally:
        conn.close()


# Xóa sản phẩm (ADMIN)
@app.route("/api/products/<int:product_id>", methods=["DELETE"])
@jwt_required()
def delete_product(product_id):
    if get_jwt().get("role") != "ADMIN":
        return jsonify({"error": "Chỉ quản trị viên mới có quyền xóa sản phẩm"}), 403

    conn = db.connect()
    try:
        cursor = conn.cursor()
        existing = cursor.execute("SELECT id FROM products WHERE id = ?", (product_id,)).fetchone()
        if not existing:
            return jsonify({"error": "Không tìm thấy sản phẩm"}), 404

        cursor.execute("DELETE FROM products WHERE id = ?", (product_id,))
        conn.commit()
        return jsonify({"message": "Đã xóa sản phẩm"}), 200
    finally:
        conn.close()


# API nội bộ: Kiểm tra & Trừ tồn kho
@app.route("/api/products/reduce-stock", methods=["PATCH"])
def reduce_stock():
    if not is_internal_request():
        return jsonify({"error": "Truy cập nội bộ không hợp lệ"}), 403

    data = request.get_json(silent=True) or {}
    items = data.get("items", [])

    if not isinstance(items, list) or not items:
        return jsonify({"error": "Danh sách sản phẩm trống"}), 400

    # Gộp số lượng theo product_id để tránh trùng dòng vượt quá tồn kho
    aggregated = {}
    for item in items:
        try:
            pid = int(item.get("product_id"))
            qty = int(item.get("quantity", 0))
        except (TypeError, ValueError):
            return jsonify({"error": "Dữ liệu sản phẩm hoặc số lượng không hợp lệ"}), 400

        if qty <= 0:
            return jsonify({"error": "Số lượng đặt phải lớn hơn 0"}), 400
        aggregated[pid] = aggregated.get(pid, 0) + qty

    conn = db.connect()
    cursor = conn.cursor()
    verified_items = []

    try:
        for pid, qty in aggregated.items():
            product = cursor.execute(
                "SELECT id, name, price, stock FROM products WHERE id = ?", (pid,)
            ).fetchone()

            if not product:
                return jsonify({"error": f"Sản phẩm ID {pid} không tồn tại"}), 404
            if product["stock"] < qty:
                return jsonify({"error": f"Sản phẩm '{product['name']}' không đủ tồn kho (còn {product['stock']})"}), 400

            verified_items.append({
                "product_id": product["id"],
                "product_name": product["name"],
                "price": product["price"],
                "quantity": qty,
            })

        for item in verified_items:
            cursor.execute(
                "UPDATE products SET stock = stock - ? WHERE id = ?",
                (item["quantity"], item["product_id"])
            )

        conn.commit()
        return jsonify({"message": "Đã giữ và trừ tồn kho", "items": verified_items}), 200
    except Exception as e:
        conn.rollback()
        return jsonify({"error": str(e)}), 500
    finally:
        conn.close()


# API nội bộ: Hoàn lại tồn kho nếu đơn hàng/thanh toán thất bại hoặc bị hủy
@app.route("/api/products/restore-stock", methods=["PATCH"])
def restore_stock():
    if not is_internal_request():
        return jsonify({"error": "Truy cập nội bộ không hợp lệ"}), 403

    data = request.get_json(silent=True) or {}
    items = data.get("items", [])

    if not isinstance(items, list) or not items:
        return jsonify({"error": "Danh sách hoàn kho trống"}), 400

    conn = db.connect()
    cursor = conn.cursor()
    try:
        for item in items:
            try:
                pid = int(item.get("product_id"))
                qty = int(item.get("quantity", 0))
            except (TypeError, ValueError):
                conn.rollback()
                return jsonify({"error": "Dữ liệu hoàn kho không hợp lệ"}), 400

            if qty <= 0:
                conn.rollback()
                return jsonify({"error": "Số lượng hoàn kho phải lớn hơn 0"}), 400

            cursor.execute(
                "UPDATE products SET stock = stock + ? WHERE id = ?",
                (qty, pid)
            )
        conn.commit()
        return jsonify({"message": "Đã hoàn lại tồn kho"}), 200
    except Exception as e:
        conn.rollback()
        return jsonify({"error": str(e)}), 500
    finally:
        conn.close()


if __name__ == "__main__":
    app.run(port=5002, debug=True)
