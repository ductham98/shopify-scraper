'use client';

import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';

export type Language = 'en' | 'vi';

export interface Translations {
  [key: string]: string;
}

const translations: Record<Language, Translations> = {
  en: {
    // Header
    'header.title': 'Shopify Scraper Pro Studio',
    'header.subtitle': 'Harvester, Multi-Collection Mapping & CSV Exporter',
    'header.badge.schema': '100% Schema Valid',
    'header.badge.column': 'Default Collection Column',
    'header.badge.deploy': 'Vercel Ready',

    // Card 1: Store & Collections
    'card1.step': '01',
    'card1.title': 'Store & Collections',
    'card1.desc': 'Enter store URL or collection link to explore categories.',
    'mode.store': 'Store / Collection',
    'mode.urls': 'Product Links List',
    'input.urls.help': 'Supports direct product links from Shopify, WooCommerce, BigCommerce, and custom websites.',
    'input.urls.title': 'Product Links (One per line)',
    'input.urls.placeholder': 'Paste product links (one per line)...\nhttps://store.com/products/example-shirt\nhttps://store.com/products/example-shoes',
    'input.urls.paste': 'Paste Clipboard',
    'input.urls.samples': 'Load Samples',
    'input.urls.clear': 'Clear All',
    'input.urls.detected': '{count} links detected',
    'input.urls.valid': '{count} valid',
    'input.urls.invalid': '{count} invalid',
    'input.url.label': 'Store / Collection URL',
    'input.url.placeholder': 'e.g., https://qinelle.com or https://store.myshopify.com',
    'platform.detecting': 'Detecting platform...',
    'platform.shopify': 'Shopify Store — Public JSON API',
    'platform.woocommerce': 'WooCommerce Store — Public Store API',
    'button.start_woocommerce': 'Crawl WooCommerce products',
    'platform.custom': 'Custom Website — Sitemap / JSON-LD / HTML',
    'platform.unknown': 'Platform not detected or site blocked — cannot crawl yet',
    'button.platform_required': 'Waiting for valid platform detection...',
    'button.start_custom_all': 'Crawl Custom Store (Sitemap)',
    'button.start_custom_category': 'Crawl Custom Category Page',
    'scope.custom_cat_label': 'Category Page (URL)',
    'scope.custom_all_desc': 'Scan sitemap.xml / store links',
    'scope.custom_cat_desc': 'Scan products on this page & pagination',
    'scope.fondmart_from': 'From page',
    'scope.fondmart_to': 'To page',
    'scope.fondmart_last': 'Last page',
    'scope.fondmart_hint': 'Leave both blank to scan all pages.',
    'scope.fondmart_invalid': 'Enter positive whole page numbers, with the end page at least the start page.',
    'platform.bigcommerce': 'BigCommerce Store — Crawl via Sitemap + JSON-LD',
    'button.scan_collections': 'Scan Store Collections',
    'button.scanning_collections': 'Scanning Collections from store...',
    'button.scan_sitemap': 'Scan Sitemap (Products & Categories)',
    'button.scanning_sitemap': 'Scanning BigCommerce Sitemap...',
    'badge.products_count': '{count} products',
    'badge.categories_count': '{count} categories',
    'presets.shopify': 'Shopify:',
    'presets.bigcommerce': 'BigCommerce:',

    // Scope Toggle
    'scope.label': 'Crawl Mode:',
    'scope.all_label': 'All Store',
    'scope.custom_label': 'By Collection',
    'scope.all_desc': 'Entire store',
    'scope.custom_desc': '{selected}/{total} Collections',

    // Collections List
    'collections.title': 'Collections ({count})',
    'collections.search_placeholder': 'Filter collection name or handle...',
    'collections.select_all': 'Select All',
    'collections.deselect_all': 'Deselect All',
    'collections.selected_info': 'Selected {selected} / {total} collections',
    'collections.empty_hint': 'No collections found yet. Click "Scan Store Collections" above.',

    // Card 2: Crawl Controls & Settings
    'card2.step': '02',
    'card2.title': 'Crawl Execution & Config',
    'card2.desc': 'Configure markup, status, rate-limiting delay and start crawling.',
    'advanced.toggle': 'Advanced Settings',
    'settings.limit.label': 'Product Limit',
    'settings.limit.all': 'No limit (All)',
    'settings.limit.n': '{count} products',
    'settings.status.label': 'Import Status',
    'settings.status.active': 'Active (Ready to sell)',
    'settings.status.draft': 'Draft',
    'settings.status.original': 'Original',
    'settings.market.label': 'Target Selling Market',
    'settings.market.switch_label': 'Auto Currency & Price Conversion',
    'settings.market.disabled_hint': 'Disabled (Keep original currency & prices as-is)',
    'settings.market.hint': 'Automatically converts each product price to target market currency using live exchange rates from Wise (wise.com).',
    'settings.source_currency.label': 'Source Product Currency',
    'settings.exchange_rate.label': 'Exchange Rate',
    'settings.exchange_rate.highest_badge': 'Highest conversion rate applied',
    'settings.custom_collection.label': 'Custom Collection',
    'settings.custom_collection.switch_label': 'Custom Collection',
    'settings.custom_collection.disabled_hint': 'Disabled (Keep original collections or empty)',
    'settings.custom_collection.placeholder': 'Enter collection name (e.g. Summer Sale, leave empty to skip)...',
    'settings.custom_collection.hint': 'If entered, this collection is automatically added to the exported CSV. If left blank, it is skipped.',
    'settings.custom_collection.active': 'Active: {name}',
    'settings.custom_collection.skipped': 'Skipped (default)',
    'settings.markup.label': 'Price Multiplier (Markup)',
    'settings.markup.placeholder': '1.0',
    'settings.custom_price.label': 'Custom Price',
    'settings.custom_price.description': 'Increase or decrease by a fixed amount or percentage',
    'settings.custom_price.direction': 'Adjustment',
    'settings.custom_price.increase': 'Increase price (+)',
    'settings.custom_price.decrease': 'Decrease price (−)',
    'settings.custom_price.unit': 'Method',
    'settings.custom_price.amount': 'Fixed amount',
    'settings.custom_price.percent': 'Percentage (%)',
    'settings.custom_price.value': 'Value',
    'settings.custom_price.source_currency': 'Source currency',
    'settings.custom_price.hint': 'Applied after currency conversion and markup to each variant. Fixed amounts use the export currency. Minimum price: 0.',
    'settings.custom_price.invalid': 'Enter a non-negative number. A percentage decrease cannot exceed 100%.',
    'settings.vendor.label': 'Override Vendor (Brand)',
    'settings.vendor.placeholder': 'Leave blank to keep original vendor',
    'settings.custom_tag.label': 'Add Custom Tags (comma-separated)',
    'settings.custom_tag.placeholder': 'e.g., imported-2026, sale',
    'settings.delay.label': 'Safe Anti-ban Delay',
    'settings.delay.fast': 'Fast (100ms)',
    'settings.delay.standard': 'Default (300ms)',
    'settings.delay.safe': 'Safe (500ms)',
    'settings.delay.slow': 'Anti-ban (800ms)',
    'settings.include_collection_col': 'Auto-add "Collection" column to CSV',
    'settings.add_collection_tags': 'Add Collection names to Tags (Recommended for Shopify)',
    'settings.tags_help': 'Shopify only accepts 1 collection per row in CSV. Adding to Tags allows Automated Collections to work seamlessly.',
    'settings.fetch_categories_also': 'Fetch categories when crawling entire store',

    // Primary Action Buttons
    'button.start_bigcommerce': 'Start Crawling BigCommerce Products',
    'button.start_bigcommerce_count': 'Crawl {count} BigCommerce Products',
    'button.start_shopify_all': 'Start Crawling Entire Store',
    'button.start_shopify_custom': 'Start Crawling {count} Collections',
    'button.start_urls_count': 'Start Crawling {count} Products from Links',
    'button.start_urls_empty': 'Enter at least 1 valid product URL',
    'urls.failed_alert_title': 'Warning: {count} product links could not be loaded',
    'urls.copy_failed_urls': 'Copy Failed URLs',
    'urls.copied_failed_urls': 'Copied!',
    'urls.retry_failed_urls': 'Retry Failed URLs',
    'button.stop_crawl': 'Stop Crawling',
    'button.crawling_status': 'Crawling in progress...',

    // Card 3: Export Hub
    'card3.step': '03',
    'card3.title': 'Export Shopify CSV Hub',
    'card3.desc': 'Download CSV files ready for Shopify 1-click import.',
    'export.products_csv': 'Export Products CSV (All)',
    'export.collections_csv': 'Export Collections CSV',
    'export.zip_all': 'Download ZIP Package (Separate CSVs by Collection)',
    'export.empty_note': 'Crawl products first to enable CSV export actions.',

    // Stats Bar
    'stats.products': 'Products',
    'stats.products_unit': 'items',
    'stats.variants': 'Variants',
    'stats.variants_unit': 'SKUs',
    'stats.images': 'Images',
    'stats.images_unit': 'HD links',
    'stats.collections': 'Collections',
    'stats.collections_unit': 'categories',

    // Workspace Tabs
    'tab.products': 'Products ({count})',
    'tab.collections': 'Collections ({count})',
    'tab.logs': 'Activity Logs ({count})',
    'tab.guide_shopify': 'Shopify Import Guide',
    'tab.guide_vercel': 'Vercel Deploy Guide',

    // Products Tab Table
    'table.search_placeholder': 'Filter title, handle, collection...',
    'table.vendor_label': 'Vendor:',
    'table.vendor_all': 'All ({count})',
    'table.col_image': 'Image',
    'table.col_title': 'Product Title',
    'table.col_collection': 'Collection',
    'table.col_vendor': 'Vendor',
    'table.col_variants': 'Variants',
    'table.col_price': 'Price',
    'table.col_tags': 'Tags',
    'table.empty_title': 'No products crawled yet',
    'table.empty_desc': 'Enter a store URL in the left control panel, then click "Start Crawling" to fetch products with their collections.',
    'table.preview_limit': 'Showing 150 preview products. Download CSV to view all {count} products.',

    // Collections Tab Table
    'collections_tab.empty_title': 'No Collections data available',
    'collections_tab.empty_desc': 'Click "Scan Store Collections" or start crawling to populate category data.',
    'collections_tab.export_all_btn': 'Export Collections CSV',
    'collections_tab.col_id': '#',
    'collections_tab.col_image': 'Image',
    'collections_tab.col_title': 'Collection Title',
    'collections_tab.col_handle': 'Handle URL',
    'collections_tab.col_products': 'Products',
    'collections_tab.col_sort': 'Sort Order',
    'collections_tab.col_action': 'Action',
    'collections_tab.export_one_btn': 'Export CSV',
    'collections_tab.selected': '✓ Selected',
    'collections_tab.add': '+ Add',
    'collections_tab.crawled': '({count} crawled)',
    'collections_tab.export_tooltip': 'Download separate CSV for Collection "{title}" ({count} products)',

    // Logs Tab
    'logs.clear': 'Clear Logs',
    'logs.auto_scroll': 'Live Activity Stream (Auto-scroll)',
    'logs.empty': 'Activity logs will appear here once you start scanning or crawling.',

    // Guide Tab
    'guide.title': 'Shopify CSV Import & Automated Collection Assignment Process',
    'guide.step1_title': 'Pre-integrated Collection column in CSV',
    'guide.step1_desc': 'The exported CSV includes the Collection column for each product. Enabling "Add Collection names to Tags" ensures automated Smart Collections work out-of-the-box.',
    'guide.step2_title': 'Log into Shopify Admin',
    'guide.step2_desc': 'Navigate to your store admin: https://admin.shopify.com/store/your-store-name',
    'guide.step3_title': 'Go to Products & Click Import',
    'guide.step3_desc': 'From left menu select Products → In top right, click Import.',
    'guide.step4_title': 'Upload CSV file & Complete',
    'guide.step4_desc': 'Select downloaded CSV file → Click Upload and preview → Verify details → Click Import products. Shopify CDN will automatically fetch and host original images.',

    // Deploy Tab
    'deploy.title': 'How to Deploy Application to Vercel',
    'deploy.step1_title': 'Push Source Code to GitHub',
    'deploy.copied': 'Copied',
    'deploy.copy': 'Copy',
    'deploy.step2_title': 'Import to Vercel',
    'deploy.step2_desc1': '1. Log into vercel.com.',
    'deploy.step2_desc2': '2. Click "Add New..." → "Project" → Select repository.',
    'deploy.step2_desc3': '3. Click "Deploy" (Zero environment variable configuration needed, proxy API is ready).',

    // Footer
    'footer.legal': 'Shopify Data Studio © {year} — Standardized RFC-4180 CSV import structure for Shopify.',
    'footer.proxy_active': 'Proxy API Active',
    'footer.auto_multi': 'Auto Multi-Collection',
    'footer.zip_ready': 'ZIP Packaging Ready',

    // Alerts & Confirmations
    'alert.invalid_url': 'Please enter a valid URL first.',
    'alert.cloudflare_blocked': 'This store is protected by Cloudflare or blocks public requests.',
    'alert.no_collections_to_export': 'No Collections data to export. Please scan or crawl first.',
    'alert.no_products_to_export': 'No Products to export. Please crawl first.',
    'alert.no_collections_found': 'No Collections found for this store. You can still crawl all products from the store.',
    'alert.collections_fetch_failed': 'Failed to load Collections: {msg}',
    'alert.select_one_collection': 'Please select at least 1 Collection to scrape, or switch to "All Store" mode.',
  },

  vi: {
    // Header
    'header.title': 'Shopify Scraper Pro Studio',
    'header.subtitle': 'Harvester, Multi-Collection Mapping & CSV Exporter',
    'header.badge.schema': '100% Schema Valid',
    'header.badge.column': 'Default Collection Column',
    'header.badge.deploy': 'Vercel Ready',

    // Card 1: Store & Collections
    'card1.step': '01',
    'card1.title': 'Cửa hàng & Bộ sưu tập',
    'card1.desc': 'Nhập URL store hoặc dán danh sách link sản phẩm cần cào.',
    'mode.store': 'Theo Store / Collection',
    'mode.urls': 'Theo danh sách link',
    'input.urls.help': 'Hỗ trợ link sản phẩm trực tiếp từ Shopify, WooCommerce, BigCommerce và website code thuần.',
    'input.urls.title': 'Danh sách link sản phẩm (mỗi link 1 dòng)',
    'input.urls.placeholder': 'Dán danh sách link sản phẩm (mỗi link trên 1 dòng)...\nhttps://store.com/products/example-shirt\nhttps://store.com/products/example-shoes',
    'input.urls.paste': 'Dán từ clipboard',
    'input.urls.samples': 'Dán link mẫu',
    'input.urls.clear': 'Xóa tất cả',
    'input.urls.detected': '{count} link được tìm thấy',
    'input.urls.valid': '{count} hợp lệ',
    'input.urls.invalid': '{count} lỗi',
    'input.url.label': 'URL Cửa hàng / Danh mục',
    'input.url.placeholder': 'Ví dụ: https://store.myshopify.com hoặc https://bigcommerce-store.com',
    'platform.detecting': 'Đang xác định nền tảng...',
    'platform.shopify': 'Shopify Store — API JSON công khai',
    'platform.woocommerce': 'WooCommerce — Store API công khai',
    'button.start_woocommerce': 'Bắt đầu cào sản phẩm WooCommerce',
    'platform.custom': 'Website Custom — Sitemap / JSON-LD / HTML',
    'platform.unknown': 'Chưa xác định được nền tảng hoặc website chặn truy cập',
    'button.platform_required': 'Chờ xác định nền tảng hợp lệ...',
    'button.start_custom_all': 'Bắt đầu cào toàn bộ Store (Sitemap)',
    'button.start_custom_category': 'Bắt đầu cào trang Danh mục này',
    'scope.custom_cat_label': 'Trang Danh mục (URL này)',
    'scope.custom_all_desc': 'Quét sitemap.xml / link toàn store',
    'scope.custom_cat_desc': 'Quét sản phẩm trên trang này & phân trang',
    'scope.fondmart_from': 'Từ trang',
    'scope.fondmart_to': 'Đến trang',
    'scope.fondmart_last': 'Trang cuối',
    'scope.fondmart_hint': 'Để trống cả hai để quét toàn bộ các trang.',
    'scope.fondmart_invalid': 'Nhập số trang nguyên dương, trang kết thúc không nhỏ hơn trang bắt đầu.',
    'platform.bigcommerce': 'BigCommerce Store — Cào qua Sitemap + JSON-LD',
    'button.scan_collections': 'Quét danh sách Bộ sưu tập (Collections)',
    'button.scanning_collections': 'Đang quét Collections từ store...',
    'button.scan_sitemap': 'Quét Sitemap (Sản phẩm & Danh mục)',
    'button.scanning_sitemap': 'Đang quét Sitemap BigCommerce...',
    'badge.products_count': '{count} sản phẩm',
    'badge.categories_count': '{count} danh mục',
    'presets.shopify': 'Shopify:',
    'presets.bigcommerce': 'BigCommerce:',

    // Scope Toggle
    'scope.label': 'Chế độ tải:',
    'scope.all_label': 'Toàn bộ Store',
    'scope.custom_label': 'Theo Collection',
    'scope.all_desc': 'Toàn bộ cửa hàng',
    'scope.custom_desc': '{selected}/{total} Collection',

    // Collections List
    'collections.title': 'Bộ sưu tập ({count})',
    'collections.search_placeholder': 'Lọc tên hoặc handle bộ sưu tập...',
    'collections.select_all': 'Chọn tất cả',
    'collections.deselect_all': 'Bỏ chọn hết',
    'collections.selected_info': 'Đã chọn {selected} / {total} bộ sưu tập',
    'collections.empty_hint': 'Chưa có danh mục nào. Nhấn "Quét danh sách Collections" bên trên.',

    // Card 2: Crawl Controls & Settings
    'card2.step': '02',
    'card2.title': 'Thực thi Cào & Cấu hình nâng cao',
    'card2.desc': 'Tùy chỉnh giá bán, trạng thái, độ trễ chống chặn và tiến hành cào.',
    'advanced.toggle': 'Cài đặt nâng cao',
    'settings.limit.label': 'Giới hạn sản phẩm',
    'settings.limit.all': 'Không giới hạn (Toàn bộ)',
    'settings.limit.n': '{count} sản phẩm',
    'settings.status.label': 'Trạng thái Import',
    'settings.status.active': 'Active (Bán ngay)',
    'settings.status.draft': 'Draft (Bản nháp)',
    'settings.status.original': 'Gốc',
    'settings.market.label': 'Thị trường bán mục tiêu',
    'settings.market.switch_label': 'Tự động quy đổi tiền tệ & giá bán',
    'settings.market.disabled_hint': 'Đang tắt (Giữ nguyên tiền tệ và giá gốc của sản phẩm)',
    'settings.market.hint': 'Tự động quy đổi giá từng sản phẩm sang tiền tệ mục tiêu theo tỷ giá trực tiếp từ Wise (wise.com).',
    'settings.source_currency.label': 'Tiền tệ gốc của sản phẩm',
    'settings.exchange_rate.label': 'Tỷ giá quy đổi',
    'settings.exchange_rate.highest_badge': 'Đã áp dụng tỷ giá quy đổi cao nhất',
    'settings.custom_collection.label': 'Bộ sưu tập tùy chỉnh (Custom Collection)',
    'settings.custom_collection.switch_label': 'Bộ sưu tập tùy chỉnh (Custom Collection)',
    'settings.custom_collection.disabled_hint': 'Đang tắt (Giữ nguyên bộ sưu tập gốc hoặc bỏ qua)',
    'settings.custom_collection.placeholder': 'Nhập tên Bộ sưu tập để gán vào file tải về (để trống để bỏ qua)...',
    'settings.custom_collection.hint': 'Nếu nhập tên bộ sưu tập, file CSV tải về sẽ tự động gán vào bộ sưu tập đó. Nếu để trống sẽ bỏ qua.',
    'settings.custom_collection.active': 'Đã bật: {name}',
    'settings.custom_collection.skipped': 'Bỏ qua (mặc định)',
    'settings.markup.label': 'Hệ số giá (Markup)',
    'settings.markup.placeholder': '1.0',
    'settings.custom_price.label': 'Tùy chỉnh giá (Custom Price)',
    'settings.custom_price.description': 'Tăng hoặc giảm theo số tiền hoặc phần trăm',
    'settings.custom_price.direction': 'Điều chỉnh',
    'settings.custom_price.increase': 'Tăng giá (+)',
    'settings.custom_price.decrease': 'Giảm giá (−)',
    'settings.custom_price.unit': 'Phương thức',
    'settings.custom_price.amount': 'Số tiền cố định',
    'settings.custom_price.percent': 'Phần trăm (%)',
    'settings.custom_price.value': 'Giá trị',
    'settings.custom_price.source_currency': 'Tiền tệ gốc',
    'settings.custom_price.hint': 'Áp dụng sau quy đổi tiền tệ và hệ số giá cho từng biến thể. Số tiền tính theo tiền tệ xuất CSV. Giá tối thiểu: 0.',
    'settings.custom_price.invalid': 'Nhập số không âm. Phần trăm giảm không được vượt quá 100%.',
    'settings.vendor.label': 'Ghi đè Vendor (Thương hiệu)',
    'settings.vendor.placeholder': 'Để trống để giữ nguyên nhà cung cấp gốc',
    'settings.custom_tag.label': 'Thêm Tag tùy chỉnh (cách nhau bởi dấu phẩy)',
    'settings.custom_tag.placeholder': 'VD: imported-2026, hot-trend',
    'settings.delay.label': 'Độ trễ an toàn chống chặn',
    'settings.delay.fast': 'Nhanh (100ms)',
    'settings.delay.standard': 'Chuẩn (300ms)',
    'settings.delay.safe': 'An toàn (500ms)',
    'settings.delay.slow': 'Chống chặn (800ms)',
    'settings.include_collection_col': 'Tự động thêm cột "Collection" vào file CSV',
    'settings.add_collection_tags': 'Thêm tên Collection vào Tags (Khuyên dùng cho Shopify)',
    'settings.tags_help': 'Shopify chỉ nhận 1 collection trên 1 dòng CSV. Gắn vào Tags giúp gán vào tất cả các Bộ sưu tập tự động (Automated Collection).',
    'settings.fetch_categories_also': 'Tải danh mục khi cào toàn store',

    // Primary Action Buttons
    'button.start_bigcommerce': 'Bắt đầu cào sản phẩm BigCommerce',
    'button.start_bigcommerce_count': 'Cào {count} sản phẩm BigCommerce',
    'button.start_shopify_all': 'Bắt đầu cào Toàn Bộ Store',
    'button.start_shopify_custom': 'Bắt đầu cào {count} Collection',
    'button.start_urls_count': 'Bắt đầu cào {count} sản phẩm từ danh sách link',
    'button.start_urls_empty': 'Vui lòng nhập ít nhất 1 link hợp lệ',
    'urls.failed_alert_title': 'Cảnh báo: Không tải được {count} link sản phẩm',
    'urls.copy_failed_urls': 'Sao chép URL lỗi',
    'urls.copied_failed_urls': 'Đã sao chép!',
    'urls.retry_failed_urls': 'Thử cào lại URL lỗi',
    'button.stop_crawl': 'Dừng tiến trình cào',
    'button.crawling_status': 'Đang cào dữ liệu...',

    // Card 3: Export Hub
    'card3.step': '03',
    'card3.title': 'Trung tâm Xuất File CSV Chuẩn Shopify',
    'card3.desc': 'Tải file CSV đã định dạng sẵn sàng để nhập vào Shopify.',
    'export.products_csv': 'Xuất file CSV Sản phẩm (Tất cả)',
    'export.collections_csv': 'Xuất file CSV Bộ sưu tập (Collections)',
    'export.zip_all': 'Tải gói ZIP (Tách riêng từng Collection thành từng file CSV)',
    'export.empty_note': 'Cào dữ liệu trước để kích hoạt các nút xuất CSV.',

    // Stats Bar
    'stats.products': 'Sản phẩm',
    'stats.products_unit': 'sản phẩm',
    'stats.variants': 'Biến thể',
    'stats.variants_unit': 'SKUs',
    'stats.images': 'Hình ảnh',
    'stats.images_unit': 'links HD',
    'stats.collections': 'Collections',
    'stats.collections_unit': 'danh mục',

    // Workspace Tabs
    'tab.products': 'Sản phẩm ({count})',
    'tab.collections': 'Collections ({count})',
    'tab.logs': 'Nhật ký ({count})',
    'tab.guide_shopify': 'HD Import Shopify',
    'tab.guide_vercel': 'HD Deploy Vercel',

    // Products Tab Table
    'table.search_placeholder': 'Lọc tên, handle, collection...',
    'table.vendor_label': 'Vendor:',
    'table.vendor_all': 'Tất cả ({count})',
    'table.col_image': 'Ảnh',
    'table.col_title': 'Tên sản phẩm',
    'table.col_collection': 'Collection',
    'table.col_vendor': 'Vendor',
    'table.col_variants': 'Biến thể',
    'table.col_price': 'Giá bán',
    'table.col_tags': 'Tags',
    'table.empty_title': 'Chưa có sản phẩm nào được tải',
    'table.empty_desc': 'Nhập link store bên cột điều khiển bên trái, sau đó nhấn "Bắt đầu cào" để tải toàn bộ sản phẩm và bộ sưu tập.',
    'table.preview_limit': 'Đang hiển thị 150 sản phẩm xem trước. Tải file CSV để xem toàn bộ {count} sản phẩm.',

    // Collections Tab Table
    'collections_tab.empty_title': 'Chưa có danh mục nào',
    'collections_tab.empty_desc': 'Bấm nút "Quét danh sách Bộ sưu tập" ở cột điều khiển bên trái để tải toàn bộ danh mục của store.',
    'collections_tab.export_all_btn': 'Xuất file CSV Collections',
    'collections_tab.col_id': '#',
    'collections_tab.col_image': 'Ảnh',
    'collections_tab.col_title': 'Tên Bộ sưu tập',
    'collections_tab.col_handle': 'Handle URL',
    'collections_tab.col_products': 'Số sản phẩm',
    'collections_tab.col_sort': 'Sắp xếp',
    'collections_tab.col_action': 'Thao tác',
    'collections_tab.export_one_btn': 'Xuất CSV',
    'collections_tab.selected': '✓ Đã chọn',
    'collections_tab.add': '+ Thêm',
    'collections_tab.crawled': '({count} đã tải)',
    'collections_tab.export_tooltip': 'Tải file CSV riêng cho Collection "{title}" ({count} sản phẩm)',

    // Logs Tab
    'logs.clear': 'Xóa nhật ký',
    'logs.auto_scroll': 'Dòng hoạt động trực tiếp (Tự động cuộn)',
    'logs.empty': 'Nhật ký hoạt động sẽ hiển thị tại đây khi bắt đầu quét hoặc cào.',

    // Guide Tab
    'guide.title': 'Quy trình Import CSV vào Shopify & Tự động gán Collection',
    'guide.step1_title': 'File CSV đã được tích hợp sẵn cột Collection',
    'guide.step1_desc': 'File CSV tải từ Studio đã chứa cột Collection tương ứng cho từng sản phẩm. Bạn cũng có thể bật tùy chọn "Thêm tên Collection vào Tags" để hỗ trợ thêm các Smart Collection tự động gom nhóm.',
    'guide.step2_title': 'Đăng nhập Shopify Admin',
    'guide.step2_desc': 'Truy cập trang quản trị store: https://admin.shopify.com/store/ten-store-cua-ban',
    'guide.step3_title': 'Vào Products & Bấm Import',
    'guide.step3_desc': 'Menu trái chọn Products → Nhìn góc trên bên phải, nhấn nút Import.',
    'guide.step4_title': 'Upload file CSV & Hoàn tất',
    'guide.step4_desc': 'Chọn file CSV đã tải về → Nhấn Upload and preview → Kiểm tra thông tin mẫu → Nhấn Import products. CDN Shopify sẽ tự động lưu trữ ảnh gốc.',

    // Deploy Tab
    'deploy.title': 'Hướng dẫn Deploy ứng dụng lên Vercel',
    'deploy.step1_title': 'Đẩy mã nguồn lên GitHub',
    'deploy.copied': 'Đã copy',
    'deploy.copy': 'Copy',
    'deploy.step2_title': 'Import vào Vercel',
    'deploy.step2_desc1': '1. Đăng nhập vercel.com.',
    'deploy.step2_desc2': '2. Nhấn "Add New..." → "Project" → chọn repo craw-shopify.',
    'deploy.step2_desc3': '3. Nhấn "Deploy" (Không cần cấu hình biến môi trường nào, proxy API đã sẵn sàng).',

    // Footer
    'footer.legal': 'Shopify Data Studio © {year} — Chuẩn hóa cấu trúc CSV nhập khẩu theo đặc tả Shopify RFC-4180.',
    'footer.proxy_active': 'Proxy API Active',
    'footer.auto_multi': 'Tự động đa danh mục',
    'footer.zip_ready': 'Hỗ trợ đóng gói ZIP',

    // Alerts & Confirmations
    'alert.invalid_url': 'Vui lòng nhập URL hợp lệ trước.',
    'alert.cloudflare_blocked': 'Cửa hàng này chặn truy cập công khai hoặc được bảo vệ bằng Cloudflare/Captcha.',
    'alert.no_collections_to_export': 'Không có dữ liệu Collections để xuất. Bạn có thể bấm "Quét danh sách Collections" trước.',
    'alert.no_products_to_export': 'Chưa có sản phẩm nào để xuất CSV. Vui lòng cào dữ liệu trước.',
    'alert.no_collections_found': 'Không tìm thấy Bộ sưu tập nào từ store này. Bạn vẫn có thể cào toàn bộ sản phẩm của store.',
    'alert.collections_fetch_failed': 'Không thể tải Collections: {msg}',
    'alert.select_one_collection': 'Vui lòng chọn ít nhất 1 Bộ sưu tập để tải, hoặc chuyển sang chế độ "Cào Toàn Bộ Store".',
  },
};

