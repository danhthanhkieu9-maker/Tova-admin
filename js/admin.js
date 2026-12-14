/**
 * TovaCore Admin Panel — Logic quản trị đồng bộ Cloudflare D1 (Keys, Gmail Khách, Coin, Đơn VietQR & Upload Plugin .jar)
 */
(function () {
    const CFG = window.TOVA_ADMIN_CONFIG;
    const TOKEN_KEY = "tovacore_admin_bearer_token";

    let allKeys = [];
    let allCustomers = [];
    let allSellers = [];
    let allBoostPackages = [];
    let allBoostOrders = [];
    let allAdminCoinLogs = [];
    let allOrders = [];
    let allReleases = [];
    let giveCoinMode = "add";
    const revealedSids = new Set();

    function apiBase() {
        return String(CFG.API_BASE_URL || "").replace(/\/+$/, "");
    }

    function getToken() {
        try { return localStorage.getItem(TOKEN_KEY) || ""; } catch (_) { return ""; }
    }

    function setToken(tok) {
        try {
            if (tok) localStorage.setItem(TOKEN_KEY, String(tok));
            else localStorage.removeItem(TOKEN_KEY);
        } catch (_) {}
    }

    function esc(str) {
        return String(str ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    function fmtDate(iso) {
        if (!iso) return "—";
        const d = new Date(iso);
        if (isNaN(d.getTime())) return "—";
        const dd = String(d.getDate()).padStart(2, "0");
        const mm = String(d.getMonth() + 1).padStart(2, "0");
        const yyyy = d.getFullYear();
        const hh = String(d.getHours()).padStart(2, "0");
        const mi = String(d.getMinutes()).padStart(2, "0");
        return `${dd}/${mm}/${yyyy} ${hh}:${mi}`;
    }

    function fmtSize(bytes) {
        const b = Number(bytes || 0);
        if (b <= 0) return "Link ngoài";
        if (b >= 1024 * 1024) return (b / (1024 * 1024)).toFixed(2) + " MB";
        return (b / 1024).toFixed(1) + " KB";
    }

    function showToast(msg, type = "info") {
        let stack = document.getElementById("toastStack");
        if (!stack) {
            stack = document.createElement("div");
            stack.id = "toastStack";
            stack.className = "toast-stack";
            document.body.appendChild(stack);
        }
        const t = document.createElement("div");
        t.className = `toast toast-${type}`;
        t.textContent = msg;
        stack.appendChild(t);
        setTimeout(() => {
            t.style.opacity = "0";
            t.style.transition = "opacity 0.25s";
            setTimeout(() => t.remove(), 260);
        }, 3600);
    }

    async function copyText(val, label = "nội dung") {
        try {
            await navigator.clipboard.writeText(String(val));
            showToast(`Đã sao chép ${label}!`, "success");
        } catch (_) {
            const ta = document.createElement("textarea");
            ta.value = String(val);
            document.body.appendChild(ta);
            ta.select();
            document.execCommand("copy");
            ta.remove();
            showToast(`Đã sao chép ${label}!`, "success");
        }
    }

    function showLoginScreen(errMsg = "") {
        document.getElementById("dashboardView").style.display = "none";
        document.getElementById("loginView").style.display = "flex";
        const err = document.getElementById("loginErrorBox");
        if (errMsg) {
            err.textContent = errMsg;
            err.style.display = "block";
        } else {
            err.style.display = "none";
        }
    }

    function showDashboardScreen() {
        document.getElementById("loginView").style.display = "none";
        document.getElementById("dashboardView").style.display = "block";
    }

    async function apiFetch(path, options = {}) {
        const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
        const timeoutMs = options.timeoutMs || 15000;
        const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
        try {
            const headers = { ...(options.headers || {}) };
            const tok = getToken();
            if (tok && !headers["Authorization"]) {
                headers["Authorization"] = "Bearer " + tok;
            }
            if (!options.rawBody && options.body !== undefined && !headers["Content-Type"]) {
                headers["Content-Type"] = "application/json";
            }

            const res = await fetch(apiBase() + path, {
                method: options.method || "GET",
                headers,
                body: options.rawBody ? options.body : (options.body !== undefined ? JSON.stringify(options.body) : undefined),
                signal: controller ? controller.signal : undefined
            });
            let data = {};
            try { data = await res.json(); } catch (_) {}

            if (res.status === 401 && path !== "/api/admin-auth/login") {
                setToken("");
                showLoginScreen("Phiên đăng nhập Admin đã hết hạn. Vui lòng đăng nhập lại!");
            }
            return { ok: res.ok, status: res.status, data };
        } catch (err) {
            return {
                ok: false,
                status: 0,
                data: { success: false, message: err?.name === "AbortError" ? "Quá thời gian kết nối máy chủ!" : "Không kết nối được máy chủ Admin API!" }
            };
        } finally {
            if (timer) clearTimeout(timer);
        }
    }

    function toDatetimeLocal(iso) {
        if (!iso) return "";
        const d = new Date(iso);
        if (isNaN(d.getTime())) return "";
        return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    }

    function openModal(id) { document.getElementById(id)?.classList.add("open"); }
    function closeModal(id) { document.getElementById(id)?.classList.remove("open"); }

    function switchTab(name) {
        document.querySelectorAll("[data-tab]").forEach(b => b.classList.toggle("active", b.dataset.tab === name));
        document.querySelectorAll(".tab-pane").forEach(p => p.classList.toggle("active", p.id === `pane-${name}`));
    }

    // ==================== LOAD ALL SYNCED DATA ====================

    async function loadAllData() {
        const [kRes, cRes, sRes, bRes, oRes, rRes, clRes] = await Promise.all([
            apiFetch("/api/admin/keys"),
            apiFetch("/api/admin/customers"),
            apiFetch("/api/admin/sellers"),
            apiFetch("/api/admin/boost"),
            apiFetch("/api/admin/orders"),
            apiFetch("/api/admin/plugin/releases"),
            apiFetch("/api/admin/coin-logs")
        ]);
        if (kRes.status === 401) return false;

        if (kRes.ok) {
            allKeys = Array.isArray(kRes.data.keys) ? kRes.data.keys : [];
            renderKeysTable();
        }
        if (cRes.ok) {
            allCustomers = Array.isArray(cRes.data.customers) ? cRes.data.customers : [];
            renderCustomersTable();
            populateEmailDatalist();
            updateGiveCoinPreview();
        }
        if (clRes.ok) {
            allAdminCoinLogs = Array.isArray(clRes.data.logs) ? clRes.data.logs : [];
            renderAdminCoinLogs();
        }
        if (sRes.ok) {
            allSellers = Array.isArray(sRes.data.sellers) ? sRes.data.sellers : [];
            const sb = document.getElementById("sellersTabBadge");
            if (sb) sb.textContent = String(allSellers.length);
            renderSellersTable();
        }
        if (bRes.ok) {
            allBoostPackages = Array.isArray(bRes.data.packages) ? bRes.data.packages : [];
            allBoostOrders = Array.isArray(bRes.data.orders) ? bRes.data.orders : [];
            const bb = document.getElementById("boostPendingTabBadge");
            if (bb) bb.textContent = String(allBoostOrders.filter(o => o.boost_status === "PROCESSING").length);
            renderBoostSection();
        }
        if (oRes.ok) {
            allOrders = Array.isArray(oRes.data.orders) ? oRes.data.orders : [];
            renderOrdersTable();
        }
        if (rRes.ok) {
            allReleases = Array.isArray(rRes.data.releases) ? rRes.data.releases : [];
            const act = rRes.data.active;
            const tabBtn = document.getElementById("pluginTabBtn");
            if (tabBtn) tabBtn.textContent = act ? `📦 Cập Nhật Plugin (v${act.version})` : "📦 Cập Nhật Plugin";
            renderReleasesList();
        }
        updateStats();
        return true;
    }

    function updateStats() {
        const activeCount = allKeys.filter(k => String(k.status || "ACTIVE").toUpperCase() === "ACTIVE").length;
        const leakCount = allKeys.filter(k => String(k.status || "").toUpperCase() === "LOCKED_LEAK").length;
        const pendingOrders = allOrders.filter(o => o.status === "PENDING").length;

        document.getElementById("statTotalKeys").textContent = String(allKeys.length);
        document.getElementById("statActiveKeys").textContent = String(activeCount);
        document.getElementById("statLeakKeys").textContent = String(leakCount);
        document.getElementById("statCustomers").textContent = String(allCustomers.length);
        document.getElementById("statPendingOrders").textContent = String(pendingOrders);
        document.getElementById("pendingOrdersTabBadge").textContent = String(pendingOrders);

        document.getElementById("statLeakCard").classList.toggle("leak-hot", leakCount > 0);
        document.getElementById("bannerLeakCount").textContent = String(leakCount);
        document.getElementById("leakGlobalBanner").classList.toggle("visible", leakCount > 0);
    }

    function populateEmailDatalist() {
        const dl = document.getElementById("customerEmailDatalist");
        if (!dl) return;
        dl.innerHTML = allCustomers.map(c =>
            `<option value="${esc(c.email)}">${esc(c.username)} — ${esc(c.email)}</option>`
        ).join("");
    }

    // ==================== TAB 1: KEYS ====================

    function renderKeysTable() {
        const tbody = document.getElementById("keysTableBody");
        if (!tbody) return;
        const q = (document.getElementById("keySearchInput")?.value || "").trim().toLowerCase();
        const filtered = !q ? allKeys : allKeys.filter(k =>
            String(k.license_key || "").toLowerCase().includes(q) ||
            String(k.owner || "").toLowerCase().includes(q) ||
            String(k.customer_email || "").toLowerCase().includes(q) ||
            String(k.customer_username || "").toLowerCase().includes(q) ||
            String(k.status || "").toLowerCase().includes(q) ||
            String(k.last_server_ip || "").toLowerCase().includes(q)
        );

        if (!filtered.length) {
            tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:32px; color:var(--text-muted);">Không có Key nào khớp tìm kiếm.</td></tr>`;
            return;
        }

        tbody.innerHTML = filtered.map(k => {
            const st = String(k.status || "ACTIVE").toUpperCase();
            const isLeaked = st === "LOCKED_LEAK";
            const sidShown = revealedSids.has(k.license_key);
            const sidHtml = !k.server_id
                ? `<span style="color:var(--text-dim); font-style:italic;">None</span>`
                : `<div style="display:flex; gap:5px; align-items:center;">
                       <span class="mono" style="font-size:11.5px; color:#7DD3FC;">${sidShown ? esc(k.server_id) : "••••••••••"}</span>
                       <button type="button" class="btn btn-secondary btn-sm" data-toggle-sid="${esc(k.license_key)}">${sidShown ? "Ẩn" : "Hiện"}</button>
                   </div>`;

            const leakBox = isLeaked
                ? `<div class="leak-mini-box">🚨 Bị Leak (${Number(k.leak_count) || 1} lần)</div>`
                : (Number(k.ip_anomaly_count) > 0 ? `<div class="leak-mini-box" style="background:rgba(245,158,11,0.18); border-color:rgba(251,191,36,0.5); color:#FDE68A;">📡 Đổi IP nhanh (${Number(k.ip_anomaly_count)} lần)</div>` : "");

            return `<tr class="${isLeaked ? "row-leaked" : ""}">
                <td class="mono" style="color:var(--text-muted);">#${Number(k.id)}</td>
                <td><span class="key-pill" data-copy-key="${esc(k.license_key)}">📋 ${esc(k.license_key)}</span></td>
                <td>
                    <strong>${esc(k.owner || "—")}</strong>
                    ${k.customer_email ? `<div><span class="email-pill">📧 ${esc(k.customer_email)}</span></div>` : ""}
                    ${k.note ? `<div style="font-size:11.5px; color:var(--text-dim); margin-top:3px;">${esc(k.note)}</div>` : ""}
                </td>
                <td>${sidHtml}</td>
                <td><span class="badge badge-${esc(st)}">${esc(st)}</span>${leakBox}</td>
                <td>${k.expires_at ? esc(fmtDate(k.expires_at)) : `<span style="color:#6EE7B7; font-weight:700;">♾️ Vĩnh viễn</span>`}</td>
                <td>
                    <div class="mono" style="font-size:12px; color:#7DD3FC;">${esc(k.last_server_ip || "Chưa kết nối")}</div>
                    <div style="font-size:11px; color:var(--text-dim);">${k.last_verified_at ? esc(fmtDate(k.last_verified_at)) : "—"}</div>
                </td>
                <td>
                    <div style="display:flex; gap:5px; flex-wrap:wrap;">
                        ${isLeaked ? `<button type="button" class="btn btn-success btn-sm" data-act-unlock="${esc(k.license_key)}">🔓 Gỡ</button>` : ""}
                        <button type="button" class="btn btn-sky btn-sm" data-act-assign="${esc(k.license_key)}">📧 Gán Gmail</button>
                        <button type="button" class="btn btn-warn btn-sm" data-act-reset="${esc(k.license_key)}">🧹 Reset SID</button>
                        <button type="button" class="btn btn-outline btn-sm" data-act-edit="${esc(k.license_key)}">✏️ Sửa</button>
                        <button type="button" class="btn btn-danger btn-sm" data-act-delete="${esc(k.license_key)}">🗑️</button>
                    </div>
                </td>
            </tr>`;
        }).join("");

        tbody.querySelectorAll("[data-copy-key]").forEach(el => {
            el.addEventListener("click", () => copyText(el.dataset.copyKey, "Mã Key"));
        });
        tbody.querySelectorAll("[data-toggle-sid]").forEach(btn => {
            btn.addEventListener("click", () => {
                const k = btn.dataset.toggleSid;
                if (revealedSids.has(k)) revealedSids.delete(k);
                else revealedSids.add(k);
                renderKeysTable();
            });
        });
        tbody.querySelectorAll("[data-act-unlock]").forEach(btn => {
            btn.addEventListener("click", async () => {
                btn.disabled = true;
                try {
                    const r = await apiFetch(`/api/admin/keys/unlock/${encodeURIComponent(btn.dataset.actUnlock)}`, { method: "POST", body: {} });
                    showToast(r.data.message || (r.ok ? "Đã gỡ khóa!" : "Lỗi!"), r.ok ? "success" : "error");
                    if (r.ok) await loadAllData();
                } finally { btn.disabled = false; }
            });
        });
        tbody.querySelectorAll("[data-act-assign]").forEach(btn => {
            btn.addEventListener("click", () => openAssignModal(btn.dataset.actAssign));
        });
        tbody.querySelectorAll("[data-act-reset]").forEach(btn => {
            btn.addEventListener("click", async () => {
                if (!confirm(`Reset Server ID cho key ${btn.dataset.actReset}?`)) return;
                btn.disabled = true;
                try {
                    const r = await apiFetch(`/api/admin/keys/reset-server/${encodeURIComponent(btn.dataset.actReset)}`, { method: "POST", body: { unlock: true } });
                    showToast(r.data.message || (r.ok ? "Đã reset SID!" : "Lỗi!"), r.ok ? "success" : "error");
                    if (r.ok) await loadAllData();
                } finally { btn.disabled = false; }
            });
        });
        tbody.querySelectorAll("[data-act-edit]").forEach(btn => {
            btn.addEventListener("click", () => openEditModal(btn.dataset.actEdit));
        });
        tbody.querySelectorAll("[data-act-delete]").forEach(btn => {
            btn.addEventListener("click", async () => {
                if (!confirm(`Chắc chắn xóa vĩnh viễn Key ${btn.dataset.actDelete}?`)) return;
                btn.disabled = true;
                try {
                    const r = await apiFetch(`/api/admin/keys/delete/${encodeURIComponent(btn.dataset.actDelete)}`, { method: "POST" });
                    showToast(r.ok ? "Đã xóa Key!" : (r.data.message || "Lỗi xóa Key!"), r.ok ? "success" : "error");
                    if (r.ok) await loadAllData();
                } finally { btn.disabled = false; }
            });
        });
    }

    // ==================== TAB 2: CUSTOMERS ====================

    function renderCustomersTable() {
        const tbody = document.getElementById("customersTableBody");
        if (!tbody) return;
        const q = (document.getElementById("customerSearchInput")?.value || "").trim().toLowerCase();
        const list = !q ? allCustomers : allCustomers.filter(c =>
            String(c.username || "").toLowerCase().includes(q) ||
            String(c.email || "").toLowerCase().includes(q)
        );
        if (!list.length) {
            tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:32px; color:var(--text-muted);">Chưa có tài khoản khách nào đăng ký trên store.tovasmp.net.</td></tr>`;
            return;
        }
        tbody.innerHTML = list.map(c => {
            const isSeller = Number(c.is_seller || 0) === 1;
            return `
            <tr>
                <td class="mono" style="color:var(--text-muted);">#${Number(c.id)}</td>
                <td>
                    <strong>${esc(c.username)}</strong>
                    ${isSeller ? ` <span class="badge badge-ACTIVE" style="margin-left:4px;">⭐ SELLER</span>` : ""}
                </td>
                <td><span class="email-pill">📧 ${esc(c.email)}</span></td>
                <td class="mono" style="color:var(--gold); font-weight:700;">${Number(c.coin_balance || 0).toLocaleString("vi-VN")} Coin</td>
                <td class="mono">${Number(c.key_count || 0)} Key</td>
                <td>${esc(fmtDate(c.created_at))}</td>
                <td>
                    <div style="display:flex; gap:6px; flex-wrap:wrap;">
                        <button type="button" class="btn btn-primary btn-sm" data-quick-key="${esc(c.email)}" data-quick-user="${esc(c.username)}">➕ Cấp Key</button>
                        <button type="button" class="btn btn-success btn-sm" data-quick-coin="${esc(c.email)}">🪙 Give Coin</button>
                        <button type="button" class="btn ${isSeller ? "btn-danger" : "btn-sky"} btn-sm" data-toggle-seller="${esc(c.email)}" data-is-seller="${isSeller ? "1" : "0"}">${isSeller ? "Gỡ Seller" : "⭐ Cấp Seller"}</button>
                    </div>
                </td>
            </tr>
        `;
        }).join("");

        tbody.querySelectorAll("[data-quick-key]").forEach(btn => {
            btn.addEventListener("click", () => {
                openCreateKeyModal(btn.dataset.quickKey, btn.dataset.quickUser);
            });
        });
        tbody.querySelectorAll("[data-quick-coin]").forEach(btn => {
            btn.addEventListener("click", () => {
                const email = btn.dataset.quickCoin;
                switchTab("givecoin");
                const targetInp = document.getElementById("giveCoinTargetInput");
                if (targetInp) targetInp.value = email;
                setGiveCoinMode("add");
                updateGiveCoinPreview();
                document.getElementById("giveCoinAmountInput")?.focus();
            });
        });
        tbody.querySelectorAll("[data-toggle-seller]").forEach(btn => {
            btn.addEventListener("click", async () => {
                const email = btn.dataset.toggleSeller;
                const removing = btn.dataset.isSeller === "1";
                if (removing && !confirm(`Gỡ quyền Seller của Gmail ${email}?`)) return;
                btn.disabled = true;
                try {
                    const r = await apiFetch(removing ? "/api/admin/sellers/remove" : "/api/admin/sellers/add", {
                        method: "POST",
                        body: { email }
                    });
                    showToast(r.data.message || (r.ok ? "Đã cập nhật quyền Seller!" : "Lỗi!"), r.ok ? "success" : "error");
                    if (r.ok) await loadAllData();
                } finally { btn.disabled = false; }
            });
        });
    }

    // ==================== TAB 2A: GIVE COIN ====================

    function findCustomerByIdentifier(raw) {
        const q = String(raw || "").trim().toLowerCase();
        if (!q) return null;
        return allCustomers.find(c =>
            String(c.email || "").toLowerCase() === q ||
            String(c.username || "").toLowerCase() === q
        ) || null;
    }

    function setGiveCoinMode(mode) {
        giveCoinMode = mode === "sub" ? "sub" : "add";
        const addBtn = document.getElementById("giveCoinModeAdd");
        const subBtn = document.getElementById("giveCoinModeSub");
        const submitBtn = document.getElementById("giveCoinSubmitBtn");
        if (addBtn) {
            addBtn.className = giveCoinMode === "add" ? "btn btn-success" : "btn btn-secondary";
        }
        if (subBtn) {
            subBtn.className = giveCoinMode === "sub" ? "btn btn-danger" : "btn btn-secondary";
        }
        if (submitBtn) {
            submitBtn.textContent = giveCoinMode === "add"
                ? "🪙 Xác Nhận Give Coin Ngay"
                : "➖ Xác Nhận Trừ Coin Tài Khoản";
        }
        updateGiveCoinPreview();
    }

    function updateGiveCoinPreview() {
        const targetInp = document.getElementById("giveCoinTargetInput");
        const amountInp = document.getElementById("giveCoinAmountInput");
        const targetPrev = document.getElementById("giveCoinTargetPreview");
        const balPrev = document.getElementById("giveCoinBalancePreview");
        if (!targetInp || !targetPrev || !balPrev) return;

        const rawTarget = targetInp.value.trim();
        const amt = Math.max(0, Math.trunc(Number(amountInp?.value || 0)));
        const found = findCustomerByIdentifier(rawTarget);

        if (!rawTarget) {
            targetPrev.innerHTML = `Chọn từ gợi ý hoặc gõ Gmail / Username khách hàng.`;
            balPrev.textContent = "";
            return;
        }
        if (!found) {
            targetPrev.innerHTML = `<span style="color:#FCA5A5;">Chưa khớp khách trong danh sách (vẫn có thể bấm xác nhận để máy chủ kiểm tra trực tiếp).</span>`;
            balPrev.textContent = amt > 0
                ? `${giveCoinMode === "add" ? "Sẽ cộng" : "Sẽ trừ"}: ${giveCoinMode === "add" ? "+" : "-"}${amt.toLocaleString("vi-VN")} Coin`
                : "";
            return;
        }

        const cur = Number(found.coin_balance || 0);
        targetPrev.innerHTML = `<span style="color:#6EE7B7;">✅ Đã tìm thấy: <strong>${esc(found.username)}</strong> (${esc(found.email)}) — Hiện có <strong class="mono">${cur.toLocaleString("vi-VN")} Coin</strong></span>`;

        if (amt > 0) {
            const delta = giveCoinMode === "add" ? amt : -amt;
            const after = cur + delta;
            if (after < 0) {
                balPrev.innerHTML = `<span style="color:#FCA5A5;">⚠️ Không đủ Coin để trừ (${cur.toLocaleString("vi-VN")} - ${amt.toLocaleString("vi-VN")} &lt; 0)!</span>`;
            } else {
                balPrev.innerHTML = `Số dư sau khi ${giveCoinMode === "add" ? "Give" : "trừ"}: <span class="mono" style="color:#6EE7B7;">${after.toLocaleString("vi-VN")} Coin</span> (${delta > 0 ? "+" : ""}${delta.toLocaleString("vi-VN")} Coin)`;
            }
        } else {
            balPrev.textContent = "";
        }
    }

    function renderAdminCoinLogs() {
        const tbody = document.getElementById("adminCoinLogsTableBody");
        if (!tbody) return;
        if (!allAdminCoinLogs.length) {
            tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:28px; color:var(--text-muted);">Chưa có lịch sử Admin Give Coin nào.</td></tr>`;
            return;
        }
        tbody.innerHTML = allAdminCoinLogs.map(log => {
            const d = Number(log.delta_coin || 0);
            const isPos = d >= 0;
            return `<tr>
                <td class="mono" style="color:var(--text-muted);">#${Number(log.id)}</td>
                <td>
                    <strong>${esc(log.username || "—")}</strong>
                    ${log.email ? `<div><span class="email-pill">📧 ${esc(log.email)}</span></div>` : ""}
                </td>
                <td class="mono" style="font-weight:800; color:${isPos ? "#6EE7B7" : "#FCA5A5"};">
                    ${isPos ? "+" : ""}${d.toLocaleString("vi-VN")} Coin
                </td>
                <td class="mono" style="color:var(--gold); font-weight:700;">${Number(log.balance_after || 0).toLocaleString("vi-VN")} Coin</td>
                <td style="font-size:12.5px;">${esc(log.description || "—")}</td>
                <td style="font-size:12px; color:var(--text-muted);">${esc(fmtDate(log.created_at))}</td>
            </tr>`;
        }).join("");
    }

    // ==================== TAB 2B: SELLERS ====================

    function renderSellersTable() {
        const tbody = document.getElementById("sellersTableBody");
        if (!tbody) return;
        const q = (document.getElementById("sellerSearchInput")?.value || "").trim().toLowerCase();
        const list = !q ? allSellers : allSellers.filter(s =>
            String(s.email || "").toLowerCase().includes(q) ||
            String(s.username || "").toLowerCase().includes(q) ||
            String(s.note || "").toLowerCase().includes(q)
        );
        if (!list.length) {
            tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:32px; color:var(--text-muted);">Chưa có Gmail nào được cấp quyền Seller. Nhập Gmail ở khung phía trên để thêm!</td></tr>`;
            return;
        }
        tbody.innerHTML = list.map(s => `
            <tr>
                <td class="mono" style="color:var(--text-muted);">#${Number(s.id)}</td>
                <td><span class="email-pill">📧 ${esc(s.email)}</span></td>
                <td>${s.username ? `<strong>${esc(s.username)}</strong>` : `<span style="color:var(--text-dim); font-style:italic;">Chưa đăng ký Store</span>`}</td>
                <td class="mono">${Number(s.active_listings || 0)} đang bán • ${Number(s.sold_listings || 0)} đã bán</td>
                <td style="font-size:12.5px; color:var(--text-muted);">${esc(s.note || "—")}</td>
                <td>${esc(fmtDate(s.added_at))}</td>
                <td>
                    <button type="button" class="btn btn-danger btn-sm" data-remove-seller="${esc(s.email)}">🗑️ Gỡ Seller</button>
                </td>
            </tr>
        `).join("");

        tbody.querySelectorAll("[data-remove-seller]").forEach(btn => {
            btn.addEventListener("click", async () => {
                const email = btn.dataset.removeSeller;
                if (!confirm(`Chắc chắn gỡ quyền Seller của ${email}?`)) return;
                btn.disabled = true;
                try {
                    const r = await apiFetch("/api/admin/sellers/remove", { method: "POST", body: { email } });
                    showToast(r.data.message || "Đã gỡ quyền Seller!", r.ok ? "success" : "error");
                    if (r.ok) await loadAllData();
                } finally { btn.disabled = false; }
            });
        });
    }

    // ==================== TAB 2C: BOOST SERVER DISCORD ====================

    function renderBoostSection() {
        const ordBody = document.getElementById("boostOrdersTableBody");
        const pkgBody = document.getElementById("boostPackagesTableBody");

        if (ordBody) {
            if (!allBoostOrders.length) {
                ordBody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:28px; color:var(--text-muted);">Chưa có đơn Boost Server Discord nào.</td></tr>`;
            } else {
                const statusBadge = (st) => {
                    if (st === "COMPLETED") return `<span class="badge badge-ACTIVE">✅ Đã Boost xong</span>`;
                    if (st === "PROCESSING") return `<span class="badge badge-PENDING">🚀 Đang chờ Boost</span>`;
                    return `<span class="badge badge-EXPIRED">⏳ Chờ khách gửi link</span>`;
                };
                ordBody.innerHTML = allBoostOrders.map(o => {
                    const linkHtml = o.discord_invite_url
                        ? `<div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
                               <a href="${esc(o.discord_invite_url)}" target="_blank" rel="noopener noreferrer" class="mono" style="color:#7DD3FC; word-break:break-all; font-size:12px;">${esc(o.discord_invite_url)}</a>
                               <button type="button" class="btn btn-secondary btn-sm" data-copy-boost-link="${esc(o.discord_invite_url)}">📋 Copy</button>
                           </div>
                           ${o.buyer_note ? `<div style="font-size:11.5px; color:var(--text-muted); margin-top:4px;">Ghi chú: ${esc(o.buyer_note)}</div>` : ""}`
                        : `<span style="color:var(--text-muted); font-size:12px;">Khách chưa dán link Discord</span>`;

                    let actionHtml = "";
                    if (o.boost_status === "PROCESSING") {
                        actionHtml = `<button type="button" class="btn btn-success btn-sm" data-approve-boost="${esc(o.order_code)}">✅ Duyệt đã Boost xong</button>`;
                    } else if (o.boost_status === "COMPLETED") {
                        actionHtml = `<div style="color:#6EE7B7; font-size:12px; font-weight:700;">Hoàn tất (${esc(o.approved_by || "Admin")})</div>
                                      <div style="font-size:11px; color:var(--text-muted);">${esc(fmtDate(o.approved_at))}</div>`;
                    } else {
                        actionHtml = `<span style="color:var(--text-muted); font-size:12px;">Chờ link từ khách</span>`;
                    }

                    return `<tr>
                        <td class="mono" style="color:var(--gold); font-weight:700;">
                            ${esc(o.order_code)}
                            <div style="font-size:11px; color:var(--text-muted);">${esc(o.payment_method === "COIN" ? "Ví Coin" : "Bank")} • ${Number(o.amount_vnd || 0).toLocaleString("vi-VN")}đ</div>
                        </td>
                        <td>
                            <strong>${esc(o.buyer_username || "—")}</strong>
                            ${o.buyer_email ? `<div><span class="email-pill">📧 ${esc(o.buyer_email)}</span></div>` : ""}
                        </td>
                        <td>
                            <strong>${esc(o.package_title)}</strong>
                            <div style="font-size:12px; color:#FDE68A;">${Number(o.boost_count || 14)} Boost • ${esc(o.duration_label)}</div>
                        </td>
                        <td>${linkHtml}</td>
                        <td>
                            ${statusBadge(o.boost_status)}
                            <div style="font-size:11px; color:var(--text-muted); margin-top:3px;">${esc(fmtDate(o.link_submitted_at || o.paid_at))}</div>
                        </td>
                        <td>${actionHtml}</td>
                    </tr>`;
                }).join("");

                ordBody.querySelectorAll("[data-copy-boost-link]").forEach(btn => {
                    btn.addEventListener("click", () => copyText(btn.dataset.copyBoostLink, "Link Server Discord"));
                });
                ordBody.querySelectorAll("[data-approve-boost]").forEach(btn => {
                    btn.addEventListener("click", async () => {
                        const code = btn.dataset.approveBoost;
                        if (!confirm(`Xác nhận đã Boost xong server Discord cho đơn ${code}?`)) return;
                        const orig = btn.textContent;
                        btn.disabled = true;
                        btn.textContent = "Đang duyệt...";
                        try {
                            const r = await apiFetch("/api/admin/boost/approve", {
                                method: "POST",
                                body: { order_code: code }
                            });
                            showToast(r.data.message || (r.ok ? "Đã duyệt hoàn tất!" : "Lỗi duyệt!"), r.ok ? "success" : "error");
                            if (r.ok) await loadAllData();
                        } finally {
                            if (document.body.contains(btn)) { btn.disabled = false; btn.textContent = orig; }
                        }
                    });
                });
            }
        }

        if (pkgBody) {
            if (!allBoostPackages.length) {
                pkgBody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:24px; color:var(--text-muted);">Chưa có gói Boost nào đang bán.</td></tr>`;
            } else {
                pkgBody.innerHTML = allBoostPackages.map(p => `<tr>
                    <td class="mono">#${Number(p.id)}</td>
                    <td>
                        <strong>${esc(p.title)}</strong>
                        ${p.description ? `<div style="font-size:11.5px; color:var(--text-muted);">${esc(p.description)}</div>` : ""}
                    </td>
                    <td><span class="badge badge-ACTIVE">${Number(p.boost_count)} Boost • ${esc(p.duration_label)}</span></td>
                    <td class="mono" style="color:var(--gold); font-weight:700;">
                        ${Number(p.price_vnd || 0).toLocaleString("vi-VN")}đ / ${Number(p.price_coin || 0).toLocaleString("vi-VN")} Coin
                    </td>
                    <td>${esc(p.seller_name || p.seller_email || "Admin")}</td>
                    <td>
                        <button type="button" class="btn btn-danger btn-sm" data-del-boost-pkg="${Number(p.id)}" data-del-boost-title="${esc(p.title)}">🗑️ Gỡ gói</button>
                    </td>
                </tr>`).join("");

                pkgBody.querySelectorAll("[data-del-boost-pkg]").forEach(btn => {
                    btn.addEventListener("click", async () => {
                        if (!confirm(`Gỡ gói Boost "${btn.dataset.delBoostTitle}" khỏi trang chủ?`)) return;
                        btn.disabled = true;
                        try {
                            const r = await apiFetch("/api/admin/boost/packages/delete", {
                                method: "POST",
                                body: { package_id: Number(btn.dataset.delBoostPkg) }
                            });
                            showToast(r.data.message || "Đã gỡ gói!", r.ok ? "success" : "error");
                            if (r.ok) await loadAllData();
                        } finally { btn.disabled = false; }
                    });
                });
            }
        }
    }

    // ==================== TAB 3: ORDERS ====================

    function renderOrdersTable() {
        const tbody = document.getElementById("ordersTableBody");
        if (!tbody) return;
        if (!allOrders.length) {
            tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:32px; color:var(--text-muted);">Chưa có đơn VietQR nào.</td></tr>`;
            return;
        }
        const typeMap = { TOPUP_COIN: "Nạp Coin", DIRECT_BUY: "Mua nhanh Bank", DIRECT_RENEW: "Gia hạn Bank", BUY_LISTING: "Mua Acc / Pack (Bank)", BUY_BOOST: "Boost Discord (Bank)" };
        tbody.innerHTML = allOrders.map(o => {
            const st = String(o.status || "PENDING").toUpperCase();
            return `<tr>
                <td class="mono" style="color:var(--gold); font-weight:700;">${esc(o.order_code)}</td>
                <td>
                    <strong>${esc(o.username || "—")}</strong>
                    ${o.email ? `<div><span class="email-pill">📧 ${esc(o.email)}</span></div>` : ""}
                </td>
                <td>
                    <div>${esc(typeMap[o.order_type] || o.order_type)} ${o.plan_id ? `<strong>(${esc(o.plan_id)})</strong>` : ""}</div>
                    ${o.target_license_key ? `<div class="mono" style="font-size:11px; color:var(--text-muted);">Key: ${esc(o.target_license_key)}</div>` : ""}
                    ${o.issued_license_key ? `<div class="mono" style="font-size:11px; color:#6EE7B7;">Đã cấp: ${esc(o.issued_license_key)}</div>` : ""}
                </td>
                <td class="mono" style="font-weight:700;">${Number(o.amount_vnd || 0).toLocaleString("vi-VN")}đ</td>
                <td><span class="badge badge-${esc(st)}">${esc(st)}</span></td>
                <td>
                    <div>${esc(fmtDate(o.created_at))}</div>
                    ${o.paid_at ? `<div style="font-size:11px; color:#6EE7B7;">Duyệt: ${esc(fmtDate(o.paid_at))}</div>` : ""}
                </td>
                <td>
                    ${st !== "PAID"
                        ? `<button type="button" class="btn btn-success btn-sm" data-approve-order="${esc(o.order_code)}">✅ Duyệt đơn</button>`
                        : `<span style="color:#6EE7B7; font-size:12px;">Hoàn tất</span>`}
                </td>
            </tr>`;
        }).join("");

        tbody.querySelectorAll("[data-approve-order]").forEach(btn => {
            btn.addEventListener("click", async () => {
                const code = btn.dataset.approveOrder;
                if (!confirm(`Xác nhận duyệt đơn ${code} (tự cộng Coin / cấp Key cho khách ngay lập tức)?`)) return;
                const orig = btn.textContent;
                btn.disabled = true;
                btn.textContent = "Đang duyệt...";
                try {
                    const r = await apiFetch(`/api/admin/orders/approve/${encodeURIComponent(code)}`, { method: "POST" });
                    showToast(r.data.message || (r.ok ? "Đã duyệt đơn!" : "Lỗi duyệt đơn!"), r.ok ? "success" : "error");
                    if (r.ok) await loadAllData();
                } finally {
                    if (document.body.contains(btn)) { btn.disabled = false; btn.textContent = orig; }
                }
            });
        });
    }

    // ==================== TAB 4: PLUGIN UPLOAD & RELEASES ====================

    function renderReleasesList() {
        const el = document.getElementById("pluginReleasesList");
        if (!el) return;
        if (!allReleases.length) {
            el.innerHTML = `<div style="color:var(--text-muted);">Chưa có bản Plugin nào được tải lên.</div>`;
            return;
        }
        el.innerHTML = allReleases.map(r => {
            const isAct = Number(r.is_active) === 1;
            return `<div class="release-item ${isAct ? "active-rel" : ""}">
                <div>
                    <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
                        <strong style="color:var(--gold); font-size:15px;">v${esc(r.version)}</strong>
                        <span class="mono" style="font-size:12.5px;">${esc(r.filename)}</span>
                        ${isAct ? `<span class="badge badge-ACTIVE">ĐANG PHÁT HÀNH</span>` : ""}
                    </div>
                    <div style="font-size:12px; color:var(--text-muted); margin-top:4px;">
                        ${esc(r.mc_version)} • ${esc(fmtSize(r.file_size))} • ${esc(fmtDate(r.uploaded_at))}
                    </div>
                    ${r.changelog ? `<div style="font-size:12.5px; color:#E2E8F0; margin-top:6px; white-space:pre-line;">${esc(r.changelog)}</div>` : ""}
                </div>
                <div style="display:flex; gap:6px; flex-shrink:0;">
                    ${!isAct ? `<button type="button" class="btn btn-success btn-sm" data-act-rel="${Number(r.id)}">✅ Kích hoạt</button>` : ""}
                    <button type="button" class="btn btn-danger btn-sm" data-del-rel="${Number(r.id)}" data-del-ver="${esc(r.version)}">🗑️ Xóa</button>
                </div>
            </div>`;
        }).join("");

        el.querySelectorAll("[data-act-rel]").forEach(btn => {
            btn.addEventListener("click", async () => {
                btn.disabled = true;
                try {
                    const r = await apiFetch(`/api/admin/plugin/activate/${btn.dataset.actRel}`, { method: "POST" });
                    showToast(r.data.message || "Đã kích hoạt!", r.ok ? "success" : "error");
                    if (r.ok) await loadAllData();
                } finally { btn.disabled = false; }
            });
        });
        el.querySelectorAll("[data-del-rel]").forEach(btn => {
            btn.addEventListener("click", async () => {
                if (!confirm(`Xóa phiên bản v${btn.dataset.delVer}?`)) return;
                btn.disabled = true;
                try {
                    const r = await apiFetch(`/api/admin/plugin/delete/${btn.dataset.delRel}`, { method: "POST" });
                    showToast(r.data.message || "Đã xóa!", r.ok ? "success" : "error");
                    if (r.ok) await loadAllData();
                } finally { btn.disabled = false; }
            });
        });
    }

    async function handleUploadPlugin() {
        const version = document.getElementById("pluginVerInput").value.trim();
        const mc_version = document.getElementById("pluginMcInput").value.trim() || "Paper / Folia 26.3";
        const changelog = document.getElementById("pluginChangelogInput").value.trim();
        const external_url = document.getElementById("pluginExtUrlInput").value.trim();
        const fileInp = document.getElementById("pluginFileInput");
        const file = fileInp?.files?.[0] || null;

        if (!version) { showToast("Vui lòng nhập số phiên bản mới (VD: 1.2.5)!", "error"); return; }
        if (!file && !external_url) { showToast("Hãy chọn tệp .jar hoặc dán link tải ngoài!", "error"); return; }

        const btn = document.getElementById("uploadPluginBtn");
        const box = document.getElementById("pluginProgressBox");
        const txt = document.getElementById("pluginProgressText");
        const pct = document.getElementById("pluginProgressPct");
        const fill = document.getElementById("pluginProgressFill");
        const setProg = (p, m) => {
            box.style.display = "block";
            txt.textContent = m;
            pct.textContent = Math.round(p) + "%";
            fill.style.width = Math.min(100, Math.max(0, p)) + "%";
        };

        const origText = btn.textContent;
        btn.disabled = true;
        btn.textContent = "Đang tải lên...";

        try {
            if (!file && external_url) {
                setProg(50, "Đang lưu bản cập nhật...");
                const r = await apiFetch("/api/admin/plugin/init", {
                    method: "POST",
                    body: { version, mc_version, changelog, external_url, total_chunks: 0 }
                });
                if (!r.ok || !r.data.success) { showToast(r.data.message || "Lỗi cập nhật!", "error"); return; }
                setProg(100, "Đã phát hành thành công!");
                showToast(r.data.message, "success");
                document.getElementById("pluginExtUrlInput").value = "";
                document.getElementById("pluginChangelogInput").value = "";
                await loadAllData();
                return;
            }

            if (file.size > 35 * 1024 * 1024) {
                showToast("Tệp vượt quá giới hạn 35 MB!", "error");
                return;
            }
            const CHUNK = 384 * 1024;
            const totalChunks = Math.ceil(file.size / CHUNK);
            setProg(3, "Đang đọc tệp & tính SHA-256...");
            const fullBuf = await file.arrayBuffer();
            let sha256Hex = null;
            try {
                const h = await crypto.subtle.digest("SHA-256", fullBuf);
                sha256Hex = Array.from(new Uint8Array(h), b => b.toString(16).padStart(2, "0")).join("");
            } catch (_) {}

            setProg(6, `Đang khởi tạo bản v${version}...`);
            const initRes = await apiFetch("/api/admin/plugin/init", {
                method: "POST",
                body: { version, mc_version, filename: file.name, changelog, file_size: file.size, sha256: sha256Hex, total_chunks: totalChunks }
            });
            if (!initRes.ok || !initRes.data.success) {
                showToast(initRes.data.message || "Lỗi khởi tạo upload!", "error");
                return;
            }
            const relId = initRes.data.release_id;

            for (let i = 0; i < totalChunks; i++) {
                const slice = fullBuf.slice(i * CHUNK, Math.min((i + 1) * CHUNK, file.size));
                setProg(8 + ((i + 1) / totalChunks) * 86, `Đang tải lên mảnh ${i + 1}/${totalChunks}...`);
                const cRes = await apiFetch(`/api/admin/plugin/chunk?release_id=${relId}&index=${i}`, {
                    method: "POST",
                    headers: { "Content-Type": "application/octet-stream" },
                    body: slice,
                    rawBody: true,
                    timeoutMs: 30000
                });
                if (!cRes.ok || !cRes.data.success) {
                    showToast(`Lỗi tải mảnh ${i + 1}: ${cRes.data.message || "Thất bại"}`, "error");
                    return;
                }
            }

            setProg(96, "Đang kích hoạt phiên bản mới...");
            const finRes = await apiFetch("/api/admin/plugin/finalize", {
                method: "POST",
                body: { release_id: relId }
            });
            if (!finRes.ok || !finRes.data.success) {
                showToast(finRes.data.message || "Không thể kích hoạt bản mới!", "error");
                return;
            }

            setProg(100, `✅ Hoàn tất! Bản v${version} đã mở tải ngay trên store.tovasmp.net`);
            showToast(finRes.data.message, "success");
            fileInp.value = "";
            document.getElementById("pluginFileMeta").textContent = "";
            document.getElementById("pluginChangelogInput").value = "";
            await loadAllData();
        } catch (_) {
            showToast("Lỗi khi upload tệp Plugin!", "error");
        } finally {
            btn.disabled = false;
            btn.textContent = origText;
        }
    }

    // ==================== MODALS HELPERS ====================

    function openCreateKeyModal(prefillEmail = "", prefillOwner = "") {
        document.getElementById("createEmailInput").value = prefillEmail;
        document.getElementById("createPlanInput").value = "";
        document.getElementById("createOwnerInput").value = prefillOwner;
        document.getElementById("createCustomKeyInput").value = "";
        document.getElementById("createExpiryInput").value = "";
        document.getElementById("createNoteInput").value = "";
        openModal("createKeyModal");
    }

    function openAssignModal(keyStr) {
        const k = allKeys.find(x => x.license_key === keyStr);
        if (!k) return;
        document.getElementById("assignKeyInput").value = k.license_key;
        document.getElementById("assignEmailInput").value = k.customer_email || "";
        document.getElementById("assignPlanInput").value = k.customer_plan_name || (k.expires_at ? "Gói TovaCore" : "Gói Vĩnh Viễn");
        openModal("assignEmailModal");
    }

    function openEditModal(keyStr) {
        const k = allKeys.find(x => x.license_key === keyStr);
        if (!k) return;
        document.getElementById("editKeyInput").value = k.license_key;
        document.getElementById("editOwnerInput").value = k.owner || "";
        document.getElementById("editExpiryInput").value = toDatetimeLocal(k.expires_at);
        document.getElementById("editStatusInput").value = String(k.status || "ACTIVE").toUpperCase();
        document.getElementById("editNoteInput").value = k.note || "";
        openModal("editKeyModal");
    }

    // ==================== BIND EVENTS & INIT ====================

    function bindEvents() {
        // Tabs
        document.querySelectorAll("[data-tab]").forEach(btn => {
            btn.addEventListener("click", () => switchTab(btn.dataset.tab));
        });

        // Close modals
        document.querySelectorAll("[data-close-modal]").forEach(btn => {
            btn.addEventListener("click", () => closeModal(btn.dataset.closeModal));
        });
        document.querySelectorAll(".modal-overlay").forEach(ov => {
            ov.addEventListener("click", (e) => { if (e.target === ov) ov.classList.remove("open"); });
        });

        // Date & Coin presets
        document.querySelectorAll("[data-add-days]").forEach(btn => {
            btn.addEventListener("click", () => {
                const days = Number(btn.dataset.addDays);
                const target = document.getElementById(btn.dataset.target);
                if (!target) return;
                if (days <= 0) { target.value = ""; return; }
                const d = new Date();
                d.setDate(d.getDate() + days);
                target.value = toDatetimeLocal(d.toISOString());
            });
        });
        document.querySelectorAll("[data-set-coin]").forEach(btn => {
            btn.addEventListener("click", () => {
                document.getElementById("coinDeltaInput").value = btn.dataset.setCoin;
            });
        });

        // Login form
        document.getElementById("adminLoginForm").addEventListener("submit", async (e) => {
            e.preventDefault();
            const btn = document.getElementById("adminLoginSubmit");
            const pass = document.getElementById("adminPassInput").value;
            const errBox = document.getElementById("loginErrorBox");
            errBox.style.display = "none";
            const orig = btn.textContent;
            btn.disabled = true;
            btn.textContent = "Đang xác thực...";

            try {
                const res = await apiFetch("/api/admin-auth/login", { method: "POST", body: { password: pass } });
                if (!res.ok || !res.data?.success || !res.data.admin_token) {
                    errBox.textContent = res.data?.message || "Mật khẩu Admin không chính xác!";
                    errBox.style.display = "block";
                    return;
                }
                setToken(res.data.admin_token);
                document.getElementById("adminPassInput").value = "";
                showDashboardScreen();
                showToast("Đăng nhập Admin thành công!", "success");
                await loadAllData();
            } finally {
                btn.disabled = false;
                btn.textContent = orig;
            }
        });

        // Logout & Pass modal
        document.getElementById("adminLogoutBtn").addEventListener("click", () => {
            setToken("");
            showLoginScreen();
            showToast("Đã đăng xuất Admin!", "info");
        });
        document.getElementById("openPassBtn").addEventListener("click", () => openModal("passModal"));

        // Search & Refresh
        document.getElementById("keySearchInput").addEventListener("input", renderKeysTable);
        document.getElementById("customerSearchInput").addEventListener("input", renderCustomersTable);
        document.getElementById("sellerSearchInput")?.addEventListener("input", renderSellersTable);
        document.getElementById("refreshAllBtn").addEventListener("click", loadAllData);
        document.getElementById("refreshCustomersBtn").addEventListener("click", loadAllData);
        document.getElementById("refreshSellersBtn")?.addEventListener("click", loadAllData);
        document.getElementById("refreshCoinLogsBtn")?.addEventListener("click", loadAllData);
        document.getElementById("refreshBoostBtn")?.addEventListener("click", loadAllData);

        // Give Coin tab controls
        document.querySelectorAll("[data-give-mode]").forEach(btn => {
            btn.addEventListener("click", () => setGiveCoinMode(btn.dataset.giveMode));
        });
        document.querySelectorAll("[data-give-preset]").forEach(btn => {
            btn.addEventListener("click", () => {
                const inp = document.getElementById("giveCoinAmountInput");
                if (inp) {
                    inp.value = btn.dataset.givePreset;
                    updateGiveCoinPreview();
                }
            });
        });
        document.getElementById("giveCoinTargetInput")?.addEventListener("input", updateGiveCoinPreview);
        document.getElementById("giveCoinAmountInput")?.addEventListener("input", updateGiveCoinPreview);

        document.getElementById("giveCoinPageForm")?.addEventListener("submit", async (e) => {
            e.preventDefault();
            const identifier = document.getElementById("giveCoinTargetInput").value.trim();
            const rawAmt = Math.trunc(Number(document.getElementById("giveCoinAmountInput").value || 0));
            const note = document.getElementById("giveCoinNoteInput").value.trim();
            if (!identifier) { showToast("Vui lòng nhập Gmail hoặc Username tài khoản khách!", "error"); return; }
            if (!Number.isFinite(rawAmt) || rawAmt <= 0) { showToast("Số lượng Coin phải lớn hơn 0!", "error"); return; }

            const deltaCoin = giveCoinMode === "sub" ? -rawAmt : rawAmt;
            const actionWord = deltaCoin > 0 ? `Give +${rawAmt.toLocaleString("vi-VN")} Coin` : `trừ -${rawAmt.toLocaleString("vi-VN")} Coin`;
            if (!confirm(`Xác nhận ${actionWord} cho tài khoản "${identifier}"?`)) return;

            const btn = document.getElementById("giveCoinSubmitBtn");
            const orig = btn.textContent;
            btn.disabled = true;
            btn.textContent = "Đang xử lý...";
            try {
                const res = await apiFetch("/api/admin/customers/adjust-coin", {
                    method: "POST",
                    body: { identifier, email: identifier, delta_coin: deltaCoin, description: note }
                });
                showToast(res.data.message || (res.ok ? "Đã cập nhật Coin!" : "Lỗi cập nhật Coin!"), res.ok ? "success" : "error");
                if (res.ok) {
                    document.getElementById("giveCoinAmountInput").value = "";
                    document.getElementById("giveCoinNoteInput").value = "";
                    await loadAllData();
                }
            } finally {
                btn.disabled = false;
                btn.textContent = orig;
            }
        });
        document.getElementById("refreshOrdersBtn").addEventListener("click", loadAllData);

        // Auto-sync Boost Coin price from VND
        document.getElementById("boostPriceVndInput")?.addEventListener("input", (e) => {
            const coinInp = document.getElementById("boostPriceCoinInput");
            if (coinInp && !coinInp.dataset.touched) {
                coinInp.value = e.target.value;
            }
        });
        document.getElementById("boostPriceCoinInput")?.addEventListener("input", (e) => {
            e.target.dataset.touched = "1";
        });

        // Add Boost Package form submit
        document.getElementById("addBoostPkgForm")?.addEventListener("submit", async (e) => {
            e.preventDefault();
            const btn = document.getElementById("addBoostPkgSubmit");
            const orig = btn.textContent;
            btn.disabled = true;
            btn.textContent = "Đang đăng...";
            try {
                const res = await apiFetch("/api/admin/boost/packages/create", {
                    method: "POST",
                    body: {
                        title: document.getElementById("boostTitleInput").value.trim(),
                        boost_count: Number(document.getElementById("boostCountInput").value),
                        duration_label: document.getElementById("boostDurationInput").value.trim(),
                        price_vnd: Number(document.getElementById("boostPriceVndInput").value),
                        price_coin: Number(document.getElementById("boostPriceCoinInput").value),
                        description: document.getElementById("boostDescInput").value.trim()
                    }
                });
                showToast(res.data.message || (res.ok ? "Đã thêm gói Boost!" : "Lỗi!"), res.ok ? "success" : "error");
                if (res.ok) {
                    document.getElementById("addBoostPkgForm").reset();
                    document.getElementById("boostCountInput").value = "14";
                    document.getElementById("boostDurationInput").value = "1 Tháng";
                    delete document.getElementById("boostPriceCoinInput").dataset.touched;
                    await loadAllData();
                }
            } finally {
                btn.disabled = false;
                btn.textContent = orig;
            }
        });

        // Add Seller form submit
        document.getElementById("addSellerForm")?.addEventListener("submit", async (e) => {
            e.preventDefault();
            const emailInp = document.getElementById("sellerEmailInput");
            const noteInp = document.getElementById("sellerNoteInput");
            const btn = document.getElementById("addSellerSubmit");
            const email = emailInp.value.trim();
            const note = noteInp.value.trim();
            if (!email) return;
            const orig = btn.textContent;
            btn.disabled = true;
            btn.textContent = "Đang lưu...";
            try {
                const res = await apiFetch("/api/admin/sellers/add", {
                    method: "POST",
                    body: { email, note }
                });
                showToast(res.data.message || (res.ok ? "Đã thêm Seller!" : "Lỗi!"), res.ok ? "success" : "error");
                if (res.ok) {
                    emailInp.value = "";
                    noteInp.value = "";
                    await loadAllData();
                }
            } finally {
                btn.disabled = false;
                btn.textContent = orig;
            }
        });
        document.getElementById("openCreateKeyBtn").addEventListener("click", () => openCreateKeyModal());
        document.getElementById("filterLeakBtn").addEventListener("click", () => {
            switchTab("keys");
            document.getElementById("keySearchInput").value = "LOCKED_LEAK";
            renderKeysTable();
        });

        // Create key submit
        document.getElementById("createKeyForm").addEventListener("submit", async (e) => {
            e.preventDefault();
            const btn = document.getElementById("createKeySubmit");
            const orig = btn.textContent;
            btn.disabled = true;
            btn.textContent = "Đang tạo Key...";
            try {
                const res = await apiFetch("/api/admin/keys/create", {
                    method: "POST",
                    body: {
                        customer_email: document.getElementById("createEmailInput").value.trim(),
                        plan_name: document.getElementById("createPlanInput").value.trim(),
                        owner: document.getElementById("createOwnerInput").value.trim(),
                        custom_key: document.getElementById("createCustomKeyInput").value.trim(),
                        expires_at: document.getElementById("createExpiryInput").value || null,
                        note: document.getElementById("createNoteInput").value.trim()
                    }
                });
                if (!res.ok || !res.data.success) {
                    showToast(res.data.message || "Không thể tạo Key!", "error");
                    return;
                }
                showToast(res.data.message || `Đã tạo Key ${res.data.key.license_key}!`, "success");
                closeModal("createKeyModal");
                await loadAllData();
            } finally { btn.disabled = false; btn.textContent = orig; }
        });

        // Assign email submit & unlink
        document.getElementById("assignEmailForm").addEventListener("submit", async (e) => {
            e.preventDefault();
            const btn = document.getElementById("assignEmailSubmit");
            const orig = btn.textContent;
            btn.disabled = true;
            btn.textContent = "Đang lưu...";
            try {
                const res = await apiFetch("/api/admin/keys/assign-email", {
                    method: "POST",
                    body: {
                        license_key: document.getElementById("assignKeyInput").value.trim(),
                        customer_email: document.getElementById("assignEmailInput").value.trim(),
                        plan_name: document.getElementById("assignPlanInput").value.trim()
                    }
                });
                showToast(res.data.message || (res.ok ? "Đã gán Gmail!" : "Lỗi!"), res.ok ? "success" : "error");
                if (res.ok) { closeModal("assignEmailModal"); await loadAllData(); }
            } finally { btn.disabled = false; btn.textContent = orig; }
        });
        document.getElementById("unlinkEmailBtn").addEventListener("click", () => {
            document.getElementById("assignEmailInput").value = "";
            document.getElementById("assignEmailForm").requestSubmit();
        });

        // Edit key submit
        document.getElementById("editKeyForm").addEventListener("submit", async (e) => {
            e.preventDefault();
            const btn = document.getElementById("editKeySubmit");
            const orig = btn.textContent;
            btn.disabled = true;
            btn.textContent = "Đang lưu...";
            try {
                const keyStr = document.getElementById("editKeyInput").value.trim();
                const res = await apiFetch(`/api/admin/keys/update/${encodeURIComponent(keyStr)}`, {
                    method: "POST",
                    body: {
                        owner: document.getElementById("editOwnerInput").value.trim(),
                        expires_at: document.getElementById("editExpiryInput").value || null,
                        status: document.getElementById("editStatusInput").value,
                        note: document.getElementById("editNoteInput").value.trim()
                    }
                });
                showToast(res.ok ? "Đã cập nhật Key!" : (res.data.message || "Lỗi cập nhật!"), res.ok ? "success" : "error");
                if (res.ok) { closeModal("editKeyModal"); await loadAllData(); }
            } finally { btn.disabled = false; btn.textContent = orig; }
        });

        // Adjust Coin submit
        document.getElementById("adjustCoinForm").addEventListener("submit", async (e) => {
            e.preventDefault();
            const btn = document.getElementById("adjustCoinSubmit");
            const orig = btn.textContent;
            btn.disabled = true;
            btn.textContent = "Đang cập nhật...";
            try {
                const res = await apiFetch("/api/admin/customers/adjust-coin", {
                    method: "POST",
                    body: {
                        email: document.getElementById("coinEmailInput").value.trim(),
                        delta_coin: Number(document.getElementById("coinDeltaInput").value),
                        description: document.getElementById("coinDescInput").value.trim()
                    }
                });
                showToast(res.data.message || (res.ok ? "Đã cập nhật Coin!" : "Lỗi!"), res.ok ? "success" : "error");
                if (res.ok) { closeModal("adjustCoinModal"); await loadAllData(); }
            } finally { btn.disabled = false; btn.textContent = orig; }
        });

        // Change Admin Password submit
        document.getElementById("changePassForm").addEventListener("submit", async (e) => {
            e.preventDefault();
            const btn = document.getElementById("changePassSubmit");
            const orig = btn.textContent;
            btn.disabled = true;
            btn.textContent = "Đang lưu...";
            try {
                const res = await apiFetch("/api/admin/change-password", {
                    method: "POST",
                    body: {
                        currentPassword: document.getElementById("curPassInput").value,
                        newPassword: document.getElementById("newPassInput").value
                    }
                });
                showToast(res.data.message || (res.ok ? "Đổi mật khẩu thành công!" : "Lỗi!"), res.ok ? "success" : "error");
                if (res.ok) {
                    document.getElementById("curPassInput").value = "";
                    document.getElementById("newPassInput").value = "";
                    closeModal("passModal");
                }
            } finally { btn.disabled = false; btn.textContent = orig; }
        });

        // Plugin file select + upload
        document.getElementById("pluginFileInput").addEventListener("change", () => {
            const f = document.getElementById("pluginFileInput").files?.[0];
            const meta = document.getElementById("pluginFileMeta");
            const verInp = document.getElementById("pluginVerInput");
            if (!f) { meta.textContent = ""; return; }
            meta.textContent = `Đã chọn: ${f.name} (${fmtSize(f.size)})`;
            if (!verInp.value.trim()) {
                const m = f.name.match(/v?(\d+\.\d+(?:\.\d+)?)/i);
                if (m) verInp.value = m[1];
            }
        });
        document.getElementById("uploadPluginBtn").addEventListener("click", handleUploadPlugin);
    }

    async function init() {
        bindEvents();
        if (getToken()) {
            showDashboardScreen();
            const ok = await loadAllData();
            if (!ok) showLoginScreen();
        } else {
            showLoginScreen();
        }
    }

    document.addEventListener("DOMContentLoaded", init);
})();
