/**
 * app.js - Xử lý logic giao diện người dùng
 * Dữ liệu thật 100% kết nối qua API Gateway (:5000)
 */

// ---------------- TRẠNG THÁI ỨNG DỤNG (STATE) ----------------
function getCartStorageKey() {
    const user = API.getUser();
    return user && user.id ? `user_cart_${user.id}` : 'user_cart_guest';
}

function loadCartFromStorage() {
    try {
        const raw = localStorage.getItem(getCartStorageKey());
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
        return [];
    }
}

const state = {
    allLoadedProducts: [],
    currentCategory: 'Tất cả',
    searchKeyword: '',
    sortBy: 'default',
    currentPage: 1,
    pageSize: 12,
    totalProducts: 0,
    totalPages: 1,
    cart: loadCartFromStorage(),
    selectedProduct: null
};

const STORE_CATEGORIES = [
    { id: 'Tất cả', name: 'Tất cả', icon: 'fa-shapes', desc: 'Toàn bộ mặt hàng' },
    { id: 'Công nghệ & Điện tử', name: 'Công nghệ & Điện tử', icon: 'fa-laptop', desc: 'Điện thoại, Laptop, Phụ kiện' },
    { id: 'Thời trang & Phụ kiện', name: 'Thời trang & Phụ kiện', icon: 'fa-shirt', desc: 'Quần áo, Giày dép, Đồng hồ' },
    { id: 'Sức khỏe & Làm đẹp', name: 'Sức khỏe & Làm đẹp', icon: 'fa-spa', desc: 'Mỹ phẩm, Skincare, Chăm sóc da' },
    { id: 'Nhà cửa & Đời sống', name: 'Nhà cửa & Đời sống', icon: 'fa-couch', desc: 'Gia dụng, Nội thất, Bếp' },
    { id: 'Hàng tiêu dùng nhanh (FMCG)', name: 'Tiêu dùng nhanh (FMCG)', icon: 'fa-basket-shopping', desc: 'Thực phẩm, Đồ uống, Hóa phẩm' },
    { id: 'Sách, Văn phòng phẩm & Giải trí', name: 'Sách & Văn phòng phẩm', icon: 'fa-book-open', desc: 'Sách hay, Dụng cụ học tập, Đồ chơi' }
];

const DEFAULT_IMAGE = "https://images.unsplash.com/photo-1526170375885-4d8ecf77b99f?w=600&auto=format&fit=crop&q=80";

// ---------------- HÀM TIỆN ÍCH ----------------
function formatCurrency(amount) {
    if (isNaN(amount)) return '0 ₫';
    return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(amount);
}

function showToast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const colors = {
        success: 'bg-slate-900 text-white',
        error: 'bg-rose-600 text-white',
        warning: 'bg-amber-600 text-white',
        info: 'bg-blue-600 text-white'
    };

    const icons = {
        success: 'fa-check',
        error: 'fa-exclamation',
        warning: 'fa-triangle-exclamation',
        info: 'fa-info'
    };

    const toast = document.createElement('div');
    toast.className = `toast-item flex items-center gap-3 px-4 py-3 rounded-lg shadow-md text-xs font-medium ${colors[type] || colors.success} mb-2.5 max-w-sm pointer-events-auto transition-all`;
    toast.innerHTML = `
        <span class="w-5 h-5 rounded-full bg-white/20 flex items-center justify-center shrink-0">
            <i class="fa-solid ${icons[type] || icons.success} text-[10px]"></i>
        </span>
        <span class="flex-1 leading-snug">${message}</span>
        <button class="text-white/60 hover:text-white ml-2 text-xs" onclick="this.closest('.toast-item').remove()">
            <i class="fa-solid fa-xmark"></i>
        </button>
    `;

    container.appendChild(toast);
    setTimeout(() => {
        if (toast.parentElement) toast.remove();
    }, 3500);
}

// ---------------- KHỞI TẠO ỨNG DỤNG ----------------
document.addEventListener('DOMContentLoaded', () => {
    renderCategoryCards();
    updateAuthUI();
    updateCartBadge();
    loadProductsFromBackend();
    setupEventListeners();
    checkPayOSReturnParams();
});

async function checkPayOSReturnParams() {
    const params = new URLSearchParams(window.location.search);
    const orderId = params.get('payos_order_id');
    if (!orderId || !API.isLoggedIn()) return;

    try {
        const res = await API.checkPaymentStatus(orderId);
        if (res.status === 'PAID') {
            showToast(`Đơn hàng #${orderId} đã thanh toán thành công!`, 'success');
        } else {
            showToast(`Trạng thái thanh toán đơn #${orderId}: ${res.status}`, 'info');
        }
    } catch (err) {
        // Bỏ qua nếu không kiểm tra được ngay
    } finally {
        window.history.replaceState({}, document.title, window.location.pathname);
    }
}

// ---------------- DANH MỤC SẢN PHẨM ----------------
function renderCategoryCards() {
    const container = document.getElementById('category-container');
    if (!container) return;

    container.innerHTML = STORE_CATEGORIES.map(cat => {
        const isActive = cat.id === state.currentCategory;
        const activeClass = isActive
            ? 'bg-blue-600 text-white shadow-sm ring-2 ring-blue-600 ring-offset-2'
            : 'bg-white text-slate-700 hover:bg-slate-50 border border-slate-200/80';
        const iconBg = isActive ? 'bg-white/20 text-white' : 'bg-blue-50 text-blue-600';

        return `
            <button onclick="handleSelectCategory('${cat.id}')" 
                    class="category-card-btn flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-left whitespace-nowrap transition-all shrink-0 ${activeClass}">
                <div class="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${iconBg}">
                    <i class="fa-solid ${cat.icon} text-sm"></i>
                </div>
                <div>
                    <span class="text-xs font-bold block leading-tight">${cat.name}</span>
                    <span class="text-[10px] block opacity-75 leading-none mt-0.5">${cat.desc}</span>
                </div>
            </button>
        `;
    }).join('');
}