interface LanguageContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: (key: string, params?: Record<string, string | number>) => string;
}

const LanguageContext = createContext<LanguageContextType>({
  language: 'en',
  setLanguage: () => {},
  t: (key) => key,
});

export function LanguageProvider({ children }: { children: ReactNode }) {
  // Default language is 'en' as requested
  const [language, setLanguageState] = useState<Language>('en');

  useEffect(() => {
    try {
      const saved = localStorage.getItem('app_language') as Language | null;
      if (saved === 'en' || saved === 'vi') {
        setLanguageState(saved);
      }
    } catch {
      // Ignored
    }
  }, []);

  const setLanguage = (lang: Language) => {
    setLanguageState(lang);
    try {
      localStorage.setItem('app_language', lang);
    } catch {
      // Ignored
    }
  };

  const t = (key: string, params?: Record<string, string | number>): string => {
    let text = translations[language]?.[key] || translations.en?.[key] || key;
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        text = text.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
      }
    }
    return text;
  };

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}

export function useTranslation() {
  return useContext(LanguageContext);
}

/**
 * Modern Segmented Language Switcher Component (EN | VI)
 */
export function LanguageSwitcher({ className = '' }: { className?: string }) {
  const { language, setLanguage } = useLanguage();

  return (
    <div
      role="group"
      aria-label="Language selector"
      className={`inline-flex items-center p-0.5 rounded-lg bg-zinc-900 border border-zinc-800 text-xs shadow-inner ${className}`}
    >
      <button
        type="button"
        onClick={() => setLanguage('en')}
        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium transition-all ${
          language === 'en'
            ? 'bg-zinc-800 text-zinc-100 font-semibold shadow-sm border border-zinc-700/60'
            : 'text-zinc-400 hover:text-zinc-200'
        }`}
        title="Switch to English"
      >
        <span className="text-[10px]">🇺🇸</span>
        <span>EN</span>
      </button>
      <button
        type="button"
        onClick={() => setLanguage('vi')}
        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium transition-all ${
          language === 'vi'
            ? 'bg-zinc-800 text-zinc-100 font-semibold shadow-sm border border-zinc-700/60'
            : 'text-zinc-400 hover:text-zinc-200'
        }`}
        title="Chuyển sang Tiếng Việt"
      >
        <span className="text-[10px]">🇻🇳</span>
        <span>VI</span>
      </button>
    </div>
  );
}
