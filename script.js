/* ============================================================
   PASTRIES VENDOR - Complete JavaScript
   Serves both Admin and User pages
   ============================================================ */

(function() {
    'use strict';

    // ============================================================
    // CONSTANTS & CONFIG
    // ============================================================
    const API_BASE = '/api';
    const STORAGE_KEY = 'pastries_vendor_data';
    const SESSION_KEY = 'pastries_user_session';

    // ============================================================
    // STATE
    // ============================================================
    let state = {
        products: [],
        orders: [],
        users: [],
        notifications: [],
        comments: [],
        recovery: [],
        settings: {
            siteName: 'PASTRIES VENDOR',
            currency: 'KSh',
            deliveryFee: 50,
            vat: 0
        },
        cart: [],
        currentUser: null,
        currentSection: 'dashboard',
        darkMode: true,
        notifCount: 0,
        orderCount: 0
    };

    // ============================================================
    // HELPERS
    // ============================================================
    function uuid() {
        return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    }

    function formatDate(d) {
        const dt = new Date(d);
        return dt.toLocaleDateString() + ' ' + dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }

    function formatCurrency(amount) {
        return (state.settings.currency || 'KSh ') + Number(amount).toFixed(2);
    }

    function isAdminPage() {
        return document.querySelector('#sec-dashboard') !== null;
    }

    // ============================================================
    // TOAST SYSTEM
    // ============================================================
    function toast(message, type = 'info') {
        const icons = {
            success: 'fa-check-circle',
            error: 'fa-exclamation-circle',
            warning: 'fa-triangle-exclamation',
            info: 'fa-circle-info'
        };
        const container = document.getElementById('toastContainer');
        if (!container) return;
        const el = document.createElement('div');
        el.className = `toast ${type}`;
        el.innerHTML = `<i class="fas ${icons[type] || icons.info}"></i> ${message}`;
        container.appendChild(el);
        setTimeout(() => {
            el.style.opacity = '0';
            el.style.transform = 'translateX(60px)';
            setTimeout(() => el.remove(), 400);
        }, 3500);
    }

    // ============================================================
    // MODAL SYSTEM
    // ============================================================
    function showModal(title, html) {
        const overlay = document.getElementById('modalOverlay');
        const titleEl = document.getElementById('modalTitle');
        const bodyEl = document.getElementById('modalBody');
        if (!overlay || !titleEl || !bodyEl) return;
        titleEl.textContent = title;
        bodyEl.innerHTML = html;
        overlay.classList.add('open');
    }

    function closeModal() {
        const overlay = document.getElementById('modalOverlay');
        if (overlay) overlay.classList.remove('open');
    }

    // ============================================================
    // STORAGE OPERATIONS
    // ============================================================
    function loadState() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (raw) {
                const data = JSON.parse(raw);
                Object.assign(state, data);
            }
        } catch (e) { console.warn('Storage read error', e); }
        try {
            const cartRaw = localStorage.getItem('pastries_cart');
            if (cartRaw) state.cart = JSON.parse(cartRaw);
        } catch (e) { state.cart = []; }
        try {
            const sessRaw = localStorage.getItem(SESSION_KEY);
            if (sessRaw) state.currentUser = JSON.parse(sessRaw);
        } catch (e) { state.currentUser = null; }
        // Load theme preference
        const savedTheme = localStorage.getItem('pastries_theme');
        state.darkMode = savedTheme !== 'light';
    }

    function saveState() {
        try {
            const data = {
                products: state.products,
                orders: state.orders,
                users: state.users,
                notifications: state.notifications,
                comments: state.comments,
                recovery: state.recovery,
                settings: state.settings,
            };
            localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
            // Trigger sync to other tabs
            try {
                const syncKey = 'pastries_sync_' + Date.now();
                localStorage.setItem(syncKey, JSON.stringify({
                    source: isAdminPage() ? 'admin' : 'user',
                    data: data,
                    time: Date.now()
                }));
                setTimeout(() => localStorage.removeItem(syncKey), 500);
                const triggerKey = 'pastries_trigger_' + Date.now();
                localStorage.setItem(triggerKey, 'ping');
                setTimeout(() => localStorage.removeItem(triggerKey), 100);
            } catch (e) {}
        } catch (e) { console.warn('Storage write error', e); }
        try {
            localStorage.setItem('pastries_cart', JSON.stringify(state.cart));
        } catch (e) {}
        if (state.currentUser) {
            localStorage.setItem(SESSION_KEY, JSON.stringify(state.currentUser));
        } else {
            localStorage.removeItem(SESSION_KEY);
        }
    }

    // ============================================================
    // FORCE SYNC
    // ============================================================
    function forceSync() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (raw) {
                const data = JSON.parse(raw);
                let changed = false;
                const isAdmin = isAdminPage();

                if (isAdmin) {
                    // Admin: sync everything
                    ['products', 'orders', 'users', 'notifications', 'comments', 'recovery', 'settings'].forEach(key => {
                        if (data[key] && JSON.stringify(data[key]) !== JSON.stringify(state[key])) {
                            state[key] = JSON.parse(JSON.stringify(data[key]));
                            changed = true;
                        }
                    });
                } else {
                    // User: sync limited data
                    if (data.products && data.products.length !== state.products.length) {
                        state.products = data.products;
                        changed = true;
                    }
                    if (data.settings) {
                        state.settings = { ...state.settings, ...data.settings };
                        changed = true;
                    }
                    if (data.orders && data.orders.length > 0) {
                        data.orders.forEach(order => {
                            const existing = state.orders.find(o => o.id === order.id);
                            if (existing && existing.status !== order.status) {
                                existing.status = order.status;
                                changed = true;
                            }
                        });
                    }
                }

                if (changed) {
                    console.log('🔄 Force sync applied!');
                    renderAll();
                }
            }
        } catch (e) { console.warn('Force sync error:', e); }
    }

    // ============================================================
    // BROADCAST UPDATE
    // ============================================================
    function broadcastUpdate(type, payload) {
        try {
            const key = 'pastries_broadcast_' + Date.now();
            localStorage.setItem(key, JSON.stringify({
                type,
                payload,
                source: isAdminPage() ? 'admin' : 'user',
                time: Date.now()
            }));
            saveState();
            setTimeout(() => localStorage.removeItem(key), 1000);
        } catch (e) { console.warn('Broadcast error', e); }
    }

    // ============================================================
    // ADD NOTIFICATION
    // ============================================================
    function addNotification(message) {
        if (isAdminPage() || state.currentUser) {
            state.notifications.push({
                id: 'notif_' + uuid(),
                userId: isAdminPage() ? 'admin' : state.currentUser?.id || 'system',
                message,
                date: new Date().toISOString(),
                read: false,
            });
            if (state.notifications.length > 200) state.notifications = state.notifications.slice(-150);
            saveState();
            renderAll();
        }
    }

    // ============================================================
    // RENDER FUNCTIONS
    // ============================================================
    function renderAll() {
        const isAdmin = isAdminPage();

        if (isAdmin) {
            renderDashboard();
            renderProducts();
            renderOrders();
            renderInventory();
            renderUsers();
            renderNotifications();
            renderComments();
            renderRecovery();
            renderSettings();
            updateBadges();
            updateRecentActivity();
            updateCharts();
        } else {
            renderProducts();
            renderFeatured();
            renderCart();
            renderOrders();
            renderHistory();
            renderProfile();
            renderUserComments();
            renderNotifications();
            updateUI();
            updateCartBadge();
        }
    }

    // ---- ADMIN RENDERS ----
    function renderDashboard() {
        if (!isAdminPage()) return;
        const totalProducts = state.products.length;
        const totalUsers = state.users.length;
        const today = new Date().toDateString();
        const ordersToday = state.orders.filter(o => new Date(o.date).toDateString() === today);
        const pending = state.orders.filter(o => o.status === 'pending' || o.status === 'accepted');
        const delivered = state.orders.filter(o => o.status === 'delivered' || o.status === 'completed');
        const revenue = state.orders.filter(o => o.status === 'completed' || o.status === 'delivered')
            .reduce((sum, o) => sum + (o.total || 0), 0);
        const profit = state.orders.filter(o => o.status === 'completed' || o.status === 'delivered')
            .reduce((sum, o) => sum + (o.profit || 0), 0);
        const inventoryTotal = state.products.reduce((sum, p) => sum + (p.stock || 0), 0);

        const el = (id) => document.getElementById(id);
        if (el('statProducts')) el('statProducts').textContent = totalProducts;
        if (el('statUsers')) el('statUsers').textContent = totalUsers;
        if (el('statOrdersToday')) el('statOrdersToday').textContent = ordersToday.length;
        if (el('statPending')) el('statPending').textContent = pending.length;
        if (el('statDelivered')) el('statDelivered').textContent = delivered.length;
        if (el('statRevenue')) el('statRevenue').textContent = formatCurrency(revenue);
        if (el('statProfit')) el('statProfit').textContent = formatCurrency(profit);
        if (el('statInventory')) el('statInventory').textContent = inventoryTotal;
    }

    function renderProducts() {
        const grid = document.getElementById('productsGrid');
        if (!grid) return;
        const search = document.getElementById('productSearch');
        const query = search ? search.value.toLowerCase() : '';
        const filtered = state.products.filter(p => p.name.toLowerCase().includes(query));

        if (filtered.length === 0) {
            grid.innerHTML =
                `<div class="glass" style="padding:40px; text-align:center; grid-column:1/-1;"><p class="text-muted">No products found.</p></div>`;
            return;
        }

        const isAdmin = isAdminPage();
        grid.innerHTML = filtered.map(p => {
            const stockPct = p.stock / (p.initialStock || p.stock + 5) * 100;
            let stockClass = 'high',
                stockLabel = 'In Stock';
            if (stockPct <= 25) { stockClass = 'low';
                stockLabel = '⚠️ Low Stock'; } else if (stockPct <= 50) { stockClass = 'medium';
                stockLabel = '⚠️ Medium'; }

            if (isAdmin) {
                return `
                    <div class="product-card">
                        <img src="${p.image || 'https://via.placeholder.com/200x140/1a1f2e/00d4ff?text=Pastry'}" alt="${p.name}" />
                        <div class="name">${p.name}</div>
                        <div class="price">${formatCurrency(p.sellPrice)}</div>
                        <div class="stock ${stockClass}">${stockLabel} (${p.stock || 0} left)</div>
                        <div class="actions">
                            <button class="btn btn-sm btn-primary" onclick="editProduct('${p.id}')"><i class="fas fa-edit"></i></button>
                            <button class="btn btn-sm btn-danger" onclick="deleteProduct('${p.id}')"><i class="fas fa-trash"></i></button>
                        </div>
                    </div>
                `;
            } else {
                return `
                    <div class="product-card">
                        <img src="${p.image || 'https://via.placeholder.com/200x140/1a1f2e/00d4ff?text=Pastry'}" alt="${p.name}" />
                        <div class="name">${p.name}</div>
                        <div class="price">${formatCurrency(p.sellPrice)}</div>
                        <div class="stock">${p.stock > 0 ? 'In Stock' : 'Out of Stock'}</div>
                        <div class="qty-selector">
                            <button onclick="changeQty('${p.id}', -1)">-</button>
                            <span id="qty-${p.id}">0</span>
                            <button onclick="changeQty('${p.id}', 1)">+</button>
                        </div>
                        <button class="btn btn-sm btn-primary" onclick="addToCart('${p.id}')"><i class="fas fa-cart-plus"></i> Add</button>
                    </div>
                `;
            }
        }).join('');
    }

    function renderFeatured() {
        const grid = document.getElementById('featuredGrid');
        if (!grid) return;
        const featured = state.products.slice(0, 4);
        if (featured.length === 0) {
            grid.innerHTML =
                `<div class="glass" style="padding:20px; text-align:center; grid-column:1/-1;"><p class="text-muted">No featured products.</p></div>`;
            return;
        }
        grid.innerHTML = featured.map(p => `
            <div class="product-card">
                <img src="${p.image || 'https://via.placeholder.com/200x140/1a1f2e/00d4ff?text=Pastry'}" alt="${p.name}" />
                <div class="name">${p.name}</div>
                <div class="price">${formatCurrency(p.sellPrice)}</div>
                <button class="btn btn-sm btn-primary" onclick="addToCart('${p.id}')"><i class="fas fa-cart-plus"></i> Add</button>
            </div>
        `).join('');
    }

    function renderOrders() {
        const tbody = document.getElementById('ordersTableBody');
        if (tbody) {
            // Admin orders table
            if (state.orders.length === 0) {
                tbody.innerHTML =
                    `<tr><td colspan="7" class="text-center text-muted">No orders yet.</td></tr>`;
                return;
            }
            tbody.innerHTML = state.orders.slice().reverse().map(o => `
                <tr>
                    <td><strong>#${o.id}</strong></td>
                    <td>${o.customerName || 'Guest'}</td>
                    <td>${o.items ? o.items.reduce((s,i) => s + i.qty, 0) : 0} items</td>
                    <td>${formatCurrency(o.total || 0)}</td>
                    <td><span class="status-badge ${o.status || 'pending'}">${o.status || 'pending'}</span></td>
                    <td>${formatDate(o.date)}</td>
                    <td>
                        <select onchange="updateOrderStatus('${o.id}', this.value)" style="padding:4px 8px; border-radius:6px; background:rgba(0,0,0,0.3); color:var(--text-primary); border:1px solid var(--glass-border);">
                            <option value="pending" ${o.status==='pending'?'selected':''}>Pending</option>
                            <option value="accepted" ${o.status==='accepted'?'selected':''}>Accepted</option>
                            <option value="preparing" ${o.status==='preparing'?'selected':''}>Preparing</option>
                            <option value="delivering" ${o.status==='delivering'?'selected':''}>Out for Delivery</option>
                            <option value="delivered" ${o.status==='delivered'?'selected':''}>Delivered</option>
                            <option value="completed" ${o.status==='completed'?'selected':''}>Completed</option>
                            <option value="cancelled" ${o.status==='cancelled'?'selected':''}>Cancelled</option>
                        </select>
                    </td>
                </tr>
            `).join('');
            return;
        }

        // User orders
        const list = document.getElementById('ordersList');
        if (!list) return;
        const userOrders = state.orders.filter(o => o.customerId === (state.currentUser ? state.currentUser.id : ''));
        if (userOrders.length === 0) {
            list.innerHTML = `<p class="text-muted">You have no orders.</p>`;
            return;
        }
        const statuses = ['pending', 'accepted', 'preparing', 'delivering', 'delivered', 'completed'];
        list.innerHTML = userOrders.slice().reverse().map(o => {
            const currentIdx = statuses.indexOf(o.status);
            return `
                <div class="glass" style="padding:16px; margin-bottom:12px;">
                    <div class="flex-between">
                        <strong>Order #${o.id}</strong>
                        <span class="badge-count" style="background:${o.status === 'completed' ? '#22c55e' : o.status === 'cancelled' ? '#ef4444' : '#f59e0b'}">${o.status || 'pending'}</span>
                    </div>
                    <div class="order-status-bar">
                        ${statuses.map((s, i) => `
                            <div class="step ${i <= currentIdx ? 'active' : ''} ${i < currentIdx ? 'completed' : ''}">
                                <div class="dot"></div>
                                <span>${s.charAt(0).toUpperCase()+s.slice(1)}</span>
                            </div>
                        `).join('')}
                    </div>
                    <div class="text-muted" style="font-size:14px;">Total: ${formatCurrency(o.total)} • ${formatDate(o.date)}</div>
                    <button class="btn btn-sm btn-outline mt-12" onclick="viewReceipt('${o.id}')"><i class="fas fa-receipt"></i> Receipt</button>
                </div>
            `;
        }).join('');
    }

    function renderHistory() {
        const list = document.getElementById('historyList');
        if (!list) return;
        const userOrders = state.orders.filter(o =>
            o.customerId === (state.currentUser ? state.currentUser.id : '') &&
            (o.status === 'completed' || o.status === 'delivered')
        );
        if (userOrders.length === 0) {
            list.innerHTML = `<p class="text-muted">No completed orders.</p>`;
            return;
        }
        list.innerHTML = userOrders.slice().reverse().map(o => `
            <div class="glass" style="padding:16px; margin-bottom:12px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                <div><strong>#${o.id}</strong> • ${formatDate(o.date)} • ${formatCurrency(o.total)}</div>
                <button class="btn btn-sm btn-primary" onclick="viewReceipt('${o.id}')"><i class="fas fa-receipt"></i> Receipt</button>
            </div>
        `).join('');
    }

    function renderInventory() {
        const tbody = document.getElementById('inventoryTableBody');
        if (!tbody) return;
        if (state.products.length === 0) {
            tbody.innerHTML =
                `<tr><td colspan="4" class="text-center text-muted">No products in inventory.</td></tr>`;
            return;
        }
        tbody.innerHTML = state.products.map(p => {
            const pct = p.stock / (p.initialStock || p.stock + 5) * 100;
            let indicator = 'green',
                label = 'Healthy';
            if (pct <= 25) { indicator = 'red';
                label = 'Critical'; } else if (pct <= 50) { indicator = 'yellow';
                label = 'Low'; }
            return `
                <tr>
                    <td><strong>${p.name}</strong></td>
                    <td>${p.stock || 0}</td>
                    <td><span class="inventory-indicator ${indicator}"></span> ${label}</td>
                    <td>${p.category || 'Uncategorized'}</td>
                </tr>
            `;
        }).join('');
    }

    function renderUsers() {
        const tbody = document.getElementById('usersTableBody');
        if (!tbody) return;
        if (state.users.length === 0) {
            tbody.innerHTML =
                `<tr><td colspan="6" class="text-center text-muted">No users registered.</td></tr>`;
            return;
        }
        tbody.innerHTML = state.users.map(u => `
            <tr>
                <td><strong>${u.username}</strong></td>
                <td>${u.phone || '—'}</td>
                <td>${u.county || '—'}</td>
                <td>${u.paymentMethod || '—'}</td>
                <td>${formatDate(u.registered)}</td>
                <td>
                    <button class="btn btn-sm btn-danger" onclick="deleteUser('${u.id}')"><i class="fas fa-trash"></i></button>
                    <button class="btn btn-sm btn-warning" onclick="resetUserPass('${u.id}')"><i class="fas fa-key"></i></button>
                </td>
            </tr>
        `).join('');
    }

    function renderNotifications() {
        const list = document.getElementById('notificationsList');
        if (list) {
            const notifs = state.notifications.filter(n =>
                isAdminPage() ? true : n.userId === (state.currentUser ? state.currentUser.id : '')
            ).slice().reverse();
            if (notifs.length === 0) {
                list.innerHTML = `<p class="text-muted">No notifications.</p>`;
                return;
            }
            list.innerHTML = notifs.map(n => `
                <div class="glass" style="padding:12px 16px; display:flex; justify-content:space-between; align-items:center;">
                    <span>${n.message}</span>
                    <span class="text-muted" style="font-size:12px;">${formatDate(n.date)}</span>
                </div>
            `).join('');
        }

        const panelList = document.getElementById('notifPanelList');
        if (panelList) {
            const notifs = state.notifications.filter(n =>
                isAdminPage() ? true : n.userId === (state.currentUser ? state.currentUser.id : '')
            ).slice().reverse().slice(0, 20);
            if (notifs.length === 0) {
                panelList.innerHTML = `<p class="text-muted">No notifications.</p>`;
                return;
            }
            panelList.innerHTML = notifs.map(n => `
                <div class="notif-item">
                    <div class="notif-icon"><i class="fas fa-bell"></i></div>
                    <div class="notif-content">
                        <div class="notif-text">${n.message}</div>
                        <div class="notif-time">${formatDate(n.date)}</div>
                    </div>
                </div>
            `).join('');
        }
    }

    function renderComments() {
        const list = document.getElementById('commentsList');
        if (!list) return;
        if (state.comments.length === 0) {
            list.innerHTML = `<p class="text-muted">No feedback yet.</p>`;
            return;
        }
        list.innerHTML = state.comments.slice().reverse().map(c => `
            <div class="glass" style="padding:16px;">
                <div style="display:flex; justify-content:space-between;">
                    <strong>${c.username || 'Anonymous'}</strong>
                    <span class="text-muted" style="font-size:12px;">${formatDate(c.date)}</span>
                </div>
                <p style="margin:6px 0;">${c.message}</p>
                <span class="badge-count" style="background:${c.type === 'complaint' ? '#ef4444' : c.type === 'suggestion' ? '#f59e0b' : '#22c55e'}">${c.type || 'feedback'}</span>
                <button class="btn btn-sm btn-primary mt-12" onclick="replyComment('${c.id}')"><i class="fas fa-reply"></i> Reply</button>
            </div>
        `).join('');
    }

    function renderUserComments() {
        const list = document.getElementById('userCommentsList');
        if (!list) return;
        const userComments = state.comments.filter(c =>
            c.userId === (state.currentUser ? state.currentUser.id : '')
        );
        if (userComments.length === 0) {
            list.innerHTML = `<p class="text-muted">No feedback from you.</p>`;
            return;
        }
        list.innerHTML = userComments.slice().reverse().map(c => `
            <div class="glass" style="padding:12px; margin-bottom:8px;">
                <div class="flex-between"><span><strong>${c.type}</strong></span><span class="text-muted">${formatDate(c.date)}</span></div>
                <p>${c.message}</p>
                ${c.reply ? `<div style="background:rgba(0,212,255,0.05); padding:8px; border-radius:8px; margin-top:6px;"><strong>Admin reply:</strong> ${c.reply}</div>` : ''}
            </div>
        `).join('');
    }

    function renderRecovery() {
        const list = document.getElementById('recoveryList');
        if (!list) return;
        if (state.recovery.length === 0) {
            list.innerHTML = `<p class="text-muted">No recovery requests.</p>`;
            return;
        }
        list.innerHTML = state.recovery.map(r => `
            <div class="glass" style="padding:16px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                <div><strong>${r.username}</strong> — ${r.phone || '—'} <span class="text-muted" style="font-size:12px;">${formatDate(r.date)}</span></div>
                <div style="display:flex; gap:8px;">
                    <button class="btn btn-sm btn-success" onclick="approveRecovery('${r.id}')"><i class="fas fa-check"></i> Approve</button>
                    <button class="btn btn-sm btn-danger" onclick="rejectRecovery('${r.id}')"><i class="fas fa-times"></i> Reject</button>
                </div>
            </div>
        `).join('');
    }

    function renderSettings() {
        const s = state.settings;
        ['settingSiteName', 'settingCurrency', 'settingDeliveryFee', 'settingVAT'].forEach(id => {
            const el = document.getElementById(id);
            if (!el) return;
            if (id === 'settingSiteName') el.value = s.siteName || 'PASTRIES VENDOR';
            else if (id === 'settingCurrency') el.value = s.currency || 'KSh';
            else if (id === 'settingDeliveryFee') el.value = s.deliveryFee || 50;
            else if (id === 'settingVAT') el.value = s.vat || 0;
        });
    }

    function renderProfile() {
        if (!state.currentUser) return;
        const u = state.currentUser;
        ['profileUsername', 'profilePhone', 'profileCounty', 'profileLocation', 'profilePicture'].forEach(id => {
            const el = document.getElementById(id);
            if (!el) return;
            if (id === 'profileUsername') el.value = u.username || '';
            else if (id === 'profilePhone') el.value = u.phone || '';
            else if (id === 'profileCounty') el.value = u.county || '';
            else if (id === 'profileLocation') el.value = u.location || '';
            else if (id === 'profilePicture') el.value = u.picture || '';
        });
        const payment = document.getElementById('profilePayment');
        if (payment) payment.value = u.paymentMethod || 'MPESA';
    }

    function renderCart() {
        const container = document.getElementById('cartItems');
        if (!container) return;
        if (state.cart.length === 0) {
            container.innerHTML = `<p class="text-muted">Your cart is empty.</p>`;
            updateCartTotals();
            return;
        }
        container.innerHTML = state.cart.map((item, idx) => `
            <div class="cart-item">
                <img src="${item.image || 'https://via.placeholder.com/60/1a1f2e/00d4ff?text=Pastry'}" alt="${item.name}" />
                <div class="info">
                    <div class="name">${item.name}</div>
                    <div class="price">${formatCurrency(item.price)}</div>
                </div>
                <div class="qty-control">
                    <button onclick="updateCartQty(${idx}, -1)">-</button>
                    <span>${item.qty}</span>
                    <button onclick="updateCartQty(${idx}, 1)">+</button>
                </div>
                <button class="btn btn-sm btn-danger" onclick="removeFromCart(${idx})"><i class="fas fa-trash"></i></button>
            </div>
        `).join('');
        updateCartTotals();
    }

    function updateCartTotals() {
        const subtotal = state.cart.reduce((sum, item) => sum + item.price * item.qty, 0);
        const delivery = state.settings.deliveryFee || 50;
        const vatRate = (state.settings.vat || 0) / 100;
        const vat = subtotal * vatRate;
        const grand = subtotal + delivery + vat;

        ['cartSubtotal', 'cartDelivery', 'cartVAT', 'cartGrandTotal'].forEach(id => {
            const el = document.getElementById(id);
            if (!el) return;
            if (id === 'cartSubtotal') el.textContent = formatCurrency(subtotal);
            else if (id === 'cartDelivery') el.textContent = formatCurrency(delivery);
            else if (id === 'cartVAT') el.textContent = formatCurrency(vat);
            else if (id === 'cartGrandTotal') el.textContent = formatCurrency(grand);
        });
    }

    function updateUI() {
        const loggedIn = !!state.currentUser;
        const loginBtn = document.getElementById('loginBtn');
        const registerBtn = document.getElementById('registerBtn');
        const userGreeting = document.getElementById('userGreeting');
        const usernameDisplay = document.getElementById('usernameDisplay');

        if (loginBtn) loginBtn.style.display = loggedIn ? 'none' : 'inline-flex';
        if (registerBtn) registerBtn.style.display = loggedIn ? 'none' : 'inline-flex';
        if (userGreeting) userGreeting.style.display = loggedIn ? 'inline-flex' : 'none';
        if (usernameDisplay && loggedIn) usernameDisplay.textContent = state.currentUser.username;
    }

    function updateBadges() {
        const notifCount = state.notifications.length;
        const orderCount = state.orders.filter(o => o.status === 'pending' || o.status === 'accepted').length;
        const notifBadge = document.getElementById('notifBadge');
        const orderBadge = document.getElementById('orderBadge');
        const notifDot = document.getElementById('notifDot');
        if (notifBadge) notifBadge.textContent = notifCount;
        if (orderBadge) orderBadge.textContent = orderCount;
        if (notifDot) notifDot.style.display = notifCount > 0 ? 'block' : 'none';
    }

    function updateCartBadge() {
        const total = state.cart.reduce((sum, item) => sum + item.qty, 0);
        const badge = document.getElementById('cartBadge');
        if (badge) badge.textContent = total;
    }

    function updateRecentActivity() {
        const container = document.getElementById('recentActivity');
        if (!container) return;
        const activities = [];
        state.orders.slice(-5).forEach(o => {
            activities.push(`🛒 Order #${o.id} — ${o.status} by ${o.customerName || 'Guest'}`);
        });
        state.notifications.slice(-3).forEach(n => {
            activities.push(`🔔 ${n.message}`);
        });
        if (activities.length === 0) {
            container.innerHTML = `<p class="text-muted">No recent activity.</p>`;
            return;
        }
        container.innerHTML = activities.map(a =>
            `<div style="padding:4px 0; border-bottom:1px solid var(--glass-border);">${a}</div>`
        ).join('');
    }

    // ---- CHARTS ----
    let profitChartInstance, salesChartInstance, pieChartInstance;

    function updateCharts() {
        if (!isAdminPage()) return;
        const hours = Array.from({ length: 12 }, (_, i) => `${i+8}:00`);
        const profitData = hours.map(() => Math.floor(Math.random() * 800) + 100);

        const ctx1 = document.getElementById('profitChart');
        if (ctx1) {
            if (profitChartInstance) profitChartInstance.destroy();
            profitChartInstance = new Chart(ctx1.getContext('2d'), {
                type: 'bar',
                data: { labels: hours, datasets: [{ label: 'Profit (KSh)', data: profitData,
                        backgroundColor: 'rgba(0,212,255,0.3)', borderColor: '#00d4ff', borderWidth: 2 }] },
                options: { responsive: true, plugins: { legend: { labels: { color: '#94a3b8' } } },
                    scales: { y: { ticks: { color: '#94a3b8' } }, x: { ticks: { color: '#94a3b8' } } } }
            });
        }

        const ctx2 = document.getElementById('salesChart');
        if (ctx2) {
            const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
            const salesData = days.map(() => Math.floor(Math.random() * 5000) + 500);
            if (salesChartInstance) salesChartInstance.destroy();
            salesChartInstance = new Chart(ctx2.getContext('2d'), {
                type: 'line',
                data: { labels: days, datasets: [{ label: 'Sales (KSh)', data: salesData,
                        borderColor: '#a855f7', backgroundColor: 'rgba(168,85,247,0.1)',
                        fill: true, tension: 0.3, pointBackgroundColor: '#a855f7' }] },
                options: { responsive: true, plugins: { legend: { labels: { color: '#94a3b8' } } },
                    scales: { y: { ticks: { color: '#94a3b8' } }, x: { ticks: { color: '#94a3b8' } } } }
            });
        }

        const ctx3 = document.getElementById('pieChart');
        if (ctx3) {
            const productSales = {};
            state.orders.forEach(o => {
                if (o.items) {
                    o.items.forEach(item => {
                        productSales[item.name] = (productSales[item.name] || 0) + item.qty;
                    });
                }
            });
            const labels = Object.keys(productSales).slice(0, 5);
            const values = labels.map(k => productSales[k]);
            if (pieChartInstance) pieChartInstance.destroy();
            pieChartInstance = new Chart(ctx3.getContext('2d'), {
                type: 'doughnut',
                data: { labels: labels.length ? labels : ['No Data'], datasets: [{ data: labels.length ? values : [
                            1
                        ], backgroundColor: ['#00d4ff', '#a855f7', '#22d3ee', '#f59e0b', '#22c55e'] }] },
                options: { responsive: true, plugins: { legend: { labels: { color: '#94a3b8' } } } }
            });
        }
    }

    // ============================================================
    // CART OPERATIONS (User)
    // ============================================================
    window.changeQty = function(productId, delta) {
        const input = document.getElementById('qty-' + productId);
        if (!input) return;
        let val = parseInt(input.textContent) || 0;
        val = Math.max(0, val + delta);
        input.textContent = val;
    };

    window.addToCart = function(productId) {
        const product = state.products.find(p => p.id === productId);
        if (!product) return toast('Product not found', 'error');
        const qtyInput = document.getElementById('qty-' + productId);
        const qty = qtyInput ? parseInt(qtyInput.textContent) || 1 : 1;
        if (qty <= 0) return toast('Select quantity', 'warning');
        if (product.stock < qty) return toast('Not enough stock', 'error');

        const existing = state.cart.find(item => item.productId === productId);
        if (existing) {
            existing.qty += qty;
        } else {
            state.cart.push({
                productId: product.id,
                name: product.name,
                price: product.sellPrice,
                image: product.image,
                qty: qty,
            });
        }
        saveState();
        renderAll();
        toast(`${product.name} added to cart!`, 'success');
        broadcastUpdate('cart_update', { productId, qty });
    };

    window.updateCartQty = function(index, delta) {
        if (index < 0 || index >= state.cart.length) return;
        const item = state.cart[index];
        item.qty = Math.max(1, item.qty + delta);
        if (item.qty === 0) {
            state.cart.splice(index, 1);
        }
        saveState();
        renderAll();
    };

    window.removeFromCart = function(index) {
        state.cart.splice(index, 1);
        saveState();
        renderAll();
        toast('Item removed', 'warning');
    };

    // ============================================================
    // CHECKOUT (User)
    // ============================================================
    document.addEventListener('click', function(e) {
        if (e.target && e.target.id === 'checkoutBtn') {
            if (!state.currentUser) {
                toast('Please login first', 'error');
                showLoginModal();
                return;
            }
            if (state.cart.length === 0) {
                toast('Cart is empty', 'warning');
                return;
            }
            const subtotal = state.cart.reduce((s, i) => s + i.price * i.qty, 0);
            const delivery = state.settings.deliveryFee || 50;
            const vatRate = (state.settings.vat || 0) / 100;
            const vat = subtotal * vatRate;
            const grand = subtotal + delivery + vat;
            showModal('Checkout', `
                <div class="form-group"><label>Delivery Location</label><input type="text" id="checkoutLocation" value="${state.currentUser.location || ''}" placeholder="e.g. Nairobi, Westlands" /></div>
                <div class="form-group"><label>Phone Number</label><input type="text" id="checkoutPhone" value="${state.currentUser.phone || ''}" placeholder="0712345678" /></div>
                <div class="form-group"><label>Payment Method</label>
                    <select id="checkoutPayment"><option>MPESA</option><option>KCB</option><option>Equity</option><option>Other</option></select>
                </div>
                <div style="background:var(--glass-bg); padding:12px; border-radius:8px; margin:12px 0;">
                    <div class="flex-between"><span>Subtotal</span><span>${formatCurrency(subtotal)}</span></div>
                    <div class="flex-between"><span>Delivery</span><span>${formatCurrency(delivery)}</span></div>
                    <div class="flex-between"><span>VAT</span><span>${formatCurrency(vat)}</span></div>
                    <div class="flex-between" style="font-weight:700; font-size:18px;"><span>Grand Total</span><span>${formatCurrency(grand)}</span></div>
                </div>
                <button class="btn btn-success btn-block" id="placeOrderBtn"><i class="fas fa-check"></i> Place Order</button>
            `);
            document.getElementById('placeOrderBtn').addEventListener('click', placeOrder);
        }
    });

    async function placeOrder() {
        const location = document.getElementById('checkoutLocation').value.trim();
        const phone = document.getElementById('checkoutPhone').value.trim();
        const payment = document.getElementById('checkoutPayment').value;
        if (!location || !phone) {
            toast('Please fill in all fields', 'error');
            return;
        }
        const items = state.cart.map(item => ({
            productId: item.productId,
            name: item.name,
            qty: item.qty,
            price: item.price,
        }));
        const subtotal = state.cart.reduce((s, i) => s + i.price * i.qty, 0);
        const delivery = state.settings.deliveryFee || 50;
        const vatRate = (state.settings.vat || 0) / 100;
        const vat = subtotal * vatRate;
        const total = subtotal + delivery + vat;
        const profit = state.cart.reduce((s, i) => {
            const p = state.products.find(pr => pr.id === i.productId);
            return s + (p ? (p.sellPrice - p.prodPrice) * i.qty : 0);
        }, 0);

        const order = {
            id: 'ord_' + uuid(),
            customerId: state.currentUser.id,
            customerName: state.currentUser.username,
            items: items,
            subtotal,
            delivery,
            vat,
            total,
            profit,
            status: 'pending',
            date: new Date().toISOString(),
            location,
            phone,
            paymentMethod: payment,
            paid: false,
        };

        if (payment === 'MPESA') {
            toast('Sending STK Push to your phone...', 'info');
            await new Promise(resolve => setTimeout(resolve, 3000));
            order.paid = true;
            order.status = 'accepted';
            toast('✅ Payment confirmed! Order placed.', 'success');
        } else {
            order.paid = true;
            order.status = 'accepted';
            toast('Order placed successfully!', 'success');
        }

        order.items.forEach(item => {
            const product = state.products.find(p => p.id === item.productId);
            if (product) {
                product.stock = Math.max(0, product.stock - item.qty);
            }
        });

        state.orders.push(order);
        state.cart = [];
        saveState();
        renderAll();
        closeModal();

        addNotification(`New order #${order.id} from ${order.customerName}`);
        broadcastUpdate('new_order', { orderId: order.id });
        toast('Order placed successfully!', 'success');
    }

    // ============================================================
    // RECEIPT (User)
    // ============================================================
    window.viewReceipt = function(orderId) {
        const order = state.orders.find(o => o.id === orderId);
        if (!order) return toast('Order not found', 'error');
        const itemsHtml = order.items.map(item => `
            <div class="receipt-item"><span>${item.name} × ${item.qty}</span><span>${formatCurrency(item.price * item.qty)}</span></div>
        `).join('');
        const receiptHtml = `
            <div class="receipt" id="receiptContent">
                <div class="receipt-header">
                    <h2>PASTRIES VENDOR</h2>
                    <p>Receipt #${order.id}</p>
                    <p class="text-muted">${formatDate(order.date)}</p>
                </div>
                <div><strong>Customer:</strong> ${order.customerName}</div>
                <div><strong>Phone:</strong> ${order.phone}</div>
                <div><strong>Location:</strong> ${order.location}</div>
                <div style="border-top:1px solid var(--glass-border); margin:12px 0;"></div>
                ${itemsHtml}
                <div style="border-top:1px solid var(--glass-border); margin:12px 0;"></div>
                <div class="receipt-item"><span>Subtotal</span><span>${formatCurrency(order.subtotal)}</span></div>
                <div class="receipt-item"><span>Delivery</span><span>${formatCurrency(order.delivery)}</span></div>
                <div class="receipt-item"><span>VAT</span><span>${formatCurrency(order.vat)}</span></div>
                <div class="receipt-total flex-between"><span>Total</span><span>${formatCurrency(order.total)}</span></div>
                <div class="text-muted" style="margin-top:8px;">Payment: ${order.paymentMethod} • Status: ${order.status}</div>
                <button class="btn btn-sm btn-primary mt-12" onclick="printReceipt()"><i class="fas fa-print"></i> Print</button>
            </div>
        `;
        showModal('Receipt', receiptHtml);
    };

    window.printReceipt = function() {
        const content = document.getElementById('receiptContent');
        if (content) {
            const win = window.open('', '_blank');
            win.document.write(`
                <html><head><title>Receipt</title>
                <style>body{font-family:sans-serif; padding:20px; background:#fff; color:#000;} .receipt{max-width:500px; margin:0 auto;} .flex-between{display:flex; justify-content:space-between;}</style>
                </head><body>${content.outerHTML}</body></html>
            `);
            win.document.close();
            win.print();
        }
    };

    // ============================================================
    // ADMIN OPERATIONS
    // ============================================================
    window.editProduct = function(id) {
        if (!isAdminPage()) return;
        const p = state.products.find(x => x.id === id);
        if (!p) return toast('Product not found', 'error');
        showModal('Edit Product', `
            <div class="form-group"><label>Product Name</label><input type="text" id="editPName" value="${p.name}" /></div>
            <div class="form-row">
                <div class="form-group"><label>Production Price</label><input type="number" id="editPProdPrice" value="${p.prodPrice}" /></div>
                <div class="form-group"><label>Selling Price</label><input type="number" id="editPSellPrice" value="${p.sellPrice}" /></div>
            </div>
            <div class="form-group"><label>Stock</label><input type="number" id="editPStock" value="${p.stock}" /></div>
            <div class="form-group"><label>Category</label><input type="text" id="editPCategory" value="${p.category || ''}" /></div>
            <div class="form-group"><label>Description</label><textarea id="editPDesc">${p.description || ''}</textarea></div>
            <div class="form-group file-upload-wrapper">
                <label>Product Image</label>
                <input type="file" id="editPImageFile" accept="image/*" />
                <img id="editPImagePreview" class="preview" src="${p.image || ''}" alt="Preview" style="${p.image ? '' : 'display:none;'}" />
            </div>
            <button class="btn btn-primary w-full" onclick="saveProductEdit('${id}')"><i class="fas fa-save"></i> Update Product</button>
        `);
        document.getElementById('editPImageFile').addEventListener('change', function(e) {
            const file = e.target.files[0];
            if (file) {
                const reader = new FileReader();
                reader.onload = function(ev) {
                    const preview = document.getElementById('editPImagePreview');
                    preview.src = ev.target.result;
                    preview.style.display = 'block';
                };
                reader.readAsDataURL(file);
            }
        });
    };

    window.saveProductEdit = function(id) {
        const name = document.getElementById('editPName').value.trim();
        const prodPrice = parseFloat(document.getElementById('editPProdPrice').value);
        const sellPrice = parseFloat(document.getElementById('editPSellPrice').value);
        const stock = parseInt(document.getElementById('editPStock').value) || 0;
        const category = document.getElementById('editPCategory').value.trim();
        const description = document.getElementById('editPDesc').value.trim();
        const preview = document.getElementById('editPImagePreview');
        let image = preview.src || '';

        if (!name) return toast('Product name is required', 'error');
        if (isNaN(prodPrice) || isNaN(sellPrice)) return toast('Prices must be numbers', 'error');

        const idx = state.products.findIndex(x => x.id === id);
        if (idx === -1) return toast('Product not found', 'error');
        state.products[idx] = { ...state.products[idx], name, prodPrice, sellPrice, stock, category, description, image };
        saveState();
        renderAll();
        closeModal();
        toast('Product updated!', 'success');
        broadcastUpdate('product_updated', { id, name });
    };

    window.deleteProduct = function(id) {
        if (!isAdminPage()) return;
        if (!confirm('Delete this product?')) return;
        state.products = state.products.filter(p => p.id !== id);
        saveState();
        renderAll();
        toast('Product deleted', 'warning');
        broadcastUpdate('product_deleted', { id });
    };

    window.updateOrderStatus = function(id, status) {
        const o = state.orders.find(x => x.id === id);
        if (!o) return toast('Order not found', 'error');
        o.status = status;
        o.date = new Date().toISOString();
        saveState();
        renderAll();
        toast(`Order #${id} → ${status}`, 'info');
        addNotification(`Order #${id} status changed to ${status}`);
        broadcastUpdate('order_update', { orderId: id, status });
    };

    window.deleteUser = function(id) {
        if (!isAdminPage()) return;
        if (!confirm('Delete this user?')) return;
        state.users = state.users.filter(u => u.id !== id);
        saveState();
        renderAll();
        toast('User deleted', 'warning');
        broadcastUpdate('user_deleted', { id });
    };

    window.resetUserPass = function(id) {
        if (!isAdminPage()) return;
        if (!confirm('Reset password for this user?')) return;
        toast('Password reset link sent to user', 'success');
        addNotification(`Password reset requested for user ${id}`);
    };

    window.replyComment = function(id) {
        if (!isAdminPage()) return;
        const msg = prompt('Reply to this feedback:');
        if (msg) {
            const c = state.comments.find(x => x.id === id);
            if (c) {
                c.reply = msg;
                c.replyDate = new Date().toISOString();
                saveState();
                renderAll();
                toast('Reply sent!', 'success');
                broadcastUpdate('comment_replied', { id });
            }
        }
    };

    window.approveRecovery = function(id) {
        if (!isAdminPage()) return;
        state.recovery = state.recovery.filter(r => r.id !== id);
        saveState();
        renderAll();
        toast('Recovery approved', 'success');
        addNotification(`Password recovery approved`);
        broadcastUpdate('recovery_approved', { id });
    };

    window.rejectRecovery = function(id) {
        if (!isAdminPage()) return;
        state.recovery = state.recovery.filter(r => r.id !== id);
        saveState();
        renderAll();
        toast('Recovery rejected', 'warning');
    };

    // ---- ADD PRODUCT (Admin) ----
    document.addEventListener('click', function(e) {
        if (e.target && e.target.id === 'addProductBtn') {
            if (!isAdminPage()) return;
            showModal('Add Product', `
                <div class="form-group"><label>Product Name *</label><input type="text" id="addPName" placeholder="e.g. Chocolate Croissant" /></div>
                <div class="form-row">
                    <div class="form-group"><label>Production Price (KSh) *</label><input type="number" id="addPProdPrice" placeholder="50" /></div>
                    <div class="form-group"><label>Selling Price (KSh) *</label><input type="number" id="addPSellPrice" placeholder="120" /></div>
                </div>
                <div class="form-group"><label>Stock *</label><input type="number" id="addPStock" placeholder="50" /></div>
                <div class="form-group"><label>Category</label><input type="text" id="addPCategory" placeholder="Pastry" /></div>
                <div class="form-group"><label>Description</label><textarea id="addPDesc" placeholder="Delicious pastry..."></textarea></div>
                <div class="form-group file-upload-wrapper">
                    <label>Product Image</label>
                    <div style="display:flex; gap:8px; margin-bottom:8px;">
                        <input type="text" id="addPImageUrl" placeholder="Paste image URL here..." style="flex:1;" />
                        <button class="btn btn-sm btn-outline" onclick="previewImageUrl('addPImageUrl', 'addPImagePreview')"><i class="fas fa-eye"></i> Preview</button>
                    </div>
                    <div style="display:flex; align-items:center; gap:12px; margin:8px 0;">
                        <span style="color:var(--text-secondary); font-size:13px;">OR</span>
                        <input type="file" id="addPImageFile" accept="image/*" style="flex:1;" />
                    </div>
                    <img id="addPImagePreview" class="preview" style="display:none; max-width:200px; max-height:150px; margin-top:8px; border-radius:8px; border:1px solid var(--glass-border);" alt="Preview" />
                </div>
                <button class="btn btn-primary w-full" onclick="saveNewProduct()"><i class="fas fa-plus"></i> Add Product</button>
            `);
            document.getElementById('addPImageFile').addEventListener('change', function(e) {
                const file = e.target.files[0];
                if (file) {
                    const reader = new FileReader();
                    reader.onload = function(ev) {
                        const preview = document.getElementById('addPImagePreview');
                        preview.src = ev.target.result;
                        preview.style.display = 'block';
                        document.getElementById('addPImageUrl').value = '';
                    };
                    reader.readAsDataURL(file);
                }
            });
            document.getElementById('addPImageUrl').addEventListener('input', function() {
                if (this.value.trim()) {
                    document.getElementById('addPImageFile').value = '';
                }
            });
        }
    });

    window.saveNewProduct = function() {
        if (!isAdminPage()) return;
        const name = document.getElementById('addPName').value.trim();
        const prodPrice = parseFloat(document.getElementById('addPProdPrice').value);
        const sellPrice = parseFloat(document.getElementById('addPSellPrice').value);
        const stock = parseInt(document.getElementById('addPStock').value) || 0;
        const category = document.getElementById('addPCategory').value.trim();
        const description = document.getElementById('addPDesc').value.trim();
        const imageUrl = document.getElementById('addPImageUrl').value.trim();
        const preview = document.getElementById('addPImagePreview');
        let image = imageUrl || (preview.src && preview.style.display !== 'none' ? preview.src :
            'https://via.placeholder.com/200x140/1a1f2e/00d4ff?text=Pastry');

        if (!name) return toast('Product name is required', 'error');
        if (isNaN(prodPrice) || isNaN(sellPrice)) return toast('Prices must be numbers', 'error');
        if (sellPrice <= prodPrice) return toast('Selling price must be higher than production price', 'warning');

        const product = {
            id: 'prod_' + uuid(),
            name,
            prodPrice,
            sellPrice,
            profit: sellPrice - prodPrice,
            stock,
            initialStock: stock,
            category: category || 'Uncategorized',
            description: description || '',
            image: image,
            date: new Date().toISOString(),
        };
        state.products.push(product);
        saveState();
        renderAll();
        closeModal();
        toast('Product added!', 'success');
        addNotification(`New product: ${name}`);
        broadcastUpdate('product_added', product);
    };

    window.previewImageUrl = function(urlInputId, previewId) {
        const url = document.getElementById(urlInputId).value.trim();
        const preview = document.getElementById(previewId);
        if (url) {
            try {
                new URL(url);
                preview.src = url;
                preview.style.display = 'block';
                document.getElementById('addPImageFile').value = '';
                toast('Image preview loaded!', 'success');
            } catch (e) {
                toast('Invalid URL. Please enter a valid image URL.', 'error');
            }
        } else {
            toast('Please paste an image URL first.', 'warning');
        }
    };

    // ---- SETTINGS SAVE (Admin) ----
    document.addEventListener('click', function(e) {
        if (e.target && e.target.id === 'saveSettingsBtn') {
            if (!isAdminPage()) return;
            state.settings.siteName = document.getElementById('settingSiteName').value.trim();
            state.settings.currency = document.getElementById('settingCurrency').value.trim();
            state.settings.deliveryFee = parseFloat(document.getElementById('settingDeliveryFee').value) || 0;
            state.settings.vat = parseFloat(document.getElementById('settingVAT').value) || 0;
            saveState();
            toast('Settings saved!', 'success');
            broadcastUpdate('settings_updated', state.settings);
        }
    });

    // ---- REPORT PERIOD BUTTONS ----
    document.addEventListener('click', function(e) {
        const btn = e.target.closest('[data-report]');
        if (btn && isAdminPage()) {
            const period = btn.dataset.report;
            const content = document.getElementById('reportContent');
            if (!content) return;
            const orders = state.orders;
            const totalRevenue = orders.reduce((s, o) => s + (o.total || 0), 0);
            const totalProfit = orders.reduce((s, o) => s + (o.profit || 0), 0);
            content.innerHTML = `
                <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:16px; margin-bottom:16px;">
                    <div class="glass" style="padding:16px; text-align:center;"><div class="text-muted">Total Orders</div><div style="font-size:24px; font-weight:700;">${orders.length}</div></div>
                    <div class="glass" style="padding:16px; text-align:center;"><div class="text-muted">Revenue</div><div style="font-size:24px; font-weight:700; color:var(--neon-blue);">${formatCurrency(totalRevenue)}</div></div>
                    <div class="glass" style="padding:16px; text-align:center;"><div class="text-muted">Profit</div><div style="font-size:24px; font-weight:700; color:#22c55e;">${formatCurrency(totalProfit)}</div></div>
                </div>
                <div class="table-wrap"><table>
                    <thead><tr><th>Order</th><th>Customer</th><th>Total</th><th>Status</th><th>Date</th></tr></thead>
                    <tbody>${orders.slice(0,20).map(o => `
                        <tr><td>#${o.id}</td><td>${o.customerName || 'Guest'}</td><td>${formatCurrency(o.total||0)}</td><td><span class="status-badge ${o.status||'pending'}">${o.status||'pending'}</span></td><td>${formatDate(o.date)}</td></tr>
                    `).join('')}</tbody>
                </table></div>
                <p class="text-muted mt-12">Showing ${period} report (${orders.length} orders)</p>
            `;
            document.querySelectorAll('[data-report]').forEach(b => b.classList.toggle('btn-primary', b === btn));
        }
    });

    // ============================================================
    // AUTH OPERATIONS (User)
    // ============================================================
    function showLoginModal() {
        showModal('Login', `
            <div class="form-group"><label>Username</label><input type="text" id="loginUsername" /></div>
            <div class="form-group"><label>Password</label><input type="password" id="loginPassword" /></div>
            <div class="form-group"><label><input type="checkbox" id="loginRemember" checked /> Remember Me</label></div>
            <button class="btn btn-primary btn-block" id="loginSubmitBtn"><i class="fas fa-sign-in-alt"></i> Login</button>
            <p class="text-muted mt-12 text-center"><a href="#" id="forgotPasswordLink">Forgot Password?</a></p>
        `);
        document.getElementById('loginSubmitBtn').addEventListener('click', () => {
            const username = document.getElementById('loginUsername').value.trim();
            const password = document.getElementById('loginPassword').value;
            if (!username || !password) return toast('Please fill in all fields', 'error');
            const user = state.users.find(u => u.username === username && u.password === password);
            if (user) {
                state.currentUser = user;
                saveState();
                renderAll();
                closeModal();
                toast('Welcome back!', 'success');
                addNotification(`User ${username} logged in`);
                broadcastUpdate('user_login', { username });
            } else {
                toast('Invalid credentials', 'error');
            }
        });
        document.getElementById('forgotPasswordLink').addEventListener('click', (e) => {
            e.preventDefault();
            closeModal();
            showForgotPasswordModal();
        });
    }

    function showRegisterModal() {
        showModal('Register', `
            <div class="form-group"><label>Username *</label><input type="text" id="regUsername" /></div>
            <div class="form-group"><label>Password *</label><input type="password" id="regPassword" /></div>
            <div class="form-group"><label>Phone *</label><input type="text" id="regPhone" /></div>
            <div class="form-group"><label>County</label><input type="text" id="regCounty" /></div>
            <div class="form-group"><label>Specific Location</label><input type="text" id="regLocation" /></div>
            <div class="form-group"><label>Profile Picture URL</label><input type="text" id="regPicture" /></div>
            <div class="form-group"><label>Preferred Payment</label>
                <select id="regPayment"><option>MPESA</option><option>KCB</option><option>Equity</option><option>Other</option></select>
            </div>
            <button class="btn btn-primary btn-block" id="registerSubmitBtn"><i class="fas fa-user-plus"></i> Register</button>
        `);
        document.getElementById('registerSubmitBtn').addEventListener('click', () => {
            const username = document.getElementById('regUsername').value.trim();
            const password = document.getElementById('regPassword').value;
            const phone = document.getElementById('regPhone').value.trim();
            const county = document.getElementById('regCounty').value.trim();
            const location = document.getElementById('regLocation').value.trim();
            const picture = document.getElementById('regPicture').value.trim();
            const payment = document.getElementById('regPayment').value;
            if (!username || !password || !phone) return toast('Username, Password, Phone are required', 'error');
            if (state.users.find(u => u.username === username)) return toast('Username taken', 'error');
            const newUser = {
                id: 'user_' + uuid(),
                username,
                password,
                phone,
                county,
                location,
                picture: picture || 'https://via.placeholder.com/100/1a1f2e/00d4ff?text=User',
                paymentMethod: payment,
                registered: new Date().toISOString(),
            };
            state.users.push(newUser);
            state.currentUser = newUser;
            saveState();
            renderAll();
            closeModal();
            toast('Registration successful!', 'success');
            addNotification(`New user registered: ${username}`);
            broadcastUpdate('user_registered', { username });
        });
    }

    function showForgotPasswordModal() {
        showModal('Forgot Password', `
            <div class="form-group"><label>Username</label><input type="text" id="forgotUsername" /></div>
            <button class="btn btn-warning btn-block" id="forgotSubmitBtn"><i class="fas fa-key"></i> Request Recovery</button>
        `);
        document.getElementById('forgotSubmitBtn').addEventListener('click', () => {
            const username = document.getElementById('forgotUsername').value.trim();
            if (!username) return toast('Enter username', 'error');
            const user = state.users.find(u => u.username === username);
            if (!user) return toast('User not found', 'error');
            state.recovery.push({
                id: 'rec_' + uuid(),
                username: username,
                phone: user.phone || '',
                date: new Date().toISOString(),
            });
            saveState();
            toast('Recovery request sent to admin', 'success');
            closeModal();
            broadcastUpdate('recovery_request', { username });
        });
    }

    // ---- PROFILE UPDATE (User) ----
    document.addEventListener('click', function(e) {
        if (e.target && e.target.id === 'updateProfileBtn') {
            if (!state.currentUser) return toast('Not logged in', 'error');
            const phone = document.getElementById('profilePhone').value.trim();
            const county = document.getElementById('profileCounty').value.trim();
            const location = document.getElementById('profileLocation').value.trim();
            const picture = document.getElementById('profilePicture').value.trim();
            const paymentMethod = document.getElementById('profilePayment').value;
            const password = document.getElementById('profilePassword').value;

            state.currentUser.phone = phone;
            state.currentUser.county = county;
            state.currentUser.location = location;
            state.currentUser.picture = picture;
            state.currentUser.paymentMethod = paymentMethod;
            if (password) {
                state.currentUser.password = password;
            }
            saveState();
            renderAll();
            toast('Profile updated!', 'success');
        }
    });

    // ---- COMPLAINTS (User) ----
    document.addEventListener('click', function(e) {
        if (e.target && e.target.id === 'submitComplaintBtn') {
            if (!state.currentUser) return toast('Please login', 'error');
            const type = document.getElementById('complaintType').value;
            const message = document.getElementById('complaintMessage').value.trim();
            if (!message) return toast('Please enter a message', 'error');
            const comment = {
                id: 'cmt_' + uuid(),
                userId: state.currentUser.id,
                username: state.currentUser.username,
                type: type,
                message: message,
                date: new Date().toISOString(),
            };
            state.comments.push(comment);
            saveState();
            renderAll();
            document.getElementById('complaintMessage').value = '';
            toast('Feedback submitted!', 'success');
            addNotification(`New ${type} from ${state.currentUser.username}`);
            broadcastUpdate('new_comment', comment);
        }
    });

    // ============================================================
    // NAVIGATION
    // ============================================================
    function navigateTo(section) {
        const sections = {
            dashboard: document.getElementById('sec-dashboard'),
            products: document.getElementById('sec-products'),
            orders: document.getElementById('sec-orders'),
            inventory: document.getElementById('sec-inventory'),
            users: document.getElementById('sec-users'),
            reports: document.getElementById('sec-reports'),
            notifications: document.getElementById('sec-notifications'),
            comments: document.getElementById('sec-comments'),
            recovery: document.getElementById('sec-recovery'),
            settings: document.getElementById('sec-settings'),
            home: document.getElementById('sec-home'),
            cart: document.getElementById('sec-cart'),
            history: document.getElementById('sec-history'),
            profile: document.getElementById('sec-profile'),
            complaints: document.getElementById('sec-complaints'),
            faq: document.getElementById('sec-faq'),
        };

        Object.keys(sections).forEach(key => {
            if (sections[key]) {
                sections[key].classList.toggle('active', key === section);
            }
        });

        document.querySelectorAll('.sidebar-nav a').forEach(a => {
            a.classList.toggle('active', a.dataset.section === section);
        });

        state.currentSection = section;
        const names = {
            dashboard: 'Dashboard',
            products: 'Products',
            orders: 'Orders',
            inventory: 'Inventory',
            users: 'Users',
            reports: 'Reports',
            notifications: 'Notifications',
            comments: 'Feedback',
            recovery: 'Recovery',
            settings: 'Settings',
            home: 'Home',
            cart: 'Cart',
            history: 'Purchase History',
            profile: 'Profile',
            complaints: 'Feedback',
            faq: 'Help Center'
        };
        const title = document.getElementById('pageTitle');
        if (title) title.textContent = names[section] || 'Dashboard';

        if (window.innerWidth <= 768) {
            const sidebar = document.getElementById('sidebar');
            const main = document.getElementById('mainContent');
            if (sidebar) sidebar.classList.add('closed');
            if (main) main.classList.add('expanded');
        }

        if (section === 'dashboard' && isAdminPage()) {
            setTimeout(updateCharts, 100);
        }
    }

    // ============================================================
    // LOGOUT
    // ============================================================
    document.addEventListener('click', function(e) {
        if (e.target && e.target.id === 'logoutBtn') {
            e.preventDefault();
            state.currentUser = null;
            saveState();
            renderAll();
            toast('Logged out', 'info');
            if (!isAdminPage()) {
                window.location.reload();
            }
        }
    });

    // ============================================================
    // STORAGE EVENT LISTENER
    // ============================================================
    window.addEventListener('storage', function(e) {
        if (e.key && e.key.startsWith('pastries_broadcast_')) {
            try {
                const data = JSON.parse(e.newValue);
                if (data && data.source !== (isAdminPage() ? 'admin' : 'user')) {
                    setTimeout(forceSync, 100);
                }
            } catch (ex) { /* ignore */ }
        }
        if (e.key === STORAGE_KEY && e.newValue) {
            setTimeout(forceSync, 100);
        }
    });

    // ============================================================
    // INITIALIZATION
    // ============================================================
    function init() {
        loadState();

        // Setup theme
        const savedTheme = localStorage.getItem('pastries_theme');
        if (savedTheme === 'light') {
            document.body.classList.add('light');
            const themeToggle = document.getElementById('themeToggle');
            if (themeToggle) themeToggle.innerHTML = '<i class="fas fa-sun"></i>';
            state.darkMode = false;
        }

        // Setup clock
        function updateClock() {
            const clock = document.getElementById('liveClock');
            if (clock) {
                const now = new Date();
                clock.textContent = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
            }
        }
        setInterval(updateClock, 1000);
        updateClock();

        // Sidebar toggle
        const toggleBtn = document.getElementById('toggleSidebar');
        if (toggleBtn) {
            toggleBtn.addEventListener('click', function() {
                const sidebar = document.getElementById('sidebar');
                const main = document.getElementById('mainContent');
                if (sidebar) sidebar.classList.toggle('closed');
                if (main) main.classList.toggle('expanded');
            });
        }

        // Theme toggle
        const themeToggle = document.getElementById('themeToggle');
        if (themeToggle) {
            themeToggle.addEventListener('click', function() {
                document.body.classList.toggle('light');
                const isLight = document.body.classList.contains('light');
                this.innerHTML = isLight ? '<i class="fas fa-sun"></i>' : '<i class="fas fa-moon"></i>';
                localStorage.setItem('pastries_theme', isLight ? 'light' : 'dark');
                state.darkMode = !isLight;
            });
        }

        // Notification panel
        const notifPanelBtn = document.getElementById('notifPanelBtn');
        const notifPanel = document.getElementById('notifPanel');
        const notifPanelClose = document.getElementById('notifPanelClose');
        if (notifPanelBtn && notifPanel) {
            notifPanelBtn.addEventListener('click', () => notifPanel.classList.toggle('open'));
        }
        if (notifPanelClose && notifPanel) {
            notifPanelClose.addEventListener('click', () => notifPanel.classList.remove('open'));
        }

        // Modal close
        const modalClose = document.getElementById('modalClose');
        const modalOverlay = document.getElementById('modalOverlay');
        if (modalClose) modalClose.addEventListener('click', closeModal);
        if (modalOverlay) {
            modalOverlay.addEventListener('click', function(e) {
                if (e.target === this) closeModal();
            });
        }

        // Product search
        const productSearch = document.getElementById('productSearch');
        if (productSearch) {
            productSearch.addEventListener('input', renderProducts);
        }

        // FAQ accordion
        document.querySelectorAll('.faq-item .question').forEach(q => {
            q.addEventListener('click', function() {
                this.parentElement.classList.toggle('open');
            });
        });

        // Auth buttons
        const loginBtn = document.getElementById('loginBtn');
        const registerBtn = document.getElementById('registerBtn');
        if (loginBtn) loginBtn.addEventListener('click', showLoginModal);
        if (registerBtn) registerBtn.addEventListener('click', showRegisterModal);

        // Navigation
        document.getElementById('sidebarNav')?.addEventListener('click', function(e) {
            const link = e.target.closest('a');
            if (!link || !link.dataset.section) return;
            e.preventDefault();
            navigateTo(link.dataset.section);
        });

        // Export buttons
        const exportPDF = document.getElementById('exportPDF');
        const exportExcel = document.getElementById('exportExcel');
        if (exportPDF) exportPDF.addEventListener('click', () => toast('PDF export coming soon', 'info'));
        if (exportExcel) exportExcel.addEventListener('click', () => toast('Excel export coming soon', 'info'));

        // Render everything
        renderAll();

        // Start force sync interval
        setInterval(forceSync, 2000);

        // Auto backup every 5 minutes
        setInterval(() => saveState(), 300000);

        console.log('🥐 PASTRIES VENDOR loaded -',
            isAdminPage() ? 'Admin' : 'User', 'page');
    }

    // Run when DOM is ready
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

})();