function handleSelectCategory(categoryId) {
    state.currentCategory = categoryId;
    state.currentPage = 1;
    renderCategoryCards();
    loadProductsFromBackend();
}

// ---------------- TẢI DỮ LIỆU & PHÂN TRANG TỪ BACKEND ----------------
async function loadProductsFromBackend() {
    const grid = document.getElementById('product-grid');
    const loading = document.getElementById('products-loading');
    const emptyState = document.getElementById('products-empty');
    const paginationEl = document.getElementById('pagination-container');

    if (loading) loading.classList.remove('hidden');
    if (emptyState) emptyState.classList.add('hidden');
    if (grid) grid.innerHTML = '';
    if (paginationEl) paginationEl.innerHTML = '';

    try {
        const queryCat = state.currentCategory === 'Tất cả' ? '' : state.currentCategory;
        const res = await API.getProducts(
            queryCat,
            state.searchKeyword,
            state.currentPage,
            state.pageSize,
            state.sortBy
        );

        state.allLoadedProducts = res.products || [];
        const pag = res.pagination || {};
        state.currentPage = pag.page || 1;
        state.totalProducts = pag.total ?? state.allLoadedProducts.length;
        state.totalPages = pag.total_pages || 1;

        if (loading) loading.classList.add('hidden');

        if (state.allLoadedProducts.length === 0) {
            if (emptyState) emptyState.classList.remove('hidden');
            updateProductCounter(0, 0);
            return;
        }

        renderProducts(state.allLoadedProducts);
        updateProductCounter(state.allLoadedProducts.length, state.totalProducts);
        renderPagination();
    } catch (err) {
        if (loading) loading.classList.add('hidden');
        showToast('Không thể kết nối đến máy chủ sản phẩm: ' + err.message, 'error');
        if (emptyState) {
            emptyState.classList.remove('hidden');
            emptyState.querySelector('p').innerText = 'Vui lòng kiểm tra API Gateway và Product Service đang chạy.';
        }
        updateProductCounter(0, 0);
    }
}

function goToPage(page) {
    if (page < 1 || page > state.totalPages || page === state.currentPage) return;
    state.currentPage = page;
    loadProductsFromBackend();
    document.getElementById('products-section')?.scrollIntoView({ behavior: 'smooth' });
}

function renderPagination() {
    const container = document.getElementById('pagination-container');
    if (!container) return;

    if (state.totalPages <= 1) {
        container.innerHTML = '';
        return;
    }

    const pages = [];
    const maxVisible = 5;
    let start = Math.max(1, state.currentPage - Math.floor(maxVisible / 2));
    let end = Math.min(state.totalPages, start + maxVisible - 1);
    if (end - start + 1 < maxVisible) {
        start = Math.max(1, end - maxVisible + 1);
    }

    let html = `
        <button onclick="goToPage(${state.currentPage - 1})" ${state.currentPage === 1 ? 'disabled' : ''}
                class="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold ${state.currentPage === 1 ? 'text-slate-300 cursor-not-allowed bg-slate-50' : 'text-slate-700 bg-white hover:bg-slate-50'}">
            <i class="fa-solid fa-chevron-left text-[10px]"></i>
        </button>
    `;

    if (start > 1) {
        html += `<button onclick="goToPage(1)" class="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700">1</button>`;
        if (start > 2) html += `<span class="px-1.5 text-xs text-slate-400">...</span>`;
    }

    for (let i = start; i <= end; i++) {
        const active = i === state.currentPage
            ? 'bg-blue-600 text-white border-blue-600'
            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50';
        html += `<button onclick="goToPage(${i})" class="px-3 py-1.5 rounded-lg border text-xs font-bold transition ${active}">${i}</button>`;
    }

    if (end < state.totalPages) {
        if (end < state.totalPages - 1) html += `<span class="px-1.5 text-xs text-slate-400">...</span>`;
        html += `<button onclick="goToPage(${state.totalPages})" class="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700">${state.totalPages}</button>`;
    }

    html += `
        <button onclick="goToPage(${state.currentPage + 1})" ${state.currentPage === state.totalPages ? 'disabled' : ''}
                class="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold ${state.currentPage === state.totalPages ? 'text-slate-300 cursor-not-allowed bg-slate-50' : 'text-slate-700 bg-white hover:bg-slate-50'}">
            <i class="fa-solid fa-chevron-right text-[10px]"></i>
        </button>
        <span class="ml-2 text-[11px] text-slate-400 font-medium">Trang ${state.currentPage} / ${state.totalPages}</span>
    `;

    container.innerHTML = html;
}

function updateProductCounter(displayedCount, totalCount) {
    const counterEl = document.getElementById('product-count-display');
    if (!counterEl) return;

    if (state.currentCategory === 'Tất cả' && !state.searchKeyword) {
        counterEl.innerHTML = `Hiển thị <strong class="text-blue-600 font-extrabold">${displayedCount}</strong> / <strong>${totalCount}</strong> sản phẩm`;
    } else {
        counterEl.innerHTML = `Tìm thấy <strong class="text-blue-600 font-extrabold">${totalCount}</strong> sản phẩm cho <em>"${state.currentCategory !== 'Tất cả' ? state.currentCategory : state.searchKeyword}"</em>`;
    }
}

