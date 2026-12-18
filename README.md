# 🛍️ Shopify Store Harvester & CSV Exporter

Công cụ hiện đại, mạnh mẽ giúp bạn tải và cào toàn bộ sản phẩm, biến thể (variants), hình ảnh độ phân giải cao và danh mục bộ sưu tập (collections) từ bất kỳ cửa hàng Shopify nào trên thế giới. Dữ liệu được tự động chuẩn hóa và xuất dưới dạng file CSV chuẩn 100% để bạn có thể **Import trực tiếp vào Shopify Admin** của mình mà không gặp bất kỳ lỗi định dạng nào.

Dự án được tối ưu hóa sẵn sàng **Deploy 1-click lên Vercel** hoàn toàn miễn phí.

---

## ✨ Tính năng nổi bật

1. **Nhập URL linh hoạt**:
   - Nhập liên kết trang chủ Store (VD: `https://gymshark.com` hoặc `https://brand.myshopify.com`) để cào toàn bộ sản phẩm và collections.
   - Nhập trực tiếp liên kết Collection (VD: `https://shop.fender.com/collections/electric-guitars`), hệ thống tự động nhận diện và cho phép bạn chọn cào chỉ riêng collection đó hoặc cào toàn bộ store.
2. **Xuất file CSV chuẩn 100% Shopify Import**:
   - Đầy đủ tất cả các trường: `Handle`, `Title`, `Body (HTML)`, `Vendor`, `Type`, `Tags`, `Option1 Name`, `Option1 Value`, `Variant SKU`, `Variant Price`, `Variant Compare At Price`, `Image Src`, `Image Position`, `Status`...
   - Hỗ trợ hoàn hảo nhiều biến thể (Multi-variants) và nhiều hình ảnh (Multi-images) trên cùng 1 sản phẩm theo chuẩn tài liệu chính thức của Shopify.
   - Định dạng UTF-8 kèm BOM giúp Microsoft Excel và Shopify hiển thị tiếng Việt và ký tự đặc biệt hoàn hảo, không bị lỗi font hay vỡ cột.
3. **Bộ tùy chỉnh thông minh trước khi xuất**:
   - Điều chỉnh trạng thái sản phẩm sau khi import: `Active` (Khả dụng ngay) hoặc `Draft` (Bản nháp để bạn kiểm duyệt trước).
   - Hệ số nhân giá bán (Price Markup Multiplier): tự động nhân giá (ví dụ x1.2 = tăng 20% giá gốc).
   - Thêm tag tùy chỉnh hàng loạt (VD: `imported-2026`).
   - Ghi đè tên Vendor (Nhà cung cấp) thành thương hiệu của bạn.
   - Cài đặt số lượng tồn kho mặc định.
4. **Hệ thống Serverless Proxy chống CORS & Vercel Timeout**:
   - Sử dụng Next.js API Routes làm proxy trung gian để vượt qua hạn chế CORS của trình duyệt.
   - Cơ chế cào phân trang Client-Orchestrated tránh tình trạng Serverless Function bị timeout (10s/30s) trên Vercel khi store có hàng nghìn sản phẩm.
   - Tự động nhận diện và xử lý Rate Limit (HTTP 429) với cơ chế tự động thử lại.
5. **Gói tải về đa dạng**:
   - File CSV Sản phẩm chuẩn Shopify (`shopify_products_import.csv`).
   - File CSV Collections (`shopify_collections.csv`).
   - File CSV Mapping Sản phẩm thuộc Collection nào.
   - Trọn bộ file nén ZIP tích hợp sẵn hướng dẫn chi tiết.
   - File JSON dữ liệu thô phục vụ lập trình.
6. **Giao diện đẳng cấp**:
   - Dark theme thời thượng, hiệu ứng kính mờ (glassmorphism), bảng xem trước dữ liệu có bộ lọc tìm kiếm theo từ khóa và theo Vendor.

---

## 🚀 Hướng dẫn chạy thử trên máy tính (Local)

### 1. Cài đặt các gói thư viện
```bash
npm install
```

### 2. Khởi chạy máy chủ phát triển
```bash
npm run dev
```

