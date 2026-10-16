'use client';

import React, { useState, useRef, useMemo } from 'react';
import {
  Globe,
  Download,
  FileSpreadsheet,
  FolderArchive,
  Layers,
  Sparkles,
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
  SlidersHorizontal,
  ArrowRight,
  ShieldCheck,
  Tag,
  Store,
  FileText,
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

import { Button } from '../components/ui/button';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../components/ui/card';
import { Badge } from '../components/ui/badge';
import { Input } from '../components/ui/input';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '../components/ui/tabs';
import { Progress } from '../components/ui/progress';
import { Checkbox } from '../components/ui/checkbox';
import {
  Table,
  TableHeader,
  TableBody,
  TableHead,
  TableRow,
  TableCell,
} from '../components/ui/table';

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
    includeCollectionColumn: true, // Default: includes collection column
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
  const [activeTab, setActiveTab] = useState<string>('products');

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
                  const existing = loadedProductsMap.get(key)!;
                  if (!existing.collections) {
                    existing.collections = [];
                  }
                  if (!existing.collections.includes(colTitle)) {
                    existing.collections.push(colTitle);
                  }
                } else {
                  prod.collections = [colTitle];
                  loadedProductsMap.set(key, prod);
                }
              }

              const currentList = Array.from(loadedProductsMap.values());
              setProducts([...currentList]);
              addLog(`✓ Collection "${colTitle}" - Trang ${page}: +${pageProducts.length} sản phẩm. Tổng: ${currentList.length}`);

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
        addLog(`Bắt đầu cào Toàn Bộ Store từ ${storeDomain}...`);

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
                prod.collections = collectionHandle ? [collectionHandle] : ['All'];
              }
              loadedProductsMap.set(key, prod);
            }

            const currentList = Array.from(loadedProductsMap.values());
            setProducts([...currentList]);
            addLog(`✓ Tải thành công trang ${page}: +${pageProducts.length} sản phẩm. Tổng: ${currentList.length}`);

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
    addLog(`Đã tải xuống file CSV sản phẩm: ${filename} (Cột Collection: ${exportConfig.includeCollectionColumn ? 'CÓ' : 'KHÔNG'})`);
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

    const productCsv = generateShopifyProductCsv(products, exportConfig);
    zip.file(`1_shopify_products_import_${storeId}.csv`, productCsv);

    const colList = collections.length > 0 ? collections : discoveredCollections;
    if (colList.length > 0) {
      const colCsv = generateShopifyCollectionCsv(colList);
      zip.file(`2_shopify_collections_${storeId}.csv`, colCsv);
    }

    const mappingCsv = generateCollectionProductMappingCsv(
      collectionMode === 'custom' ? selectedCollectionHandles.join(', ') : 'all',
      collectionMode === 'custom' ? selectedCollectionHandles.join(', ') : 'all',
      products
    );
    zip.file(`3_collection_products_mapping_${storeId}.csv`, mappingCsv);

    zip.file(`raw_products_${storeId}.json`, JSON.stringify(products, null, 2));
    if (colList.length > 0) {
      zip.file(`raw_collections_${storeId}.json`, JSON.stringify(colList, null, 2));
    }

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

  const totalVariants = useMemo(() => {
    return products.reduce((acc, p) => acc + (p.variants?.length || 1), 0);
  }, [products]);

  const totalImages = useMemo(() => {
    return products.reduce((acc, p) => acc + (p.images?.length || 0), 0);
  }, [products]);

  const filteredDiscoveredCollections = useMemo(() => {
    if (!collectionSearchQuery.trim()) return discoveredCollections;
    const q = collectionSearchQuery.toLowerCase();
    return discoveredCollections.filter(
      (c) => c.title.toLowerCase().includes(q) || c.handle.toLowerCase().includes(q)
    );
  }, [discoveredCollections, collectionSearchQuery]);

  const vendorList = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) {
      if (p.vendor) set.add(p.vendor);
    }
    return Array.from(set).sort();
  }, [products]);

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
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Top Navigation & App Branding */}
      <header className="flex flex-col md:flex-row md:items-center justify-between pb-6 border-b border-border/70 gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 border border-primary/20 text-xs font-semibold text-primary mb-3">
            <Sparkles className="h-3.5 w-3.5" />
            <span>Shopify Data Studio & CSV Exporter</span>
          </div>
          <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight text-foreground">
            Shopify <span className="bg-gradient-to-r from-indigo-400 via-purple-400 to-pink-400 bg-clip-text text-transparent">Store Harvester</span>
          </h1>
          <p className="text-sm text-muted-foreground mt-1.5 max-w-2xl leading-relaxed">
            Công cụ tải và xuất toàn bộ sản phẩm hoặc tùy chọn theo Collections — Tự động tích hợp cột <strong>Collection</strong> vào file CSV chuẩn 100% để import trực tiếp vào Shopify Admin.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="gap-1.5 py-1.5 px-3 bg-card/60 border-border/70">
            <Rocket className="h-3.5 w-3.5 text-emerald-400" />
            <span>Vercel Deploy Ready</span>
          </Badge>
          <Badge variant="outline" className="gap-1.5 py-1.5 px-3 bg-card/60 border-border/70">
            <FileSpreadsheet className="h-3.5 w-3.5 text-sky-400" />
            <span>Cột Collection Mặc Định</span>
          </Badge>
          <Badge variant="outline" className="gap-1.5 py-1.5 px-3 bg-card/60 border-border/70">
            <ShieldCheck className="h-3.5 w-3.5 text-purple-400" />
            <span>Chuẩn Shopify Import</span>
          </Badge>
        </div>
      </header>

      {/* STEP 1: Source & Collection Studio */}
      <Card className="border-border/70 bg-card/90 shadow-xl">
        <CardHeader className="pb-4 border-b border-border/40">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="flex items-center justify-center h-6 w-6 rounded-full bg-primary text-primary-foreground text-xs font-bold">
                1
              </span>
              <CardTitle className="text-lg font-bold text-foreground">
                Nguồn Dữ Liệu & Bộ Sưu Tập (Source & Collections)
              </CardTitle>
            </div>
            {parsedUrl.isValid && (
              <Badge variant="info" className="text-xs px-2.5 py-1 font-mono">
                {parsedUrl.baseUrl}
              </Badge>
            )}
          </div>
          <CardDescription className="text-xs text-muted-foreground mt-1">
            Nhập địa chỉ website Shopify hoặc link một Collection cụ thể để bắt đầu khám phá và cào dữ liệu.
          </CardDescription>
        </CardHeader>

        <CardContent className="p-6 space-y-6">
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Globe className="absolute left-3.5 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground pointer-events-none" />
                <Input
                  id="url-input"
                  type="text"
                  placeholder="VD: https://allbirds.com hoặc https://store.myshopify.com/collections/frontpage"
                  className="pl-11 h-12 text-sm md:text-base bg-secondary/30 border-border/80 focus-visible:ring-primary font-mono"
                  value={urlInput}
                  onChange={(e) => handleUrlChange(e.target.value)}
                  disabled={isCrawling}
                />
              </div>

              <Button
                type="button"
                variant="secondary"
                size="lg"
                onClick={handleScanCollections}
                disabled={!parsedUrl.isValid || isScanningCollections || isCrawling}
                className="h-12 px-6 gap-2 border border-border/70 whitespace-nowrap font-semibold shadow-sm"
              >
                {isScanningCollections ? (
                  <>
                    <RotateCcw className="h-4 w-4 animate-spin text-primary" />
                    <span>Đang quét Collections...</span>
                  </>
                ) : (
                  <>
                    <Layers className="h-4 w-4 text-sky-400" />
                    <span>Quét danh sách Collections</span>
                  </>
                )}
              </Button>
            </div>

            {/* Quick Presets */}
            <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
              <span className="text-muted-foreground font-medium">Mẫu kiểm tra nhanh:</span>
              <button
                type="button"
                className="px-3 py-1 rounded-full bg-secondary/60 hover:bg-secondary text-muted-foreground hover:text-foreground border border-border/50 transition-colors"
                onClick={() => handleUrlChange('https://allbirds.com')}
                disabled={isCrawling}
              >
                Allbirds Store (Nhiều Collection)
              </button>
              <button
                type="button"
                className="px-3 py-1 rounded-full bg-secondary/60 hover:bg-secondary text-muted-foreground hover:text-foreground border border-border/50 transition-colors"
                onClick={() => handleUrlChange('https://gymshark.com')}
                disabled={isCrawling}
              >
                Gymshark Store
              </button>
              <button
                type="button"
                className="px-3 py-1 rounded-full bg-secondary/60 hover:bg-secondary text-muted-foreground hover:text-foreground border border-border/50 transition-colors"
                onClick={() => handleUrlChange('https://shop.fender.com/collections/electric-guitars')}
                disabled={isCrawling}
              >
                Fender (Collection Guitars)
              </button>
            </div>
          </div>

          {/* Detection Alert Banner */}
          {parsedUrl.isValid && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between p-4 rounded-xl bg-sky-950/20 border border-sky-500/30 gap-3 text-sm">
              <div className="flex items-center gap-2.5 text-sky-300 font-medium">
                <Store className="h-4 w-4 shrink-0 text-sky-400" />
                <span>
                  {parsedUrl.type === 'collection'
                    ? `Phát hiện URL Bộ sưu tập mục tiêu: "${collectionHandle || parsedUrl.collectionHandle}"`
                    : 'Đã nhận diện Store Shopify hợp lệ. Sẵn sàng cào toàn bộ hoặc theo Collection.'}
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <Button
                  type="button"
                  size="sm"
                  variant={collectionMode === 'all' ? 'default' : 'outline'}
                  onClick={() => setCollectionMode('all')}
                  disabled={isCrawling}
                  className="rounded-full text-xs h-8 px-4"
                >
                  Tải Toàn Bộ Store
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={collectionMode === 'custom' ? 'default' : 'outline'}
                  onClick={() => {
                    setCollectionMode('custom');
                    if (discoveredCollections.length === 0) {
                      handleScanCollections();
                    }
                  }}
                  disabled={isCrawling}
                  className="rounded-full text-xs h-8 px-4"
                >
                  Tải Theo Collection {discoveredCollections.length > 0 && `(${selectedCollectionHandles.length}/${discoveredCollections.length})`}
                </Button>
              </div>
            </div>
          )}

          {/* Collection Selector Panel */}
          {(discoveredCollections.length > 0 || collectionMode === 'custom') && (
            <div className="p-5 rounded-xl border border-border/80 bg-secondary/15 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm font-bold text-foreground">
                  <Layers className="h-4 w-4 text-purple-400" />
                  <span>Danh sách Bộ sưu tập ({discoveredCollections.length} collections tìm thấy)</span>
                </div>

                <div className="inline-flex rounded-lg border border-border/70 bg-background/60 p-1 text-xs">
                  <button
                    type="button"
                    className={`px-3 py-1.5 rounded-md font-medium transition-all ${
                      collectionMode === 'all'
                        ? 'bg-primary text-primary-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                    onClick={() => setCollectionMode('all')}
                    disabled={isCrawling}
                  >
                    Tất cả sản phẩm Store
                  </button>
                  <button
                    type="button"
                    className={`px-3 py-1.5 rounded-md font-medium transition-all ${
                      collectionMode === 'custom'
                        ? 'bg-primary text-primary-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                    onClick={() => setCollectionMode('custom')}
                    disabled={isCrawling}
                  >
                    Chỉ Collection đã chọn ({selectedCollectionHandles.length})
                  </button>
                </div>
              </div>

              {collectionMode === 'custom' && (
                <div className="space-y-3 pt-1">
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <div className="relative flex-1">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <Input
                        type="text"
                        placeholder="Lọc nhanh bộ sưu tập theo tên..."
                        value={collectionSearchQuery}
                        onChange={(e) => setCollectionSearchQuery(e.target.value)}
                        className="pl-9 h-9 text-xs bg-background/80"
                      />
                    </div>

                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleSelectAllCollections}
                        disabled={isCrawling}
                        className="text-xs h-9 gap-1.5 border-border/80"
                      >
                        <CheckSquare className="h-3.5 w-3.5" />
                        <span>Chọn tất cả ({discoveredCollections.length})</span>
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleDeselectAllCollections}
                        disabled={isCrawling}
                        className="text-xs h-9 gap-1.5 border-border/80"
                      >
                        <SquareDashed className="h-3.5 w-3.5" />
                        <span>Bỏ chọn</span>
                      </Button>
                    </div>
                  </div>

                  {/* Collections Cards Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-80 overflow-y-auto pr-1">
                    {filteredDiscoveredCollections.map((col) => {
                      const isSelected = selectedCollectionHandles.includes(col.handle);
                      return (
                        <div
                          key={col.handle}
                          onClick={() => !isCrawling && handleToggleCollection(col.handle)}
                          className={`flex items-center gap-3 p-3.5 rounded-xl border transition-all cursor-pointer select-none text-left ${
                            isSelected
                              ? 'bg-primary/10 border-primary/60 shadow-md shadow-primary/10'
                              : 'bg-card/70 border-border/50 hover:bg-card hover:border-border/90'
                          }`}
                        >
                          <Checkbox
                            checked={isSelected}
                            onCheckedChange={() => {}}
                            className="pointer-events-none"
                          />

                          {col.image?.src ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={col.image.src}
                              alt={col.title}
                              className="h-10 w-10 rounded-lg object-cover bg-secondary shrink-0 border border-border/40"
                              loading="lazy"
                            />
                          ) : (
                            <div className="h-10 w-10 rounded-lg bg-secondary/80 flex items-center justify-center text-xs text-muted-foreground shrink-0 border border-border/40">
                              📁
                            </div>
                          )}

                          <div className="flex-1 min-w-0">
                            <div className="text-xs font-semibold text-foreground truncate">
                              {col.title}
                            </div>
                            <div className="text-[11px] text-muted-foreground font-mono truncate">
                              /collections/{col.handle}
                            </div>
                          </div>

                          {col.products_count != null && (
                            <Badge variant="info" className="text-[10px] shrink-0 font-bold px-2 py-0.5">
                              {col.products_count} sp
                            </Badge>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* STEP 2: Configuration & Execution Center */}
      <Card className="border-border/70 bg-card/90 shadow-xl">
        <CardHeader className="pb-4 border-b border-border/40">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="flex items-center justify-center h-6 w-6 rounded-full bg-primary text-primary-foreground text-xs font-bold">
                2
              </span>
              <CardTitle className="text-lg font-bold text-foreground">
                Cấu Hình Xuất & Thao Tác Cào Dữ Liệu
              </CardTitle>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setIsAdvancedOpen(!isAdvancedOpen)}
              className="gap-2 text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-primary" />
              <span>{isAdvancedOpen ? 'Thu gọn cài đặt' : 'Mở cài đặt nâng cao'}</span>
              {isAdvancedOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </Button>
          </div>
          <CardDescription className="text-xs text-muted-foreground mt-1">
            Thiết lập tùy chọn giá bán, trạng thái, thẻ tag và kiểm soát tiến trình cào dữ liệu thời gian thực.
          </CardDescription>
        </CardHeader>

        <CardContent className="p-6 space-y-6">
          {/* Advanced Drawer Form */}
          {isAdvancedOpen && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 p-5 rounded-xl border border-border/70 bg-secondary/15">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Giới hạn số sản phẩm
                </label>
                <select
                  className="w-full h-9 rounded-md border border-input bg-background/80 px-3 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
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

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Trạng thái khi Import
                </label>
                <select
                  className="w-full h-9 rounded-md border border-input bg-background/80 px-3 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                  value={exportConfig.status}
                  onChange={(e) =>
                    setExportConfig({ ...exportConfig, status: e.target.value as 'active' | 'draft' | 'original' })
                  }
                >
                  <option value="active">Active (Khả dụng & bán ngay)</option>
                  <option value="draft">Draft (Bản nháp kiểm duyệt)</option>
                  <option value="original">Giữ nguyên gốc</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Hệ số giá (Price Markup)
                </label>
                <Input
                  type="number"
                  step="0.05"
                  min="0.1"
                  className="h-9 text-xs"
                  value={exportConfig.priceMultiplier}
                  onChange={(e) =>
                    setExportConfig({ ...exportConfig, priceMultiplier: parseFloat(e.target.value) || 1.0 })
                  }
                  placeholder="VD: 1.0 (gốc), 1.2 (+20%)"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Thêm Tag tùy chỉnh
                </label>
                <Input
                  type="text"
                  className="h-9 text-xs"
                  value={exportConfig.customTag}
                  onChange={(e) => setExportConfig({ ...exportConfig, customTag: e.target.value })}
                  placeholder="VD: imported-2026, dropship"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Ghi đè Vendor
                </label>
                <Input
                  type="text"
                  className="h-9 text-xs"
                  value={exportConfig.vendorOverride}
                  onChange={(e) => setExportConfig({ ...exportConfig, vendorOverride: e.target.value })}
                  placeholder="Để trống để giữ vendor gốc"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Tồn kho mặc định (Qty)
                </label>
                <Input
                  type="number"
                  className="h-9 text-xs"
                  value={exportConfig.defaultInventoryQty}
                  onChange={(e) =>
                    setExportConfig({ ...exportConfig, defaultInventoryQty: parseInt(e.target.value, 10) || 100 })
                  }
                  placeholder="100"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Độ trễ mỗi trang (Delay)
                </label>
                <select
                  className="w-full h-9 rounded-md border border-input bg-background/80 px-3 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                  value={requestDelay}
                  onChange={(e) => setRequestDelay(parseInt(e.target.value, 10))}
                  disabled={isCrawling}
                >
                  <option value="200">200ms (Nhanh)</option>
                  <option value="400">400ms (An toàn - khuyên dùng)</option>
                  <option value="800">800ms (Tránh Rate Limit)</option>
                </select>
              </div>

              {/* Crucial Collection Options */}
              <div className="sm:col-span-2 lg:col-span-4 pt-3 space-y-2.5 border-t border-border/50">
                <label className="flex items-center gap-2.5 text-xs font-bold text-sky-400 cursor-pointer">
                  <Checkbox
                    checked={exportConfig.includeCollectionColumn}
                    onCheckedChange={(c) => setExportConfig({ ...exportConfig, includeCollectionColumn: !!c })}
                  />
                  <span>Mặc định thêm cột &quot;Collection&quot; trong file CSV để tự động thêm bộ sưu tập khi import</span>
                </label>

                <label className="flex items-center gap-2.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer">
                  <Checkbox
                    checked={exportConfig.autoAddCollectionToTags}
                    onCheckedChange={(c) => setExportConfig({ ...exportConfig, autoAddCollectionToTags: !!c })}
                  />
                  <span>Tự động thêm tên Collection vào trường Tags sản phẩm (cho Shopify Smart Collections)</span>
                </label>

                <label className="flex items-center gap-2.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer">
                  <Checkbox
                    checked={fetchCollectionsAlso}
                    onCheckedChange={(c) => setFetchCollectionsAlso(!!c)}
                    disabled={isCrawling}
                  />
                  <span>Tải danh sách Collections khi cào toàn bộ store</span>
                </label>

                <label className="flex items-center gap-2.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer">
                  <Checkbox
                    checked={exportConfig.includeImages}
                    onCheckedChange={(c) => setExportConfig({ ...exportConfig, includeImages: !!c })}
                  />
                  <span>Kèm đường dẫn tất cả ảnh sản phẩm</span>
                </label>
              </div>
            </div>
          )}

          {/* Primary Action Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
            <div className="flex flex-wrap items-center gap-3">
              {!isCrawling ? (
                <Button
                  type="button"
                  variant="gradient"
                  size="lg"
                  onClick={handleStartCrawl}
                  disabled={!parsedUrl.isValid}
                  className="gap-2.5 h-12 px-8 text-sm font-bold shadow-lg shadow-indigo-500/25"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>
                    {collectionMode === 'custom'
                      ? `Bắt đầu cào ${selectedCollectionHandles.length} Collection đã chọn`
                      : 'Bắt đầu cào Toàn Bộ Store'}
                  </span>
                  <ArrowRight className="h-4 w-4 ml-1 opacity-80" />
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="destructive"
                  size="lg"
                  onClick={handleStopCrawl}
                  className="gap-2 h-12 px-8 text-sm font-bold shadow-lg shadow-destructive/25"
                >
                  <Square className="h-4 w-4 fill-current" />
                  <span>Dừng cào dữ liệu</span>
                </Button>
              )}

              {products.length > 0 && !isCrawling && (
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  onClick={() => {
                    setProducts([]);
                    setLogs([]);
                    setProgressStatus('');
                    setCurrentCollectionProgress('');
                  }}
                  className="h-12 border-border/80 text-muted-foreground hover:text-foreground"
                >
                  Xóa kết quả cũ
                </Button>
              )}
            </div>

            {/* Quick summary status */}
            <div className="text-xs text-muted-foreground font-medium">
              Chế độ hiện tại:{' '}
              <strong className="text-foreground">
                {collectionMode === 'custom' ? `${selectedCollectionHandles.length} Collection` : 'Toàn bộ store'}
              </strong>
            </div>
          </div>

          {/* Progress Bar & Status */}
          {(isCrawling || progressStatus) && (
            <div className="p-4 rounded-xl bg-secondary/30 border border-border/70 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-foreground flex items-center gap-2">
                  {isCrawling && <RotateCcw className="h-3.5 w-3.5 animate-spin text-primary" />}
                  {progressStatus}
                </span>
                <span className="font-mono text-primary font-bold">
                  {currentCollectionProgress ? currentCollectionProgress : currentPage > 0 ? `Trang: ${currentPage}` : ''}
                </span>
              </div>
              <Progress value={isCrawling ? 65 : 100} className="h-2" />
            </div>
          )}
        </CardContent>
      </Card>

      {/* STEP 3: Metric Stat Cards */}
      <section className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card className="border-border/70 bg-card/80 shadow-md">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Tổng sản phẩm</p>
              <h3 className="text-2xl md:text-3xl font-extrabold text-foreground mt-1">
                {products.length.toLocaleString('vi-VN')}
              </h3>
              <p className="text-[11px] text-muted-foreground mt-0.5">Sản phẩm độc nhất</p>
            </div>
            <div className="p-3 rounded-xl bg-primary/10 text-primary border border-primary/20">
              <Package className="h-6 w-6" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/70 bg-card/80 shadow-md">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Tổng biến thể</p>
              <h3 className="text-2xl md:text-3xl font-extrabold text-foreground mt-1">
                {totalVariants.toLocaleString('vi-VN')}
              </h3>
              <p className="text-[11px] text-muted-foreground mt-0.5">Size, màu sắc, SKU</p>
            </div>
            <div className="p-3 rounded-xl bg-purple-500/10 text-purple-400 border border-purple-500/20">
              <Layers className="h-6 w-6" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/70 bg-card/80 shadow-md">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Tổng ảnh sản phẩm</p>
              <h3 className="text-2xl md:text-3xl font-extrabold text-foreground mt-1">
                {totalImages.toLocaleString('vi-VN')}
              </h3>
              <p className="text-[11px] text-muted-foreground mt-0.5">Link ảnh gốc HD</p>
            </div>
            <div className="p-3 rounded-xl bg-sky-500/10 text-sky-400 border border-sky-500/20">
              <ExternalLink className="h-6 w-6" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/70 bg-card/80 shadow-md">
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Collections</p>
              <h3 className="text-2xl md:text-3xl font-extrabold text-foreground mt-1">
                {discoveredCollections.length.toLocaleString('vi-VN')}
              </h3>
              <p className="text-[11px] text-muted-foreground mt-0.5">Đã chọn: {selectedCollectionHandles.length}</p>
            </div>
            <div className="p-3 rounded-xl bg-pink-500/10 text-pink-400 border border-pink-500/20">
              <FolderArchive className="h-6 w-6" />
            </div>
          </CardContent>
        </Card>
      </section>

      {/* STEP 4: Export Hub (Shown when products > 0) */}
      {products.length > 0 && (
        <Card className="border-emerald-500/40 bg-gradient-to-r from-emerald-950/20 via-card to-card shadow-2xl">
          <CardHeader className="pb-3 border-b border-border/40">
            <div className="flex items-center gap-2.5 text-emerald-400">
              <Download className="h-5 w-5" />
              <CardTitle className="text-lg font-bold text-foreground">
                Khu Vực Tải File (Export Hub) — Đã Tự Động Gán Cột Collection
              </CardTitle>
            </div>
            <CardDescription className="text-xs text-muted-foreground">
              Dữ liệu cào đã sẵn sàng! Bạn có thể tải file CSV chuẩn để nhập ngay vào Shopify, hoặc tải gói ZIP chứa đầy đủ file kèm tài liệu hướng dẫn.
            </CardDescription>
          </CardHeader>

          <CardContent className="p-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <Button
                type="button"
                variant="success"
                onClick={handleExportProductCsv}
                className="h-auto p-4 flex flex-col items-start text-left shadow-lg shadow-emerald-950/40 rounded-xl"
              >
                <div className="flex items-center gap-2 font-bold text-sm">
                  <FileSpreadsheet className="h-4 w-4" />
                  <span>Tải CSV Sản Phẩm</span>
                </div>
                <span className="text-[11px] opacity-90 font-normal mt-1 leading-snug">
                  Đã có sẵn cột Collection — Chuẩn 100% Shopify Admin
                </span>
              </Button>

              <Button
                type="button"
                variant="secondary"
                onClick={handleExportCollectionCsv}
                disabled={discoveredCollections.length === 0 && collections.length === 0}
                className="h-auto p-4 flex flex-col items-start text-left border border-border/80 rounded-xl"
              >
                <div className="flex items-center gap-2 font-bold text-sm text-sky-400">
                  <Layers className="h-4 w-4" />
                  <span>Tải CSV Collections ({discoveredCollections.length || collections.length})</span>
                </div>
                <span className="text-[11px] text-muted-foreground font-normal mt-1 leading-snug">
                  Danh mục, mô tả & hình ảnh banner
                </span>
              </Button>

              <Button
                type="button"
                variant="secondary"
                onClick={handleExportZip}
                className="h-auto p-4 flex flex-col items-start text-left border border-border/80 rounded-xl"
              >
                <div className="flex items-center gap-2 font-bold text-sm text-amber-400">
                  <FolderArchive className="h-4 w-4" />
                  <span>Tải Trọn Bộ ZIP</span>
                </div>
                <span className="text-[11px] text-muted-foreground font-normal mt-1 leading-snug">
                  Đóng gói tất cả CSV + JSON + Hướng dẫn .txt
                </span>
              </Button>

              <Button
                type="button"
                variant="secondary"
                onClick={handleExportRawJson}
                className="h-auto p-4 flex flex-col items-start text-left border border-border/80 rounded-xl"
              >
                <div className="flex items-center gap-2 font-bold text-sm text-pink-400">
                  <FileText className="h-4 w-4" />
                  <span>Tải Raw JSON</span>
                </div>
                <span className="text-[11px] text-muted-foreground font-normal mt-1 leading-snug">
                  Dữ liệu thô dự phòng cho lập trình viên
                </span>
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* STEP 5: Interactive Tabs for Preview & Documentation */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full space-y-4">
        <TabsList className="w-full justify-start h-11 bg-card/80 border border-border/70 p-1 overflow-x-auto rounded-xl">
          <TabsTrigger value="products" className="text-xs md:text-sm font-semibold gap-1.5">
            <Package className="h-3.5 w-3.5" />
            <span>Sản phẩm ({products.length})</span>
          </TabsTrigger>
          <TabsTrigger value="collections" className="text-xs md:text-sm font-semibold gap-1.5">
            <Layers className="h-3.5 w-3.5" />
            <span>Bộ sưu tập ({discoveredCollections.length || collections.length})</span>
          </TabsTrigger>
          <TabsTrigger value="logs" className="text-xs md:text-sm font-semibold gap-1.5">
            <FileText className="h-3.5 w-3.5" />
            <span>Nhật ký hoạt động ({logs.length})</span>
          </TabsTrigger>
          <TabsTrigger value="guide" className="text-xs md:text-sm font-semibold gap-1.5">
            <HelpCircle className="h-3.5 w-3.5 text-emerald-400" />
            <span>Hướng dẫn Import Shopify</span>
          </TabsTrigger>
          <TabsTrigger value="deploy" className="text-xs md:text-sm font-semibold gap-1.5">
            <Rocket className="h-3.5 w-3.5 text-primary" />
            <span>Hướng dẫn Deploy Vercel</span>
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Products */}
        <TabsContent value="products" className="space-y-4">
          {products.length === 0 ? (
            <Card className="border-dashed border-border/70 p-12 text-center bg-card/40 rounded-xl">
              <Package className="h-12 w-12 text-muted-foreground mx-auto mb-3 opacity-40" />
              <h3 className="text-base font-semibold text-foreground">Chưa có sản phẩm nào được tải</h3>
              <p className="text-xs text-muted-foreground mt-1 max-w-md mx-auto">
                Nhập link website cửa hàng ở Bước 1, sau đó bấm &quot;Bắt đầu cào dữ liệu&quot; để tải toàn bộ sản phẩm và danh mục.
              </p>
            </Card>
          ) : (
            <div className="space-y-4">
              {/* Filter bar */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
                <div className="relative flex-1 w-full sm:max-w-md">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    type="text"
                    placeholder="Tìm theo tên, handle, collection, tag..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-9 h-9 text-xs bg-card/80"
                  />
                </div>

                <div className="flex items-center gap-2 self-end sm:self-auto text-xs">
                  <span className="text-muted-foreground font-medium">Nhà cung cấp:</span>
                  <select
                    className="h-9 rounded-md border border-input bg-card px-2.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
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

              {/* Data Table */}
              <Card className="border-border/70 overflow-hidden shadow-lg rounded-xl">
                <div className="max-h-[600px] overflow-auto">
                  <Table>
                    <TableHeader className="bg-secondary/70 sticky top-0 z-10 backdrop-blur-md">
                      <TableRow className="border-b border-border/60">
                        <TableHead className="w-[60px] text-xs font-bold">Ảnh</TableHead>
                        <TableHead className="text-xs font-bold">Tên sản phẩm</TableHead>
                        <TableHead className="text-xs font-bold">Handle</TableHead>
                        <TableHead className="text-xs font-bold">Collection</TableHead>
                        <TableHead className="text-xs font-bold">Vendor</TableHead>
                        <TableHead className="text-xs font-bold">Biến thể</TableHead>
                        <TableHead className="text-xs font-bold">Giá bán</TableHead>
                        <TableHead className="text-xs font-bold">Tags</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredProducts.slice(0, 150).map((prod) => {
                        const firstImg = prod.images?.[0]?.src;
                        const priceMin = prod.variants?.[0]?.price;
                        return (
                          <TableRow key={prod.id || prod.handle} className="hover:bg-muted/30 border-b border-border/40">
                            <TableCell className="p-3">
                              {firstImg ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={firstImg}
                                  alt={prod.title}
                                  className="h-10 w-10 rounded-lg object-cover bg-secondary border border-border/50 shadow-sm"
                                  loading="lazy"
                                />
                              ) : (
                                <div className="h-10 w-10 rounded-lg bg-secondary/80 flex items-center justify-center text-[10px] text-muted-foreground border border-border/50">
                                  No img
                                </div>
                              )}
                            </TableCell>
                            <TableCell className="font-semibold text-xs max-w-[280px]">
                              <div className="truncate" title={prod.title}>{prod.title}</div>
                            </TableCell>
                            <TableCell className="font-mono text-[11px] text-muted-foreground">
                              {prod.handle}
                            </TableCell>
                            <TableCell className="max-w-[200px]">
                              <div className="flex flex-wrap gap-1">
                                {prod.collections && prod.collections.length > 0 ? (
                                  prod.collections.map((cName, cIdx) => (
                                    <Badge key={cIdx} variant="purple" className="text-[10px] px-1.5 py-0 font-normal">
                                      {cName}
                                    </Badge>
                                  ))
                                ) : (
                                  <span className="text-xs text-muted-foreground">-</span>
                                )}
                              </div>
                            </TableCell>
                            <TableCell className="text-xs">{prod.vendor || '-'}</TableCell>
                            <TableCell>
                              <Badge variant="secondary" className="text-[10px] font-medium">
                                {prod.variants?.length || 1} biến thể
                              </Badge>
                            </TableCell>
                            <TableCell className="font-bold text-xs text-emerald-400">
                              {priceMin || '-'}
                            </TableCell>
                            <TableCell className="max-w-[160px] text-[11px] text-muted-foreground truncate" title={Array.isArray(prod.tags) ? prod.tags.join(', ') : prod.tags}>
                              {Array.isArray(prod.tags) ? prod.tags.join(', ') : prod.tags || '-'}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </Card>

              {filteredProducts.length > 150 && (
                <p className="text-center text-xs text-muted-foreground pt-1">
                  Đang hiển thị 150 sản phẩm xem trước. Tải file CSV để xem đầy đủ {filteredProducts.length} sản phẩm.
                </p>
              )}
            </div>
          )}
        </TabsContent>

        {/* Tab 2: Collections */}
        <TabsContent value="collections">
          {discoveredCollections.length === 0 && collections.length === 0 ? (
            <Card className="border-dashed border-border/70 p-12 text-center bg-card/40 rounded-xl space-y-3">
              <Layers className="h-12 w-12 text-muted-foreground mx-auto opacity-40" />
              <h3 className="text-base font-semibold text-foreground">Chưa có bộ sưu tập nào</h3>
              <p className="text-xs text-muted-foreground max-w-md mx-auto">
                Bấm nút &quot;Quét danh sách Collections&quot; ở khung nhập bên trên để tìm tất cả danh mục của cửa hàng.
              </p>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleScanCollections}
                disabled={!parsedUrl.isValid || isScanningCollections}
                className="mt-2 text-xs"
              >
                Quét Collections ngay
              </Button>
            </Card>
          ) : (
            <Card className="border-border/70 overflow-hidden shadow-lg rounded-xl">
              <div className="max-h-[600px] overflow-auto">
                <Table>
                  <TableHeader className="bg-secondary/70 sticky top-0 z-10 backdrop-blur-md">
                    <TableRow className="border-b border-border/60">
                      <TableHead className="w-[60px] text-xs font-bold">Ảnh</TableHead>
                      <TableHead className="text-xs font-bold">Tên Bộ sưu tập</TableHead>
                      <TableHead className="text-xs font-bold">Handle</TableHead>
                      <TableHead className="text-xs font-bold">Số sản phẩm</TableHead>
                      <TableHead className="text-xs font-bold">Sắp xếp</TableHead>
                      <TableHead className="text-xs font-bold">Trạng thái chọn tải</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(discoveredCollections.length > 0 ? discoveredCollections : collections).map((col) => {
                      const isSelected = selectedCollectionHandles.includes(col.handle);
                      return (
                        <TableRow key={col.id || col.handle} className="hover:bg-muted/30 border-b border-border/40">
                          <TableCell className="p-3">
                            {col.image?.src ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={col.image.src}
                                alt={col.title}
                                className="h-10 w-10 rounded-lg object-cover bg-secondary border border-border/50 shadow-sm"
                                loading="lazy"
                              />
                            ) : (
                              <div className="h-10 w-10 rounded-lg bg-secondary/80 flex items-center justify-center text-[10px] text-muted-foreground border border-border/50">
                                📁
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="font-semibold text-xs text-foreground">
                            {col.title}
                          </TableCell>
                          <TableCell className="font-mono text-[11px] text-sky-400">
                            /collections/{col.handle}
                          </TableCell>
                          <TableCell className="text-xs">{col.products_count ?? '-'}</TableCell>
                          <TableCell className="text-xs text-muted-foreground">{col.sort_order || 'best-selling'}</TableCell>
                          <TableCell>
                            <Button
                              type="button"
                              size="sm"
                              variant={isSelected ? 'default' : 'outline'}
                              onClick={() => handleToggleCollection(col.handle)}
                              className="h-7 text-xs rounded-full px-3"
                            >
                              {isSelected ? '✓ Đã chọn tải' : '+ Thêm vào tải'}
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </Card>
          )}
        </TabsContent>

        {/* Tab 3: Logs */}
        <TabsContent value="logs">
          <Card className="border-border/70 bg-black/80 p-5 font-mono text-xs text-indigo-300 max-h-96 overflow-y-auto space-y-1.5 leading-relaxed rounded-xl shadow-inner">
            {logs.length === 0 ? (
              <span className="text-muted-foreground">Chưa có hoạt động nào được ghi lại...</span>
            ) : (
              logs.map((log, idx) => (
                <div key={idx} className="flex gap-2">
                  <span>{log}</span>
                </div>
              ))
            )}
          </Card>
        </TabsContent>

        {/* Tab 4: Guide */}
        <TabsContent value="guide">
          <Card className="border-border/70 p-6 space-y-6 rounded-xl shadow-lg">
            <div className="flex items-center gap-2.5 text-emerald-400 font-bold text-lg">
              <HelpCircle className="h-5 w-5" />
              <span>Quy trình Import file CSV vào Shopify & Tự động gán Collection</span>
            </div>

            <div className="space-y-4 text-sm">
              <div className="flex gap-4">
                <div className="h-7 w-7 rounded-full bg-primary/20 text-primary font-bold flex items-center justify-center shrink-0 text-xs">
                  1
                </div>
                <div>
                  <h4 className="font-semibold text-foreground">File CSV đã được gán sẵn cột Collection</h4>
                  <p className="text-muted-foreground text-xs mt-0.5 leading-relaxed">
                    File CSV tải về đã bao gồm cột <strong>Collection</strong> tương ứng cho mỗi sản phẩm. Đồng thời bạn cũng có thể tick chọn <em>&quot;Tự động thêm tên Collection vào Tags&quot;</em> trong Cài đặt nâng cao để các Smart Collection của Shopify tự động gom nhóm sản phẩm.
                  </p>
                </div>
              </div>

              <div className="flex gap-4">
                <div className="h-7 w-7 rounded-full bg-primary/20 text-primary font-bold flex items-center justify-center shrink-0 text-xs">
                  2
                </div>
                <div>
                  <h4 className="font-semibold text-foreground">Đăng nhập vào Shopify Admin</h4>
                  <p className="text-muted-foreground text-xs mt-0.5">
                    Truy cập trang quản trị cửa hàng: <code className="bg-secondary px-2 py-0.5 rounded text-sky-400 font-mono text-[11px]">https://admin.shopify.com/store/ten-store-cua-ban</code>
                  </p>
                </div>
              </div>

              <div className="flex gap-4">
                <div className="h-7 w-7 rounded-full bg-primary/20 text-primary font-bold flex items-center justify-center shrink-0 text-xs">
                  3
                </div>
                <div>
                  <h4 className="font-semibold text-foreground">Mục Products & Nhấn Import</h4>
                  <p className="text-muted-foreground text-xs mt-0.5">
                    Vào menu bên trái chọn <strong>Products</strong> &rarr; Nhìn lên góc trên bên phải, nhấn nút <strong>Import</strong>.
                  </p>
                </div>
              </div>

              <div className="flex gap-4">
                <div className="h-7 w-7 rounded-full bg-primary/20 text-primary font-bold flex items-center justify-center shrink-0 text-xs">
                  4
                </div>
                <div>
                  <h4 className="font-semibold text-foreground">Tải file và hoàn tất</h4>
                  <p className="text-muted-foreground text-xs mt-0.5 leading-relaxed">
                    Chọn file CSV vừa tải về &rarr; Nhấn <strong>Upload and preview</strong> &rarr; Kiểm tra thông tin mẫu &rarr; Nhấn <strong>Import products</strong>. Hệ thống Shopify sẽ tự động tải các hình ảnh từ CDN gốc và lưu trực tiếp vào cửa hàng của bạn.
                  </p>
                </div>
              </div>
            </div>
          </Card>
        </TabsContent>

        {/* Tab 5: Deploy */}
        <TabsContent value="deploy">
          <Card className="border-border/70 p-6 space-y-6 rounded-xl shadow-lg">
            <div className="flex items-center gap-2.5 text-primary font-bold text-lg">
              <Rocket className="h-5 w-5" />
              <span>Hướng dẫn Deploy ứng dụng lên Vercel trong 1 phút</span>
            </div>

            <div className="space-y-4 text-sm">
              <div className="flex gap-4">
                <div className="h-7 w-7 rounded-full bg-primary/20 text-primary font-bold flex items-center justify-center shrink-0 text-xs">
                  1
                </div>
                <div className="flex-1 space-y-2">
                  <h4 className="font-semibold text-foreground">Đẩy mã nguồn lên GitHub</h4>
                  <div className="relative">
                    <pre className="p-3.5 rounded-xl bg-black/80 font-mono text-xs text-sky-300 overflow-x-auto shadow-inner">
{`git add .
git commit -m "feat: complete visual redesign per DESIGN.md"
git remote add origin https://github.com/<username>/craw-shopify.git
git branch -M main
git push -u origin main`}
                    </pre>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        copyToClipboard(
                          `git add .\ngit commit -m "feat: complete visual redesign per DESIGN.md"\ngit push -u origin main`,
                          'git'
                        )
                      }
                      className="absolute top-2.5 right-2.5 h-7 px-2 text-xs gap-1"
                    >
                      {copiedText === 'git' ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                      <span>{copiedText === 'git' ? 'Đã copy' : 'Copy'}</span>
                    </Button>
                  </div>
                </div>
              </div>

              <div className="flex gap-4">
                <div className="h-7 w-7 rounded-full bg-primary/20 text-primary font-bold flex items-center justify-center shrink-0 text-xs">
                  2
                </div>
                <div>
                  <h4 className="font-semibold text-foreground">Import vào Vercel</h4>
                  <p className="text-muted-foreground text-xs mt-0.5 leading-relaxed">
                    1. Đăng nhập <a href="https://vercel.com" target="_blank" rel="noreferrer" className="text-sky-400 hover:underline">vercel.com</a> bằng tài khoản GitHub.<br />
                    2. Nhấn <strong>&quot;Add New...&quot;</strong> &rarr; <strong>&quot;Project&quot;</strong> &rarr; chọn kho lưu trữ <strong>craw-shopify</strong>.<br />
                    3. Nhấn <strong>&quot;Deploy&quot;</strong> (Vercel tự động nhận diện Next.js App Router, hoàn toàn không cần cấu hình thêm bất kỳ cài đặt nào).
                  </p>
                </div>
              </div>
            </div>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