// ---------------- HIỂN THỊ THẺ SẢN PHẨM ----------------
function renderProducts(products) {
    const grid = document.getElementById('product-grid');
    if (!grid) return;

    grid.innerHTML = products.map(product => {
        const inStock = product.stock > 0;
        const lowStock = inStock && product.stock <= 8;
        const imgSrc = product.image_url && product.image_url.trim() !== '' ? product.image_url : DEFAULT_IMAGE;
        const categoryName = product.category || 'Hàng mới về';

        let stockBadge = `<span class="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-600">
            <span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span> Còn ${product.stock} sản phẩm
        </span>`;

        if (lowStock) {
            stockBadge = `<span class="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-600">
                <span class="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse"></span> Sắp hết: còn ${product.stock} sản phẩm
            </span>`;
        } else if (!inStock) {
            stockBadge = `<span class="inline-flex items-center gap-1.5 text-[11px] font-semibold text-rose-600">
                <span class="w-1.5 h-1.5 rounded-full bg-rose-500"></span> Tạm hết hàng
            </span>`;
        }

        return `
            <div class="product-card bg-white border border-slate-200/80 rounded-xl overflow-hidden flex flex-col justify-between group relative">
                <div class="relative w-full aspect-square bg-slate-100 overflow-hidden cursor-pointer" 
                     onclick="openProductDetail(${product.id})">
                    <img src="${imgSrc}" alt="${product.name}" 
                         class="w-full h-full object-cover group-hover:scale-106 transition-transform duration-300 ease-out"
                         loading="lazy"
                         onerror="this.src='${DEFAULT_IMAGE}'">
                    
                    <span class="absolute top-2.5 left-2.5 px-2.5 py-1 bg-white/95 backdrop-blur-xs text-[10px] font-bold text-slate-700 rounded-md shadow-xs">
                        ${categoryName}
                    </span>
                </div>

                <div class="p-4 flex-1 flex flex-col justify-between">
                    <div>
                        <div class="mb-1.5">${stockBadge}</div>
                        <h3 class="text-xs sm:text-sm font-semibold text-slate-800 line-clamp-2 leading-snug group-hover:text-blue-600 transition cursor-pointer min-h-[38px]" 
                            onclick="openProductDetail(${product.id})" title="${product.name}">
                            ${product.name}
                        </h3>
                    </div>

                    <div class="mt-3.5 pt-3 border-t border-slate-100 flex items-center justify-between">
                        <div class="text-base sm:text-lg font-black text-blue-600 tracking-tight leading-none">${formatCurrency(product.price)}</div>
                        
                        <button onclick="addToCart(${product.id})" 
                                ${!inStock ? 'disabled' : ''}
                                class="px-3.5 py-2 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                                    inStock 
                                    ? 'bg-blue-600 hover:bg-blue-700 text-white shadow-xs active:scale-95' 
                                    : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                                }">
                            <i class="fa-solid fa-cart-plus text-xs"></i>
                            <span class="hidden sm:inline">${inStock ? 'Thêm' : 'Hết'}</span>
                        </button>
                    </div>
                </div>
            </div>
        `;
    }).join('');
}

// ---------------- CHI TIẾT SẢN PHẨM ----------------
function openProductDetail(productId) {
    const product = state.allLoadedProducts.find(p => p.id === productId);
    if (!product) return;

    state.selectedProduct = product;
    const modal = document.getElementById('product-detail-modal');
    if (!modal) return;

    document.getElementById('detail-img').src = product.image_url || DEFAULT_IMAGE;
    document.getElementById('detail-category').innerText = product.category || 'Hàng mới về';
    document.getElementById('detail-name').innerText = product.name;
    document.getElementById('detail-price').innerText = formatCurrency(product.price);
    document.getElementById('detail-stock').innerText = product.stock > 0 ? `Còn ${product.stock} sản phẩm trong kho` : 'Tạm hết hàng';
    document.getElementById('detail-description').innerText = product.description || 'Sản phẩm chính hãng với tiêu chuẩn chất lượng cao.';

    const qtyInput = document.getElementById('detail-qty');
    if (qtyInput) {
        qtyInput.value = 1;
        qtyInput.max = product.stock;
    }

    modal.classList.remove('hidden');
}

function closeProductDetail() {
    const modal = document.getElementById('product-detail-modal');
    if (modal) modal.classList.add('hidden');
    state.selectedProduct = null;
}

function addDetailToCart() {
    if (!state.selectedProduct) return;
    const qtyInput = document.getElementById('detail-qty');
    const qty = parseInt(qtyInput.value) || 1;
    addToCart(state.selectedProduct.id, qty);
    closeProductDetail();
}

// ---------------- GIỎ HÀNG ----------------
function addToCart(productId, quantity = 1) {
    const product = state.allLoadedProducts.find(p => p.id === productId);
    if (!product) {
        showToast('Không tìm thấy sản phẩm được chọn', 'error');
        return;
    }

    if (product.stock <= 0) {
        showToast('Sản phẩm đã tạm hết hàng', 'warning');
        return;
    }

    const existingIndex = state.cart.findIndex(item => item.product_id === productId);

    if (existingIndex > -1) {
        const nextQty = state.cart[existingIndex].quantity + quantity;
        if (nextQty > product.stock) {
            showToast(`Trong kho chỉ còn ${product.stock} sản phẩm`, 'warning');
            return;
        }
        state.cart[existingIndex].quantity = nextQty;
    } else {
        if (quantity > product.stock) {
            showToast(`Trong kho chỉ còn ${product.stock} sản phẩm`, 'warning');
            return;
        }
        state.cart.push({
            product_id: product.id,
            name: product.name,
            price: product.price,
            image_url: product.image_url || DEFAULT_IMAGE,
            stock: product.stock,
            quantity: quantity
        });
    }

    saveCart();
    updateCartBadge();
    showToast(`Đã thêm "${product.name}" vào giỏ hàng`, 'success');
}

function saveCart() {
    localStorage.setItem(getCartStorageKey(), JSON.stringify(state.cart));
}

function updateCartBadge() {
    const badge = document.getElementById('cart-badge');
    if (!badge) return;

    const totalItems = state.cart.reduce((sum, item) => sum + item.quantity, 0);
    badge.innerText = totalItems;
    if (totalItems > 0) {
        badge.classList.remove('hidden');
    } else {
        badge.classList.add('hidden');
    }
}