Mở trình duyệt và truy cập: [http://localhost:3000](http://localhost:3000)

---

## 🌐 Hướng dẫn Deploy lên Vercel (Miễn phí)

Dự án được xây dựng trên nền tảng **Next.js App Router**, được tối ưu hóa tự nhiên nhất cho Vercel.

### Cách 1: Deploy qua GitHub (Khuyên dùng)
1. Khởi tạo Git và đẩy mã nguồn lên tài khoản GitHub của bạn:
   ```bash
   git init
   git add .
   git commit -m "Initial commit - Shopify Harvester"
   git branch -M main
   git remote add origin https://github.com/<tai-khoan-cua-ban>/craw-shopify.git
   git push -u origin main
   ```
2. Đăng nhập vào [Vercel](https://vercel.com).
3. Nhấp vào nút **"Add New..."** -> **"Project"**.
4. Chọn repository `craw-shopify` vừa tạo và nhấn **"Import"**.
5. Nhấn **"Deploy"** (Vercel tự động nhận diện Next.js, không cần cấu hình thêm bất kỳ cài đặt nào).
6. Sau khoảng 1 phút, bạn sẽ nhận được đường link website trực tuyến dạng `https://craw-shopify.vercel.app`!

### Cách 2: Deploy trực tiếp bằng Vercel CLI
```bash
npx vercel
```
Làm theo các bước hướng dẫn ngắn gọn trên màn hình dòng lệnh để deploy ngay lập tức.

---

## Lấy sản phẩm AliExpress từ trang công khai

1. Cài dependency bằng `npm install` và cài trình duyệt trên máy chạy ứng dụng bằng `npx playwright install chromium --only-shell`. Nếu Linux thiếu thư viện hệ thống, dùng `npx playwright install --with-deps chromium`.
2. Chọn **AliExpress**, dán một URL sản phẩm trực tiếp hoặc một danh sách, mỗi dòng một link. Công cụ chạy ngầm trên máy chủ và cập nhật tiến độ trong ứng dụng. Chế độ **Theo danh sách link** vẫn hỗ trợ danh sách trộn từ nhiều nguồn.
3. Dùng **Xuất CSV sản phẩm** như các nguồn hiện có. CSV giữ ảnh sản phẩm, ảnh tùy chọn nếu có, mô tả HTML, từng tổ hợp tùy chọn và giá tương ứng. Thông số hiển thị được đưa vào mô tả. Ứng dụng chọn USD trên trang AliExpress và lấy giá gốc hiển thị của từng biến thể. Nếu trang chỉ có giá ưu đãi hoặc không xác minh được USD, link báo lỗi. Tồn kho dùng dữ liệu trang công khai cung cấp.

Ứng dụng đọc dữ liệu trong HTML, hoặc mở trang bằng Chromium ẩn danh và chọn các tùy chọn hiển thị để đọc giá. Luồng này không yêu cầu tài khoản, khóa API hoặc token AliExpress. Nếu thiếu danh sách biến thể, giá, ảnh hoặc mô tả, link xuất hiện trong danh sách lỗi để tránh nhập sản phẩm thiếu dữ liệu. Các trường AliExpress không công bố trên trang, như SKU nhà bán hoặc tồn kho chính xác, sẽ để trống hoặc dùng tồn kho an toàn bằng 0. Gói JSON giữ dữ liệu nguồn đọc được.

## 📥 Hướng dẫn Import sản phẩm vào Shopify Admin của bạn

1. Tải file CSV từ nút **"Tải CSV Sản Phẩm (Chuẩn Shopify)"** trên giao diện công cụ.
2. Mở trang quản trị Shopify của bạn (Shopify Admin) tại địa chỉ: `https://admin.shopify.com/store/<ten-store-cua-ban>`.
3. Nhấp vào mục **Products** (Sản phẩm) ở menu bên trái.
4. Ở góc trên cùng bên phải, nhấp vào nút **Import** (Nhập).
5. Nhấp vào **Add file** và chọn file `.csv` vừa tải về.
6. Nhấp **Upload and preview** để xem trước thông tin mẫu.
7. Nhấn **Import products**. Shopify sẽ tự động tải các hình ảnh từ link ảnh gốc và lưu vào CDN lưu trữ ảnh của store bạn.

---

## 📁 Cấu trúc thư mục dự án

```
craw-shopify/
├── app/
│   ├── api/
│   │   └── shopify/
│   │       ├── proxy/route.ts      # Serverless CORS Proxy trung gian
│   │       └── info/route.ts       # Endpoint kiểm tra store & thông tin
│   ├── globals.css                 # Hệ thống CSS Dark Theme & Glassmorphism
│   ├── layout.tsx                  # Root Layout & Metadata SEO
│   └── page.tsx                    # Giao diện Dashboard tương tác chính
├── lib/
│   ├── shopify-url.ts              # Xử lý & chuẩn hóa URL store / collection
│   └── csv-exporter.ts             # Thuật toán sinh CSV chuẩn Shopify RFC-4180
├── types/
│   └── shopify.ts                  # Khai báo TypeScript types chuẩn cho Shopify
├── package.json                    # Cấu hình dự án & thư viện
├── tsconfig.json                   # Cấu hình TypeScript
└── next.config.mjs                 # Cấu hình Next.js
```

---

## 🛡️ Lưu ý về bảo mật & giới hạn của Shopify

- Đa số các store Shopify đều mở công khai endpoint `/products.json` và `/collections.json`.
- Một số store có kích hoạt tường lửa Cloudflare cực kỳ nghiêm ngặt hoặc cài đặt mật khẩu truy cập store (Password-protected store) sẽ không thể truy cập được dữ liệu công khai. Công cụ sẽ hiển thị thông báo lỗi rõ ràng nếu phát hiện tình trạng này.
- Công cụ đã thiết lập độ trễ an toàn giữa các trang sản phẩm (mặc định 300ms - 400ms) để đảm bảo không bị Shopify khóa tạm thời do gửi yêu cầu quá dồn dập.
