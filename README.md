# TovaCore Admin Panel

Trang quản trị **TovaCore** chạy trên GitHub Pages, đồng bộ dữ liệu trực tiếp qua **Cloudflare D1 (`tovacore_license_db`)** với cửa hàng **https://store.tovasmp.net/** và máy chủ Minecraft **TovaCore**.

## Tính Năng Chính
- **Quản lý Keys & Leak:** Tạo Key mới, gán thẳng Key vào tài khoản khách qua **Gmail đăng ký**, đổi Key (Rotate 24h), Reset Server ID, gỡ khóa Leak, gia hạn/chỉnh sửa.
- **Quản lý Khách hàng & Ví Coin:** Xem danh sách tài khoản đăng ký từ `store.tovasmp.net`, cấp Key nhanh 1 chạm theo Gmail, cộng/trừ Coin trực tiếp.
- **Duyệt đơn VietQR 1 chạm:** Xem toàn bộ đơn Nạp Coin / Mua nhanh Bank / Gia hạn nhanh Bank từ `store.tovasmp.net` và bấm **Duyệt đơn** để tự cộng Coin hoặc cấp/gia hạn Key tức thì.
- **Cập nhật & Upload Plugin (`.jar`):** Tải tệp `.jar` mới lên trực tiếp (chia mảnh 384 KB + kiểm tra SHA-256) và đồng bộ ngay sang nút tải Plugin trên cửa hàng.