function openCartDrawer() {
    renderCart();
    const drawer = document.getElementById('cart-drawer');
    const backdrop = document.getElementById('cart-backdrop');
    if (drawer && backdrop) {
        backdrop.classList.remove('hidden');
        drawer.classList.remove('translate-x-full');
    }
}

function closeCartDrawer() {
    const drawer = document.getElementById('cart-drawer');
    const backdrop = document.getElementById('cart-backdrop');
    if (drawer && backdrop) {
        drawer.classList.add('translate-x-full');
        setTimeout(() => backdrop.classList.add('hidden'), 200);
    }
}

function renderCart() {
    const list = document.getElementById('cart-items-list');
    const empty = document.getElementById('cart-empty-state');
    const footer = document.getElementById('cart-footer');
    const subtotalEl = document.getElementById('cart-subtotal');

    if (!list) return;

    if (state.cart.length === 0) {
        list.innerHTML = '';
        if (empty) empty.classList.remove('hidden');
        if (footer) footer.classList.add('hidden');
        return;
    }

    if (empty) empty.classList.add('hidden');
    if (footer) footer.classList.remove('hidden');

    let total = 0;
    list.innerHTML = state.cart.map((item, index) => {
        const itemTotal = item.price * item.quantity;
        total += itemTotal;

        return `
            <div class="flex items-center gap-3 p-3 bg-slate-50 rounded-xl border border-slate-200/70">
                <img src="${item.image_url || DEFAULT_IMAGE}" alt="${item.name}" 
                     class="w-14 h-14 object-cover rounded-lg bg-white border border-slate-200 shrink-0"
                     onerror="this.src='${DEFAULT_IMAGE}'">
                <div class="flex-1 min-w-0">
                    <h4 class="text-xs font-bold text-slate-800 truncate">${item.name}</h4>
                    <div class="text-xs font-black text-blue-600 mt-0.5">${formatCurrency(item.price)}</div>
                    
                    <div class="flex items-center gap-2 mt-2">
                        <button onclick="changeCartQty(${index}, -1)" 
                                class="w-6 h-6 rounded bg-white border border-slate-300 text-slate-600 flex items-center justify-center hover:bg-slate-100 text-xs font-bold">-</button>
                        <span class="text-xs font-bold px-1 text-slate-800">${item.quantity}</span>
                        <button onclick="changeCartQty(${index}, 1)" 
                                class="w-6 h-6 rounded bg-white border border-slate-300 text-slate-600 flex items-center justify-center hover:bg-slate-100 text-xs font-bold">+</button>
                    </div>
                </div>
                <button onclick="removeCartItem(${index})" class="text-slate-400 hover:text-rose-500 p-2 transition">
                    <i class="fa-regular fa-trash-can text-sm"></i>
                </button>
            </div>
        `;
    }).join('');

    if (subtotalEl) subtotalEl.innerText = formatCurrency(total);
}

function changeCartQty(index, delta) {
    if (!state.cart[index]) return;
    const next = state.cart[index].quantity + delta;

    if (next <= 0) {
        removeCartItem(index);
        return;
    }

    if (next > state.cart[index].stock) {
        showToast(`Trong kho chỉ còn tối đa ${state.cart[index].stock} sản phẩm`, 'warning');
        return;
    }

    state.cart[index].quantity = next;
    saveCart();
    updateCartBadge();
    renderCart();
}

function removeCartItem(index) {
    state.cart.splice(index, 1);
    saveCart();
    updateCartBadge();
    renderCart();
    showToast('Đã xóa sản phẩm khỏi giỏ hàng', 'info');
}

function clearCart() {
    state.cart = [];
    saveCart();
    updateCartBadge();
    renderCart();
}

// ---------------- THANH TOÁN & ĐẶT HÀNG ----------------
function openCheckoutModal() {
    if (state.cart.length === 0) {
        showToast('Giỏ hàng của bạn đang trống', 'warning');
        return;
    }

    if (!API.isLoggedIn()) {
        showToast('Vui lòng đăng nhập để tiến hành đặt hàng', 'warning');
        openAuthModal('login');
        return;
    }

    closeCartDrawer();

    const user = API.getUser();
    if (user && document.getElementById('checkout-name')) {
        document.getElementById('checkout-name').value = user.name || '';
    }

    renderCheckoutSummary();
    const modal = document.getElementById('checkout-modal');
    if (modal) modal.classList.remove('hidden');
}

function closeCheckoutModal() {
    const modal = document.getElementById('checkout-modal');
    if (modal) modal.classList.add('hidden');
}

function renderCheckoutSummary() {
    const summaryList = document.getElementById('checkout-items-list');
    const totalEl = document.getElementById('checkout-total');
    if (!summaryList) return;

    let total = 0;
    summaryList.innerHTML = state.cart.map(item => {
        const itemTotal = item.price * item.quantity;
        total += itemTotal;
        return `
            <div class="flex justify-between items-center text-xs py-1.5 border-b border-slate-100">
                <span class="text-slate-600 truncate pr-2">${item.name} x${item.quantity}</span>
                <span class="font-bold text-slate-800 whitespace-nowrap">${formatCurrency(itemTotal)}</span>
            </div>
        `;
    }).join('');

    if (totalEl) totalEl.innerText = formatCurrency(total);
}

let payosPollTimer = null;

