import os
import sqlite3 as sqlite
from flask import Flask, request, jsonify
from flask_jwt_extended import JWTManager, create_access_token, get_jwt, jwt_required, get_jwt_identity
from werkzeug.security import generate_password_hash, check_password_hash
import services.auth_service.database as db

app = Flask(__name__)
app.config["JWT_SECRET_KEY"] = os.getenv("JWT_SECRET_KEY", "15112005")

jwt = JWTManager(app)
db.init()


# Đăng ký
@app.route("/api/auth/register", methods=["POST"])
def register():
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""

    if not name or not email or not password:
        return jsonify({"error": "Vui lòng nhập đầy đủ thông tin"}), 400

    if len(password) < 6:
        return jsonify({"error": "Mật khẩu phải có ít nhất 6 ký tự"}), 400

    conn = db.connect()
    try:
        cursor = conn.cursor()
        cursor.execute(
            "INSERT INTO users (name, email, password) VALUES (?, ?, ?)",
            (name, email, generate_password_hash(password))
        )
        conn.commit()

        return jsonify({
            "message": "Đăng ký thành công",
            "user_id": cursor.lastrowid
        }), 201
    except sqlite.IntegrityError:
        return jsonify({"error": "Email đã tồn tại"}), 409
    finally:
        conn.close()


# Đăng nhập
@app.route("/api/auth/login", methods=["POST"])
def login():
    data = request.get_json(silent=True) or {}
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""

    if not email or not password:
        return jsonify({"error": "Vui lòng nhập đầy đủ email và mật khẩu"}), 400

    conn = db.connect()
    cursor = conn.cursor()
    user = cursor.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
    conn.close()

    if not user or not check_password_hash(user["password"], password):
        return jsonify({"error": "Sai email hoặc mật khẩu"}), 401

    token = create_access_token(
        identity=str(user["id"]),
        additional_claims={"role": user["role"], "email": user["email"]}
    )

    return jsonify({
        "message": "Đăng nhập thành công",
        "access_token": token,
        "user": {
            "id": user["id"],
            "name": user["name"],
            "email": user["email"],
            "role": user["role"]
        }
    }), 200


# Thông tin cá nhân
@app.route("/api/auth/profile", methods=["GET"])
@jwt_required()
def profile():
    user_id = get_jwt_identity()
    claims = get_jwt()

    conn = db.connect()
    cursor = conn.cursor()
    user = cursor.execute("SELECT id, name, email, role, created_at FROM users WHERE id = ?", (user_id,)).fetchone()
    conn.close()

    if not user:
        return jsonify({"error": "Không tìm thấy người dùng"}), 404

    return jsonify({"user": dict(user), "token_role": claims.get("role")}), 200


# Cập nhật thông tin cá nhân / đổi mật khẩu
@app.route("/api/auth/profile", methods=["PUT"])
@jwt_required()
def update_profile():
    user_id = get_jwt_identity()
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()
    current_password = data.get("current_password") or ""
    new_password = data.get("new_password") or ""

    if not name:
        return jsonify({"error": "Họ và tên không được để trống"}), 400

    conn = db.connect()
    try:
        cursor = conn.cursor()
        user = cursor.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        if not user:
            return jsonify({"error": "Không tìm thấy người dùng"}), 404

        if new_password:
            if not current_password or not check_password_hash(user["password"], current_password):
                return jsonify({"error": "Mật khẩu hiện tại không đúng"}), 400
            if len(new_password) < 6:
                return jsonify({"error": "Mật khẩu mới phải có ít nhất 6 ký tự"}), 400
            cursor.execute(
                "UPDATE users SET name = ?, password = ? WHERE id = ?",
                (name, generate_password_hash(new_password), user_id)
            )
        else:
            cursor.execute("UPDATE users SET name = ? WHERE id = ?", (name, user_id))

        conn.commit()
        updated = cursor.execute("SELECT id, name, email, role FROM users WHERE id = ?", (user_id,)).fetchone()
        return jsonify({"message": "Cập nhật hồ sơ thành công", "user": dict(updated)}), 200
    finally:
        conn.close()


if __name__ == "__main__":
    app.run(port=5001, debug=True)
