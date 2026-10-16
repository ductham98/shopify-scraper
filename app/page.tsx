'use client';

import React, { useState, useRef, useMemo } from 'react';
import {
  Globe,
  Download,
  FileSpreadsheet,
  FolderArchive,
  Layers,
  Sparkles,
  Settings,
  ChevronDown,
  ChevronUp,
  Play,
  Square,
  Search,
  ExternalLink,
  Package,
  CheckCircle2,
  HelpCircle,
  Rocket,
  Copy,
  Check,
  CheckSquare,
  SquareDashed,
  RotateCcw,
} from 'lucide-react';
import JSZip from 'jszip';
import {
  ShopifyProduct,
  ShopifyCollection,
  ExportConfig,
} from '../types/shopify';
import {
  parseShopifyUrl,
  buildProductsEndpoint,
  buildCollectionsEndpoint,
} from '../lib/shopify-url';
import {
  generateShopifyProductCsv,
  generateShopifyCollectionCsv,
  generateCollectionProductMappingCsv,
} from '../lib/csv-exporter';

export default function HomePage() {
  // Input & Configuration state
  const [urlInput, setUrlInput] = useState('');
  const [collectionHandle, setCollectionHandle] = useState<string>('');
  const [isAdvancedOpen, setIsAdvancedOpen] = useState(false);

  // Collection Selection & Discovery
  const [discoveredCollections, setDiscoveredCollections] = useState<ShopifyCollection[]>([]);
  const [isScanningCollections, setIsScanningCollections] = useState(false);
  const [collectionMode, setCollectionMode] = useState<'all' | 'custom'>('all');
  const [selectedCollectionHandles, setSelectedCollectionHandles] = useState<string[]>([]);
  const [collectionSearchQuery, setCollectionSearchQuery] = useState('');

  // Advanced options
  const [maxProductsLimit, setMaxProductsLimit] = useState<number | 'all'>('all');
  const [requestDelay, setRequestDelay] = useState<number>(300);
  const [exportConfig, setExportConfig] = useState<ExportConfig>({
    status: 'active',
    priceMultiplier: 1.0,
    customTag: '',
    vendorOverride: '',
    defaultInventoryQty: 100,
    includeImages: true,
    includeCollectionColumn: true, // Default: includes collection column as requested!
    autoAddCollectionToTags: false,
  });
  const [fetchCollectionsAlso, setFetchCollectionsAlso] = useState(true);

  // Scraping process state
  const [isCrawling, setIsCrawling] = useState(false);
  const [progressStatus, setProgressStatus] = useState<string>('');
  const [currentPage, setCurrentPage] = useState<number>(0);
  const [currentCollectionProgress, setCurrentCollectionProgress] = useState<string>('');
  const [logs, setLogs] = useState<string[]>([]);
  const isStopRequested = useRef(false);

  // Scraped Data
  const [products, setProducts] = useState<ShopifyProduct[]>([]);
  const [collections, setCollections] = useState<ShopifyCollection[]>([]);
  const [activeTab, setActiveTab] = useState<'products' | 'collections' | 'logs' | 'guide' | 'deploy'>('products');

  // Preview Filter
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedVendor, setSelectedVendor] = useState<string>('all');
  const [copiedText, setCopiedText] = useState<string | null>(null);

  // Parse current URL
  const parsedUrl = useMemo(() => {
    return parseShopifyUrl(urlInput);
  }, [urlInput]);

  // Sync auto-detected collection handle
  const handleUrlChange = (value: string) => {
    setUrlInput(value);
    const parsed = parseShopifyUrl(value);
    if (parsed.isValid && parsed.type === 'collection' && parsed.collectionHandle) {
      setCollectionMode('custom');
      setCollectionHandle(parsed.collectionHandle);
      setSelectedCollectionHandles([parsed.collectionHandle]);
    } else if (parsed.isValid) {
      setCollectionHandle('');
    }
  };

  const addLog = (msg: string) => {
    const time = new Date().toLocaleTimeString('vi-VN');
    setLogs((prev) => [`[${time}] ${msg}`, ...prev.slice(0, 99)]);
  };

  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  // Copy helper
  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedText(id);
    setTimeout(() => setCopiedText(null), 2000);
  };

  // Scan Store Collections
  const handleScanCollections = async () => {
    if (!parsedUrl.isValid) {
      alert(parsedUrl.errorMessage || 'Vui lòng nhập URL hợp lệ trước khi quét Collections.');
      return;
    }

    setIsScanningCollections(true);
    addLog(`Đang quét danh sách Collections từ ${parsedUrl.baseUrl}...`);

    const found: ShopifyCollection[] = [];
    let page = 1;
    let hasMore = true;

    try {
      while (hasMore) {
        const colUrl = buildCollectionsEndpoint(parsedUrl.baseUrl, page, 250);
        const res = await fetch(`/api/shopify/proxy?url=${encodeURIComponent(colUrl)}`);
        const data = await res.json();

        if (data.collections && Array.isArray(data.collections)) {
          if (data.collections.length === 0) {
            hasMore = false;
          } else {
            found.push(...data.collections);
            if (data.collections.length < 250) {
              hasMore = false;
            } else {
              page++;
              await sleep(200);
            }
          }
        } else {
          hasMore = false;
        }
      }

      setDiscoveredCollections(found);
      setCollections(found);

      if (found.length > 0) {
        addLog(`✓ Đã tìm thấy ${found.length} Bộ sưu tập (Collections) của Store!`);
        // If a collection handle was already extracted from URL, keep it selected; else select all by default
        if (collectionHandle && found.some((c) => c.handle === collectionHandle)) {
          setSelectedCollectionHandles([collectionHandle]);
        } else {
          setSelectedCollectionHandles(found.map((c) => c.handle));
        }
        setCollectionMode('custom');
      } else {
        addLog('Không tìm thấy Bộ sưu tập công khai nào hoặc store chưa tạo collection.');
        alert('Không tìm thấy Bộ sưu tập nào từ store này. Bạn vẫn có thể cào toàn bộ sản phẩm của store.');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      addLog(`Lỗi khi quét Collections: ${msg}`);
      alert(`Không thể tải Collections: ${msg}`);
    } finally {
      setIsScanningCollections(false);
    }
  };

  // Toggle collection selection
  const handleToggleCollection = (handle: string) => {
    setSelectedCollectionHandles((prev) => {
      if (prev.includes(handle)) {
        return prev.filter((h) => h !== handle);
      } else {
        return [...prev, handle];
      }
    });
  };

  const handleSelectAllCollections = () => {
    setSelectedCollectionHandles(discoveredCollections.map((c) => c.handle));
  };

  const handleDeselectAllCollections = () => {
    setSelectedCollectionHandles([]);
  };

  // Start Crawl Process
  const handleStartCrawl = async () => {
    if (!parsedUrl.isValid) {
      alert(parsedUrl.errorMessage || 'Vui lòng nhập URL cửa hàng hợp lệ.');
      return;
    }

    if (collectionMode === 'custom' && selectedCollectionHandles.length === 0) {
      alert('Vui lòng chọn ít nhất 1 Bộ sưu tập để tải, hoặc chuyển sang chế độ "Cào Toàn Bộ Store".');
      return;
    }

    setIsCrawling(true);
    isStopRequested.current = false;
    setProducts([]);
    setLogs([]);
    setCurrentPage(0);
    setCurrentCollectionProgress('');
    setActiveTab('products');

    const baseUrl = parsedUrl.baseUrl;
    const storeDomain = new URL(baseUrl).hostname;
    const loadedProductsMap = new Map<string, ShopifyProduct>();
    const loadedCollections: ShopifyCollection[] = [...discoveredCollections];

    try {
      if (collectionMode === 'custom') {
        // Mode: Crawl Selected Collections
        const selectedCols = discoveredCollections.length > 0
          ? discoveredCollections.filter((c) => selectedCollectionHandles.includes(c.handle))
          : selectedCollectionHandles.map((h) => ({ id: h, handle: h, title: h } as ShopifyCollection));

        addLog(`Bắt đầu cào ${selectedCols.length} Bộ sưu tập đã chọn từ ${storeDomain}...`);

        for (let colIdx = 0; colIdx < selectedCols.length; colIdx++) {
          if (isStopRequested.current) break;

          const col = selectedCols[colIdx];
          const colTitle = col.title || col.handle;
          setCurrentCollectionProgress(`Collection [${colIdx + 1}/${selectedCols.length}]: "${colTitle}"`);
          addLog(`[${colIdx + 1}/${selectedCols.length}] Đang cào Collection: "${colTitle}" (/collections/${col.handle})...`);

          let page = 1;
          let hasMoreInCol = true;
          const limitPerPage = 250;

          while (hasMoreInCol && !isStopRequested.current) {
            setCurrentPage(page);
            setProgressStatus(`Đang tải trang ${page} của collection "${colTitle}"...`);

            const targetEndpoint = buildProductsEndpoint(baseUrl, page, limitPerPage, col.handle);
            const proxyUrl = `/api/shopify/proxy?url=${encodeURIComponent(targetEndpoint)}`;

            const res = await fetch(proxyUrl);
            const data = await res.json();

            if (res.status === 429) {
              addLog('Bị giới hạn tốc độ (Rate Limit 429). Đang chờ 3.5 giây để thử lại...');
              await sleep(3500);
              continue;
            }

            if (res.status === 403 || data.blocked) {
              addLog('LỖI: Store có bảo vệ Cloudflare hoặc chặn public JSON endpoint.');
              alert('Cửa hàng này chặn truy cập công khai hoặc được bảo vệ bằng Cloudflare/Captcha.');
              isStopRequested.current = true;
              break;
            }

            if (!res.ok || data.error) {
              addLog(`Lỗi tại trang ${page} của collection "${colTitle}": ${data.error || 'Bỏ qua trang'}`);
              break;
            }

            const pageProducts: ShopifyProduct[] = data.products || [];

            if (pageProducts.length === 0) {
              hasMoreInCol = false;
            } else {
              for (const prod of pageProducts) {
                const key = String(prod.id || prod.handle);
                if (loadedProductsMap.has(key)) {
                  // Product already exists in another collection! Append this collection name
                  const existing = loadedProductsMap.get(key)!;
                  if (!existing.collections) {
                    existing.collections = [];
                  }
                  if (!existing.collections.includes(colTitle)) {
                    existing.collections.push(colTitle);
                  }
                } else {
                  // New product: initialize its collections array
                  prod.collections = [colTitle];
                  loadedProductsMap.set(key, prod);
                }
              }

              const currentList = Array.from(loadedProductsMap.values());
              setProducts([...currentList]);
              addLog(`✓ Collection "${colTitle}" - Trang ${page}: +${pageProducts.length} sản phẩm. Tổng độc nhất: ${currentList.length}`);

              // Check max limit
              if (typeof maxProductsLimit === 'number' && currentList.length >= maxProductsLimit) {
                addLog(`Đã đạt giới hạn số lượng cài đặt: ${maxProductsLimit} sản phẩm.`);
                isStopRequested.current = true;
                break;
              }

              if (pageProducts.length < limitPerPage) {
                hasMoreInCol = false;
              } else {
                page++;
                if (requestDelay > 0) await sleep(requestDelay);
              }
            }
          }

          if (requestDelay > 0 && !isStopRequested.current) {
            await sleep(requestDelay);
          }
        }
      } else {
        // Mode: Crawl All Store Products
        addLog(`Bắt đầu cào Toàn Bộ Store từ ${storeDomain}...`);

        // If collections also requested and not yet fetched
        if (fetchCollectionsAlso && loadedCollections.length === 0) {
          setProgressStatus('Đang quét danh sách Bộ sưu tập (Collections)...');
          addLog('Đang tải danh sách Collections...');
          let colPage = 1;
          let hasMoreCol = true;
          while (hasMoreCol && !isStopRequested.current) {
            const colUrl = buildCollectionsEndpoint(baseUrl, colPage, 250);
            try {
              const res = await fetch(`/api/shopify/proxy?url=${encodeURIComponent(colUrl)}`);
              const data = await res.json();
              if (data.collections && Array.isArray(data.collections) && data.collections.length > 0) {
                loadedCollections.push(...data.collections);
                setCollections([...loadedCollections]);
                setDiscoveredCollections([...loadedCollections]);
                if (data.collections.length < 250) hasMoreCol = false;
                else {
                  colPage++;
                  await sleep(200);
                }
              } else {
                hasMoreCol = false;
              }
            } catch {
              hasMoreCol = false;
            }
          }
        }

        let page = 1;
        let hasMoreProducts = true;
        const limitPerPage = 250;

        while (hasMoreProducts && !isStopRequested.current) {
          setCurrentPage(page);
          setProgressStatus(`Đang tải sản phẩm trang ${page}...`);
          addLog(`Đang gửi yêu cầu trang ${page} (250 sản phẩm/trang)...`);

          const targetEndpoint = buildProductsEndpoint(baseUrl, page, limitPerPage);
          const proxyUrl = `/api/shopify/proxy?url=${encodeURIComponent(targetEndpoint)}`;
          const res = await fetch(proxyUrl);
          const data = await res.json();

          if (res.status === 429) {
            addLog('Bị giới hạn tốc độ (Rate Limit 429). Đang chờ 3.5 giây để thử lại...');
            await sleep(3500);
            continue;
          }

          if (res.status === 403 || data.blocked) {
            addLog('LỖI: Store có bảo vệ Cloudflare hoặc chặn public JSON endpoint.');
            alert('Cửa hàng này chặn truy cập công khai hoặc được bảo vệ bằng Cloudflare/Captcha.');
            break;
          }

          if (!res.ok || data.error) {
            addLog(`LỖI: ${data.error || 'Không tải được trang sản phẩm.'}`);
            break;
          }

          const pageProducts: ShopifyProduct[] = data.products || [];

          if (pageProducts.length === 0) {
            addLog(`Trang ${page} không có thêm sản phẩm nào. Đã tải hết.`);
            hasMoreProducts = false;
          } else {
            for (const prod of pageProducts) {
              const key = String(prod.id || prod.handle);
              if (!prod.collections) {
                // If user entered a specific collection initially
                prod.collections = collectionHandle ? [collectionHandle] : ['All'];
              }
              loadedProductsMap.set(key, prod);
            }

            const currentList = Array.from(loadedProductsMap.values());
            setProducts([...currentList]);
            addLog(`✓ Tải thành công trang ${page}: +${pageProducts.length} sản phẩm. Tổng cộng: ${currentList.length}`);

            if (typeof maxProductsLimit === 'number' && currentList.length >= maxProductsLimit) {
              addLog(`Đã đạt giới hạn số lượng cài đặt: ${maxProductsLimit} sản phẩm.`);
              hasMoreProducts = false;
              break;
            }

            if (pageProducts.length < limitPerPage) {
              hasMoreProducts = false;
            } else {
              page++;
              if (requestDelay > 0) await sleep(requestDelay);
            }
          }
        }
      }

      const finalList = Array.from(loadedProductsMap.values());
      if (isStopRequested.current) {
        addLog(`Tiến trình đã tạm dừng. Tổng sản phẩm tải được: ${finalList.length}`);
        setProgressStatus('Đã tạm dừng theo yêu cầu.');
      } else {
        addLog(`🎉 Hoàn tất cào dữ liệu từ ${storeDomain}! Tổng: ${finalList.length} sản phẩm.`);
        setProgressStatus(`Hoàn thành! Đã tải ${finalList.length} sản phẩm.`);
      }
    } catch (err: unknown) {
      const errStr = err instanceof Error ? err.message : String(err);
      addLog(`Lỗi ngoại lệ: ${errStr}`);
      setProgressStatus('Gặp sự cố khi cào dữ liệu.');
    } finally {
      setIsCrawling(false);
    }
  };

  const handleStopCrawl = () => {
    isStopRequested.current = true;
    setProgressStatus('Đang dừng...');
    addLog('Đang hủy các tiến trình tiếp theo...');
  };

  // Export handlers
  const downloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const getStoreIdentifier = () => {
    try {
      if (parsedUrl.baseUrl) {
        return new URL(parsedUrl.baseUrl).hostname.replace(/[^a-zA-Z0-9_-]/g, '_');
      }
    } catch {
      // Ignored
    }
    return 'store';
  };

  const handleExportProductCsv = () => {
    if (products.length === 0) return;
    const csvString = generateShopifyProductCsv(products, exportConfig);
    const blob = new Blob([csvString], { type: 'text/csv;charset=utf-8;' });
    const filename = `shopify_products_${getStoreIdentifier()}_${Date.now()}.csv`;
    downloadBlob(blob, filename);
    addLog(`Đã tải xuống file CSV sản phẩm: ${filename} (Có cột Collection: ${exportConfig.includeCollectionColumn ? 'CÓ' : 'KHÔNG'})`);
  };

  const handleExportCollectionCsv = () => {
    const list = collections.length > 0 ? collections : discoveredCollections;
    if (list.length === 0) {
      alert('Không có dữ liệu Collections để xuất. Bạn có thể bấm "Quét danh sách Collections" trước.');
      return;
    }
    const csvString = generateShopifyCollectionCsv(list);
    const blob = new Blob([csvString], { type: 'text/csv;charset=utf-8;' });
    const filename = `shopify_collections_${getStoreIdentifier()}_${Date.now()}.csv`;
    downloadBlob(blob, filename);
    addLog(`Đã tải xuống file CSV Collections: ${filename}`);
  };

  const handleExportMappingCsv = () => {
    if (products.length === 0) return;
    const colName = collectionMode === 'custom' ? selectedCollectionHandles.join('+') : 'all-store';
    const csvString = generateCollectionProductMappingCsv(colName, colName, products);
    const blob = new Blob([csvString], { type: 'text/csv;charset=utf-8;' });
    const filename = `shopify_mapping_${getStoreIdentifier()}_${Date.now()}.csv`;
    downloadBlob(blob, filename);
    addLog(`Đã tải xuống file CSV Mapping: ${filename}`);
  };

  const handleExportZip = async () => {
    if (products.length === 0) return;
    const zip = new JSZip();
    const storeId = getStoreIdentifier();

    // 1. Products CSV (with Collection column included)
    const productCsv = generateShopifyProductCsv(products, exportConfig);
    zip.file(`1_shopify_products_import_${storeId}.csv`, productCsv);

    // 2. Collections CSV
    const colList = collections.length > 0 ? collections : discoveredCollections;
    if (colList.length > 0) {
      const colCsv = generateShopifyCollectionCsv(colList);
      zip.file(`2_shopify_collections_${storeId}.csv`, colCsv);
    }

    // 3. Mapping CSV
    const mappingCsv = generateCollectionProductMappingCsv(
      collectionMode === 'custom' ? selectedCollectionHandles.join(', ') : 'all',
      collectionMode === 'custom' ? selectedCollectionHandles.join(', ') : 'all',
      products
    );
    zip.file(`3_collection_products_mapping_${storeId}.csv`, mappingCsv);

    // 4. Raw JSONs
    zip.file(`raw_products_${storeId}.json`, JSON.stringify(products, null, 2));
    if (colList.length > 0) {
      zip.file(`raw_collections_${storeId}.json`, JSON.stringify(colList, null, 2));
    }

    // 5. Instruction guide file
    const readmeText = `=====================================================
HƯỚNG DẪN IMPORT SẢN PHẨM VÀO CỬA HÀNG SHOPIFY
=====================================================
Store nguồn: ${parsedUrl.baseUrl || 'N/A'}
Tổng sản phẩm: ${products.length}
Có cột Collection: ${exportConfig.includeCollectionColumn ? 'CÓ' : 'KHÔNG'}
Ngày xuất: ${new Date().toLocaleString('vi-VN')}

CÁC BƯỚC IMPORT:
1. Đăng nhập vào trang quản trị Shopify của bạn (Shopify Admin).
2. Vào mục "Products" (Sản phẩm).
3. Ở góc trên bên phải, nhấn nút "Import" (Nhập).
4. Nhấn "Add file" và chọn file "1_shopify_products_import_${storeId}.csv".
5. File đã có sẵn cột "Collection" tự động gán tên bộ sưu tập cho từng sản phẩm.
6. Nhấn "Upload and preview" -> Xem lại thông tin mẫu.
7. Nhấn "Import products" và đợi Shopify xử lý!
=====================================================`;
    zip.file('HUONG_DAN_IMPORT.txt', readmeText);

    const zipBlob = await zip.generateAsync({ type: 'blob' });
    const filename = `shopify_full_export_${storeId}_${Date.now()}.zip`;
    downloadBlob(zipBlob, filename);
    addLog(`Đã tải xuống gói ZIP đầy đủ: ${filename}`);
  };

  const handleExportRawJson = () => {
    if (products.length === 0) return;
    const blob = new Blob([JSON.stringify({ products, collections }, null, 2)], {
      type: 'application/json',
    });
    const filename = `shopify_raw_data_${getStoreIdentifier()}_${Date.now()}.json`;
    downloadBlob(blob, filename);
    addLog(`Đã tải xuống file Raw JSON: ${filename}`);
  };

  // Stats calculation
  const totalVariants = useMemo(() => {
    return products.reduce((acc, p) => acc + (p.variants?.length || 1), 0);
  }, [products]);

  const totalImages = useMemo(() => {
    return products.reduce((acc, p) => acc + (p.images?.length || 0), 0);
  }, [products]);

  // Filtered collections for collection grid
  const filteredDiscoveredCollections = useMemo(() => {
    if (!collectionSearchQuery.trim()) return discoveredCollections;
    const q = collectionSearchQuery.toLowerCase();
    return discoveredCollections.filter(
      (c) => c.title.toLowerCase().includes(q) || c.handle.toLowerCase().includes(q)
    );
  }, [discoveredCollections, collectionSearchQuery]);

  // Vendors list for filtering
  const vendorList = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) {
      if (p.vendor) set.add(p.vendor);
    }
    return Array.from(set).sort();
  }, [products]);

  // Filtered products for table preview
  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const matchSearch =
        !searchQuery ||
        p.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        p.handle.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (p.collections && p.collections.some((c) => c.toLowerCase().includes(searchQuery.toLowerCase()))) ||
        (typeof p.tags === 'string' ? p.tags : Array.isArray(p.tags) ? p.tags.join(' ') : '').toLowerCase().includes(searchQuery.toLowerCase());

      const matchVendor = selectedVendor === 'all' || p.vendor === selectedVendor;
      return matchSearch && matchVendor;
    });
  }, [products, searchQuery, selectedVendor]);

  return (
    <div>
      {/* Header */}
      <header className="header-wrapper">
        <div>
          <div className="brand-badge">
            <Sparkles size={14} />
            <span>Shopify Data Harvester & Exporter</span>
          </div>
          <h1 className="brand-title">
            Shopify <span className="brand-title-accent">Store Harvester</span>
          </h1>
          <p className="brand-subtitle">
            Cào toàn bộ sản phẩm hoặc tùy chọn theo Collections — Tự động thêm cột Collection vào file CSV chuẩn để nhập trực tiếp vào Shopify.
          </p>
        </div>

        <div className="header-badges">
          <span className="badge-tag">
            <Rocket size={14} color="#10b981" />
            Vercel Ready
          </span>
          <span className="badge-tag">
            <FileSpreadsheet size={14} color="#38bdf8" />
            Có sẵn cột Collection
          </span>
          <span className="badge-tag">
            <CheckCircle2 size={14} color="#a855f7" />
            Chuẩn Shopify Import CSV
          </span>
        </div>
      </header>

      {/* Main Input Card */}
      <section className="glass-card">
        <div className="url-input-container">
          <div className="input-label">
            <span>Nhập link Store hoặc link Collection Shopify:</span>
            {parsedUrl.isValid && (
              <span style={{ fontSize: '12px', color: '#38bdf8' }}>
                Store gốc: <strong>{parsedUrl.baseUrl}</strong>
              </span>
            )}
          </div>

          <div style={{ display: 'flex', gap: '10px', alignItems: 'stretch', flexWrap: 'wrap' }}>
            <div className="input-box-wrapper" style={{ flex: '1', minWidth: '280px' }}>
              <div className="input-icon-prefix">
                <Globe size={20} />
              </div>
              <input
                type="text"
                className="main-input"
                placeholder="VD: https://gymshark.com hoặc https://store.myshopify.com/collections/frontpage"
                value={urlInput}
                onChange={(e) => handleUrlChange(e.target.value)}
                disabled={isCrawling}
              />
            </div>

            <button
              type="button"
              className="btn-secondary"
              onClick={handleScanCollections}
              disabled={!parsedUrl.isValid || isScanningCollections || isCrawling}
              style={{ whiteSpace: 'nowrap', padding: '14px 20px' }}
            >
              {isScanningCollections ? (
                <>
                  <RotateCcw size={16} className="spin" />
                  <span>Đang quét Collections...</span>
                </>
              ) : (
                <>
                  <Layers size={16} color="#38bdf8" />
                  <span>Quét danh sách Collections</span>
                </>
              )}
            </button>
          </div>

          {/* Quick Presets */}
          <div className="presets-list">
            <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Mẫu thử nhanh:</span>
            <button
              type="button"
              className="preset-chip"
              onClick={() => handleUrlChange('https://allbirds.com')}
              disabled={isCrawling}
            >
              Allbirds Store (Nhiều Collection)
            </button>
            <button
              type="button"
              className="preset-chip"
              onClick={() => handleUrlChange('https://gymshark.com')}
              disabled={isCrawling}
            >
              Gymshark Store
            </button>
            <button
              type="button"
              className="preset-chip"
              onClick={() => handleUrlChange('https://shop.fender.com/collections/electric-guitars')}
              disabled={isCrawling}
            >
              Fender (Collection Guitars)
            </button>
          </div>

          {/* Target Detection Banner */}
          {parsedUrl.isValid && (
            <div className="detection-banner">
              <div className="detection-tag">
                <Package size={16} />
                <span>
                  {parsedUrl.type === 'collection'
                    ? `Phát hiện URL Bộ sưu tập: "${collectionHandle || parsedUrl.collectionHandle}"`
                    : 'Đã nhận diện Store Shopify hợp lệ'}
                </span>
              </div>

              <div className="detection-actions">
                <button
                  type="button"
                  className={`btn-pill-toggle ${collectionMode === 'all' ? 'active' : ''}`}
                  onClick={() => setCollectionMode('all')}
                  disabled={isCrawling}
                >
                  Tải Toàn Bộ Store
                </button>
                <button
                  type="button"
                  className={`btn-pill-toggle ${collectionMode === 'custom' ? 'active' : ''}`}
                  onClick={() => {
                    setCollectionMode('custom');
                    if (discoveredCollections.length === 0) {
                      handleScanCollections();
                    }
                  }}
                  disabled={isCrawling}
                >
                  Tùy Chọn Tải Theo Collection {discoveredCollections.length > 0 && `(${selectedCollectionHandles.length}/${discoveredCollections.length})`}
                </button>
              </div>
            </div>
          )}

          {/* Collection Selector Panel (When Collections are discovered or Custom mode chosen) */}
          {(discoveredCollections.length > 0 || collectionMode === 'custom') && (
            <div className="collection-panel">
              <div className="collection-panel-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Layers size={18} color="#a855f7" />
                  <span style={{ fontWeight: 700, fontSize: '14px', color: '#fff' }}>
                    Tùy chọn tải theo Collections ({discoveredCollections.length} bộ sưu tập)
                  </span>
                </div>

                <div className="collection-mode-selector">
                  <button
                    type="button"
                    className={`collection-mode-btn ${collectionMode === 'all' ? 'active' : ''}`}
                    onClick={() => setCollectionMode('all')}
                    disabled={isCrawling}
                  >
                    Tất cả sản phẩm Store
                  </button>
                  <button
                    type="button"
                    className={`collection-mode-btn ${collectionMode === 'custom' ? 'active' : ''}`}
                    onClick={() => setCollectionMode('custom')}
                    disabled={isCrawling}
                  >
                    Chỉ các Collection đã chọn ({selectedCollectionHandles.length})
                  </button>
                </div>
              </div>

              {collectionMode === 'custom' && (
                <>
                  <div className="collection-actions-bar">
                    <div style={{ position: 'relative', flex: 1, minWidth: '220px' }}>
                      <div className="input-icon-prefix" style={{ left: '10px' }}>
                        <Search size={14} />
                      </div>
                      <input
                        type="text"
                        className="collection-search-input"
                        placeholder="Tìm lọc bộ sưu tập theo tên..."
                        value={collectionSearchQuery}
                        onChange={(e) => setCollectionSearchQuery(e.target.value)}
                      />
                    </div>

                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ padding: '6px 12px', fontSize: '12px' }}
                        onClick={handleSelectAllCollections}
                        disabled={isCrawling}
                      >
                        <CheckSquare size={14} />
                        <span>Chọn tất cả ({discoveredCollections.length})</span>
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ padding: '6px 12px', fontSize: '12px' }}
                        onClick={handleDeselectAllCollections}
                        disabled={isCrawling}
                      >
                        <SquareDashed size={14} />
                        <span>Bỏ chọn</span>
                      </button>
                    </div>
                  </div>

                  {/* Collections Checkboxes Grid */}
                  <div className="collection-grid">
                    {filteredDiscoveredCollections.map((col) => {
                      const isSelected = selectedCollectionHandles.includes(col.handle);
                      return (
                        <div
                          key={col.handle}
                          className={`collection-card ${isSelected ? 'selected' : ''}`}
                          onClick={() => !isCrawling && handleToggleCollection(col.handle)}
                        >
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => {}} // handled by parent div
                            style={{ cursor: 'pointer', accentColor: 'var(--accent-primary)' }}
                          />

                          {col.image?.src ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={col.image.src}
                              alt={col.title}
                              className="collection-thumb"
                              loading="lazy"
                            />
                          ) : (
                            <div
                              className="collection-thumb"
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontSize: '10px',
                                color: 'var(--text-muted)',
                              }}
                            >
                              📁
                            </div>
                          )}

                          <div className="collection-info">
                            <div className="collection-title">{col.title}</div>
                            <div className="collection-handle">/collections/{col.handle}</div>
                          </div>

                          {col.products_count != null && (
                            <span className="collection-count-badge">
                              {col.products_count} sp
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}

          {/* Advanced Settings Accordion */}
          <div>
            <button
              type="button"
              className="collapsible-trigger"
              onClick={() => setIsAdvancedOpen(!isAdvancedOpen)}
            >
              <Settings size={16} />
              <span>Cài đặt nâng cao (Cột Collection trong CSV, số lượng, giá bán, tag...)</span>
              {isAdvancedOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>

            {isAdvancedOpen && (
              <div className="advanced-options-grid">
                <div className="form-group">
                  <label className="form-label">Giới hạn số sản phẩm</label>
                  <select
                    className="form-select"
                    value={maxProductsLimit}
                    onChange={(e) =>
                      setMaxProductsLimit(e.target.value === 'all' ? 'all' : parseInt(e.target.value, 10))
                    }
                    disabled={isCrawling}
                  >
                    <option value="all">Không giới hạn (Toàn bộ)</option>
                    <option value="50">50 sản phẩm đầu</option>
                    <option value="100">100 sản phẩm đầu</option>
                    <option value="250">250 sản phẩm đầu (1 trang)</option>
                    <option value="500">500 sản phẩm</option>
                    <option value="1000">1000 sản phẩm</option>
                  </select>
                </div>

                <div className="form-group">
                  <label className="form-label">Trạng thái khi Import vào Shopify</label>
                  <select
                    className="form-select"
                    value={exportConfig.status}
                    onChange={(e) =>
                      setExportConfig({ ...exportConfig, status: e.target.value as 'active' | 'draft' | 'original' })
                    }
                  >
                    <option value="active">Active (Khả dụng & hiển thị ngay)</option>
                    <option value="draft">Draft (Bản nháp để duyệt trước)</option>
                    <option value="original">Giữ nguyên như store gốc</option>
                  </select>
                </div>

                <div className="form-group">
                  <label className="form-label">Hệ số giá (Price Markup)</label>
                  <input
                    type="number"
                    step="0.05"
                    min="0.1"
                    className="form-input"
                    value={exportConfig.priceMultiplier}
                    onChange={(e) =>
                      setExportConfig({ ...exportConfig, priceMultiplier: parseFloat(e.target.value) || 1.0 })
                    }
                    placeholder="VD: 1.0 (gốc), 1.2 (+20%)"
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Thêm Tag tùy chỉnh</label>
                  <input
                    type="text"
                    className="form-input"
                    value={exportConfig.customTag}
                    onChange={(e) => setExportConfig({ ...exportConfig, customTag: e.target.value })}
                    placeholder="VD: imported-2026, dropship"
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Ghi đè Vendor (Nhà cung cấp)</label>
                  <input
                    type="text"
                    className="form-input"
                    value={exportConfig.vendorOverride}
                    onChange={(e) => setExportConfig({ ...exportConfig, vendorOverride: e.target.value })}
                    placeholder="Để trống để giữ nguyên vendor gốc"
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Tồn kho mặc định (Inventory Qty)</label>
                  <input
                    type="number"
                    className="form-input"
                    value={exportConfig.defaultInventoryQty}
                    onChange={(e) =>
                      setExportConfig({ ...exportConfig, defaultInventoryQty: parseInt(e.target.value, 10) || 100 })
                    }
                    placeholder="100"
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Tốc độ yêu cầu (Độ trễ)</label>
                  <select
                    className="form-select"
                    value={requestDelay}
                    onChange={(e) => setRequestDelay(parseInt(e.target.value, 10))}
                    disabled={isCrawling}
                  >
                    <option value="200">200ms (Nhanh)</option>
                    <option value="400">400ms (An toàn - khuyên dùng)</option>
                    <option value="800">800ms (Tránh Rate Limit triệt để)</option>
                  </select>
                </div>

                {/* Important checkboxes requested by user */}
                <div className="form-group" style={{ gridColumn: 'span 2' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px', fontWeight: 600, color: '#38bdf8' }}>
                    <input
                      type="checkbox"
                      checked={exportConfig.includeCollectionColumn}
                      onChange={(e) => setExportConfig({ ...exportConfig, includeCollectionColumn: e.target.checked })}
                    />
                    <span>Mặc định thêm cột &quot;Collection&quot; trong file CSV để tự động thêm bộ sưu tập khi import</span>
                  </label>

                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px', marginTop: '6px' }}>
                    <input
                      type="checkbox"
                      checked={exportConfig.autoAddCollectionToTags}
                      onChange={(e) => setExportConfig({ ...exportConfig, autoAddCollectionToTags: e.target.checked })}
                    />
                    <span>Tự động thêm tên Collection vào trường Tags sản phẩm (cho Shopify Automated Smart Collections)</span>
                  </label>

                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px', marginTop: '6px' }}>
                    <input
                      type="checkbox"
                      checked={fetchCollectionsAlso}
                      onChange={(e) => setFetchCollectionsAlso(e.target.checked)}
                      disabled={isCrawling}
                    />
                    <span>Tải danh sách Collections khi cào toàn bộ store</span>
                  </label>

                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px', marginTop: '6px' }}>
                    <input
                      type="checkbox"
                      checked={exportConfig.includeImages}
                      onChange={(e) => setExportConfig({ ...exportConfig, includeImages: e.target.checked })}
                    />
                    <span>Kèm đường dẫn tất cả ảnh sản phẩm</span>
                  </label>
                </div>
              </div>
            )}
          </div>

          {/* Action Buttons */}
          <div className="action-buttons-row">
            {!isCrawling ? (
              <button
                type="button"
                className="btn-primary"
                onClick={handleStartCrawl}
                disabled={!parsedUrl.isValid}
              >
                <Play size={18} fill="currentColor" />
                <span>
                  {collectionMode === 'custom'
                    ? `Bắt đầu cào ${selectedCollectionHandles.length} Collection đã chọn`
                    : 'Bắt đầu cào Toàn Bộ Store'}
                </span>
              </button>
            ) : (
              <button type="button" className="btn-danger" onClick={handleStopCrawl}>
                <Square size={16} fill="currentColor" />
                <span>Dừng cào dữ liệu</span>
              </button>
            )}

            {products.length > 0 && !isCrawling && (
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setProducts([]);
                  setLogs([]);
                  setProgressStatus('');
                  setCurrentCollectionProgress('');
                }}
              >
                Xóa dữ liệu cũ
              </button>
            )}
          </div>
        </div>

        {/* Live Progress Bar */}
        {(isCrawling || progressStatus) && (
          <div className="progress-card">
            <div className="progress-header">
              <span style={{ fontWeight: 600, color: '#f8fafc' }}>{progressStatus}</span>
              <span style={{ color: 'var(--text-accent)', fontFamily: 'var(--font-mono)' }}>
                {currentCollectionProgress ? currentCollectionProgress : currentPage > 0 ? `Trang: ${currentPage}` : ''}
              </span>
            </div>
            <div className="progress-bar-bg">
              {isCrawling ? (
                <div className="progress-bar-indeterminate" />
              ) : (
                <div className="progress-bar-fill" style={{ width: '100%' }} />
              )}
            </div>
          </div>
        )}
      </section>

      {/* Stats Cards */}
      <section className="stats-grid">
        <div className="stat-card">
          <div className="stat-icon">
            <Package size={28} />
          </div>
          <span className="stat-label">Tổng sản phẩm</span>
          <span className="stat-value">{products.length.toLocaleString('vi-VN')}</span>
          <span className="stat-hint">Sản phẩm độc nhất</span>
        </div>

        <div className="stat-card">
          <div className="stat-icon">
            <Layers size={28} />
          </div>
          <span className="stat-label">Tổng biến thể (Variants)</span>
          <span className="stat-value">{totalVariants.toLocaleString('vi-VN')}</span>
          <span className="stat-hint">Size, màu, SKU...</span>
        </div>

        <div className="stat-card">
          <div className="stat-icon">
            <ExternalLink size={28} />
          </div>
          <span className="stat-label">Tổng ảnh sản phẩm</span>
          <span className="stat-value">{totalImages.toLocaleString('vi-VN')}</span>
          <span className="stat-hint">Link ảnh gốc HD</span>
        </div>

        <div className="stat-card">
          <div className="stat-icon">
            <FolderArchive size={28} />
          </div>
          <span className="stat-label">Bộ sưu tập (Collections)</span>
          <span className="stat-value">{discoveredCollections.length.toLocaleString('vi-VN')}</span>
          <span className="stat-hint">Đã chọn: {selectedCollectionHandles.length}</span>
        </div>
      </section>

      {/* Export Action Hub */}
      {products.length > 0 && (
        <section className="export-panel">
          <div className="export-panel-title">
            <Download size={22} color="#10b981" />
            <span>Khu vực tải file (Export Hub) — Đã bao gồm cột Collection mặc định</span>
          </div>
          <p className="export-panel-desc">
            Dữ liệu đã chuẩn hóa xong! File CSV chứa sẵn cột <strong>Collection</strong> tương ứng cho mỗi sản phẩm để tự động thêm vào danh mục khi import vào Shopify.
          </p>

          <div className="export-buttons-grid">
            <button
              type="button"
              className="btn-export-shopify"
              onClick={handleExportProductCsv}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <FileSpreadsheet size={18} />
                <span>Tải CSV Sản Phẩm (Có Cột Collection)</span>
              </div>
              <span className="subtitle">
                Đúng định dạng 100% — Nhập trực tiếp vào Shopify Admin
              </span>
            </button>

            <button
              type="button"
              className="btn-export-item"
              onClick={handleExportCollectionCsv}
              disabled={discoveredCollections.length === 0 && collections.length === 0}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Layers size={18} color="#38bdf8" />
                <span>Tải CSV Collections ({discoveredCollections.length || collections.length})</span>
              </div>
              <span className="subtitle">Danh sách bộ sưu tập, mô tả và banner</span>
            </button>

            <button
              type="button"
              className="btn-export-item"
              onClick={handleExportMappingCsv}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <FolderArchive size={18} color="#a855f7" />
                <span>Tải Mapping Sản phẩm - Collection</span>
              </div>
              <span className="subtitle">Bảng đối soát sản phẩm thuộc collection nào</span>
            </button>

            <button
              type="button"
              className="btn-export-item"
              onClick={handleExportZip}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <FolderArchive size={18} color="#f59e0b" />
                <span>Tải Trọn Bộ ZIP (Tất cả file + Hướng dẫn)</span>
              </div>
              <span className="subtitle">Đóng gói toàn bộ CSV, JSON và tài liệu TXT</span>
            </button>

            <button
              type="button"
              className="btn-export-item"
              onClick={handleExportRawJson}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <FileSpreadsheet size={18} color="#ec4899" />
                <span>Tải Raw JSON</span>
              </div>
              <span className="subtitle">Dữ liệu thô dùng cho lập trình hoặc backup</span>
            </button>
          </div>
        </section>
      )}

      {/* Tabs Navigation */}
      <nav className="tabs-nav">
        <button
          type="button"
          className={`tab-btn ${activeTab === 'products' ? 'active' : ''}`}
          onClick={() => setActiveTab('products')}
        >
          Sản phẩm ({products.length})
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'collections' ? 'active' : ''}`}
          onClick={() => setActiveTab('collections')}
        >
          Bộ sưu tập ({discoveredCollections.length || collections.length})
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'logs' ? 'active' : ''}`}
          onClick={() => setActiveTab('logs')}
        >
          Nhật ký hoạt động ({logs.length})
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'guide' ? 'active' : ''}`}
          onClick={() => setActiveTab('guide')}
        >
          Hướng dẫn Import Shopify
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'deploy' ? 'active' : ''}`}
          onClick={() => setActiveTab('deploy')}
        >
          Hướng dẫn Deploy Vercel
        </button>
      </nav>

      {/* Tab: Products Preview */}
      {activeTab === 'products' && (
        <div>
          {products.length === 0 ? (
            <div className="glass-card" style={{ textAlign: 'center', padding: '48px 20px' }}>
              <Package size={48} color="var(--text-muted)" style={{ margin: '0 auto 16px' }} />
              <h3 style={{ fontSize: '1.2rem', marginBottom: '8px' }}>Chưa có sản phẩm nào được tải</h3>
              <p style={{ color: 'var(--text-secondary)', maxWidth: '480px', margin: '0 auto' }}>
                Nhập link website store, nhấn &quot;Quét danh sách Collections&quot; để chọn danh mục hoặc bấm &quot;Bắt đầu cào Toàn Bộ Store&quot;.
              </p>
            </div>
          ) : (
            <div>
              {/* Filter bar */}
              <div className="table-filter-bar">
                <div className="search-box">
                  <div className="input-box-wrapper">
                    <div className="input-icon-prefix">
                      <Search size={16} />
                    </div>
                    <input
                      type="text"
                      className="main-input"
                      style={{ padding: '10px 14px 10px 42px', fontSize: '13px' }}
                      placeholder="Tìm theo tên, handle, collection, tags..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                    />
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                  <label style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Nhà cung cấp:</label>
                  <select
                    className="form-select"
                    style={{ padding: '8px 12px', fontSize: '13px' }}
                    value={selectedVendor}
                    onChange={(e) => setSelectedVendor(e.target.value)}
                  >
                    <option value="all">Tất cả ({products.length})</option>
                    {vendorList.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Table */}
              <div className="table-wrapper">
                <table className="custom-table">
                  <thead>
                    <tr>
                      <th style={{ width: '60px' }}>Ảnh</th>
                      <th>Tên sản phẩm</th>
                      <th>Handle</th>
                      <th>Collection (Bộ sưu tập)</th>
                      <th>Vendor</th>
                      <th>Biến thể</th>
                      <th>Giá bán</th>
                      <th>Tags</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredProducts.slice(0, 150).map((prod) => {
                      const firstImg = prod.images?.[0]?.src;
                      const priceMin = prod.variants?.[0]?.price;
                      return (
                        <tr key={prod.id || prod.handle}>
                          <td>
                            {firstImg ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={firstImg}
                                alt={prod.title}
                                className="product-img-thumb"
                                loading="lazy"
                              />
                            ) : (
                              <div
                                className="product-img-thumb"
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  fontSize: '10px',
                                  color: 'var(--text-muted)',
                                }}
                              >
                                Không ảnh
                              </div>
                            )}
                          </td>
                          <td style={{ fontWeight: 600, maxWidth: '280px' }}>
                            <div style={{ wordBreak: 'break-word' }}>{prod.title}</div>
                          </td>
                          <td style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: '#94a3b8' }}>
                            {prod.handle}
                          </td>
                          <td style={{ maxWidth: '220px' }}>
                            {prod.collections && prod.collections.length > 0 ? (
                              prod.collections.map((colName, cIdx) => (
                                <span key={cIdx} className="badge-collection">
                                  {colName}
                                </span>
                              ))
                            ) : (
                              <span style={{ color: 'var(--text-muted)', fontSize: '12px' }}>Chưa gán</span>
                            )}
                          </td>
                          <td>{prod.vendor || '-'}</td>
                          <td>
                            <span className="badge-pill badge-variant">
                              {prod.variants?.length || 1} biến thể
                            </span>
                          </td>
                          <td style={{ fontWeight: 700, color: '#34d399' }}>
                            {priceMin ? `${priceMin}` : '-'}
                          </td>
                          <td style={{ maxWidth: '180px', fontSize: '12px', color: 'var(--text-muted)' }}>
                            <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {Array.isArray(prod.tags) ? prod.tags.join(', ') : prod.tags || '-'}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {filteredProducts.length > 150 && (
                <div style={{ textAlign: 'center', marginTop: '12px', color: 'var(--text-muted)', fontSize: '12px' }}>
                  Hiển thị 150 sản phẩm đầu trong bản xem trước. Tải file CSV để xem đầy đủ {filteredProducts.length} sản phẩm.
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Tab: Collections Preview */}
      {activeTab === 'collections' && (
        <div>
          {discoveredCollections.length === 0 && collections.length === 0 ? (
            <div className="glass-card" style={{ textAlign: 'center', padding: '48px 20px' }}>
              <Layers size={48} color="var(--text-muted)" style={{ margin: '0 auto 16px' }} />
              <h3 style={{ fontSize: '1.2rem', marginBottom: '8px' }}>Chưa có bộ sưu tập nào</h3>
              <p style={{ color: 'var(--text-secondary)', maxWidth: '480px', margin: '0 auto 16px' }}>
                Bấm vào nút &quot;Quét danh sách Collections&quot; ở trên để khám phá tất cả các danh mục của cửa hàng.
              </p>
              <button
                type="button"
                className="btn-secondary"
                onClick={handleScanCollections}
                disabled={!parsedUrl.isValid || isScanningCollections}
              >
                Quét Collections ngay
              </button>
            </div>
          ) : (
            <div className="table-wrapper">
              <table className="custom-table">
                <thead>
                  <tr>
                    <th style={{ width: '60px' }}>Ảnh</th>
                    <th>Tên Bộ sưu tập</th>
                    <th>Handle</th>
                    <th>Số sản phẩm</th>
                    <th>Thứ tự sắp xếp</th>
                    <th>Trạng thái chọn tải</th>
                  </tr>
                </thead>
                <tbody>
                  {(discoveredCollections.length > 0 ? discoveredCollections : collections).map((c) => {
                    const isSelected = selectedCollectionHandles.includes(c.handle);
                    return (
                      <tr key={c.id || c.handle}>
                        <td>
                          {c.image?.src ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={c.image.src}
                              alt={c.title}
                              className="product-img-thumb"
                              loading="lazy"
                            />
                          ) : (
                            <div
                              className="product-img-thumb"
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontSize: '10px',
                                color: 'var(--text-muted)',
                              }}
                            >
                              Không ảnh
                            </div>
                          )}
                        </td>
                        <td style={{ fontWeight: 600 }}>{c.title}</td>
                        <td style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', color: '#38bdf8' }}>
                          {c.handle}
                        </td>
                        <td>{c.products_count != null ? c.products_count : '-'}</td>
                        <td>{c.sort_order || 'best-selling'}</td>
                        <td>
                          <button
                            type="button"
                            className={`btn-pill-toggle ${isSelected ? 'active' : ''}`}
                            onClick={() => handleToggleCollection(c.handle)}
                          >
                            {isSelected ? '✓ Đã chọn tải' : '+ Thêm vào tải'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab: Logs */}
      {activeTab === 'logs' && (
        <div className="logs-box">
          {logs.length === 0 ? (
            <div style={{ color: 'var(--text-muted)' }}>Chưa có hoạt động nào được ghi lại...</div>
          ) : (
            logs.map((log, idx) => (
              <div key={idx} className="log-line">
                <span>{log}</span>
              </div>
            ))
          )}
        </div>
      )}

      {/* Tab: Shopify Import Guide */}
      {activeTab === 'guide' && (
        <div className="guide-card">
          <h3 style={{ fontSize: '1.3rem', fontWeight: 700, marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '10px' }}>
            <HelpCircle size={22} color="#10b981" />
            <span>Quy trình Import file CSV vào Shopify & Tự động nhận diện Collection</span>
          </h3>

          <div className="guide-step">
            <div className="step-number">1</div>
            <div className="step-content">
              <h4>File CSV đã tự động gắn cột Collection</h4>
              <p>
                File CSV tải từ công cụ này đã được tích hợp sẵn cột <strong>Collection</strong> tương ứng cho từng sản phẩm. Đồng thời bạn cũng có thể bật tính năng tự động gán tên Collection vào cột <strong>Tags</strong> để Shopify Smart Collection tự động nhóm sản phẩm vào danh mục tương ứng.
              </p>
            </div>
          </div>

          <div className="guide-step">
            <div className="step-number">2</div>
            <div className="step-content">
              <h4>Mở trang quản trị Shopify (Shopify Admin)</h4>
              <p>
                Đăng nhập vào trang quản trị Shopify của bạn: <code className="code-snippet" style={{ display: 'inline', padding: '2px 8px' }}>https://admin.shopify.com/store/ten-store-cua-ban</code>
              </p>
            </div>
          </div>

          <div className="guide-step">
            <div className="step-number">3</div>
            <div className="step-content">
              <h4>Truy cập mục Products (Sản phẩm) & Nhấn Import</h4>
              <p>
                Ở menu bên trái, nhấp vào <strong>Products</strong> &rarr; Nhìn lên góc trên bên phải màn hình, nhấp vào nút <strong>Import</strong> (Nhập).
              </p>
            </div>
          </div>

          <div className="guide-step">
            <div className="step-number">4</div>
            <div className="step-content">
              <h4>Chọn file và hoàn tất Import</h4>
              <p>
                Nhấp vào <strong>Add file</strong> và chọn file <code className="code-snippet" style={{ display: 'inline', padding: '2px 8px' }}>.csv</code> vừa tải về. Nhấn <strong>Upload and preview</strong> &rarr; Kiểm tra thông tin mẫu &rarr; Nhấn <strong>Import products</strong>.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Tab: Vercel Deploy Guide */}
      {activeTab === 'deploy' && (
        <div className="guide-card">
          <h3 style={{ fontSize: '1.3rem', fontWeight: 700, marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Rocket size={22} color="#6366f1" />
            <span>Hướng dẫn Deploy dự án này lên Vercel miễn phí & nhanh nhất</span>
          </h3>

          <div className="guide-step">
            <div className="step-number">1</div>
            <div className="step-content">
              <h4>Khởi tạo Git Repository và đẩy lên GitHub</h4>
              <p>Mở terminal tại thư mục dự án và chạy các lệnh sau:</p>
              <div style={{ position: 'relative' }}>
                <pre className="code-snippet">
{`git add .
git commit -m "feat: add collection selector and default collection column"
git remote add origin https://github.com/<username>/craw-shopify.git
git branch -M main
git push -u origin main`}
                </pre>
                <button
                  type="button"
                  style={{
                    position: 'absolute',
                    top: '12px',
                    right: '12px',
                    background: 'rgba(255,255,255,0.1)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '4px',
                    color: '#fff',
                    padding: '4px 8px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    fontSize: '11px',
                  }}
                  onClick={() =>
                    copyToClipboard(
                      `git add .\ngit commit -m "feat: add collection selector and default collection column"\ngit push -u origin main`,
                      'git'
                    )
                  }
                >
                  {copiedText === 'git' ? <Check size={12} color="#10b981" /> : <Copy size={12} />}
                  <span>{copiedText === 'git' ? 'Đã sao chép' : 'Copy'}</span>
                </button>
              </div>
            </div>
          </div>

          <div className="guide-step">
            <div className="step-number">2</div>
            <div className="step-content">
              <h4>Import vào Vercel</h4>
              <p>
                1. Truy cập <a href="https://vercel.com" target="_blank" rel="noreferrer" style={{ color: '#38bdf8' }}>vercel.com</a> và đăng nhập bằng tài khoản GitHub.<br />
                2. Nhấp vào <strong>&quot;Add New...&quot;</strong> &rarr; <strong>&quot;Project&quot;</strong> &rarr; chọn <strong>craw-shopify</strong> &rarr; <strong>&quot;Deploy&quot;</strong>.<br />
                3. Sau khoảng 1 phút, bạn sẽ nhận được đường link website trực tuyến!
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
