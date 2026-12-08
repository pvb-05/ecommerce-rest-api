/**
 * api.js - Tầng giao tiếp REST API qua API Gateway
 * Dự án: Hệ thống bán hàng trực tuyến hướng dịch vụ (SOA / REST API)
 *
 * Toàn bộ request từ Frontend chỉ gửi đến duy nhất API Gateway (cổng 5000):
 *  - /api/auth/*     -> Auth Service (port 5001)
 *  - /api/products/* -> Product Service (port 5002)
 *  - /api/orders/*   -> Order Service (port 5003)
 *  - /api/payments/* -> Payment Service (port 5004)
 */

const API_BASE_URL = 'http://localhost:5000';

const API = {
    // ---------------- TOKEN & USER STORAGE ----------------
    getToken() {
        return localStorage.getItem('access_token') || null;
    },

    setSession(token, user) {
        localStorage.setItem('access_token', token);
        localStorage.setItem('user_info', JSON.stringify(user));
    },

    clearSession() {
        localStorage.removeItem('access_token');
        localStorage.removeItem('user_info');
    },

    getUser() {
        const user = localStorage.getItem('user_info');
        try {
            return user ? JSON.parse(user) : null;
        } catch (e) {
            return null;
        }
    },

    isLoggedIn() {
        return !!this.getToken();
    },

    isAdmin() {
        const user = this.getUser();
        return user && user.role === 'ADMIN';
    },

    // ---------------- CORE REQUEST FUNCTION ----------------
    async request(endpoint, options = {}) {
        const url = `${API_BASE_URL}${endpoint}`;
        const method = options.method || 'GET';
        const headers = {
            'Content-Type': 'application/json',
            ...(options.headers || {})
        };

        const token = this.getToken();
        if (token && !headers['Authorization']) {
            headers['Authorization'] = `Bearer ${token}`;
        }

        try {
            const config = { method, headers };

            if (options.body) {
                config.body = typeof options.body === 'string' ? options.body : JSON.stringify(options.body);
            }

            const response = await fetch(url, config);
            let data = null;

            const contentType = response.headers.get('content-type');
            if (contentType && contentType.includes('application/json')) {
                data = await response.json();
            } else {
                const text = await response.text();
                data = { raw: text };
            }

            if (!response.ok) {
                let errorMessage = (data && (data.error || data.msg)) ? (data.error || data.msg) : `Yêu cầu thất bại (${response.status})`;

                if (response.status === 503) {
                    errorMessage = `API Gateway báo: ${data?.error || 'Dịch vụ backend đang tắt hoặc không phản hồi'}`;
                } else if (response.status === 401 && this.isLoggedIn() && !endpoint.includes('/auth/login')) {
                    this.clearSession();
                }

                const error = new Error(errorMessage);
                error.status = response.status;
                error.data = data;
                throw error;
            }

            return data;
        } catch (err) {
            if (err.name === 'TypeError' && err.message.includes('fetch')) {
                const netErr = new Error('Không thể kết nối đến API Gateway (http://localhost:5000). Vui lòng đảm bảo API Gateway và các Service đang chạy.');
                netErr.status = 0;
                throw netErr;
            }
            throw err;
        }
    },

    // ---------------- AUTH APIS ----------------
    async register(name, email, password) {
        return this.request('/api/auth/register', {
            method: 'POST',
            body: { name, email, password }
        });
    },

    async login(email, password) {
        const data = await this.request('/api/auth/login', {
            method: 'POST',
            body: { email, password }
        });

        if (data.access_token) {
            const u = data.user || {};
            const cleanUser = {
                id: u.id,
                name: u.name || u.full_name || 'Người dùng',
                email: u.email,
                role: u.role || 'CUSTOMER'
            };
            this.setSession(data.access_token, cleanUser);
        }
        return data;
    },

    async getProfile() {
        return this.request('/api/auth/profile', { method: 'GET' });
    },

    async updateProfile(profileData) {
        return this.request('/api/auth/profile', {
            method: 'PUT',
            body: profileData
        });
    },

    // ---------------- PRODUCT APIS ----------------
    async getProducts(category = '', search = '', page = 1, limit = 12, sort = 'default') {
        const params = new URLSearchParams();
        if (category && category !== 'Tất cả') params.append('category', category);
        if (search) params.append('search', search);
        params.append('page', page);
        params.append('limit', limit);
        if (sort && sort !== 'default') params.append('sort', sort);

        return this.request(`/api/products?${params.toString()}`, { method: 'GET' });
    },

    async getProductDetail(id) {
        return this.request(`/api/products/${id}`, { method: 'GET' });
    },

    async createProduct(productData) {
        return this.request('/api/products', {
            method: 'POST',
            body: productData
        });
    },

    async updateProduct(id, productData) {
        return this.request(`/api/products/${id}`, {
            method: 'PUT',
            body: productData
        });
    },

    async deleteProduct(id) {
        return this.request(`/api/products/${id}`, {
            method: 'DELETE'
        });
    },

    // ---------------- ORDER APIS ----------------
    async createOrder(orderData) {
        return this.request('/api/orders', {
            method: 'POST',
            body: orderData
        });
    },

    async getOrders() {
        return this.request('/api/orders', { method: 'GET' });
    },

    async getOrderDetail(orderId) {
        return this.request(`/api/orders/${orderId}`, { method: 'GET' });
    },

    async cancelOrder(orderId) {
        return this.request(`/api/orders/${orderId}/cancel`, { method: 'PATCH' });
    },

    async updateOrderStatus(orderId, status) {
        return this.request(`/api/orders/${orderId}/status`, {
            method: 'PATCH',
            body: { status }
        });
    },

    // ---------------- PAYMENT APIS ----------------
    async getPaymentByOrder(orderId) {
        return this.request(`/api/payments/order/${orderId}`, { method: 'GET' });
    },

    async createPayOSLink(orderId) {
        return this.request('/api/payments/create-payos', {
            method: 'POST',
            body: { order_id: orderId }
        });
    },

    async checkPaymentStatus(orderId) {
        return this.request(`/api/payments/check/${orderId}`, { method: 'GET' });
    },

    async markOrderPaid(orderId) {
        return this.request(`/api/payments/order/${orderId}/mark-paid`, { method: 'PATCH' });
    }
};

window.API = API;