async function handleCheckoutSubmit(e) {
    e.preventDefault();
    const customerName = document.getElementById('checkout-name').value.trim();
    const customerPhone = (document.getElementById('checkout-phone')?.value || '').trim();
    const shippingAddress = document.getElementById('checkout-address').value.trim();
    const paymentMethod = document.querySelector('input[name="payment_method"]:checked')?.value || 'COD';
    const submitBtn = document.getElementById('btn-confirm-checkout');

    if (!customerName || !shippingAddress) {
        showToast('Vui lòng điền đầy đủ họ tên và địa chỉ nhận hàng', 'warning');
        return;
    }

    const items = state.cart.map(item => ({
        product_id: item.product_id,
        quantity: item.quantity
    }));

    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin mr-1.5"></i> Đang xử lý...`;
    }

    try {
        const result = await API.createOrder({
            customer_name: customerName,
            customer_phone: customerPhone,
            shipping_address: shippingAddress,
            payment_method: paymentMethod,
            items: items
        });

        clearCart();
        closeCheckoutModal();
        loadProductsFromBackend();

        if (paymentMethod === 'COD') {
            openOrderSuccessModal(result);
            return;
        }

        try {
            const payosData = await API.createPayOSLink(result.order_id);
            openPayOSModal(result, payosData);
        } catch (payosErr) {
            showToast(`Đơn #${result.order_id} đã tạo nhưng chưa lấy được QR payOS (${payosErr.message}). Bạn có thể mở lại từ Lịch sử đơn.`, 'warning');
        }
    } catch (err) {
        showToast(err.message || 'Không thể tạo đơn hàng, vui lòng thử lại', 'error');
    } finally {
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = `<span>Xác nhận đặt hàng</span> <i class="fa-solid fa-arrow-right ml-1"></i>`;
        }
    }
}

async function reopenPayOSForOrder(orderId, totalAmount) {
    try {
        const payosData = await API.createPayOSLink(orderId);
        closeMyOrdersModal();
        openPayOSModal({ order_id: orderId, total_amount: totalAmount }, payosData);
    } catch (err) {
        showToast(err.message || 'Không thể mở lại mã QR thanh toán', 'error');
    }
}

function openPayOSModal(orderResult, payosData) {
    const modal = document.getElementById('payos-qr-modal');
    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(payosData.qr_code)}`;

    document.getElementById('payos-qr-img').src = qrUrl;
    document.getElementById('payos-order-id').innerText = '#' + orderResult.order_id;
    document.getElementById('payos-amount').innerText = formatCurrency(orderResult.total_amount);
    document.getElementById('payos-checkout-link').href = payosData.checkout_url;
    modal.classList.remove('hidden');

    clearInterval(payosPollTimer);
    payosPollTimer = setInterval(async () => {
        try {
            const check = await API.checkPaymentStatus(orderResult.order_id);
            if (check.status === 'PAID') {
                closePayOSModal();
                openOrderSuccessModal(orderResult);
            }
        } catch (err) {
            // Bỏ qua lỗi mạng tạm thời trong lúc chờ quét
        }
    }, 3000);
}

function closePayOSModal() {
    clearInterval(payosPollTimer);
    document.getElementById('payos-qr-modal').classList.add('hidden');
}

function openOrderSuccessModal(result) {
    const modal = document.getElementById('order-success-modal');
    if (!modal) return;

    document.getElementById('success-order-id').innerText = '#' + (result.order_id || '---');
    document.getElementById('success-total').innerText = formatCurrency(result.total_amount || 0);

    modal.classList.remove('hidden');
}

function closeOrderSuccessModal() {
    const modal = document.getElementById('order-success-modal');
    if (modal) modal.classList.add('hidden');
}

// ---------------- LỊCH SỬ ĐƠN HÀNG ----------------
async function openMyOrdersModal() {
    if (!API.isLoggedIn()) {
        showToast('Vui lòng đăng nhập để xem lịch sử đơn hàng', 'warning');
        openAuthModal('login');
        return;
    }

    const modal = document.getElementById('orders-modal');
    const list = document.getElementById('orders-list');
    const loading = document.getElementById('orders-loading');
    const empty = document.getElementById('orders-empty');

    if (!modal) return;
    modal.classList.remove('hidden');

    if (loading) loading.classList.remove('hidden');
    if (empty) empty.classList.add('hidden');
    if (list) list.innerHTML = '';

    try {
        const res = await API.getOrders();
        const orders = res.orders || [];

        if (loading) loading.classList.add('hidden');

        if (orders.length === 0) {
            if (empty) empty.classList.remove('hidden');
            return;
        }

        renderOrdersList(orders, list);
    } catch (err) {
        if (loading) loading.classList.add('hidden');
        showToast(err.message || 'Không thể tải lịch sử đơn hàng', 'error');
    }
}

function closeMyOrdersModal() {
    const modal = document.getElementById('orders-modal');
    if (modal) modal.classList.add('hidden');
}

async function handleCancelOrder(orderId) {
    if (!confirm(`Bạn có chắc muốn hủy đơn hàng #${orderId}?`)) return;
    try {
        await API.cancelOrder(orderId);
        showToast(`Đã hủy đơn hàng #${orderId}`, 'info');
        openMyOrdersModal();
        loadProductsFromBackend();
    } catch (err) {
        showToast(err.message || 'Không thể hủy đơn hàng', 'error');
    }
}

