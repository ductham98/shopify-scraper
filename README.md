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

## WooCommerce → Shopify CSV

- Trong **Store / Collection**, nhập URL store (ví dụ `https://qinelle.com`), đợi nhận diện **WooCommerce**, rồi bấm **Crawl WooCommerce products**. Có thể quét danh mục, chọn danh mục, giới hạn số sản phẩm và dừng tiến trình như luồng hiện có.
- Trong **Product Links List**, dán URL sản phẩm WooCommerce, mỗi dòng một URL. Ví dụ: `https://qinelle.com/product/sleeveless-front-hook-recovery-bodysuit-stage-2-bbl-safe/`.
- Dùng nút xuất CSV hoặc ZIP hiện có để nhập vào Shopify. Dữ liệu gồm mô tả HTML, ảnh gốc, ảnh biến thể, SKU được công bố, từng tổ hợp tùy chọn, giá và giá gốc khi giảm giá. Danh mục được ánh xạ vào Collection/Tags. Tiền tệ được đọc từ nguồn; tùy chọn quy đổi hiện có vẫn áp dụng.

Công cụ thử WooCommerce Store API (`/wp-json/wc/store/v1`), đường WordPress REST thay thế (`?rest_route=`), rồi sitemap XML/trang shop và trang sản phẩm. Với trang sản phẩm tiêu chuẩn, công cụ đọc dữ liệu `data-product_variations`; nếu trang dùng AJAX, công cụ xác minh các tổ hợp qua endpoint công khai `wc-ajax=get_variation`. Không cần cài plugin hoặc API key trên store nguồn. WordPress cài trong thư mục con được hỗ trợ khi nhập đúng URL gốc của WordPress.

Tồn kho hết hàng được xuất bằng 0. Khi nguồn không công bố số lượng chính xác, sản phẩm còn hàng dùng mức tồn kho mặc định bạn chọn. Thuộc tính thứ 3 trở đi được gộp vào tùy chọn thứ 3 để phù hợp CSV Shopify. Sản phẩm grouped/external hoặc dữ liệu không đủ để xác minh sẽ xuất hiện trong danh sách lỗi, không xuất thành sản phẩm giả hoặc mất biến thể.

Không thể cam kết tải mọi website: store riêng tư, yêu cầu đăng nhập, CAPTCHA, chặn bot, theme/headless không công bố dữ liệu và giới hạn tốc độ có thể ngăn việc đọc sản phẩm. Nhật ký và danh sách URL lỗi cho biết phần chưa tải được; kết quả không chứng minh toàn bộ danh mục ẩn đã được sao chép. Luồng này xuất file để import, không tự đăng sản phẩm lên tài khoản Shopify.

Chạy kiểm tra WooCommerce và hồi quy AliExpress: `node --test tests/woocommerce.mjs tests/aliexpress-access.mjs`.

## FondMart (Custom Website — hỗ trợ thử nghiệm)

- Dán URL danh mục như `https://fondmart.com/women-clothing/tops/` vào **Store / Collection**. Công cụ nhận diện Custom Website và chọn trang danh mục thay vì WooCommerce hoặc toàn bộ sitemap.
- Có thể dùng **Product Links List** với URL sản phẩm FondMart. Bộ đọc Nuxt SSR trích xuất dữ liệu công khai `productDetail`, `variantColorGroupInfo`, `imageList` và `sonSku` theo từng màu/size; giữ giá USD, SKU từng biến thể, ảnh gốc, ảnh biến thể và mô tả thuộc tính. Khi nguồn có tồn kho dương, sử dụng thiết lập tồn kho mặc định khi xuất; hết hàng giữ 0. HTML fallback vẫn dành cho sản phẩm một màu có dữ liệu xác minh được.
- Tự theo link phân trang hoặc dựng URL `/page/N/` theo số trang công khai của FondMart khi HTML chưa hydrate link; giữ bộ lọc, dừng ở trang cuối hoặc giới hạn Product Limit. Nhật ký hiển thị trang hiện tại/tổng trang, số link mới; dừng và báo rõ nếu trang tiếp theo chuyển hướng, trống hoặc trả lại toàn bộ link đã quét. Sản phẩm thiếu dữ liệu biến thể được báo lỗi, không tự tạo tổ hợp màu/size.
- Kiểm thử `node --test tests/custom-fondmart.mjs tests/woocommerce.mjs`. Fixture tổng hợp kiểm tra nhiều màu và an toàn parser; HTML thực tế tải từ trình duyệt có thể được kiểm tra bằng `FONDMART_HTML=/path/to/source.html node --test tests/custom-fondmart.mjs` (trang F00375644). Cần kiểm tra thêm các danh mục dài và nhiều màu trước khi import hàng loạt.