function renderOrdersList(orders, container) {
    const statusMap = {
        'PENDING': { label: 'Chờ xử lý / Thanh toán', color: 'bg-amber-50 text-amber-700 border-amber-200' },
        'CONFIRMED': { label: 'Đã xác nhận', color: 'bg-blue-50 text-blue-700 border-blue-200' },
        'SHIPPING': { label: 'Đang giao hàng', color: 'bg-purple-50 text-purple-700 border-purple-200' },
        'COMPLETED': { label: 'Đã hoàn tất', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
        'CANCELLED': { label: 'Đã hủy đơn', color: 'bg-slate-100 text-slate-600 border-slate-200' }
    };

    container.innerHTML = orders.map(order => {
        const statusInfo = statusMap[order.status] || { label: order.status, color: 'bg-slate-100 text-slate-700' };
        const items = order.items || [];
        const isPaid = order.payment_status === 'PAID';
        const payBadge = isPaid
            ? `<span class="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">Đã thanh toán</span>`
            : `<span class="px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 text-[10px] font-semibold">Chưa thanh toán</span>`;

        const canPayQR = order.payment_method === 'BANKING' && !isPaid && order.status !== 'CANCELLED';
        const canCancel = (order.status === 'PENDING' || order.status === 'CONFIRMED') && !isPaid;

        return `
            <div class="bg-white rounded-xl border border-slate-200/80 p-4 mb-3 shadow-xs">
                <div class="flex items-center justify-between pb-2.5 border-b border-slate-100 text-xs gap-2 flex-wrap">
                    <div>
                        <span class="font-extrabold text-slate-900">Mã đơn: #${order.id}</span>
                        <span class="text-slate-400 ml-2">${order.created_at || 'Vừa đặt'}</span>
                    </div>
                    <div class="flex items-center gap-1.5">
                        ${payBadge}
                        <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${statusInfo.color}">
                            ${statusInfo.label}
                        </span>
                    </div>
                </div>

                <div class="py-2.5 text-xs text-slate-600 space-y-1">
                    <p><span class="text-slate-400">Người nhận:</span> <span class="font-medium text-slate-800">${order.customer_name}</span>${order.customer_phone ? ` (${order.customer_phone})` : ''} | <span class="text-slate-400">Địa chỉ:</span> ${order.shipping_address}</p>
                    <p><span class="text-slate-400">Thanh toán:</span> <span class="font-medium text-slate-800">${order.payment_method === 'BANKING' ? 'Chuyển khoản Online (payOS)' : 'Tiền mặt khi nhận hàng (COD)'}</span></p>
                </div>

                <div class="bg-slate-50/80 rounded-lg p-2.5 my-1.5 space-y-1 text-xs">
                    ${items.map(item => `
                        <div class="flex justify-between text-slate-700">
                            <span>${item.product_name} <span class="text-slate-400">x${item.quantity}</span></span>
                            <span class="font-semibold">${formatCurrency(item.price * item.quantity)}</span>
                        </div>
                    `).join('')}
                </div>

                <div class="flex justify-between items-center pt-2.5 text-xs font-bold text-slate-900 flex-wrap gap-2">
                    <div>
                        <span class="font-medium text-slate-500">Tổng thanh toán:</span>
                        <span class="text-sm font-black text-blue-600 ml-1">${formatCurrency(order.total_amount)}</span>
                    </div>
                    <div class="flex items-center gap-2">
                        ${canPayQR ? `<button onclick="reopenPayOSForOrder(${order.id}, ${order.total_amount})" class="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold">Thanh toán QR</button>` : ''}
                        ${canCancel ? `<button onclick="handleCancelOrder(${order.id})" class="px-3 py-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 text-[11px] font-semibold">Hủy đơn</button>` : ''}
                    </div>
                </div>
            </div>
        `;
    }).join('');
}

// ---------------- HỒ SƠ CÁ NHÂN ----------------
async function openProfileModal() {
    if (!API.isLoggedIn()) return;
    const modal = document.getElementById('profile-modal');
    if (!modal) return;
    modal.classList.remove('hidden');

    try {
        const res = await API.getProfile();
        const u = res.user || {};
        document.getElementById('profile-email').value = u.email || '';
        document.getElementById('profile-role').value = u.role || '';
        document.getElementById('profile-name').value = u.name || '';
        document.getElementById('profile-current-pass').value = '';
        document.getElementById('profile-new-pass').value = '';
    } catch (err) {
        showToast(err.message || 'Không tải được hồ sơ', 'error');
    }
}

function closeProfileModal() {
    document.getElementById('profile-modal')?.classList.add('hidden');
}

async function handleProfileSubmit(e) {
    e.preventDefault();
    const name = document.getElementById('profile-name').value.trim();
    const current_password = document.getElementById('profile-current-pass').value;
    const new_password = document.getElementById('profile-new-pass').value;

    try {
        const res = await API.updateProfile({ name, current_password, new_password });
        const token = API.getToken();
        if (res.user && token) {
            API.setSession(token, res.user);
            updateAuthUI();
        }
        showToast('Cập nhật hồ sơ thành công', 'success');
        closeProfileModal();
    } catch (err) {
        showToast(err.message || 'Không thể cập nhật hồ sơ', 'error');
    }
}

// ---------------- QUẢN TRỊ (ADMIN) ----------------
function openAdminModal() {
    if (!API.isAdmin()) {
        showToast('Chỉ quản trị viên mới có quyền truy cập', 'error');
        return;
    }
    document.getElementById('admin-modal')?.classList.remove('hidden');
    switchAdminTab('products');
}

function closeAdminModal() {
    document.getElementById('admin-modal')?.classList.add('hidden');
}

function switchAdminTab(tab) {
    const tabProd = document.getElementById('admin-tab-products');
    const tabOrd = document.getElementById('admin-tab-orders');
    const panelProd = document.getElementById('admin-panel-products');
    const panelOrd = document.getElementById('admin-panel-orders');

    if (tab === 'products') {
        tabProd.className = 'px-4 py-2 text-xs font-bold border-b-2 border-blue-600 text-blue-600';
        tabOrd.className = 'px-4 py-2 text-xs font-medium text-slate-500 hover:text-slate-800';
        panelProd.classList.remove('hidden');
        panelOrd.classList.add('hidden');
        loadAdminProducts();
    } else {
        tabOrd.className = 'px-4 py-2 text-xs font-bold border-b-2 border-blue-600 text-blue-600';
        tabProd.className = 'px-4 py-2 text-xs font-medium text-slate-500 hover:text-slate-800';
        panelOrd.classList.remove('hidden');
        panelProd.classList.add('hidden');
        loadAdminOrders();
    }
}

async function loadAdminProducts() {
    const listEl = document.getElementById('admin-products-list');
    if (!listEl) return;
    listEl.innerHTML = '<p class="text-xs text-slate-400">Đang tải danh sách...</p>';

    try {
        const res = await API.getProducts('', '', 1, 50, 'default');
        const products = res.products || [];
        listEl.innerHTML = products.map(p => `
            <div class="flex items-center justify-between gap-3 p-2.5 bg-white rounded-lg border border-slate-200 text-xs">
                <div class="min-w-0 flex-1">
                    <div class="font-bold text-slate-800 truncate">#${p.id} - ${p.name}</div>
                    <div class="text-[11px] text-slate-500">${p.category} | Giá: <strong class="text-blue-600">${formatCurrency(p.price)}</strong> | Kho: <strong>${p.stock}</strong></div>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                    <button onclick='editAdminProduct(${JSON.stringify(p).replace(/'/g, "&#39;")})' class="px-2.5 py-1 rounded border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold">Sửa</button>
                    <button onclick="deleteAdminProduct(${p.id})" class="px-2.5 py-1 rounded border border-rose-200 hover:bg-rose-50 text-rose-600 font-semibold">Xóa</button>
                </div>
            </div>
        `).join('');
    } catch (err) {
        listEl.innerHTML = `<p class="text-xs text-rose-600">${err.message}</p>`;
    }
}

function editAdminProduct(p) {
    document.getElementById('admin-prod-id').value = p.id;
    document.getElementById('admin-prod-form-title').innerText = `Chỉnh sửa sản phẩm #${p.id}`;
    document.getElementById('admin-prod-name').value = p.name || '';
    document.getElementById('admin-prod-category').value = p.category || 'Công nghệ & Điện tử';
    document.getElementById('admin-prod-price').value = p.price ?? 0;
    document.getElementById('admin-prod-stock').value = p.stock ?? 0;
    document.getElementById('admin-prod-img').value = p.image_url || '';
    document.getElementById('admin-prod-desc').value = p.description || '';
}

function resetAdminProductForm() {
    document.getElementById('admin-prod-id').value = '';
    document.getElementById('admin-prod-form-title').innerText = 'Thêm sản phẩm mới';
    document.getElementById('form-admin-product')?.reset();
}

async function handleAdminProductSubmit(e) {
    e.preventDefault();
    const id = document.getElementById('admin-prod-id').value;
    const payload = {
        name: document.getElementById('admin-prod-name').value.trim(),
        category: document.getElementById('admin-prod-category').value,
        price: Number(document.getElementById('admin-prod-price').value),
        stock: Number(document.getElementById('admin-prod-stock').value),
        image_url: document.getElementById('admin-prod-img').value.trim(),
        description: document.getElementById('admin-prod-desc').value.trim()
    };

    try {
        if (id) {
            await API.updateProduct(id, payload);
            showToast(`Đã cập nhật sản phẩm #${id}`, 'success');
        } else {
            await API.createProduct(payload);
            showToast('Thêm sản phẩm mới thành công', 'success');
        }
        resetAdminProductForm();
        loadAdminProducts();
        loadProductsFromBackend();
    } catch (err) {
        showToast(err.message || 'Không thể lưu sản phẩm', 'error');
    }
}

async function deleteAdminProduct(id) {
    if (!confirm(`Xóa sản phẩm #${id}?`)) return;
    try {
        await API.deleteProduct(id);
        showToast(`Đã xóa sản phẩm #${id}`, 'info');
        loadAdminProducts();
        loadProductsFromBackend();
    } catch (err) {
        showToast(err.message || 'Không thể xóa sản phẩm', 'error');
    }
}

async function loadAdminOrders() {
    const listEl = document.getElementById('admin-orders-list');
    if (!listEl) return;
    listEl.innerHTML = '<p class="text-xs text-slate-400">Đang tải danh sách đơn hàng...</p>';

    try {
        const res = await API.getOrders();
        const orders = res.orders || [];
        if (orders.length === 0) {
            listEl.innerHTML = '<p class="text-xs text-slate-400">Chưa có đơn hàng nào.</p>';
            return;
        }

        listEl.innerHTML = orders.map(o => {
            const isPaid = o.payment_status === 'PAID';
            return `
                <div class="p-3 bg-white rounded-xl border border-slate-200 text-xs space-y-2">
                    <div class="flex items-center justify-between flex-wrap gap-2">
                        <div>
                            <strong class="text-slate-900">Đơn #${o.id}</strong>
                            <span class="text-slate-500 ml-2">${o.customer_name} (${o.payment_method} - ${isPaid ? 'Đã thanh toán' : 'Chưa thanh toán'})</span>
                        </div>
                        <strong class="text-blue-600">${formatCurrency(o.total_amount)}</strong>
                    </div>
                    <div class="text-[11px] text-slate-500">Địa chỉ: ${o.shipping_address} | Trạng thái hiện tại: <strong>${o.status}</strong></div>
                    <div class="flex items-center gap-2 flex-wrap pt-1">
                        <select id="admin-status-${o.id}" class="input-minimal px-2 py-1 text-xs bg-slate-50">
                            <option value="CONFIRMED" ${o.status === 'CONFIRMED' ? 'selected' : ''}>CONFIRMED</option>
                            <option value="SHIPPING" ${o.status === 'SHIPPING' ? 'selected' : ''}>SHIPPING</option>
                            <option value="COMPLETED" ${o.status === 'COMPLETED' ? 'selected' : ''}>COMPLETED</option>
                            <option value="CANCELLED" ${o.status === 'CANCELLED' ? 'selected' : ''}>CANCELLED</option>
                        </select>
                        <button onclick="adminUpdateOrderStatus(${o.id})" class="px-3 py-1 rounded bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold">Cập nhật trạng thái</button>
                        ${!isPaid && o.status !== 'CANCELLED' ? `<button onclick="adminMarkOrderPaid(${o.id})" class="px-3 py-1 rounded border border-emerald-300 text-emerald-700 hover:bg-emerald-50 text-[11px] font-semibold">Xác nhận đã thu tiền</button>` : ''}
                    </div>
                </div>
            `;
        }).join('');
    } catch (err) {
        listEl.innerHTML = `<p class="text-xs text-rose-600">${err.message}</p>`;
    }
}

async function adminUpdateOrderStatus(orderId) {
    const status = document.getElementById(`admin-status-${orderId}`)?.value;
    if (!status) return;
    try {
        await API.updateOrderStatus(orderId, status);
        showToast(`Đã cập nhật đơn #${orderId} sang ${status}`, 'success');
        loadAdminOrders();
        loadProductsFromBackend();
    } catch (err) {
        showToast(err.message || 'Không thể cập nhật trạng thái', 'error');
    }
}

async function adminMarkOrderPaid(orderId) {
    try {
        await API.markOrderPaid(orderId);
        showToast(`Đã xác nhận thanh toán cho đơn #${orderId}`, 'success');
        loadAdminOrders();
    } catch (err) {
        showToast(err.message || 'Không thể xác nhận thanh toán', 'error');
    }
}

// ---------------- XÁC THỰC NGƯỜI DÙNG ----------------
function updateAuthUI() {
    const authLoggedOut = document.getElementById('auth-logged-out');
    const authLoggedIn = document.getElementById('auth-logged-in');
    const userNameDisplay = document.getElementById('user-name-display');
    const adminBtn = document.getElementById('btn-admin-panel');

    if (API.isLoggedIn()) {
        const user = API.getUser() || { name: 'Khách hàng' };
        if (authLoggedOut) authLoggedOut.classList.add('hidden');
        if (authLoggedIn) authLoggedIn.classList.remove('hidden');
        if (userNameDisplay) userNameDisplay.innerText = user.name || 'Khách hàng';
        if (adminBtn) {
            if (API.isAdmin()) adminBtn.classList.remove('hidden');
            else adminBtn.classList.add('hidden');
        }
    } else {
        if (authLoggedOut) authLoggedOut.classList.remove('hidden');
        if (authLoggedIn) authLoggedIn.classList.add('hidden');
        if (adminBtn) adminBtn.classList.add('hidden');
    }
}

function openAuthModal(mode = 'login') {
    const modal = document.getElementById('auth-modal');
    const loginForm = document.getElementById('login-form-container');
    const registerForm = document.getElementById('register-form-container');
    const tabLogin = document.getElementById('tab-login');
    const tabRegister = document.getElementById('tab-register');

    if (!modal) return;
    modal.classList.remove('hidden');

    if (mode === 'login') {
        loginForm.classList.remove('hidden');
        registerForm.classList.add('hidden');
        tabLogin.className = 'flex-1 py-2 text-center text-xs font-bold border-b-2 border-blue-600 text-blue-600';
        tabRegister.className = 'flex-1 py-2 text-center text-xs font-medium text-slate-500 hover:text-slate-800';
    } else {
        loginForm.classList.add('hidden');
        registerForm.classList.remove('hidden');
        tabRegister.className = 'flex-1 py-2 text-center text-xs font-bold border-b-2 border-blue-600 text-blue-600';
        tabLogin.className = 'flex-1 py-2 text-center text-xs font-medium text-slate-500 hover:text-slate-800';
    }
}

function closeAuthModal() {
    const modal = document.getElementById('auth-modal');
    if (modal) modal.classList.add('hidden');
}

async function handleLogin(e) {
    e.preventDefault();
    const email = document.getElementById('login-email').value.trim();
    const password = document.getElementById('login-password').value.trim();

    try {
        await API.login(email, password);
        state.cart = loadCartFromStorage();
        updateCartBadge();
        showToast('Đăng nhập thành công', 'success');
        closeAuthModal();
        updateAuthUI();
    } catch (err) {
        showToast(err.message || 'Sai email hoặc mật khẩu', 'error');
    }
}

async function handleRegister(e) {
    e.preventDefault();
    const name = document.getElementById('reg-name').value.trim();
    const email = document.getElementById('reg-email').value.trim();
    const password = document.getElementById('reg-password').value.trim();

    try {
        await API.register(name, email, password);
        showToast('Đăng ký tài khoản thành công! Vui lòng đăng nhập', 'success');
        openAuthModal('login');
        document.getElementById('login-email').value = email;
    } catch (err) {
        showToast(err.message || 'Không thể tạo tài khoản', 'error');
    }
}

function handleLogout() {
    API.clearSession();
    state.cart = loadCartFromStorage();
    updateCartBadge();
    updateAuthUI();
    showToast('Đã đăng xuất tài khoản', 'info');
}

function fillDemoAccount(email, pass) {
    document.getElementById('login-email').value = email;
    document.getElementById('login-password').value = pass;
}

// ---------------- GẮN CÁC SỰ KIỆN GIAO DIỆN ----------------
function setupEventListeners() {
    const searchInput = document.getElementById('search-input');
    let searchTimeout = null;
    if (searchInput) {
        searchInput.addEventListener('input', (e) => {
            clearTimeout(searchTimeout);
            searchTimeout = setTimeout(() => {
                state.searchKeyword = e.target.value.trim();
                state.currentPage = 1;
                loadProductsFromBackend();
            }, 300);
        });
    }

    const sortSelect = document.getElementById('sort-select');
    if (sortSelect) {
        sortSelect.addEventListener('change', (e) => {
            state.sortBy = e.target.value;
            state.currentPage = 1;
            loadProductsFromBackend();
        });
    }

    document.getElementById('form-login')?.addEventListener('submit', handleLogin);
    document.getElementById('form-register')?.addEventListener('submit', handleRegister);
    document.getElementById('form-checkout')?.addEventListener('submit', handleCheckoutSubmit);
    document.getElementById('form-profile')?.addEventListener('submit', handleProfileSubmit);
    document.getElementById('form-admin-product')?.addEventListener('submit', handleAdminProductSubmit);
}
