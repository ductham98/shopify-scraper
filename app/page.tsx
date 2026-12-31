'use client';

import React, { useState, useRef, useMemo, useEffect } from 'react';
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
  Store,
  FileText,
  Database,
  Filter,
  CheckCheck,
  Zap,
  Trash2,
  Link2,
  Coins,
  ArrowRightLeft,
  FolderPlus,
  AlertTriangle,
  AlertCircle,
} from 'lucide-react';
import JSZip from 'jszip';
import {
  ShopifyProduct,
  ShopifyCollection,
  ExportConfig,
  PriceAdjustment,
  FailedUrlItem,
} from '../types/shopify';
import { cn } from '../lib/utils';
import { parsePriceAdjustmentValue } from '../lib/price-adjustment';
import { isFondmartUrl, fondmartPageNumber, fondmartPageUrl, nextFondmartPage, parseFondmartPageRange, canAdvanceFondmartPage, assertFondmartPageProgress } from '../lib/fondmart-url';
import {
  parseShopifyUrl,
  parseProductUrl,
  buildProductsEndpoint,
  buildCollectionsEndpoint,
} from '../lib/shopify-url';
import {
  generateShopifyProductCsv,
  generateShopifyProductCsvForCollection,
  generateShopifyCollectionCsv,
  generateCollectionProductMappingCsv,
} from '../lib/csv-exporter';
import { guessPlatformFromUrl, detectPlatform, type Platform } from '../lib/platform-detector';
import {
  TARGET_MARKETS,
  SOURCE_CURRENCIES,
  getHighestExchangeRate,
  fetchHighestExchangeRate,
  fetchLiveWiseRate,
  detectCurrencyFromUrl,
  probeStoreCurrency,
  formatCurrencyPrice,
} from '../lib/currency';

import { Button } from '../components/ui/button';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../components/ui/card';
import { Badge } from '../components/ui/badge';
import { Input } from '../components/ui/input';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '../components/ui/tabs';
import { Progress } from '../components/ui/progress';
import { Checkbox } from '../components/ui/checkbox';
import { Switch } from '../components/ui/switch';
import {
  Table,
  TableHeader,
  TableBody,
  TableHead,
  TableRow,
  TableCell,
} from '../components/ui/table';
import { LanguageProvider, useTranslation, LanguageSwitcher } from '../lib/i18n';

function ScraperApp() {
  const { t } = useTranslation();

  // Input & Configuration state
  const [inputMode, setInputMode] = useState<'store' | 'urls'>('store');
  const [urlInput, setUrlInput] = useState('');
  const [productUrls, setProductUrls] = useState('');
  const isProductLinksMode = inputMode !== 'store';
  const productUrlsText = productUrls;
  const setProductUrlsText = setProductUrls;
  const [collectionHandle, setCollectionHandle] = useState<string>('');
  const [isAdvancedOpen, setIsAdvancedOpen] = useState(false);

  // Target Market & Currency Conversion state
  const [isAutoConvertPriceEnabled, setIsAutoConvertPriceEnabled] = useState<boolean>(false);
  const [targetMarket, setTargetMarket] = useState<string>('US');

  // Custom Collection override state
  const [isCustomCollectionEnabled, setIsCustomCollectionEnabled] = useState<boolean>(false);
  const [customCollectionName, setCustomCollectionName] = useState<string>('');

  // Platform detection
  const [detectedPlatform, setDetectedPlatform] = useState<Platform>('unknown');
  const [platformDetails, setPlatformDetails] = useState<string>('');
  const [isDetectingPlatform, setIsDetectingPlatform] = useState(false);
  const detectionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // BigCommerce-specific state
  const [bcProductUrls, setBcProductUrls] = useState<string[]>([]);
  const [bcCategoryUrls, setBcCategoryUrls] = useState<string[]>([]);
  const [isScanningBcSitemap, setIsScanningBcSitemap] = useState(false);

  // Collection Selection & Discovery
  const [discoveredCollections, setDiscoveredCollections] = useState<ShopifyCollection[]>([]);
  const [isScanningCollections, setIsScanningCollections] = useState(false);
  const [collectionMode, setCollectionMode] = useState<'all' | 'custom'>('all');
  const [selectedCollectionHandles, setSelectedCollectionHandles] = useState<string[]>([]);
  const [collectionSearchQuery, setCollectionSearchQuery] = useState('');

  // Advanced options
  const [maxProductsLimit, setMaxProductsLimit] = useState<number | 'all'>('all');
  const [fondmartStartPage, setFondmartStartPage] = useState('');
  const [fondmartEndPage, setFondmartEndPage] = useState('');
  const showFondmartRange = !isProductLinksMode && detectedPlatform === 'custom' && collectionMode === 'custom' && isFondmartUrl(urlInput);
  const fondmartRange = parseFondmartPageRange(fondmartStartPage, fondmartEndPage);
  const invalidFondmartRange = showFondmartRange && !fondmartRange;
  const [customPriceEnabled, setCustomPriceEnabled] = useState(false);
  const [customPriceDirection, setCustomPriceDirection] = useState<PriceAdjustment['direction']>('increase');
  const [customPriceUnit, setCustomPriceUnit] = useState<PriceAdjustment['unit']>('amount');
  const [customPriceInput, setCustomPriceInput] = useState('');
  const customPriceValue = parsePriceAdjustmentValue(customPriceInput, customPriceDirection, customPriceUnit);
  const invalidCustomPrice = customPriceEnabled && customPriceValue === null;
  const priceAdjustment: PriceAdjustment | undefined = customPriceEnabled && customPriceValue !== null
    ? { direction: customPriceDirection, unit: customPriceUnit, value: customPriceValue }
    : undefined;
  const [requestDelay, setRequestDelay] = useState<number>(300);
  const [exportConfig, setExportConfig] = useState<ExportConfig>({
    status: 'active',
    priceMultiplier: 1.0,
    customTag: '',
    vendorOverride: '',
    targetCollection: '',
    defaultInventoryQty: 100,
    includeImages: true,
    includeCollectionColumn: true, // Default: includes collection column
    autoAddCollectionToTags: true, // Default: true so collections are preserved via Tags in Shopify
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

  // Failed URLs tracking for batch crawling
  const [failedUrls, setFailedUrls] = useState<FailedUrlItem[]>([]);
  const [isCopiedFailedUrls, setIsCopiedFailedUrls] = useState<boolean>(false);

  // Preview Filter
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedVendor, setSelectedVendor] = useState<string>('all');
  const [copiedText, setCopiedText] = useState<string | null>(null);

  // Parse current URL
  const parsedUrl = useMemo(() => {
    return parseShopifyUrl(urlInput);
  }, [urlInput]);

  // Parse batch product URLs
  const parsedUrlsData = useMemo(() => {
    const rawLines = productUrlsText
      .split(/[\r\n]+/)
      .map((line) => line.trim())
      .filter(Boolean);

    const valid: ReturnType<typeof parseProductUrl>[] = [];
    const invalid: string[] = [];

    for (const line of rawLines) {
      const parsed = parseProductUrl(line);
      if (parsed.isValid) {
        valid.push(parsed);
      } else {
        invalid.push(line);
      }
    }

    return {
      totalCount: valid.length + invalid.length,
      valid,
      invalid,
    };
  }, [productUrlsText]);

  // Determine target currency from targetMarket
  const effectiveTargetCurrency = useMemo(() => {
    if (!isAutoConvertPriceEnabled) return 'ORIGINAL';
    const market = TARGET_MARKETS.find((m) => m.code === targetMarket);
    return market ? market.currency : 'USD';
  }, [isAutoConvertPriceEnabled, targetMarket]);

  // Sync target market, currency & custom collection into exportConfig
  useEffect(() => {
    setExportConfig((prev) => ({
      ...prev,
      targetMarket: isAutoConvertPriceEnabled ? targetMarket : 'ORIGINAL',
      targetCurrency: effectiveTargetCurrency,
      targetCollection: isCustomCollectionEnabled ? customCollectionName.trim() : '',
    }));
  }, [isAutoConvertPriceEnabled, targetMarket, effectiveTargetCurrency, isCustomCollectionEnabled, customCollectionName]);

  // Detect platform by probing actual endpoints (debounced 600ms)
  useEffect(() => {
    if (detectionTimer.current) clearTimeout(detectionTimer.current);

    if (isProductLinksMode || !urlInput.trim()) {
      setDetectedPlatform('unknown');
      setPlatformDetails('');
      setIsDetectingPlatform(false);
      return;
    }

    // Instant heuristic first (zero latency for obvious cases)
    const guess = guessPlatformFromUrl(urlInput);
    if (guess !== 'unknown') {
      setDetectedPlatform(guess);
      setPlatformDetails('');
      setIsDetectingPlatform(false);
      return;
    }

    // Custom domain — need to probe network
    const parsed = parseShopifyUrl(urlInput);
    if (!parsed.isValid || !parsed.baseUrl) {
      setDetectedPlatform('unknown');
      setPlatformDetails('');
      return;
    }

    setIsDetectingPlatform(true);
    setDetectedPlatform('unknown');
    setPlatformDetails('');

    const controller = new AbortController();
    detectionTimer.current = setTimeout(async () => {
      try {
        const result = await detectPlatform(urlInput, AbortSignal.any([controller.signal, AbortSignal.timeout(25000)]));
        if (!controller.signal.aborted) {
          setDetectedPlatform(result.platform);
          setPlatformDetails(result.details);
        }
      } catch {
        if (!controller.signal.aborted) {
          setDetectedPlatform('unknown');
          setPlatformDetails('');
        }
      } finally {
        if (!controller.signal.aborted) setIsDetectingPlatform(false);
      }
    }, 600);

    return () => {
      controller.abort();
      if (detectionTimer.current) clearTimeout(detectionTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isProductLinksMode, urlInput]);

  // Sync auto-detected collection handle
  const handleUrlChange = (value: string) => {
    setUrlInput(value);
    setFondmartStartPage('');
    setFondmartEndPage('');
    setDiscoveredCollections([]);
    setSelectedCollectionHandles([]);
    setCollectionMode('all');
    setBcProductUrls([]);
    setBcCategoryUrls([]);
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

  // ─── BigCommerce: Scan sitemap for product & category URLs ────────────────
  const handleScanBigCommerceSitemap = async () => {
    if (!parsedUrl.isValid) {
      alert(t('alert.invalid_url'));
      return;
    }

    setIsScanningBcSitemap(true);
    setBcProductUrls([]);
    setBcCategoryUrls([]);
    addLog(`[BigCommerce] Đang quét sitemap từ ${parsedUrl.baseUrl}...`);

    try {
      const allProductUrls: string[] = [];
      const allCategoryUrls: string[] = [];

      // Fetch index first to check for explicit sub-sitemaps
      const indexRes = await fetch(
        `/api/bigcommerce/sitemap?url=${encodeURIComponent(parsedUrl.baseUrl)}&type=index`
      );
      const indexData = await indexRes.json();
      const productSitemaps: string[] = indexData.productSitemaps || [];
      const categorySitemaps: string[] = indexData.categorySitemaps || [];

      // Fetch product sitemaps
      if (productSitemaps.length > 0) {
        for (let i = 0; i < productSitemaps.length; i++) {
          const smUrl = productSitemaps[i];
          const res = await fetch(`/api/bigcommerce/sitemap?url=${encodeURIComponent(smUrl)}`);
          const data = await res.json();
          const urls: string[] = data.urls || [];
          allProductUrls.push(...urls);
          addLog(`[BigCommerce] Sitemap sản phẩm (${i + 1}/${productSitemaps.length}): +${urls.length} URLs (Tổng: ${allProductUrls.length})`);
        }
      } else {
        let productPage = 1;
        let hasMoreProducts = true;
        while (hasMoreProducts) {
          const res = await fetch(
            `/api/bigcommerce/sitemap?url=${encodeURIComponent(parsedUrl.baseUrl)}&type=products&page=${productPage}`
          );
          const data = await res.json();
          if (!res.ok || data.error) break;
          const urls: string[] = data.urls || [];
          if (urls.length === 0) break;
          allProductUrls.push(...urls);
          addLog(`[BigCommerce] Sitemap sản phẩm trang ${productPage}: +${urls.length} URLs (Tổng: ${allProductUrls.length})`);
          hasMoreProducts = data.hasMore && urls.length > 0;
          productPage++;
          if (hasMoreProducts) await sleep(200);
        }
      }

      // Fetch category sitemaps
      if (categorySitemaps.length > 0) {
        for (let i = 0; i < categorySitemaps.length; i++) {
          const smUrl = categorySitemaps[i];
          const res = await fetch(`/api/bigcommerce/sitemap?url=${encodeURIComponent(smUrl)}`);
          const data = await res.json();
          const urls: string[] = data.urls || [];
          allCategoryUrls.push(...urls);
        }
      } else {
        let categoryPage = 1;
        let hasMoreCategories = true;
        while (hasMoreCategories) {
          const res = await fetch(
            `/api/bigcommerce/sitemap?url=${encodeURIComponent(parsedUrl.baseUrl)}&type=categories&page=${categoryPage}`
          );
          const data = await res.json();
          if (!res.ok || data.error) break;
          const urls: string[] = data.urls || [];
          if (urls.length === 0) break;
          allCategoryUrls.push(...urls);
          hasMoreCategories = data.hasMore && urls.length > 0;
          categoryPage++;
          if (hasMoreCategories) await sleep(200);
        }
      }

      setBcProductUrls(allProductUrls);
      setBcCategoryUrls(allCategoryUrls);

      // Convert category URLs to ShopifyCollection-like objects for UI display
      const categoryCollections: ShopifyCollection[] = allCategoryUrls.map((url, i) => {
        const slug = url.replace(/^https?:\/\/[^/]+\//, '').replace(/\/$/, '');
        const title = slug.split('-').map((w: string) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
        return {
          id: i + 1,
          handle: slug,
          title,
          published_at: new Date().toISOString(),
        };
      });
      setDiscoveredCollections(categoryCollections);
      setSelectedCollectionHandles(categoryCollections.map((c) => c.handle));
      setDetectedPlatform('bigcommerce');

      addLog(
        `✓ [BigCommerce] Quét xong! ${allProductUrls.length} sản phẩm, ${allCategoryUrls.length} danh mục.`
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      addLog(`[BigCommerce] Lỗi: ${msg}`);
    } finally {
      setIsScanningBcSitemap(false);
    }
  };

  // ─── BigCommerce: Full crawl via sitemap URLs + JSON-LD ─────────────────────
  const handleStartBigCommerceCrawl = async () => {
    if (!parsedUrl.isValid) {
      alert(t('alert.invalid_url'));
      return;
    }

    setIsCrawling(true);
    isStopRequested.current = false;
    setProducts([]);
    setLogs([]);
    setCurrentPage(0);
    setCurrentCollectionProgress('');
    setActiveTab('products');

    let urlsToFetch = [...bcProductUrls];

    // If sitemap has not been scanned yet, auto-scan now so user can crawl in one click
    if (urlsToFetch.length === 0) {
      addLog(`[BigCommerce] Đang tự động quét Sitemap từ ${parsedUrl.baseUrl}...`);
      setProgressStatus('Đang quét Sitemap BigCommerce...');

      try {
        const indexRes = await fetch(
          `/api/bigcommerce/sitemap?url=${encodeURIComponent(parsedUrl.baseUrl)}&type=index`
        );
        const indexData = await indexRes.json();
        const pSitemaps: string[] = (indexData.productSitemaps && indexData.productSitemaps.length > 0)
          ? indexData.productSitemaps
          : [`${parsedUrl.baseUrl.replace(/\/+$/, '')}/xmlsitemap.php?type=products&page=1`];

        const allProductUrls: string[] = [];
        for (const smUrl of pSitemaps) {
          if (isStopRequested.current) break;
          const res = await fetch(`/api/bigcommerce/sitemap?url=${encodeURIComponent(smUrl)}`);
          const data = await res.json();
          if (data.urls && Array.isArray(data.urls)) {
            allProductUrls.push(...data.urls);
          }
        }

        if (allProductUrls.length === 0) {
          addLog('[BigCommerce] Không tìm thấy sản phẩm nào trong sitemap.');
          setIsCrawling(false);
          setProgressStatus('Không tìm thấy sản phẩm.');
          return;
        }

        setBcProductUrls(allProductUrls);
        urlsToFetch = allProductUrls;
        addLog(`✓ [BigCommerce] Tìm thấy ${allProductUrls.length} sản phẩm từ Sitemap. Bắt đầu cào chi tiết...`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        addLog(`[BigCommerce] Lỗi khi quét sitemap tự động: ${msg}`);
        setIsCrawling(false);
        return;
      }
    }

    const total = typeof maxProductsLimit === 'number' ? Math.min(maxProductsLimit, urlsToFetch.length) : urlsToFetch.length;
    addLog(`[BigCommerce] Bắt đầu cào ${total} sản phẩm kèm Collection từ ${parsedUrl.baseUrl}...`);

    const loadedProductsMap = new Map<string, ShopifyProduct>();
    const sessionWiseRates = new Map<string, number>();
    let successCount = 0;
    let errorCount = 0;
    let currentIndex = 0;

    // Controlled concurrent worker pool (3 parallel workers for smooth crawling and rate safety)
    const CONCURRENCY = 3;
    const workers = Array.from({ length: Math.min(CONCURRENCY, total) }, async () => {
      while (currentIndex < total && !isStopRequested.current) {
        const i = currentIndex++;
        const productUrl = urlsToFetch[i];

        setCurrentPage(loadedProductsMap.size + 1);
        setProgressStatus(`Đang tải sản phẩm ${loadedProductsMap.size + 1}/${total}...`);
        setCurrentCollectionProgress(`${loadedProductsMap.size + 1}/${total}`);

        try {
          const res = await fetch(`/api/bigcommerce/proxy?url=${encodeURIComponent(productUrl)}`);
          const data = await res.json();

          if (res.status === 429 || data.rateLimited) {
            addLog(`[BigCommerce] Rate limit tại sản phẩm ${i + 1}. Chờ 4 giây...`);
            await sleep(4000);
            currentIndex--; // Retry
            continue;
          }

          if (res.status === 403 || data.blocked) {
            addLog(`[BigCommerce] Bỏ qua sản phẩm ${i + 1}: Trang bị chặn (403).`);
            errorCount++;
            continue;
          }

          if (!res.ok || data.error || !data.product) {
            addLog(`[BigCommerce] Bỏ qua sản phẩm ${i + 1}: ${data.error || 'Không có dữ liệu JSON-LD'}`);
            errorCount++;
            continue;
          }

          const product = data.product as ShopifyProduct;
          const bcCurrency = (data.product as unknown as Record<string, string>)._currency || detectCurrencyFromUrl(productUrl) || 'USD';
          let bcRate = 1.0;
          if (effectiveTargetCurrency !== 'ORIGINAL') {
            if (bcCurrency === effectiveTargetCurrency) {
              bcRate = 1.0;
            } else {
              const pairKey = `${bcCurrency}->${effectiveTargetCurrency}`;
              if (sessionWiseRates.has(pairKey)) {
                bcRate = sessionWiseRates.get(pairKey)!;
              } else {
                bcRate = await fetchLiveWiseRate(bcCurrency, effectiveTargetCurrency);
                sessionWiseRates.set(pairKey, bcRate);
                addLog(`⚡ [Tỷ giá Wise] 1 ${bcCurrency} = ${bcRate} ${effectiveTargetCurrency} (wise.com)`);
              }
            }
          }
          product._sourceCurrency = bcCurrency;
          product._targetCurrency = effectiveTargetCurrency;
          product._exchangeRate = bcRate;
          product._originalPrice = product.variants?.[0]?.price || '0';

          const key = String(product.id || product.handle);
          loadedProductsMap.set(key, product);
          successCount++;

          // Real-time UI update: immediately show product in table with its collection
          setProducts(Array.from(loadedProductsMap.values()));

          // Dynamically add newly discovered collection(s) to collections state
          if (product.collections && product.collections.length > 0) {
            setDiscoveredCollections((prev) => {
              const existingTitles = new Set(prev.map((c) => c.title.toLowerCase()));
              const newItems: ShopifyCollection[] = [];
              for (const catName of product.collections!) {
                if (!existingTitles.has(catName.toLowerCase())) {
                  existingTitles.add(catName.toLowerCase());
                  const slug = catName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
                  newItems.push({
                    id: prev.length + newItems.length + 1,
                    handle: slug || `col-${Date.now()}`,
                    title: catName,
                    published_at: new Date().toISOString(),
                  });
                }
              }
              return newItems.length > 0 ? [...prev, ...newItems] : prev;
            });
          }

          // Live log showing product title and its collection(s)
          const colBadge = product.collections && product.collections.length > 0
            ? ` [Collection: ${product.collections.join(' > ')}]`
            : '';
          addLog(`✓ [BigCommerce] ${loadedProductsMap.size}/${total}: "${product.title.slice(0, 32)}..."${colBadge}`);
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err);
          addLog(`[BigCommerce] Lỗi request sản phẩm ${i + 1}: ${msg}`);
          errorCount++;
        }

        if (requestDelay > 0 && !isStopRequested.current) {
          await sleep(requestDelay);
        }
      }
    });

    await Promise.all(workers);

    const finalList = Array.from(loadedProductsMap.values());
    if (isStopRequested.current) {
      addLog(`[BigCommerce] Đã dừng. Tổng cào được: ${finalList.length} sản phẩm kèm Collection.`);
      setProgressStatus('Đã dừng.');
    } else {
      addLog(`[BigCommerce] Hoàn tất! ${finalList.length} sản phẩm kèm Collection, ${errorCount} lỗi.`);
      setProgressStatus(`Hoàn thành BigCommerce! ${finalList.length} sản phẩm.`);
    }
    setIsCrawling(false);
  };

  const wooRequest = async (params: Record<string, string>) => {
    for (let attempt = 0; attempt < 3; attempt++) {
      const response = await fetch(`/api/woocommerce?${new URLSearchParams({ url: urlInput, ...params })}`, { signal: AbortSignal.timeout(60000) });
      const data = await response.json();
      if (response.ok) return data;
      if ((response.status === 429 || response.status >= 500) && attempt < 2 && !isStopRequested.current) {
        addLog(`[WooCommerce] HTTP ${response.status}, thử lại sau ${2 ** (attempt + 1)} giây...`);
        await sleep(1000 * 2 ** (attempt + 1));
        continue;
      }
      throw new Error(data.error || `WooCommerce HTTP ${response.status}`);
    }
    throw new Error('Không đọc được dữ liệu WooCommerce.');
  };

  const scanWooCategories = async () => {
    const found: ShopifyCollection[] = [];
    let page = 1;
    while (true) {
      const data = await wooRequest({ action: 'categories', page: String(page++) });
      found.push(...data.collections);
      if (!data.hasMore) break;
    }
    setDiscoveredCollections(found);
    setCollections(found);
    if (parsedUrl.type === 'collection' && parsedUrl.collectionHandle && found.some((c) => c.handle === parsedUrl.collectionHandle)) {
      setSelectedCollectionHandles([parsedUrl.collectionHandle]);
    } else {
      setSelectedCollectionHandles(found.map((c) => c.handle));
    }
    return found;
  };

  const handleStartWooCrawl = async () => {
    if (!parsedUrl.isValid) return;
    if (collectionMode === 'custom' && !selectedCollectionHandles.length) {
      alert(t('alert.select_one_collection'));
      return;
    }
    setIsCrawling(true);
    isStopRequested.current = false;
    setProducts([]); setFailedUrls([]); setCollections([]); setLogs([]);
    setCurrentPage(0); setCurrentCollectionProgress(''); setActiveTab('products');
    const loaded = new Map<string, ShopifyProduct>();
    const failed: FailedUrlItem[] = [];
    const rates = new Map<string, number>();
    let fatalError = '';
    let categoryList: ShopifyCollection[] = collectionMode === 'custom' ? [...discoveredCollections] : [];
    try {
      addLog(`[WooCommerce] Bắt đầu cào store ${urlInput}`);
      if (fetchCollectionsAlso && collectionMode === 'all') {
        try { categoryList = await scanWooCategories(); }
        catch (error) { addLog(`[WooCommerce] Không tải được danh mục: ${error instanceof Error ? error.message : String(error)}`); }
      }
      let page = 1;
      let processed = 0;
      const limit = typeof maxProductsLimit === 'number' ? maxProductsLimit : Infinity;
      const visited = new Set<string>();
      const loadProduct = async (item: { id?: number; url: string; title?: string }, source = 'store-api') => {
        if (visited.has(item.url) || isStopRequested.current || processed >= limit) return;
        visited.add(item.url);
        processed++;
        setCurrentCollectionProgress(`${processed}`);
        setProgressStatus(`[WooCommerce] Đang tải sản phẩm ${processed}...`);
        try {
          const detail = await wooRequest({ action: 'product', ...(item.id ? { id: String(item.id) } : {}), productUrl: item.url, source });
          if (isStopRequested.current) return;
          const product = detail.product as ShopifyProduct;
          if (source === 'html' && collectionMode === 'custom') {
            const selectedTitles = discoveredCollections.filter((c) => selectedCollectionHandles.includes(c.handle)).map((c) => c.title);
            if (selectedTitles.length > 0 && !product.collections?.some((title) => selectedTitles.includes(title))) return;
          }
          const currency = product._sourceCurrency || 'USD';
          const pair = `${currency}->${effectiveTargetCurrency}`;
          let rate = 1;
          if (effectiveTargetCurrency !== 'ORIGINAL' && currency !== effectiveTargetCurrency) {
            rate = rates.get(pair) || await fetchLiveWiseRate(currency, effectiveTargetCurrency);
            rates.set(pair, rate);
          }
          product._exchangeRate = rate;
          product._targetCurrency = effectiveTargetCurrency;
          product._originalPrice = product.variants[0]?.price;
          const custom = exportConfig.targetCollection?.trim();
          if (custom) product.collections = Array.from(new Set([...(product.collections || []), custom]));
          loaded.set(String(product.id), product);
          setProducts(Array.from(loaded.values()));
          addLog(`✓ [WooCommerce] ${processed}: ${product.title} (${product.variants.length} biến thể, ${product.images.length} ảnh)`);
        } catch (error) {
          const reason = error instanceof Error ? error.message : String(error);
          failed.push({ index: processed, url: item.url, reason });
          setFailedUrls([...failed]);
          addLog(`[WooCommerce] Bỏ qua ${item.title || item.url}: ${reason}`);
        }
        if (requestDelay && !isStopRequested.current) await sleep(requestDelay);
      };
      const wooCategoryParam = collectionMode === 'custom'
        ? selectedCollectionHandles
          .map((handle) => {
            const matched = discoveredCollections.find((c) => c.handle === handle);
            return matched && /^\d+$/.test(String(matched.id)) ? String(matched.id) : handle;
          })
          .join(',')
        : '';
      try {
        while (!isStopRequested.current && processed < limit) {
          setProgressStatus(`[WooCommerce] Đang tải trang ${page}...`);
          const data = await wooRequest({ action: 'catalog', page: String(page), ...(wooCategoryParam ? { category: wooCategoryParam } : {}) });
          const batch = data.products as { id: number; url: string; title: string }[];
          if (!batch.length) break;
          setCurrentPage(page);
          for (const item of batch) await loadProduct(item);
          if (!data.hasMore) break;
          page++;
        }
      } catch (error) {
        // Keep successfully loaded API products when a later page fails; fallback discovery deduplicates URLs.
        addLog(`[WooCommerce] Chuyển sang sitemap/trang sản phẩm: ${error instanceof Error ? error.message : String(error)}`);
        const queue: (string | undefined)[] = [collectionMode === 'custom' && parsedUrl.type === 'collection' ? urlInput : undefined];
        const seenPages = new Set<string>();
        let triedShop = false;
        let discoveryErrors = 0;
        while (queue.length && !isStopRequested.current && processed < limit) {
          const path = queue.shift();
          if (path && seenPages.has(path)) continue;
          if (path) seenPages.add(path);
          try {
            const discovery = await wooRequest({ action: 'discover', ...(path ? { path } : {}) });
            queue.push(...discovery.sitemaps, ...discovery.next);
            for (const url of discovery.products as string[]) await loadProduct({ url }, 'html');
            setCurrentPage(seenPages.size);
            if (!queue.length && !visited.size && !triedShop) {
              triedShop = true;
              queue.push(new URL('shop/', `${urlInput.replace(/\/+$/, '')}/`).href);
            }
          } catch (error) {
            discoveryErrors++;
            addLog(`[WooCommerce] Không đọc được sitemap ${path || urlInput}: ${error instanceof Error ? error.message : String(error)}`);
          }
        }
        if (discoveryErrors) throw new Error(`${discoveryErrors} trang sitemap không tải được; kết quả có thể chưa đầy đủ.`);
        if (!visited.size && !isStopRequested.current) throw new Error('Không tìm thấy sản phẩm công khai qua API, sitemap hoặc trang shop.');
      }
    } catch (error) {
      fatalError = error instanceof Error ? error.message : String(error);
      addLog(`[WooCommerce] Lỗi: ${fatalError}`);
    } finally {
      // Include discovered product categories even when category scanning was disabled/unavailable.
      const titles = new Set(Array.from(loaded.values()).flatMap((p) => p.collections || []));
      for (const title of Array.from(titles)) {
        if (!categoryList.some((c) => c.title === title)) categoryList.push({ id: `woo-category-${title}`, title, handle: title.toLowerCase().replace(/[^a-z0-9]+/g, '-') });
      }
      setDiscoveredCollections(categoryList);
      setCollections(categoryList);
      const status = fatalError ? `Lỗi: ${fatalError}` : isStopRequested.current ? 'Đã dừng' : 'Hoàn tất';
      setProgressStatus(`[WooCommerce] ${status}. ${loaded.size} sản phẩm, ${failed.length} lỗi.`);
      addLog(`[WooCommerce] ${status}. ${loaded.size} sản phẩm, ${failed.length} lỗi.`);
      setIsCrawling(false);
    }
  };

  const handleStartCustomCrawl = async () => {
    if (!parsedUrl.isValid || invalidFondmartRange) return;
    setIsCrawling(true);
    isStopRequested.current = false;
    setProducts([]);
    setFailedUrls([]);
    setCollections([]);
    setLogs([]);
    setCurrentPage(0);
    setCurrentCollectionProgress('');
    setActiveTab('products');

    const loaded = new Map<string, ShopifyProduct>();
    const failed: FailedUrlItem[] = [];
    const rates = new Map<string, number>();
    const categoryList: ShopifyCollection[] = [];
    let fatalError = '';

    try {
      const startFromCategoryPage = collectionMode === 'custom';
      const fondmartCategory = startFromCategoryPage && isFondmartUrl(urlInput);
      addLog(`[Custom Web] Bắt đầu cào ${startFromCategoryPage ? `trang danh mục ${urlInput}` : `toàn bộ store ${parsedUrl.baseUrl}`}...`);

      const range = fondmartCategory ? fondmartRange : null;
      const listingUrl = range ? new URL(/^https?:\/\//i.test(urlInput.trim()) ? urlInput.trim() : `https://${urlInput.trim()}`) : null;
      const queue: (string | undefined)[] = [
        range && listingUrl ? fondmartPageUrl(listingUrl, range.start) : startFromCategoryPage ? urlInput : undefined,
      ];
      if (range) addLog(`[FondMart] Phạm vi: trang ${range.start} – ${range.end ?? 'cuối'}.`);
      const seenPages = new Set<string>();
      const visitedProducts = new Set<string>();
      const limit = typeof maxProductsLimit === 'number' ? maxProductsLimit : Infinity;
      let processed = 0;
      let fondmartTotalPages: number | undefined;

      while (queue.length > 0 && !isStopRequested.current && processed < limit) {
        const path = queue.shift();
        if (path && seenPages.has(path)) continue;
        if (path) seenPages.add(path);

        const requestedPage = range && path ? fondmartPageNumber(new URL(path, parsedUrl.baseUrl)) : undefined;
        if (range && requestedPage !== undefined && (requestedPage < range.start || (range.end !== undefined && requestedPage > range.end))) break;
        setProgressStatus(`[Custom Web] Đang quét ${path ? `trang ${requestedPage ?? seenPages.size}` : 'sitemap/trang chủ'}...`);
        const discRes = await fetch(
          `/api/custom?${new URLSearchParams({ url: urlInput, action: 'discover', ...(path ? { path } : {}) })}`,
          { signal: AbortSignal.timeout(30000) }
        );
        const discData = await discRes.json();
        if (!discRes.ok) {
          throw new Error(discData.error || `Không quét được ${path || urlInput} (HTTP ${discRes.status})`);
        }

        if (typeof discData.warning === 'string') {
          fatalError = discData.warning;
          addLog(`[Custom Web] ${discData.warning}`);
        }
        if (Array.isArray(discData.sitemaps)) queue.push(...discData.sitemaps);
        if (Array.isArray(discData.next)) queue.push(...discData.next);
        setCurrentPage(seenPages.size || 1);

        const productLinks = Array.isArray(discData.products) ? (discData.products as string[]) : [];
        let pageLabel = '';
        if (fondmartCategory) {
          const currentUrl = new URL(path || urlInput, parsedUrl.baseUrl);
          const page = typeof discData.pagination?.current === 'number' ? discData.pagination.current : fondmartPageNumber(currentUrl);
          if (requestedPage !== undefined && page !== requestedPage) {
            throw new Error(`FondMart: Yêu cầu trang ${requestedPage} nhưng nhận trang ${page}.`);
          }
          const total = discData.pagination?.total;
          if (Number.isSafeInteger(total) && total > 0) fondmartTotalPages = total;
          if (fondmartTotalPages !== undefined && page > fondmartTotalPages) {
            throw new Error(`FondMart: Trang ${page} vượt quá tổng số ${fondmartTotalPages} trang.`);
          }
          assertFondmartPageProgress(productLinks, visitedProducts, page);
          // Some SSR responses omit pagination markup; retain the last observed total.
          if (range && !canAdvanceFondmartPage(page, range, fondmartTotalPages)) {
            queue.length = 0;
          } else if (fondmartTotalPages !== undefined && page < fondmartTotalPages && !queue.length && productLinks.length) {
            queue.push(nextFondmartPage(currentUrl));
          }
          if (range?.end !== undefined && page < range.end && fondmartTotalPages === undefined && !queue.length) {
            fatalError = `FondMart: Không xác minh được trang tiếp theo sau trang ${page}; chưa xác nhận đã quét hết phạm vi yêu cầu.`;
          }
          pageLabel = `trang ${page}${fondmartTotalPages !== undefined ? `/${fondmartTotalPages}` : ''}`;
          setCurrentPage(page);
          addLog(`[FondMart] ${pageLabel}: ${productLinks.length} link sản phẩm, ${productLinks.filter(link => !visitedProducts.has(link)).length} mới.`);
        }
        for (const productUrl of productLinks) {
          if (visitedProducts.has(productUrl) || isStopRequested.current || processed >= limit) continue;
          visitedProducts.add(productUrl);
          processed++;
          setCurrentCollectionProgress(`${processed}`);
          setProgressStatus(`[Custom Web] Đang tải sản phẩm ${processed}${pageLabel ? ` (${pageLabel})` : ''}...`);

          try {
            const prodRes = await fetch(
              `/api/custom?${new URLSearchParams({ url: urlInput, action: 'product', productUrl })}`,
              { signal: AbortSignal.timeout(30000) }
            );
            const prodData = await prodRes.json();
            if (!prodRes.ok || !prodData.product) {
              throw new Error(prodData.error || `HTTP ${prodRes.status}`);
            }
            if (isStopRequested.current) break;

            const product = prodData.product as ShopifyProduct & { _currency?: string };
            const currency = product._currency || product._sourceCurrency || 'USD';
            const pair = `${currency}->${effectiveTargetCurrency}`;
            let rate = 1;
            if (effectiveTargetCurrency !== 'ORIGINAL' && currency !== effectiveTargetCurrency) {
              rate = rates.get(pair) || await fetchLiveWiseRate(currency, effectiveTargetCurrency);
              rates.set(pair, rate);
            }
            product._exchangeRate = rate;
            product._targetCurrency = effectiveTargetCurrency;
            product._originalPrice = product.variants[0]?.price;

            const custom = exportConfig.targetCollection?.trim();
            if (custom) product.collections = Array.from(new Set([...(product.collections || []), custom]));

            loaded.set(String(product.id || productUrl), product);
            setProducts(Array.from(loaded.values()));
            addLog(`✓ [Custom Web] ${processed}: ${product.title} (${product.variants.length} biến thể, ${product.images.length} ảnh)`);
          } catch (err) {
            const reason = err instanceof Error ? err.message : String(err);
            failed.push({ index: processed, url: productUrl, reason });
            setFailedUrls([...failed]);
            addLog(`[Custom Web] Bỏ qua ${productUrl}: ${reason}`);
          }

          if (requestDelay && !isStopRequested.current) await sleep(requestDelay);
        }
      }

      if (!visitedProducts.size && !isStopRequested.current) {
        throw new Error('Không tìm thấy link sản phẩm nào từ sitemap hoặc trang đã nhập.');
      }
    } catch (error) {
      fatalError = error instanceof Error ? error.message : String(error);
      addLog(`[Custom Web] Lỗi: ${fatalError}`);
    } finally {
      const titles = new Set(Array.from(loaded.values()).flatMap((p) => p.collections || []));
      for (const title of Array.from(titles)) {
        if (!categoryList.some((c) => c.title === title)) {
          categoryList.push({
            id: `custom-category-${title}`,
            title,
            handle: title.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
          });
        }
      }
      setDiscoveredCollections(categoryList);
      setCollections(categoryList);
      const status = fatalError ? `Lỗi: ${fatalError}` : isStopRequested.current ? 'Đã dừng' : 'Hoàn tất';
      setProgressStatus(`[Custom Web] ${status}. ${loaded.size} sản phẩm, ${failed.length} lỗi.`);
      addLog(`[Custom Web] ${status}. ${loaded.size} sản phẩm, ${failed.length} lỗi.`);
      setIsCrawling(false);
    }
  };

  // Scan Store Collections
  const handleScanCollections = async () => {
    if (!parsedUrl.isValid) {
      alert(parsedUrl.errorMessage || t('alert.invalid_url'));
      return;
    }

    if (detectedPlatform === 'woocommerce') {
      setIsScanningCollections(true);
      try {
        const found = await scanWooCategories();
        addLog(`[WooCommerce] Đã tìm thấy ${found.length} danh mục.`);
      } catch (error) {
        addLog(`[WooCommerce] ${error instanceof Error ? error.message : String(error)}`);
      } finally { setIsScanningCollections(false); }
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
        alert(t('alert.no_collections_found'));
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      addLog(`Lỗi khi quét Collections: ${msg}`);
      alert(t('alert.collections_fetch_failed', { msg }));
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
      alert(parsedUrl.errorMessage || t('alert.invalid_url'));
      return;
    }

    if (collectionMode === 'custom' && selectedCollectionHandles.length === 0) {
      alert(t('alert.select_one_collection'));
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

    // Probe store currency and fetch live Wise rate if needed
    let storeCurrency = 'USD';
    let storeWiseRate = 1.0;
    try {
      storeCurrency = await probeStoreCurrency(baseUrl);
      if (effectiveTargetCurrency !== 'ORIGINAL' && storeCurrency !== effectiveTargetCurrency) {
        storeWiseRate = await fetchLiveWiseRate(storeCurrency, effectiveTargetCurrency);
        addLog(`⚡ [Tỷ giá Wise] Store: ${storeCurrency} → Đích: ${effectiveTargetCurrency} | 1 ${storeCurrency} = ${storeWiseRate} ${effectiveTargetCurrency} (wise.com)`);
      }
    } catch {
      // Ignore
    }

    try {
      if (collectionMode === 'custom') {
        let knownCols = [...discoveredCollections];
        if (knownCols.length === 0) {
          try {
            addLog(`Đang tự động đồng bộ danh sách tiêu đề Bộ sưu tập từ ${storeDomain}...`);
            const colUrl = buildCollectionsEndpoint(baseUrl, 1, 250);
            const res = await fetch(`/api/shopify/proxy?url=${encodeURIComponent(colUrl)}`);
            const data = await res.json();
            if (data.collections && Array.isArray(data.collections) && data.collections.length > 0) {
              knownCols = data.collections;
              setDiscoveredCollections(data.collections);
              setCollections(data.collections);
              addLog(`✓ Đã tự động nhận diện ${data.collections.length} Collections có tiêu đề chính xác!`);
            }
          } catch {
            // Ignore if store blocks /collections.json
          }
        }

        const selectedCols = selectedCollectionHandles.map((handle) => {
          const match = knownCols.find((c) => c.handle.toLowerCase() === handle.toLowerCase());
          if (match) return match;
          const readableTitle = handle
            .split(/[-_]+/)
            .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
            .join(' ');
          return { id: handle, handle, title: readableTitle } as ShopifyCollection;
        });

        addLog(`Bắt đầu cào ${selectedCols.length} Bộ sưu tập đã chọn từ ${storeDomain}...`);

        for (let colIdx = 0; colIdx < selectedCols.length; colIdx++) {
          if (isStopRequested.current) break;

          const col = selectedCols[colIdx];
          const colTitle = (col.title || col.handle).trim();
          setCurrentCollectionProgress(`[${colIdx + 1}/${selectedCols.length}] ${colTitle}`);
          addLog(`[${colIdx + 1}/${selectedCols.length}] Đang cào Collection: "${colTitle}" (/collections/${col.handle})...`);

          let page = 1;
          let hasMoreInCol = true;
          const limitPerPage = 250;

          while (hasMoreInCol && !isStopRequested.current) {
            setCurrentPage(page);
            setProgressStatus(`Đang tải trang ${page} của "${colTitle}"...`);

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
              alert(t('alert.cloudflare_blocked'));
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
                  if (!existing.collections.some((c) => c.trim().toLowerCase() === colTitle.toLowerCase())) {
                    existing.collections.push(colTitle);
                  }
                } else {
                  prod.collections = [colTitle];
                  prod._sourceCurrency = storeCurrency;
                  prod._targetCurrency = effectiveTargetCurrency;
                  prod._exchangeRate = storeWiseRate;
                  prod._originalPrice = prod.variants?.[0]?.price || '0';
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
          setProgressStatus('Đang quét danh sách Bộ sưu tập...');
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
            alert(t('alert.cloudflare_blocked'));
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
              if (!prod.collections || prod.collections.length === 0) {
                if (prod.product_type && prod.product_type.trim()) {
                  prod.collections = [prod.product_type.trim()];
                } else if (collectionHandle) {
                  prod.collections = [collectionHandle];
                } else {
                  prod.collections = ['All'];
                }
              }
              prod._sourceCurrency = storeCurrency;
              prod._targetCurrency = effectiveTargetCurrency;
              prod._exchangeRate = storeWiseRate;
              prod._originalPrice = prod.variants?.[0]?.price || '0';
              loadedProductsMap.set(key, prod);

              // Dynamically register collection if not 'All'
              if (prod.collections && prod.collections.length > 0 && !prod.collections.includes('All')) {
                setDiscoveredCollections((prev) => {
                  const existingTitles = new Set(prev.map((c) => c.title.toLowerCase()));
                  const newItems: ShopifyCollection[] = [];
                  for (const catName of prod.collections!) {
                    if (!existingTitles.has(catName.toLowerCase())) {
                      existingTitles.add(catName.toLowerCase());
                      const slug = catName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
                      newItems.push({
                        id: prev.length + newItems.length + 1,
                        handle: slug || `col-${Date.now()}`,
                        title: catName,
                        published_at: new Date().toISOString(),
                      });
                    }
                  }
                  return newItems.length > 0 ? [...prev, ...newItems] : prev;
                });
              }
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
        addLog(`Hoàn tất cào dữ liệu từ ${storeDomain}! Tổng: ${finalList.length} sản phẩm.`);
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

  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setProductUrlsText((prev) => (prev ? `${prev}\n${text.trim()}` : text.trim()));
      }
    } catch {
      alert('Không thể đọc Clipboard. Vui lòng dán thủ công bằng Ctrl+V hoặc Cmd+V.');
    }
  };

  const handleLoadSampleUrls = () => {
    const samples = [
      'https://allbirds.co.uk/products/mens-tree-runners',
      'https://allbirds.com/products/mens-tree-dasher-2',
      'https://www.thejollychristmasshop.com/department-56-national-lampoon-s-christmas-vacation-village-clark-don-t-provoke-them-figure-6013594/',
    ].join('\n');
    setProductUrlsText(samples);
    setTargetMarket('US');
  };

  // ─── Batch Product URLs Crawl ──────────────────────────────────────────────
  const handleStartUrlsCrawl = async () => {
    if (parsedUrlsData.valid.length === 0) {
      alert(t('button.start_urls_empty'));
      return;
    }

    setIsCrawling(true);
    isStopRequested.current = false;
    setProducts([]);
    setFailedUrls([]);
    setLogs([]);
    setCurrentPage(0);
    setCurrentCollectionProgress('');
    setActiveTab('products');

    const totalToCrawl = typeof maxProductsLimit === 'number'
      ? Math.min(maxProductsLimit, parsedUrlsData.valid.length)
      : parsedUrlsData.valid.length;

    const failedUrlsList: FailedUrlItem[] = [];

    // Check if user entered invalid URL lines and track them immediately
    if (parsedUrlsData.invalid.length > 0) {
      addLog(`[Cảnh báo] Bỏ qua ${parsedUrlsData.invalid.length} dòng không phải URL hợp lệ.`);
      parsedUrlsData.invalid.forEach((inv, invIdx) => {
        failedUrlsList.push({
          index: totalToCrawl + invIdx + 1,
          url: inv,
          reason: 'Định dạng URL không hợp lệ (thiếu http/https hoặc tên miền)',
        });
      });
      setFailedUrls([...failedUrlsList]);
    }

    addLog(`Bắt đầu cào ${totalToCrawl} sản phẩm từ danh sách link...`);
    if (effectiveTargetCurrency !== 'ORIGINAL') {
      addLog(`[Quy đổi tiền tệ mục tiêu] Tự động cập nhật tỷ giá trực tiếp từ Wise (wise.com) sang ${effectiveTargetCurrency} cho từng sản phẩm.`);
    }

    const loadedProductsMap = new Map<string, ShopifyProduct>();
    const sessionWiseRates = new Map<string, number>();
    let errorCount = 0;

    for (let i = 0; i < totalToCrawl; i++) {
      if (isStopRequested.current) break;

      const item = parsedUrlsData.valid[i];
      const currentIdx = i + 1;
      setCurrentPage(currentIdx);
      setProgressStatus(`Đang tải sản phẩm ${currentIdx}/${totalToCrawl}...`);
      setCurrentCollectionProgress(`${currentIdx}/${totalToCrawl}`);

      // 0. Fast-skip unsupported non-Shopify marketplaces or platforms (Shopee, Lazada, Amazon, TikTok, etc.)
      if (item.isUnsupportedPlatform) {
        const reasonText = `Không thuộc nền tảng Shopify (Link ${item.unsupportedPlatformName || 'bên thứ ba'} - sàn TMĐT / mạng xã hội không hỗ trợ)`;
        failedUrlsList.push({
          index: currentIdx,
          url: item.normalizedUrl,
          reason: reasonText,
        });
        setFailedUrls([...failedUrlsList]);
        addLog(`⚠️ [Bỏ qua ${currentIdx}/${totalToCrawl}] ${item.normalizedUrl} — ${reasonText}`);
        errorCount++;
        continue;
      }

      let failureReason = '';

      try {
        let product: ShopifyProduct | null = null;
        let detectedCurrency = 'USD';

        // Detect currency from URL pattern (domain, subdomains, path, query param)
        const urlCurrency = detectCurrencyFromUrl(item.normalizedUrl);
        if (urlCurrency !== 'USD') {
          detectedCurrency = urlCurrency;
        } else if (item.isShopifyPattern) {
          try {
            const probed = await probeStoreCurrency(item.baseUrl);
            if (probed) detectedCurrency = probed;
          } catch {
            // Non-blocking probe
          }
        }

        if (!product && isFondmartUrl(item.normalizedUrl)) {
          const response = await fetch(`/api/custom?${new URLSearchParams({ url: item.normalizedUrl, action: 'product' })}`, { signal: AbortSignal.timeout(30000) });
          const data = await response.json();
          if (!response.ok || !data.product) throw new Error(data.error || 'Không đọc được sản phẩm FondMart.');
          product = data.product as ShopifyProduct;
          detectedCurrency = data.product._currency || 'USD';
        }

        if (!product && /\/product\//i.test(new URL(item.normalizedUrl).pathname)) {
          const response = await fetch(`/api/woocommerce?${new URLSearchParams({ url: item.normalizedUrl, action: 'product' })}`, { signal: AbortSignal.timeout(60000) });
          const data = await response.json();
          if (!response.ok || !data.product) throw new Error(data.error || 'Không đọc được sản phẩm WooCommerce.');
          product = data.product as ShopifyProduct;
          detectedCurrency = product._sourceCurrency || 'USD';
        }

        if (!product && !item.isShopifyPattern) {
          const probe = await fetch(`/api/woocommerce?${new URLSearchParams({ url: item.baseUrl, action: 'probe' })}`, { signal: AbortSignal.timeout(60000) });
          const result = await probe.json().catch(() => ({}));
          if (probe.ok && result.isWooCommerce) {
            const response = await fetch(`/api/woocommerce?${new URLSearchParams({ url: item.normalizedUrl, action: 'product' })}`, { signal: AbortSignal.timeout(60000) });
            const data = await response.json();
            if (!response.ok || !data.product) throw new Error(data.error || 'Không đọc được biến thể WooCommerce.');
            product = data.product as ShopifyProduct;
            detectedCurrency = product._sourceCurrency || 'USD';
          }
        }

        // 1. If not a standard Shopify product URL (/products/<handle>), attempt fast HTML/JSON-LD probe
        if (!product && (!item.isShopifyPattern || !item.handle)) {
          try {
            const bcRes = await fetch(`/api/bigcommerce/proxy?url=${encodeURIComponent(item.normalizedUrl)}`, {
              signal: AbortSignal.timeout(4000),
            });
            if (bcRes.ok) {
              const bcData = await bcRes.json();
              if (bcData.product) {
                product = bcData.product as ShopifyProduct;
                if (bcData.product._currency) {
                  detectedCurrency = bcData.product._currency;
                }
              }
            }
          } catch {
            // Non-blocking
          }

          if (!product) {
            try {
              const customRes = await fetch(
                `/api/custom?${new URLSearchParams({ url: item.normalizedUrl, action: 'product' })}`,
                { signal: AbortSignal.timeout(15000) }
              );
              if (customRes.ok) {
                const customData = await customRes.json();
                if (customData.product) {
                  product = customData.product as ShopifyProduct;
                  if (customData.product._currency) {
                    detectedCurrency = customData.product._currency;
                  }
                }
              }
            } catch {
              // Non-blocking
            }
          }

          if (!product) {
            const reasonText = 'Không thuộc nền tảng Shopify (URL không có cấu trúc /products/{handle})';
            failedUrlsList.push({
              index: currentIdx,
              url: item.normalizedUrl,
              reason: reasonText,
            });
            setFailedUrls([...failedUrlsList]);
            addLog(`⚠️ [Bỏ qua ${currentIdx}/${totalToCrawl}] ${item.normalizedUrl} — ${reasonText}`);
            errorCount++;
            continue;
          }
        }

        // 2. Standard Shopify product URL: try Shopify public JSON endpoint (/products/<handle>.json)
        if (item.isShopifyPattern && item.handle && !product) {
          const shopifyJsonUrl = `${item.baseUrl}/products/${item.handle}.json`;
          try {
            const res = await fetch(`/api/shopify/proxy?url=${encodeURIComponent(shopifyJsonUrl)}`, {
              signal: AbortSignal.timeout(6000),
            });
            if (res.ok) {
              const data = await res.json();
              if (data.product) {
                product = data.product as ShopifyProduct;
              }
            } else if (res.status === 404) {
              failureReason = 'Không tìm thấy sản phẩm trên Shopify (HTTP 404 Not Found - Có thể không thuộc Shopify hoặc đã bị xóa)';
            } else if (res.status === 403) {
              failureReason = 'Bị chặn bởi bảo vệ store (HTTP 403 Forbidden / Cloudflare)';
            } else if (res.status === 400) {
              failureReason = 'Trang web không hỗ trợ Shopify JSON API (Store không thuộc Shopify hoặc đã ẩn API)';
            } else {
              failureReason = `Lỗi từ store (Mã phản hồi HTTP ${res.status})`;
            }
          } catch (fetchErr) {
            failureReason = `Không thể kết nối đến Shopify store (${fetchErr instanceof Error ? fetchErr.message : String(fetchErr)})`;
          }
        }

        // 3. Fallback to HTML JSON-LD proxy if Shopify endpoint failed
        if (!product) {
          try {
            const bcRes = await fetch(`/api/bigcommerce/proxy?url=${encodeURIComponent(item.normalizedUrl)}`, {
              signal: AbortSignal.timeout(4000),
            });
            if (bcRes.ok) {
              const bcData = await bcRes.json();
              if (bcData.product) {
                product = bcData.product as ShopifyProduct;
                if (bcData.product._currency) {
                  detectedCurrency = bcData.product._currency;
                }
              }
            }
          } catch {
            // Ignore fallback error
          }
        }

        if (!product) {
          const reasonText = failureReason || 'Không thuộc nền tảng Shopify hoặc không tìm thấy dữ liệu sản phẩm';
          failedUrlsList.push({
            index: currentIdx,
            url: item.normalizedUrl,
            reason: reasonText,
          });
          setFailedUrls([...failedUrlsList]);
          addLog(`⚠️ [Bỏ qua lỗi ${currentIdx}/${totalToCrawl}] ${item.normalizedUrl} — ${reasonText}`);
          errorCount++;
          continue;
        }

        // Attach collection if present in URL
        if (item.collectionHandle) {
          const formattedCol = item.collectionHandle
            .split(/[-_]+/)
            .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
            .join(' ');
          if (!product.collections) {
            product.collections = [formattedCol];
          } else if (!product.collections.includes(formattedCol)) {
            product.collections.push(formattedCol);
          }
        }

        // Attach custom collection if user specified one
        if (exportConfig.targetCollection?.trim()) {
          const customCol = exportConfig.targetCollection.trim();
          if (!product.collections) {
            product.collections = [customCol];
          } else if (!product.collections.includes(customCol)) {
            product.collections.push(customCol);
          }
        }

        // Calculate product-specific live exchange rate from Wise
        const productTargetCurrency = effectiveTargetCurrency;
        let productRate = 1.0;
        if (productTargetCurrency !== 'ORIGINAL') {
          if (detectedCurrency === productTargetCurrency) {
            productRate = 1.0;
          } else {
            const pairKey = `${detectedCurrency}->${productTargetCurrency}`;
            if (sessionWiseRates.has(pairKey)) {
              productRate = sessionWiseRates.get(pairKey)!;
            } else {
              productRate = await fetchLiveWiseRate(detectedCurrency, productTargetCurrency);
              sessionWiseRates.set(pairKey, productRate);
              addLog(`⚡ [Tỷ giá Wise] 1 ${detectedCurrency} = ${productRate} ${productTargetCurrency} (wise.com)`);
            }
          }
        }

        // Save original and converted pricing metadata
        const rawOrigPrice = product.variants?.[0]?.price || '0';
        product._sourceCurrency = detectedCurrency;
        product._targetCurrency = productTargetCurrency;
        product._originalPrice = rawOrigPrice;
        product._exchangeRate = productRate;

        const key = String(product.id || product.handle || `prod-${currentIdx}`);
        loadedProductsMap.set(key, product);

        // Real-time update into UI table
        setProducts(Array.from(loadedProductsMap.values()));

        // Dynamically add collections to state if any
        if (product.collections && product.collections.length > 0) {
          setDiscoveredCollections((prev) => {
            const existingTitles = new Set(prev.map((c) => c.title.toLowerCase()));
            const newCols: ShopifyCollection[] = [];
            for (const cTitle of product.collections!) {
              if (!existingTitles.has(cTitle.toLowerCase())) {
                existingTitles.add(cTitle.toLowerCase());
                newCols.push({
                  id: prev.length + newCols.length + 1,
                  handle: cTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
                  title: cTitle,
                  published_at: new Date().toISOString(),
                });
              }
            }
            return newCols.length > 0 ? [...prev, ...newCols] : prev;
          });
        }

        const priceDisplay = formatCurrencyPrice(
          rawOrigPrice,
          productTargetCurrency,
          productRate,
          exportConfig.priceMultiplier,
          detectedCurrency,
          priceAdjustment
        );

        const rateNotice = (productTargetCurrency !== 'ORIGINAL' && detectedCurrency !== productTargetCurrency)
          ? ` [Wise: 1 ${detectedCurrency} = ${productRate} ${productTargetCurrency}]`
          : ` [${detectedCurrency}]`;
        addLog(`✓ [${currentIdx}/${totalToCrawl}] "${product.title.slice(0, 32)}..." — ${priceDisplay}${rateNotice} (${product.variants?.length || 1} biến thể, ${product.images?.length || 0} ảnh)`);

      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        failedUrlsList.push({
          index: currentIdx,
          url: item.normalizedUrl,
          reason: `Lỗi xử lý: ${msg}`,
        });
        setFailedUrls([...failedUrlsList]);
        addLog(`⚠️ [Bỏ qua lỗi ${currentIdx}/${totalToCrawl}] ${item.normalizedUrl} — Lỗi: ${msg}`);
        errorCount++;
      }

      if (requestDelay > 0 && !isStopRequested.current) {
        await sleep(requestDelay);
      }
    }

    const finalList = Array.from(loadedProductsMap.values());
    if (isStopRequested.current) {
      addLog(`Đã dừng cào. Đã lấy được: ${finalList.length} sản phẩm (${failedUrlsList.length} lỗi).`);
      setProgressStatus(`Đã dừng. Thành công: ${finalList.length}, Lỗi: ${failedUrlsList.length}`);
    } else {
      if (failedUrlsList.length > 0) {
        addLog(`⚠️ HOÀN TẤT CÀO! Cào thành công ${finalList.length} sản phẩm | BỎ QUA ${failedUrlsList.length} URL BỊ LỖI.`);
        addLog(`Danh sách URL lỗi: ${failedUrlsList.map((f) => `#${f.index} (${f.url}): ${f.reason}`).join(' | ')}`);
        setProgressStatus(`Hoàn tất! ${finalList.length} thành công, ${failedUrlsList.length} lỗi (đã ghi vào cảnh báo lỗi).`);
      } else {
        addLog(`✓ Hoàn tất! Cào thành công toàn bộ ${finalList.length}/${totalToCrawl} sản phẩm không có lỗi.`);
        setProgressStatus(`Hoàn thành! ${finalList.length} sản phẩm.`);
      }
    }
    setIsCrawling(false);
  };

  const handleCopyFailedUrls = () => {
    if (failedUrls.length === 0) return;
    const text = failedUrls.map((f) => f.url).join('\n');
    navigator.clipboard.writeText(text);
    setIsCopiedFailedUrls(true);
    setTimeout(() => setIsCopiedFailedUrls(false), 2000);
  };

  const handleLoadFailedUrlsToInput = () => {
    if (failedUrls.length === 0) return;
    const text = failedUrls.map((f) => f.url).join('\n');
    setProductUrls(text);
    setInputMode('urls');
    addLog(`Đã tải lại ${failedUrls.length} URL lỗi vào ô nhập liệu để sẵn sàng cào lại.`);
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
    if (invalidCustomPrice) {
      alert(t('settings.custom_price.invalid'));
      return;
    }
    if (products.length === 0) return;
    const csvString = generateShopifyProductCsv(products, { ...exportConfig, priceAdjustment });
    const blob = new Blob([csvString], { type: 'text/csv;charset=utf-8;' });
    const filename = `products_${products.length}_${getStoreIdentifier()}_${Date.now()}.csv`;
    downloadBlob(blob, filename);
    const colNotice = exportConfig.targetCollection?.trim()
      ? ` | Custom Collection: "${exportConfig.targetCollection.trim()}"`
      : '';
    addLog(`Đã tải xuống file CSV sản phẩm: ${filename} (Cột Collection: ${exportConfig.includeCollectionColumn ? 'CÓ' : 'KHÔNG'}${colNotice})`);
  };

  const handleExportCollectionCsv = () => {
    const list = collections.length > 0 ? collections : discoveredCollections;
    if (list.length === 0) {
      alert(t('alert.no_collections_to_export'));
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

  const handleExportSingleCollection = (col: ShopifyCollection) => {
    if (invalidCustomPrice) {
      alert(t('settings.custom_price.invalid'));
      return;
    }
    if (products.length === 0) return;
    const colTitle = col.title || col.handle;
    const colCsv = generateShopifyProductCsvForCollection(products, colTitle, { ...exportConfig, priceAdjustment });
    const blob = new Blob([colCsv], { type: 'text/csv;charset=utf-8;' });
    const filename = `products_${products.length}_${col.handle || 'collection'}_${Date.now()}.csv`;
    downloadBlob(blob, filename);
    addLog(`Đã tải xuống file CSV sản phẩm cho Bộ sưu tập "${colTitle}": ${filename}`);
  };

  const handleExportZip = async () => {
    if (invalidCustomPrice) {
      alert(t('settings.custom_price.invalid'));
      return;
    }
    if (products.length === 0) return;
    const zip = new JSZip();
    const storeId = getStoreIdentifier();

    // 1. Master Products Import CSV (with primary collection in Collection column and all collections in Tags)
    const productCsv = generateShopifyProductCsv(products, { ...exportConfig, priceAdjustment });
    zip.file(`1_shopify_products_tong_hop_${storeId}.csv`, productCsv);

    // 2. Discover all distinct collections present in the scraped products
    const presentCollections = new Set<string>();
    if (exportConfig.targetCollection?.trim()) {
      presentCollections.add(exportConfig.targetCollection.trim());
    }
    for (const p of products) {
      if (p.collections && Array.isArray(p.collections)) {
        for (const c of p.collections) {
          if (c && c.trim()) presentCollections.add(c.trim());
        }
      }
    }

    // 3. Export separate CSV for each collection so user can import directly into individual manual collections
    if (presentCollections.size > 0) {
      const collectionsFolder = zip.folder('collections_import_tung_danh_muc');
      if (collectionsFolder) {
        for (const colName of Array.from(presentCollections)) {
          const colCsv = generateShopifyProductCsvForCollection(products, colName, { ...exportConfig, priceAdjustment });
          const safeName = colName.replace(/[^a-zA-Z0-9_\u00C0-\u024F\u1EA0-\u1EF9-]/g, '_');
          collectionsFolder.file(`collection_${safeName}.csv`, colCsv);
        }
      }
    }

    // 4. Collections metadata info list
    const colList = collections.length > 0 ? collections : discoveredCollections;
    if (colList.length > 0) {
      const colCsv = generateShopifyCollectionCsv(colList);
      zip.file(`2_shopify_collections_info_${storeId}.csv`, colCsv);
    }

    // 5. Product to Collections mapping CSV
    const mappingCsv = generateCollectionProductMappingCsv(
      collectionMode === 'custom' ? selectedCollectionHandles.join(', ') : 'all',
      collectionMode === 'custom' ? selectedCollectionHandles.join(', ') : 'all',
      products
    );
    zip.file(`3_collection_products_mapping_${storeId}.csv`, mappingCsv);

    // 6. Raw JSON files
    zip.file(`raw_products_${storeId}.json`, JSON.stringify(products, null, 2));
    if (colList.length > 0) {
      zip.file(`raw_collections_${storeId}.json`, JSON.stringify(colList, null, 2));
    }

    // 7. Clear, practical instructions for Shopify import
    const readmeText = `=====================================================
HƯỚNG DẪN IMPORT SẢN PHẨM & BỘ SƯU TẬP VÀO SHOPIFY
=====================================================
Store nguồn: ${parsedUrl.baseUrl || 'N/A'}
Tổng sản phẩm: ${products.length}
Tổng Bộ sưu tập phát hiện: ${presentCollections.size}
Có cột Collection: ${exportConfig.includeCollectionColumn ? 'CÓ' : 'KHÔNG'}
Tự động gắn Collection vào Tags: ${exportConfig.autoAddCollectionToTags ? 'BẬT' : 'TẮT'}
Ngày xuất: ${new Date().toLocaleString('vi-VN')}

LƯU Ý QUAN TRỌNG VỀ CƠ CHẾ IMPORT CỦA SHOPIFY:
File CSV sản phẩm tiêu chuẩn của Shopify chỉ hỗ trợ 1 tên Bộ sưu tập tại cột "Collection".
Nếu 1 sản phẩm nằm trong nhiều Bộ sưu tập, Shopify KHÔNG thể tự tách dấu phẩy (sẽ tạo thành 1 collection tên ghép).
Vì vậy, gói tải này đã được chuẩn bị sẵn 2 cách tốt nhất để bạn import không bao giờ bị thiếu Collection:

-----------------------------------------------------
CÁCH 1: KHUYÊN DÙNG — TỰ ĐỘNG QUA TAGS (Nhanh nhất & Chuẩn Shopify)
-----------------------------------------------------
1. File "1_shopify_products_tong_hop_${storeId}.csv" đã tự động gán tên toàn bộ các Collections vào cột "Tags" của mỗi sản phẩm.
2. Vào Shopify Admin > Products > Import > Chọn file "1_shopify_products_tong_hop_${storeId}.csv".
3. Nhấn "Upload and preview" -> Nhấn "Import products". Tất cả sản phẩm sẽ được nhập vào store.
4. Tạo Bộ sưu tập tự động (Automated Collections) trong Shopify:
   - Vào Shopify Admin > Products > Collections > Bấm "Create collection".
   - Đặt tên Bộ sưu tập (ví dụ: "Áo Thun Nam").
   - Ở mục Collection type, chọn "Automated".
   - Thêm điều kiện: "Product tag is equal to" -> Điền tên Bộ sưu tập tương ứng (ví dụ: "Áo Thun Nam").
   - Bấm Save. Toàn bộ sản phẩm có tag này sẽ tự động xuất hiện đầy đủ trong Bộ sưu tập!

-----------------------------------------------------
CÁCH 2: DÙNG MANUAL COLLECTIONS (Nhập từng file riêng)
-----------------------------------------------------
Nếu bạn chỉ muốn dùng Manual Collections (không dùng thẻ tag):
1. Import file chính "1_shopify_products_tong_hop_${storeId}.csv" trước.
2. Mở thư mục "collections_import_tung_danh_muc/" trong gói ZIP này.
3. Trong thư mục có sẵn từng file CSV riêng cho từng Collection (mỗi file chỉ chứa sản phẩm của collection đó và có cột Collection riêng).
4. Vào Shopify Admin > Products > Import > Chọn từng file collection.
5. QUAN TRỌNG: Hãy tích chọn ô "Overwrite any current products that have an identical handle".
   Shopify sẽ cập nhật và gán sản phẩm vào đúng Collection đó mà KHÔNG bị nhân đôi sản phẩm!
=====================================================`;
    zip.file('HUONG_DAN_IMPORT.txt', readmeText);

    const zipBlob = await zip.generateAsync({ type: 'blob' });
    const filename = `shopify_full_export_${storeId}_${Date.now()}.zip`;
    downloadBlob(zipBlob, filename);
    addLog(`Đã tải xuống gói ZIP đầy đủ: ${filename} (Gồm file tổng hợp và ${presentCollections.size} file collection riêng)`);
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
    <div className="min-h-screen bg-background text-foreground flex flex-col font-sans">
      {/* Enterprise Application Header */}
      <header className="border-b border-border/80 bg-card/60 backdrop-blur-md sticky top-0 z-40">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-zinc-800 border border-zinc-700/80 flex items-center justify-center text-zinc-100 shadow-sm">
              <Store className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-base tracking-tight text-zinc-100">
                  {t('header.title')}
                </span>
                <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400 border border-zinc-700/60">
                  v2.2
                </span>
              </div>
              <p className="text-xs text-zinc-400 hidden sm:block">
                {t('header.subtitle')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            <Badge variant="outline" className="hidden md:inline-flex gap-1.5 py-1 px-2.5 bg-zinc-900 border-zinc-800 text-zinc-300 font-mono text-[11px]">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              <span>{t('header.badge.schema')}</span>
            </Badge>
            <Badge variant="outline" className="hidden lg:inline-flex gap-1.5 py-1 px-2.5 bg-zinc-900 border-zinc-800 text-zinc-300 font-mono text-[11px]">
              <FileSpreadsheet className="h-3.5 w-3.5 text-sky-400" />
              <span>{t('header.badge.column')}</span>
            </Badge>
            <Badge variant="outline" className="gap-1.5 py-1 px-2.5 bg-zinc-900 border-zinc-800 text-zinc-300 font-mono text-[11px]">
              <Rocket className="h-3.5 w-3.5 text-zinc-400" />
              <span>{t('header.badge.deploy')}</span>
            </Badge>
          </div>
        </div>
      </header>

      {/* Main Workspace Grid (Master-Detail 2-Column Layout) */}
      <main className="flex-1 max-w-[1600px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">

          {/* ========================================================= */}
          {/* LEFT COLUMN: Studio Controls, Collection Hub & Export Hub */}
          {/* ========================================================= */}
          <div className="lg:col-span-5 xl:col-span-4 space-y-5 lg:sticky lg:top-20">

            {/* Step 1: Source & Collection Card */}
            <Card className="border-border bg-card shadow-sm">
              <CardHeader className="p-5 pb-4 border-b border-border/70">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <span className="flex items-center justify-center h-5 w-5 rounded bg-zinc-800 text-zinc-300 font-mono text-xs font-semibold border border-zinc-700/60">
                      01
                    </span>
                    <CardTitle className="text-sm font-semibold text-zinc-100">
                      {t('card1.title')}
                    </CardTitle>
                  </div>
                  {!isProductLinksMode && parsedUrl.isValid && (
                    <span className="text-[11px] font-mono text-zinc-400 bg-zinc-900 px-2 py-0.5 rounded border border-zinc-800 truncate max-w-[160px]">
                      {new URL(parsedUrl.baseUrl).hostname}
                    </span>
                  )}
                </div>
                <CardDescription className="text-xs text-zinc-400 mt-1">
                  {t('card1.desc')}
                </CardDescription>
              </CardHeader>

              <CardContent className="p-5 space-y-4">
                {/* Input Mode Selector */}
                <div className="grid grid-cols-2 gap-1.5 bg-zinc-950 p-1 rounded-md border border-zinc-800">
                  <button
                    type="button"
                    className={`py-1.5 px-2.5 text-xs font-medium rounded transition-colors flex items-center justify-center gap-1.5 ${inputMode === 'store'
                      ? 'bg-zinc-200 text-zinc-950 font-semibold shadow-sm'
                      : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    aria-pressed={inputMode === 'store'}
                    onClick={() => setInputMode('store')}
                    disabled={isCrawling}
                  >
                    <Store className="h-3.5 w-3.5" />
                    <span>{t('mode.store')}</span>
                  </button>
                  <button
                    type="button"
                    className={`py-1.5 px-2.5 text-xs font-medium rounded transition-colors flex items-center justify-center gap-1.5 ${inputMode === 'urls'
                      ? 'bg-zinc-200 text-zinc-950 font-semibold shadow-sm'
                      : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    aria-pressed={inputMode === 'urls'}
                    onClick={() => setInputMode('urls')}
                    disabled={isCrawling}
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    <span>{t('mode.urls')}</span>
                  </button>
                </div>

                {isProductLinksMode ? (
                  /* Batch URLs Mode */
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="product-urls-textarea" className="text-[11px] font-medium text-zinc-300 flex items-center gap-1.5">
                        <ExternalLink className="h-3.5 w-3.5 text-zinc-400" />
                        <span>{t('input.urls.title')}</span>
                      </label>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={handlePasteClipboard}
                          disabled={isCrawling}
                          className="text-[11px] text-zinc-400 hover:text-zinc-200 px-1.5 py-0.5 rounded hover:bg-zinc-800 transition-colors flex items-center gap-1"
                          title="Dán nhanh từ clipboard"
                        >
                          <Copy className="h-3 w-3" />
                          <span>{t('input.urls.paste')}</span>
                        </button>
                        <span className="text-zinc-600">|</span>
                        <button
                          type="button"
                          onClick={handleLoadSampleUrls}
                          disabled={isCrawling}
                          className="text-[11px] text-indigo-400 hover:text-indigo-200 px-1.5 py-0.5 rounded hover:bg-indigo-950/60 transition-colors flex items-center gap-1"
                        >
                          <Sparkles className="h-3 w-3" />
                          <span>{t('input.urls.samples')}</span>
                        </button>
                        {productUrlsText && (
                          <>
                            <span className="text-zinc-600">|</span>
                            <button
                              type="button"
                              onClick={() => setProductUrlsText('')}
                              disabled={isCrawling}
                              className="text-[11px] text-red-400 hover:text-red-300 px-1.5 py-0.5 rounded hover:bg-red-950/40 transition-colors flex items-center gap-1"
                            >
                              <Trash2 className="h-3 w-3" />
                              <span>{t('input.urls.clear')}</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    <textarea
                      id="product-urls-textarea"
                      rows={8}
                      placeholder={t('input.urls.placeholder')}
                      className="w-full p-2.5 text-xs font-mono rounded-md bg-zinc-900/90 border border-border text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-zinc-400 resize-y leading-relaxed"
                      value={productUrlsText}
                      onChange={(e) => setProductUrlsText(e.target.value)}
                      disabled={isCrawling}
                    />

                    {/* URL Stats Counter Pill */}
                    <div className="flex items-center justify-between text-[11px] text-zinc-400">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-300 font-mono">
                          {t('input.urls.detected', { count: parsedUrlsData.totalCount })}
                        </span>
                        {parsedUrlsData.valid.length > 0 && (
                          <span className="px-2 py-0.5 rounded bg-emerald-950/60 border border-emerald-800/60 text-emerald-300 font-mono">
                            {t('input.urls.valid', { count: parsedUrlsData.valid.length })}
                          </span>
                        )}
                        {parsedUrlsData.invalid.length > 0 && (
                          <span className="px-2 py-0.5 rounded bg-red-950/60 border border-red-800/60 text-red-300 font-mono">
                            {t('input.urls.invalid', { count: parsedUrlsData.invalid.length })}
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-zinc-500 font-mono">
                        1 link / dòng
                      </span>
                    </div>

                    <p className="text-[10px] text-zinc-500 leading-tight">
                      {t('input.urls.help')}
                    </p>
                  </div>
                ) : (
                  /* Store Mode */
                  <>
                    {/* Input & Scan Button */}
                    <div className="space-y-2">
                      <div className="relative">
                        <Globe className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500 pointer-events-none" />
                        <Input
                          id="url-input"
                          type="text"
                          placeholder={t('input.url.placeholder')}
                          className="pl-9 h-10 text-xs sm:text-sm bg-zinc-900/80 border-border text-zinc-100 placeholder:text-zinc-500 font-mono focus-visible:ring-zinc-400"
                          value={urlInput}
                          onChange={(e) => handleUrlChange(e.target.value)}
                          disabled={isCrawling}
                        />
                      </div>

                      {/* Platform Badge */}
                      {parsedUrl.isValid && (
                        <>
                          {isDetectingPlatform && (
                            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium border bg-zinc-900/80 border-zinc-700/60 text-zinc-400">
                              <RotateCcw className="h-3.5 w-3.5 animate-spin" />
                              <span>{t('platform.detecting')}</span>
                            </div>
                          )}
                          {!isDetectingPlatform && (
                            <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium border ${detectedPlatform === 'shopify'
                              ? 'bg-emerald-950/60 border-emerald-800/60 text-emerald-300'
                              : detectedPlatform === 'custom'
                                ? 'bg-amber-950/50 border-amber-800/60 text-amber-300'
                                : detectedPlatform === 'unknown'
                                  ? 'bg-rose-950/60 border-rose-800/60 text-rose-300'
                                  : 'bg-indigo-950/60 border-indigo-800/60 text-indigo-300'
                              }`}>
                              {detectedPlatform === 'shopify' ? (
                                <><ShieldCheck className="h-3.5 w-3.5 shrink-0" /><span>{t('platform.shopify')}</span></>
                              ) : detectedPlatform === 'custom' ? (
                                <><Globe className="h-3.5 w-3.5 shrink-0" /><span>{platformDetails || t('platform.custom')}</span></>
                              ) : detectedPlatform === 'unknown' ? (
                                <><AlertTriangle className="h-3.5 w-3.5 shrink-0" /><span>{platformDetails || t('platform.unknown')}</span></>
                              ) : (
                                <><Zap className="h-3.5 w-3.5 shrink-0" /><span>{t(detectedPlatform === 'woocommerce' ? 'platform.woocommerce' : 'platform.bigcommerce')}</span></>
                              )}
                            </div>
                          )}
                        </>
                      )}

                      {/* Shopify / WooCommerce: Scan Collections */}
                      {!isDetectingPlatform && (detectedPlatform === 'shopify' || detectedPlatform === 'woocommerce') && (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={handleScanCollections}
                          disabled={!parsedUrl.isValid || isScanningCollections || isCrawling}
                          className="w-full h-9 gap-2 text-xs font-medium border border-border bg-zinc-800/80 hover:bg-zinc-800 text-zinc-200"
                        >
                          {isScanningCollections ? (
                            <>
                              <RotateCcw className="h-3.5 w-3.5 animate-spin text-zinc-300" />
                              <span>{t('button.scanning_collections')}</span>
                            </>
                          ) : (
                            <>
                              <Layers className="h-3.5 w-3.5 text-zinc-400" />
                              <span>{t('button.scan_collections')}</span>
                            </>
                          )}
                        </Button>
                      )}

                      {/* BigCommerce: Scan Sitemap */}
                      {!isDetectingPlatform && detectedPlatform === 'bigcommerce' && (
                        <div className="space-y-1.5">
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={handleScanBigCommerceSitemap}
                            disabled={!parsedUrl.isValid || isScanningBcSitemap || isCrawling}
                            className="w-full h-9 gap-2 text-xs font-medium border border-indigo-700/60 bg-indigo-900/40 hover:bg-indigo-900/60 text-indigo-200"
                          >
                            {isScanningBcSitemap ? (
                              <>
                                <RotateCcw className="h-3.5 w-3.5 animate-spin text-indigo-300" />
                                <span>{t('button.scanning_sitemap')}</span>
                              </>
                            ) : (
                              <>
                                <Database className="h-3.5 w-3.5 text-indigo-400" />
                                <span>{t('button.scan_sitemap')}</span>
                              </>
                            )}
                          </Button>
                          {bcProductUrls.length > 0 && (
                            <div className="flex gap-2 text-[10px] text-zinc-400">
                              <span className="px-1.5 py-0.5 rounded bg-indigo-950 border border-indigo-800/60 text-indigo-300">
                                {t('badge.products_count', { count: bcProductUrls.length })}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-800">
                                {t('badge.categories_count', { count: bcCategoryUrls.length })}
                              </span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Quick Presets */}
                    <div className="pt-1 flex items-center gap-1.5 flex-wrap text-xs">
                      <span className="text-[11px] text-zinc-500">{t('presets.shopify')}</span>
                      <button
                        type="button"
                        className="px-2 py-0.5 rounded bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 border border-zinc-800 text-[11px] transition-colors"
                        onClick={() => handleUrlChange('https://allbirds.com')}
                        disabled={isCrawling}
                      >
                        Allbirds
                      </button>
                      <button
                        type="button"
                        className="px-2 py-0.5 rounded bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 border border-zinc-800 text-[11px] transition-colors"
                        onClick={() => handleUrlChange('https://gymshark.com')}
                        disabled={isCrawling}
                      >
                        Gymshark
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap text-xs">
                      <span className="text-[11px] text-zinc-500">{t('presets.bigcommerce')}</span>
                      <button
                        type="button"
                        className="px-2 py-0.5 rounded bg-indigo-900/60 hover:bg-indigo-800/60 text-indigo-300 hover:text-indigo-100 border border-indigo-700/60 text-[11px] transition-colors"
                        onClick={() => handleUrlChange('https://www.thejollychristmasshop.com')}
                        disabled={isCrawling}
                      >
                        Jolly Christmas
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap text-xs">
                      <span className="text-[11px] text-zinc-500">WooCommerce:</span>
                      <button type="button" onClick={() => handleUrlChange('https://qinelle.com')} disabled={isCrawling}
                        className="px-2 py-0.5 rounded bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 border border-zinc-800 text-[11px] transition-colors">
                        Qinelle
                      </button>
                    </div>

                    {/* Target Scope Toggle */}
                    {parsedUrl.isValid && detectedPlatform !== 'unknown' && (
                      <div className="p-3 rounded-lg bg-zinc-900/90 border border-border space-y-2.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-zinc-400 font-medium">{t('scope.label')}</span>
                          <span className="text-zinc-200 font-mono text-[11px]">
                            {detectedPlatform === 'custom'
                              ? (collectionMode === 'all' ? t('scope.custom_all_desc') : t('scope.custom_cat_desc'))
                              : collectionMode === 'all'
                                ? t('scope.all_desc')
                                : t('scope.custom_desc', { selected: selectedCollectionHandles.length, total: discoveredCollections.length })}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-1.5 bg-zinc-950 p-1 rounded-md border border-zinc-800">
                          <button
                            type="button"
                            className={`py-1.5 text-xs font-medium rounded transition-colors ${collectionMode === 'all'
                              ? 'bg-zinc-200 text-zinc-950 font-semibold shadow-sm'
                              : 'text-zinc-400 hover:text-zinc-200'
                              }`}
                            onClick={() => setCollectionMode('all')}
                            disabled={isCrawling}
                          >
                            {t('scope.all_label')}
                          </button>
                          <button
                            type="button"
                            className={`py-1.5 text-xs font-medium rounded transition-colors ${collectionMode === 'custom'
                              ? 'bg-zinc-200 text-zinc-950 font-semibold shadow-sm'
                              : 'text-zinc-400 hover:text-zinc-200'
                              }`}
                            onClick={() => {
                              setCollectionMode('custom');
                              if (detectedPlatform !== 'custom' && discoveredCollections.length === 0) {
                                handleScanCollections();
                              }
                            }}
                            disabled={isCrawling}
                          >
                            {detectedPlatform === 'custom' ? t('scope.custom_cat_label') : t('scope.custom_label')}
                          </button>
                        </div>
                        {showFondmartRange && (
                          <div className="space-y-2 border-t border-border/60 pt-2.5">
                            <div className="grid grid-cols-2 gap-2">
                              <div className="space-y-1 min-w-0">
                                <label htmlFor="fondmart-page-start" className="text-[11px] font-medium text-zinc-400">{t('scope.fondmart_from')}</label>
                                <Input id="fondmart-page-start" type="number" min={1} step={1}
                                  value={fondmartStartPage} onChange={e => setFondmartStartPage(e.target.value)}
                                  placeholder="1" disabled={isCrawling} aria-invalid={invalidFondmartRange}
                                  aria-describedby="fondmart-range-hint" className="h-8 text-xs" />
                              </div>
                              <div className="space-y-1 min-w-0">
                                <label htmlFor="fondmart-page-end" className="text-[11px] font-medium text-zinc-400">{t('scope.fondmart_to')}</label>
                                <Input id="fondmart-page-end" type="number" min={1} step={1}
                                  value={fondmartEndPage} onChange={e => setFondmartEndPage(e.target.value)}
                                  placeholder={t('scope.fondmart_last')} disabled={isCrawling} aria-invalid={invalidFondmartRange}
                                  aria-describedby="fondmart-range-hint" className="h-8 text-xs" />
                              </div>
                            </div>
                            <p id="fondmart-range-hint" className={cn("text-[11px]", invalidFondmartRange ? "text-red-400" : "text-zinc-400")} role={invalidFondmartRange ? 'alert' : undefined}>
                              {t(invalidFondmartRange ? 'scope.fondmart_invalid' : 'scope.fondmart_hint')}
                            </p>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Compact Collections Selector List */}
                    {(discoveredCollections.length > 0 || (collectionMode === 'custom' && detectedPlatform !== 'custom' && detectedPlatform !== 'unknown')) && (
                      <div className="pt-2 space-y-2.5 border-t border-border/60">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-zinc-200 flex items-center gap-1.5">
                            <Layers className="h-3.5 w-3.5 text-zinc-400" />
                            <span>{t('collections.title', { count: discoveredCollections.length })}</span>
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={handleSelectAllCollections}
                              disabled={isCrawling}
                              className="text-[11px] text-zinc-400 hover:text-zinc-200 px-1.5 py-0.5 rounded hover:bg-zinc-800"
                            >
                              {t('collections.select_all')}
                            </button>
                            <span className="text-zinc-600">|</span>
                            <button
                              type="button"
                              onClick={handleDeselectAllCollections}
                              disabled={isCrawling}
                              className="text-[11px] text-zinc-400 hover:text-zinc-200 px-1.5 py-0.5 rounded hover:bg-zinc-800"
                            >
                              {t('collections.deselect_all')}
                            </button>
                          </div>
                        </div>

                        <div className="relative">
                          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-zinc-500" />
                          <Input
                            type="text"
                            placeholder={t('collections.search_placeholder')}
                            value={collectionSearchQuery}
                            onChange={(e) => setCollectionSearchQuery(e.target.value)}
                            className="pl-8 h-8 text-xs bg-zinc-900 border-border"
                          />
                        </div>

                        {/* Compact Command Item Rows */}
                        <div className="max-h-56 overflow-y-auto space-y-1 pr-1 divide-y divide-border/20 border border-border/60 rounded-md p-1 bg-zinc-950/40">
                          {filteredDiscoveredCollections.length === 0 ? (
                            <div className="py-4 text-center text-xs text-zinc-500">
                              {t('collections.empty_hint')}
                            </div>
                          ) : (
                            filteredDiscoveredCollections.map((col) => {
                              const isSelected = selectedCollectionHandles.includes(col.handle);
                              return (
                                <div
                                  key={col.handle}
                                  onClick={() => !isCrawling && handleToggleCollection(col.handle)}
                                  className={`flex items-center gap-2.5 p-2 rounded cursor-pointer select-none transition-colors ${isSelected
                                    ? 'bg-zinc-800/60 text-zinc-100'
                                    : 'hover:bg-zinc-900/80 text-zinc-400'
                                    }`}
                                >
                                  <Checkbox
                                    checked={isSelected}
                                    onCheckedChange={() => { }}
                                    className="pointer-events-none h-4 w-4 rounded border-zinc-600"
                                  />

                                  {col.image?.src ? (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img
                                      src={col.image.src}
                                      alt={col.title}
                                      className="h-7 w-7 rounded object-cover bg-zinc-800 shrink-0 border border-zinc-700/50"
                                      loading="lazy"
                                    />
                                  ) : (
                                    <div className="h-7 w-7 rounded bg-zinc-900 border border-zinc-800 flex items-center justify-center text-[10px] text-zinc-500 shrink-0">
                                      📁
                                    </div>
                                  )}

                                  <div className="flex-1 min-w-0">
                                    <div className="text-xs font-medium truncate text-zinc-200">
                                      {col.title}
                                    </div>
                                    <div className="text-[10px] font-mono text-zinc-500 truncate">
                                      {col.handle}
                                    </div>
                                  </div>

                                  {col.products_count != null && (
                                    <span className="text-[10px] font-mono text-zinc-400 bg-zinc-900 px-1.5 py-0.5 rounded border border-zinc-800 shrink-0">
                                      {col.products_count}
                                    </span>
                                  )}
                                </div>
                              );
                            })
                          )}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </CardContent>
            </Card>

            {/* Step 2: Execution & Advanced Settings Card */}
            <Card className="border-border bg-card shadow-sm">
              <CardHeader className="p-5 pb-4 border-b border-border/70">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <span className="flex items-center justify-center h-5 w-5 rounded bg-zinc-800 text-zinc-300 font-mono text-xs font-semibold border border-zinc-700/60">
                      02
                    </span>
                    <CardTitle className="text-sm font-semibold text-zinc-100">
                      {t('card2.title')}
                    </CardTitle>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsAdvancedOpen(!isAdvancedOpen)}
                    className="text-xs text-zinc-400 hover:text-zinc-200 flex items-center gap-1"
                  >
                    <SlidersHorizontal className="h-3 w-3" />
                    <span>{isAdvancedOpen ? '▲' : t('advanced.toggle')}</span>
                    {isAdvancedOpen ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                  </button>
                </div>
              </CardHeader>

              <CardContent className="p-5 space-y-4">
                {/* Target Market & Auto Currency Conversion with Switch */}
                <div className="p-3.5 rounded-lg bg-zinc-900/90 border border-border space-y-2.5 transition-all">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <Coins className="h-4 w-4 text-amber-400 shrink-0" />
                      <div>
                        <span className="font-semibold text-zinc-200">
                          {t('settings.market.switch_label')}
                        </span>
                        <div className="text-[11px] text-zinc-400">
                          {isAutoConvertPriceEnabled
                            ? (effectiveTargetCurrency !== 'ORIGINAL' ? `Chuyển sang: ${effectiveTargetCurrency} (Wise Live)` : 'Giữ nguyên gốc')
                            : t('settings.market.disabled_hint')}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={cn(
                        "text-[10px] font-mono px-2 py-0.5 rounded border transition-colors",
                        isAutoConvertPriceEnabled
                          ? "bg-amber-950/70 border-amber-800/80 text-amber-300"
                          : "bg-zinc-800/60 border-zinc-700/60 text-zinc-400"
                      )}>
                        {isAutoConvertPriceEnabled ? `BẬT (${effectiveTargetCurrency})` : 'TẮT'}
                      </span>
                      <Switch
                        checked={isAutoConvertPriceEnabled}
                        onCheckedChange={setIsAutoConvertPriceEnabled}
                        disabled={isCrawling}
                        aria-label={t('settings.market.switch_label')}
                      />
                    </div>
                  </div>

                  {isAutoConvertPriceEnabled && (
                    <div className="pt-2 border-t border-border/60 space-y-2.5 animate-in fade-in-50 duration-200">
                      <div className="space-y-1">
                        <label className="text-[11px] font-medium text-zinc-300">
                          {t('settings.market.label')}:
                        </label>
                        <select
                          value={targetMarket}
                          onChange={(e) => setTargetMarket(e.target.value)}
                          disabled={isCrawling}
                          className="w-full h-9 rounded-md border border-border bg-zinc-950 px-3 text-xs text-zinc-100 font-medium focus:outline-none focus:ring-1 focus:ring-zinc-400 cursor-pointer"
                        >
                          {TARGET_MARKETS.map((m) => (
                            <option key={m.code} value={m.code}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="text-[11px] text-zinc-400 space-y-1.5 pt-0.5">
                        <p className="flex items-start gap-1.5 leading-relaxed">
                          <Sparkles className="h-3.5 w-3.5 text-amber-400 shrink-0 mt-0.5" />
                          <span>
                            {effectiveTargetCurrency === 'ORIGINAL'
                              ? 'Giữ nguyên giá gốc của từng sản phẩm khi cào và xuất file CSV.'
                              : `Tự động nhận diện tiền tệ của từng link sản phẩm (GBP, EUR, CAD, AUD...) và quy đổi sang ${effectiveTargetCurrency}.`}
                          </span>
                        </p>
                        {effectiveTargetCurrency !== 'ORIGINAL' && (
                          <p className="flex items-center gap-1.5 text-[11px] text-emerald-400/90 bg-emerald-950/30 border border-emerald-900/40 rounded px-2 py-1">
                            <Zap className="h-3 w-3 text-emerald-400 shrink-0" />
                            <span>
                              Tỷ giá trực tiếp từ{' '}
                              <a
                                href="https://wise.com/us/currency-converter/"
                                target="_blank"
                                rel="noreferrer"
                                className="underline underline-offset-2 hover:text-emerald-300 inline-flex items-center gap-0.5 font-medium"
                              >
                                Wise (wise.com)
                                <ExternalLink className="h-2.5 w-2.5 inline" />
                              </a>
                              : Tự động cập nhật mỗi lần cào, không fix cứng.
                            </span>
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </div>


                {/* Custom Price */}
                <div className="p-3.5 rounded-lg bg-zinc-900/90 border border-border space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <Coins className="h-4 w-4 text-emerald-400 shrink-0" />
                      <div>
                        <span className="font-semibold text-zinc-200">{t('settings.custom_price.label')}</span>
                        <div className="text-[11px] text-zinc-400 mt-0.5">
                          {t('settings.custom_price.description')}
                        </div>
                      </div>
                    </div>
                    <Switch checked={customPriceEnabled} onCheckedChange={setCustomPriceEnabled}
                      disabled={isCrawling} aria-label={t('settings.custom_price.label')} />
                  </div>
                  {customPriceEnabled && (
                    <div className="pt-2 border-t border-border/60 space-y-2.5">
                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1 min-w-0">
                          <label htmlFor="custom-price-direction" className="text-[11px] font-medium text-zinc-400">{t('settings.custom_price.direction')}</label>
                          <select id="custom-price-direction" value={customPriceDirection}
                            onChange={e => setCustomPriceDirection(e.target.value as PriceAdjustment['direction'])}
                            disabled={isCrawling} className="w-full h-9 rounded-md border border-border bg-zinc-950 px-2 text-xs text-zinc-200 focus:outline-none focus:ring-1 focus:ring-zinc-400">
                            <option value="increase">{t('settings.custom_price.increase')}</option>
                            <option value="decrease">{t('settings.custom_price.decrease')}</option>
                          </select>
                        </div>
                        <div className="space-y-1 min-w-0">
                          <label htmlFor="custom-price-unit" className="text-[11px] font-medium text-zinc-400">{t('settings.custom_price.unit')}</label>
                          <select id="custom-price-unit" value={customPriceUnit}
                            onChange={e => setCustomPriceUnit(e.target.value as PriceAdjustment['unit'])}
                            disabled={isCrawling} className="w-full h-9 rounded-md border border-border bg-zinc-950 px-2 text-xs text-zinc-200 focus:outline-none focus:ring-1 focus:ring-zinc-400">
                            <option value="amount">{t('settings.custom_price.amount')}</option>
                            <option value="percent">{t('settings.custom_price.percent')}</option>
                          </select>
                        </div>
                      </div>
                      <div className="space-y-1">
                        <label htmlFor="custom-price-value" className="text-[11px] font-medium text-zinc-400">{t('settings.custom_price.value')}</label>
                        <div className="flex items-center gap-2">
                          <Input id="custom-price-value" type="text" inputMode="decimal" value={customPriceInput}
                            onChange={e => setCustomPriceInput(e.target.value)} placeholder="0"
                            disabled={isCrawling} aria-invalid={invalidCustomPrice} aria-describedby="custom-price-hint"
                            className="h-9 text-xs bg-zinc-950 border-border" />
                          <span className="text-xs text-zinc-400 shrink-0">
                            {customPriceUnit === 'percent' ? '%' : effectiveTargetCurrency === 'ORIGINAL' ? t('settings.custom_price.source_currency') : effectiveTargetCurrency}
                          </span>
                        </div>
                      </div>
                      <p id="custom-price-hint" role={invalidCustomPrice ? 'alert' : undefined}
                        className={cn('text-[11px] leading-relaxed', invalidCustomPrice ? 'text-red-400' : 'text-zinc-400')}>
                        {t(invalidCustomPrice ? 'settings.custom_price.invalid' : 'settings.custom_price.hint')}
                      </p>
                    </div>
                  )}
                </div>

                {/* Custom Collection Option with Switch */}
                <div className="p-3.5 rounded-lg bg-zinc-900/90 border border-border space-y-2.5 transition-all">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <FolderPlus className="h-4 w-4 text-indigo-400 shrink-0" />
                      <div>
                        <span className="font-semibold text-zinc-200">
                          {t('settings.custom_collection.switch_label')}
                        </span>
                        <div className="text-[11px] text-zinc-400">
                          {isCustomCollectionEnabled
                            ? (customCollectionName.trim() ? `Gán: "${customCollectionName.trim()}"` : 'Đang bật (chưa nhập tên)')
                            : t('settings.custom_collection.disabled_hint')}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={cn(
                        "text-[10px] font-mono px-2 py-0.5 rounded border transition-colors",
                        isCustomCollectionEnabled
                          ? "bg-indigo-950/70 border-indigo-800/80 text-indigo-300"
                          : "bg-zinc-800/60 border-zinc-700/60 text-zinc-400"
                      )}>
                        {isCustomCollectionEnabled ? 'BẬT' : 'TẮT'}
                      </span>
                      <Switch
                        checked={isCustomCollectionEnabled}
                        onCheckedChange={setIsCustomCollectionEnabled}
                        disabled={isCrawling}
                        aria-label={t('settings.custom_collection.switch_label')}
                      />
                    </div>
                  </div>

                  {isCustomCollectionEnabled && (
                    <div className="pt-2 border-t border-border/60 space-y-2 animate-in fade-in-50 duration-200">
                      <div className="relative">
                        <Input
                          id="custom-collection-input"
                          type="text"
                          placeholder={t('settings.custom_collection.placeholder')}
                          value={customCollectionName}
                          onChange={(e) => setCustomCollectionName(e.target.value)}
                          className="h-9 text-xs bg-zinc-950 border-border text-zinc-100 placeholder:text-zinc-500 focus:ring-1 focus:ring-zinc-400 pr-8"
                        />
                        {customCollectionName.trim() && (
                          <button
                            type="button"
                            onClick={() => setCustomCollectionName('')}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-zinc-400 hover:text-zinc-200 px-1 py-0.5"
                            title="Xóa để bỏ qua"
                          >
                            ✕
                          </button>
                        )}
                      </div>

                      <p className="text-[11px] text-zinc-400 flex items-start gap-1.5 leading-relaxed pt-0.5">
                        <Layers className="h-3.5 w-3.5 text-indigo-400 shrink-0 mt-0.5" />
                        <span>
                          {customCollectionName.trim()
                            ? `Toàn bộ sản phẩm trong file CSV tải về sẽ được tự động gán vào bộ sưu tập "${customCollectionName.trim()}".`
                            : t('settings.custom_collection.hint')}
                        </span>
                      </p>
                    </div>
                  )}
                </div>

                {/* Advanced Drawer */}
                {isAdvancedOpen && (
                  <div className="space-y-3 p-3.5 rounded-lg bg-zinc-900/60 border border-border text-xs">
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="text-[11px] font-medium text-zinc-400">{t('settings.limit.label')}</label>
                        <select
                          className="w-full h-8 rounded border border-border bg-zinc-950 px-2 text-xs text-zinc-200 focus:outline-none"
                          value={maxProductsLimit}
                          onChange={(e) =>
                            setMaxProductsLimit(e.target.value === 'all' ? 'all' : parseInt(e.target.value, 10))
                          }
                          disabled={isCrawling}
                        >
                          <option value="all">{t('settings.limit.all')}</option>
                          <option value="50">{t('settings.limit.n', { count: 50 })}</option>
                          <option value="100">{t('settings.limit.n', { count: 100 })}</option>
                          <option value="250">{t('settings.limit.n', { count: 250 })}</option>
                          <option value="500">{t('settings.limit.n', { count: 500 })}</option>
                          <option value="1000">{t('settings.limit.n', { count: 1000 })}</option>
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] font-medium text-zinc-400">{t('settings.status.label')}</label>
                        <select
                          className="w-full h-8 rounded border border-border bg-zinc-950 px-2 text-xs text-zinc-200 focus:outline-none"
                          value={exportConfig.status}
                          onChange={(e) =>
                            setExportConfig({ ...exportConfig, status: e.target.value as 'active' | 'draft' | 'original' })
                          }
                        >
                          <option value="active">{t('settings.status.active')}</option>
                          <option value="draft">{t('settings.status.draft')}</option>
                          <option value="original">{t('settings.status.original')}</option>
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] font-medium text-zinc-400">{t('settings.markup.label')}</label>
                        <Input
                          type="number"
                          step="0.05"
                          min="0.1"
                          className="h-8 text-xs bg-zinc-950 border-border"
                          value={exportConfig.priceMultiplier}
                          onChange={(e) =>
                            setExportConfig({ ...exportConfig, priceMultiplier: parseFloat(e.target.value) || 1.0 })
                          }
                          placeholder={t('settings.markup.placeholder')}
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] font-medium text-zinc-400">{t('settings.delay.label')}</label>
                        <select
                          className="w-full h-8 rounded border border-border bg-zinc-950 px-2 text-xs text-zinc-200 focus:outline-none"
                          value={requestDelay}
                          onChange={(e) => setRequestDelay(parseInt(e.target.value, 10))}
                          disabled={isCrawling}
                        >
                          <option value="200">{t('settings.delay.fast')}</option>
                          <option value="400">{t('settings.delay.standard')}</option>
                          <option value="800">{t('settings.delay.slow')}</option>
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label htmlFor="custom-vendor-input" className="text-[11px] font-medium text-zinc-400">{t('settings.vendor.label')}</label>
                        <Input
                          id="custom-vendor-input"
                          type="text"
                          className="h-8 text-xs bg-zinc-950 border-border"
                          value={exportConfig.vendorOverride}
                          onChange={(e) =>
                            setExportConfig({ ...exportConfig, vendorOverride: e.target.value })
                          }
                          placeholder={t('settings.vendor.placeholder')}
                        />
                      </div>

                      <div className="space-y-1">
                        <label htmlFor="custom-tag-input" className="text-[11px] font-medium text-zinc-400">{t('settings.custom_tag.label')}</label>
                        <Input
                          id="custom-tag-input"
                          type="text"
                          className="h-8 text-xs bg-zinc-950 border-border"
                          value={exportConfig.customTag}
                          onChange={(e) =>
                            setExportConfig({ ...exportConfig, customTag: e.target.value })
                          }
                          placeholder={t('settings.custom_tag.placeholder')}
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5 pt-2 border-t border-border/50">
                      <label className="flex items-center gap-2 cursor-pointer text-zinc-200">
                        <Checkbox
                          checked={exportConfig.includeCollectionColumn}
                          onCheckedChange={(c) => setExportConfig({ ...exportConfig, includeCollectionColumn: !!c })}
                          className="h-3.5 w-3.5 rounded"
                        />
                        <span className="font-medium text-[11px]">
                          {t('settings.include_collection_col')}
                        </span>
                      </label>

                      <label className="flex items-center gap-2 cursor-pointer text-zinc-200 hover:text-white">
                        <Checkbox
                          checked={exportConfig.autoAddCollectionToTags}
                          onCheckedChange={(c) => setExportConfig({ ...exportConfig, autoAddCollectionToTags: !!c })}
                          className="h-3.5 w-3.5 rounded"
                        />
                        <span className="font-medium text-[11px]">
                          {t('settings.add_collection_tags')}
                        </span>
                      </label>
                      <p className="text-[10px] text-zinc-500 pl-5.5 leading-tight">
                        {t('settings.tags_help')}
                      </p>

                      <label className="flex items-center gap-2 cursor-pointer text-zinc-400 hover:text-zinc-200">
                        <Checkbox
                          checked={fetchCollectionsAlso}
                          onCheckedChange={(c) => setFetchCollectionsAlso(!!c)}
                          disabled={isCrawling}
                          className="h-3.5 w-3.5 rounded"
                        />
                        <span className="text-[11px]">{t('settings.fetch_categories_also')}</span>
                      </label>
                    </div>
                  </div>
                )}

                {/* Primary Action Buttons */}
                <div className="space-y-2">
                  {!isCrawling ? (
                    isProductLinksMode ? (
                      <Button
                        type="button"
                        variant="default"
                        size="lg"
                        onClick={handleStartUrlsCrawl}
                        disabled={parsedUrlsData.valid.length === 0}
                        className="w-full h-11 text-xs sm:text-sm font-semibold gap-2 bg-zinc-100 text-zinc-950 hover:bg-zinc-200"
                      >
                        <Play className="h-4 w-4 fill-current" />
                        <span>
                          {parsedUrlsData.valid.length > 0
                            ? t('button.start_urls_count', {
                              count:
                                typeof maxProductsLimit === 'number'
                                  ? Math.min(maxProductsLimit, parsedUrlsData.valid.length)
                                  : parsedUrlsData.valid.length,
                            })
                            : t('button.start_urls_empty')}
                        </span>
                        <ArrowRight className="h-4 w-4 ml-1 opacity-70" />
                      </Button>
                    ) : detectedPlatform === 'woocommerce' ? (
                      <Button type="button" size="lg" onClick={handleStartWooCrawl} disabled={!parsedUrl.isValid || isDetectingPlatform}
                        className="w-full h-11 text-xs sm:text-sm font-semibold gap-2 bg-zinc-100 text-zinc-950 hover:bg-zinc-200">
                        <Play className="h-4 w-4 fill-current" />
                        <span>{t('button.start_woocommerce')}</span>
                      </Button>
                    ) : (detectedPlatform === 'bigcommerce' || (detectedPlatform !== 'shopify' && bcProductUrls.length > 0)) ? (
                      <Button
                        type="button"
                        variant="default"
                        size="lg"
                        onClick={handleStartBigCommerceCrawl}
                        disabled={!parsedUrl.isValid}
                        className="w-full h-11 text-xs sm:text-sm font-semibold gap-2 bg-indigo-600 hover:bg-indigo-500 text-white"
                      >
                        <Zap className="h-4 w-4" />
                        <span>
                          {bcProductUrls.length > 0
                            ? t('button.start_bigcommerce_count', { count: typeof maxProductsLimit === 'number' ? Math.min(maxProductsLimit, bcProductUrls.length) : bcProductUrls.length })
                            : t('button.start_bigcommerce')}
                        </span>
                        <ArrowRight className="h-4 w-4 ml-1 opacity-70" />
                      </Button>
                    ) : detectedPlatform === 'custom' ? (
                      <Button
                        type="button"
                        variant="default"
                        size="lg"
                        onClick={handleStartCustomCrawl}
                        disabled={!parsedUrl.isValid || isDetectingPlatform || invalidFondmartRange}
                        className="w-full h-11 text-xs sm:text-sm font-semibold gap-2 bg-zinc-100 text-zinc-950 hover:bg-zinc-200"
                      >
                        <Play className="h-4 w-4 fill-current" />
                        <span>
                          {collectionMode === 'custom'
                            ? t('button.start_custom_category')
                            : t('button.start_custom_all')}
                        </span>
                        <ArrowRight className="h-4 w-4 ml-1 opacity-70" />
                      </Button>
                    ) : detectedPlatform === 'unknown' ? (
                      <Button
                        type="button"
                        variant="secondary"
                        size="lg"
                        disabled
                        className="w-full h-11 text-xs sm:text-sm font-semibold gap-2 bg-zinc-900 text-zinc-500 border border-zinc-800 cursor-not-allowed"
                      >
                        <AlertTriangle className="h-4 w-4" />
                        <span>{t('button.platform_required')}</span>
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="default"
                        size="lg"
                        onClick={handleStartCrawl}
                        disabled={!parsedUrl.isValid || isDetectingPlatform}
                        className="w-full h-11 text-xs sm:text-sm font-semibold gap-2 bg-zinc-100 text-zinc-950 hover:bg-zinc-200"
                      >
                        <Play className="h-4 w-4 fill-current" />
                        <span>
                          {collectionMode === 'custom'
                            ? t('button.start_shopify_custom', { count: selectedCollectionHandles.length })
                            : t('button.start_shopify_all')}
                        </span>
                        <ArrowRight className="h-4 w-4 ml-1 opacity-70" />
                      </Button>
                    )
                  ) : (
                    <Button
                      type="button"
                      variant="destructive"
                      size="lg"
                      onClick={handleStopCrawl}
                      className="w-full h-11 text-xs sm:text-sm font-semibold gap-2"
                    >
                      <Square className="h-4 w-4 fill-current" />
                      <span>{t('button.stop_crawl')}</span>
                    </Button>
                  )}

                  {products.length > 0 && !isCrawling && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setProducts([]);
                        setFailedUrls([]);
                        setLogs([]);
                        setProgressStatus('');
                        setCurrentCollectionProgress('');
                      }}
                      className="w-full h-8 text-xs border-border text-zinc-400 hover:text-zinc-200"
                    >
                      Xóa kết quả ({products.length} sản phẩm)
                    </Button>
                  )}
                </div>

                {/* Progress Bar & Status Feedback */}
                {(isCrawling || progressStatus) && (
                  <div className="p-3 rounded-lg bg-zinc-900 border border-border space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-zinc-200 flex items-center gap-1.5 truncate max-w-[240px]">
                        {isCrawling && <RotateCcw className="h-3 w-3 animate-spin text-emerald-400" />}
                        {progressStatus}
                      </span>
                      <span className="font-mono text-zinc-400 text-[11px] shrink-0">
                        {currentCollectionProgress || (currentPage > 0 ? `Trang ${currentPage}` : '')}
                      </span>
                    </div>
                    <Progress value={isCrawling ? 75 : 100} className="h-1.5 bg-zinc-800" />
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Export Hub Card (Appears/Active when products > 0) */}
            {products.length > 0 && (
              <Card className="border-emerald-500/40 bg-zinc-900/60 shadow-md">
                <CardHeader className="p-5 pb-3 border-b border-border/70">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-emerald-400">
                      <Download className="h-4 w-4" />
                      <CardTitle className="text-sm font-semibold text-zinc-100">
                        {t('card3.title')}
                      </CardTitle>
                    </div>
                    <Badge variant="success" className="text-[10px] font-mono py-0 px-1.5">
                      Shopify CSV
                    </Badge>
                  </div>
                  <CardDescription className="text-xs text-zinc-400 mt-1">
                    {t('card3.desc')}
                  </CardDescription>
                </CardHeader>

                <CardContent className="p-5 space-y-2.5">
                  <Button
                    type="button"
                    variant="success"
                    onClick={handleExportProductCsv}
                    className="w-full h-11 justify-between px-3.5 text-xs font-semibold"
                  >
                    <span className="flex items-center gap-2">
                      <FileSpreadsheet className="h-4 w-4" />
                      <span>{t('export.products_csv')} ({products.length})</span>
                    </span>
                    <span className="text-[10px] font-mono opacity-80">100% Valid</span>
                  </Button>

                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleExportZip}
                      className="h-9 text-xs border-border text-zinc-200 justify-start gap-1.5"
                    >
                      <FolderArchive className="h-3.5 w-3.5 text-amber-400" />
                      <span>ZIP Packages</span>
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleExportCollectionCsv}
                      disabled={discoveredCollections.length === 0 && collections.length === 0}
                      className="h-9 text-xs border-border text-zinc-200 justify-start gap-1.5"
                    >
                      <Layers className="h-3.5 w-3.5 text-sky-400" />
                      <span>{t('export.collections_csv')}</span>
                    </Button>
                  </div>

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleExportRawJson}
                    className="w-full h-7 text-[11px] text-zinc-500 hover:text-zinc-300"
                  >
                    JSON Raw (Developer)
                  </Button>
                </CardContent>
              </Card>
            )}
          </div>

          {/* ========================================================= */}
          {/* RIGHT COLUMN: KPI Metric Strip & Data Workspace Tabs      */}
          {/* ========================================================= */}
          <div className="lg:col-span-7 xl:col-span-8 space-y-5 min-w-0">

            {/* KPI Metric Strip */}
            <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <Card className="border-border bg-card p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-zinc-400">{t('stats.products')}</span>
                  <Package className="h-4 w-4 text-zinc-500" />
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-2xl font-bold font-mono text-zinc-100">
                    {products.length.toLocaleString()}
                  </span>
                  <span className="text-[11px] text-zinc-500">{t('stats.products_unit')}</span>
                </div>
              </Card>

              <Card className="border-border bg-card p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-zinc-400">{t('stats.variants')}</span>
                  <Layers className="h-4 w-4 text-zinc-500" />
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-2xl font-bold font-mono text-zinc-100">
                    {totalVariants.toLocaleString()}
                  </span>
                  <span className="text-[11px] text-zinc-500">{t('stats.variants_unit')}</span>
                </div>
              </Card>

              <Card className="border-border bg-card p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-zinc-400">{t('stats.images')}</span>
                  <ExternalLink className="h-4 w-4 text-zinc-500" />
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-2xl font-bold font-mono text-zinc-100">
                    {totalImages.toLocaleString()}
                  </span>
                  <span className="text-[11px] text-zinc-500">{t('stats.images_unit')}</span>
                </div>
              </Card>

              <Card className="border-border bg-card p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-zinc-400">{t('stats.collections')}</span>
                  <FolderArchive className="h-4 w-4 text-zinc-500" />
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-2xl font-bold font-mono text-zinc-100">
                    {discoveredCollections.length.toLocaleString()}
                  </span>
                  <span className="text-[11px] text-zinc-500">{t('stats.collections_unit')}</span>
                </div>
              </Card>
            </section>

            {/* Failed URLs Warning Alert Box */}
            {failedUrls.length > 0 && (
              <Card className="border-amber-600/50 bg-amber-950/20 shadow-sm rounded-xl overflow-hidden animate-in fade-in-50 duration-200">
                <div className="p-3.5 border-b border-amber-800/40 flex items-center justify-between flex-wrap gap-2 bg-amber-950/40">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
                    <span className="text-xs font-semibold text-amber-200">
                      {t('urls.failed_alert_title', { count: failedUrls.length })}
                    </span>
                    <Badge variant="outline" className="text-[10px] font-mono py-0 px-1.5 border-amber-700/60 text-amber-300 bg-amber-900/50">
                      {failedUrls.length} lỗi
                    </Badge>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleCopyFailedUrls}
                      className="h-7 text-[11px] border-amber-700/60 text-amber-200 hover:bg-amber-900/40 gap-1.5"
                    >
                      {isCopiedFailedUrls ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                      <span>{isCopiedFailedUrls ? 'Đã sao chép' : 'Sao chép URL lỗi'}</span>
                    </Button>

                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleLoadFailedUrlsToInput}
                      className="h-7 text-[11px] text-amber-300 hover:text-amber-100 hover:bg-amber-900/40 gap-1"
                      title="Dán lại danh sách URL lỗi vào ô nhập liệu để thử lại"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Thử cào lại URL lỗi</span>
                    </Button>
                  </div>
                </div>

                <div className="max-h-52 overflow-y-auto divide-y divide-amber-900/30 p-2 text-xs">
                  {failedUrls.map((item, idx) => (
                    <div key={idx} className="p-2 flex items-start justify-between gap-3 hover:bg-amber-900/20 rounded transition-colors">
                      <div className="flex items-start gap-2 min-w-0">
                        <span className="font-mono text-[11px] text-amber-500 font-bold shrink-0 mt-0.5">
                          #{item.index}
                        </span>
                        <div className="min-w-0">
                          <a
                            href={item.url.startsWith('http') ? item.url : `https://${item.url}`}
                            target="_blank"
                            rel="noreferrer"
                            className="font-mono text-[11px] text-zinc-300 hover:text-amber-300 truncate block underline underline-offset-2"
                            title={item.url}
                          >
                            {item.url}
                          </a>
                          <span className="text-[10px] text-amber-400/90 block mt-0.5">
                            Lý do: {item.reason}
                          </span>
                        </div>
                      </div>
                      <span className="shrink-0 text-[10px] font-medium px-2 py-0.5 rounded bg-red-950/70 border border-red-800/60 text-red-300">
                        Đã bỏ qua
                      </span>
                    </div>
                  ))}
                </div>
              </Card>
            )}

            {/* Data Workspace Tabs */}
            <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full space-y-3">
              <TabsList className="w-full justify-start h-10 bg-card border border-border p-1 overflow-x-auto rounded-lg">
                <TabsTrigger value="products" className="text-xs font-medium gap-1.5 data-[state=active]:bg-zinc-800 data-[state=active]:text-zinc-100">
                  <Package className="h-3.5 w-3.5" />
                  <span>{t('tab.products', { count: products.length })}</span>
                </TabsTrigger>
                <TabsTrigger value="collections" className="text-xs font-medium gap-1.5 data-[state=active]:bg-zinc-800 data-[state=active]:text-zinc-100">
                  <Layers className="h-3.5 w-3.5" />
                  <span>{t('tab.collections', { count: discoveredCollections.length || collections.length })}</span>
                </TabsTrigger>
                <TabsTrigger value="logs" className="text-xs font-medium gap-1.5 data-[state=active]:bg-zinc-800 data-[state=active]:text-zinc-100">
                  <FileText className="h-3.5 w-3.5" />
                  <span>{t('tab.logs', { count: logs.length })}</span>
                  {failedUrls.length > 0 && (
                    <span className="ml-1 px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-amber-950/80 text-amber-400 border border-amber-800/80">
                      {failedUrls.length} lỗi
                    </span>
                  )}
                </TabsTrigger>
                <TabsTrigger value="guide" className="text-xs font-medium gap-1.5 data-[state=active]:bg-zinc-800 data-[state=active]:text-zinc-100">
                  <HelpCircle className="h-3.5 w-3.5 text-emerald-400" />
                  <span>{t('tab.guide_shopify')}</span>
                </TabsTrigger>
                <TabsTrigger value="deploy" className="text-xs font-medium gap-1.5 data-[state=active]:bg-zinc-800 data-[state=active]:text-zinc-100">
                  <Rocket className="h-3.5 w-3.5 text-zinc-400" />
                  <span>{t('tab.guide_vercel')}</span>
                </TabsTrigger>
              </TabsList>

              {/* TAB 1: PRODUCTS */}
              <TabsContent value="products" className="space-y-3">
                {products.length === 0 ? (
                  <Card className="border border-border/70 p-12 text-center bg-card/60 rounded-xl">
                    <Package className="h-10 w-10 text-zinc-600 mx-auto mb-3" />
                    <h3 className="text-sm font-semibold text-zinc-200">{t('table.empty_title')}</h3>
                    <p className="text-xs text-zinc-500 mt-1 max-w-sm mx-auto">
                      {t('table.empty_desc')}
                    </p>
                  </Card>
                ) : (
                  <Card className="border-border bg-card overflow-hidden rounded-xl">
                    {/* Filter bar */}
                    <div className="p-3 border-b border-border flex flex-col sm:flex-row items-center justify-between gap-2.5 bg-zinc-950/40">
                      <div className="relative flex-1 w-full sm:max-w-xs">
                        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-zinc-500" />
                        <Input
                          type="text"
                          placeholder={t('table.search_placeholder')}
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          className="pl-8 h-8 text-xs bg-zinc-900 border-border"
                        />
                      </div>

                      <div className="flex items-center gap-2 self-end sm:self-auto text-xs">
                        <span className="text-zinc-400 text-[11px]">{t('table.vendor_label')}</span>
                        <select
                          className="h-8 rounded border border-border bg-zinc-900 px-2 text-xs text-zinc-200 focus:outline-none"
                          value={selectedVendor}
                          onChange={(e) => setSelectedVendor(e.target.value)}
                        >
                          <option value="all">{t('table.vendor_all', { count: products.length })}</option>
                          {vendorList.map((v) => (
                            <option key={v} value={v}>
                              {v}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Table */}
                    <div className="max-h-[640px] overflow-auto">
                      <Table>
                        <TableHeader className="bg-zinc-900/90 sticky top-0 z-10 backdrop-blur-md">
                          <TableRow className="border-b border-border">
                            <TableHead className="w-[50px] text-xs font-semibold text-zinc-400">{t('table.col_image')}</TableHead>
                            <TableHead className="text-xs font-semibold text-zinc-400">{t('table.col_title')}</TableHead>
                            <TableHead className="text-xs font-semibold text-zinc-400">{t('table.col_collection')}</TableHead>
                            <TableHead className="text-xs font-semibold text-zinc-400">{t('table.col_vendor')}</TableHead>
                            <TableHead className="text-xs font-semibold text-zinc-400">{t('table.col_variants')}</TableHead>
                            <TableHead className="text-xs font-semibold text-zinc-400">
                              {t('table.col_price')} ({effectiveTargetCurrency !== 'ORIGINAL' ? effectiveTargetCurrency : 'Gốc'})
                            </TableHead>
                            <TableHead className="text-xs font-semibold text-zinc-400">{t('table.col_tags')}</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {filteredProducts.slice(0, 150).map((prod) => {
                            const firstImg = prod.images?.[0]?.src;
                            const priceMin = prod.variants?.[0]?.price;
                            const prodCurrency = prod._sourceCurrency || 'USD';
                            const prodTargetCurrency = effectiveTargetCurrency;
                            const prodRate = prodTargetCurrency === 'ORIGINAL' || prodCurrency === prodTargetCurrency
                              ? 1.0
                              : (prod._exchangeRate && prod._exchangeRate > 0)
                                ? prod._exchangeRate
                                : getHighestExchangeRate(prodCurrency, prodTargetCurrency);

                            const displayConvertedPrice = formatCurrencyPrice(
                              priceMin || '0',
                              prodTargetCurrency,
                              prodRate,
                              exportConfig.priceMultiplier,
                              prodCurrency,
                              priceAdjustment
                            );
                            return (
                              <TableRow key={prod.id || prod.handle} className="hover:bg-zinc-800/30 border-b border-border/50">
                                <TableCell className="p-2.5">
                                  {firstImg ? (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img
                                      src={firstImg}
                                      alt={prod.title}
                                      className="h-9 w-9 rounded object-cover bg-zinc-800 border border-zinc-700/60"
                                      loading="lazy"
                                    />
                                  ) : (
                                    <div className="h-9 w-9 rounded bg-zinc-900 flex items-center justify-center text-[10px] text-zinc-500 border border-zinc-800">
                                      -
                                    </div>
                                  )}
                                </TableCell>
                                <TableCell className="font-medium text-xs max-w-[240px]">
                                  <div className="truncate text-zinc-200" title={prod.title}>{prod.title}</div>
                                  <div className="font-mono text-[10px] text-zinc-500 truncate">{prod.handle}</div>
                                </TableCell>
                                <TableCell className="max-w-[180px]">
                                  <div className="flex flex-wrap gap-1">
                                    {exportConfig.targetCollection?.trim() && (
                                      <Badge
                                        variant="secondary"
                                        className="text-[10px] px-1.5 py-0 font-medium bg-indigo-950/80 text-indigo-300 border border-indigo-700/70"
                                        title="Custom Collection được gán vào file tải về"
                                      >
                                        ★ {exportConfig.targetCollection.trim()}
                                      </Badge>
                                    )}
                                    {prod.collections && prod.collections.length > 0 ? (
                                      prod.collections
                                        .filter((c) => c.toLowerCase() !== exportConfig.targetCollection?.trim().toLowerCase())
                                        .map((cName, cIdx) => (
                                          <Badge key={cIdx} variant="secondary" className="text-[10px] px-1.5 py-0 font-normal bg-zinc-800 text-zinc-300 border-zinc-700">
                                            {cName}
                                          </Badge>
                                        ))
                                    ) : !exportConfig.targetCollection?.trim() ? (
                                      <span className="text-xs text-zinc-500">-</span>
                                    ) : null}
                                  </div>
                                </TableCell>
                                <TableCell className="text-xs text-zinc-400">
                                  {exportConfig.vendorOverride.trim() ? (
                                    <span className="text-indigo-300 font-medium" title={`Gốc: ${prod.vendor || '-'}`}>
                                      {exportConfig.vendorOverride.trim()}
                                    </span>
                                  ) : (
                                    prod.vendor || '-'
                                  )}
                                </TableCell>
                                <TableCell>
                                  <span className="font-mono text-[11px] text-zinc-400">
                                    {prod.variants?.length || 1}
                                  </span>
                                </TableCell>
                                <TableCell className="font-mono font-semibold text-xs text-emerald-400">
                                  <div>{priceMin && !invalidCustomPrice ? displayConvertedPrice : '-'}</div>
                                  {prodTargetCurrency !== 'ORIGINAL' && prodCurrency !== prodTargetCurrency && priceMin && (
                                    <div className="text-[10px] text-zinc-500 font-normal">
                                      Gốc: {prodCurrency} {priceMin} (Wise: ×{prodRate})
                                    </div>
                                  )}
                                </TableCell>
                                <TableCell
                                  className="max-w-[140px] text-[10px] text-zinc-500 truncate"
                                  title={[
                                    Array.isArray(prod.tags) ? prod.tags.join(', ') : prod.tags,
                                    exportConfig.customTag.trim(),
                                  ].filter(Boolean).join(', ')}
                                >
                                  {[
                                    Array.isArray(prod.tags) ? prod.tags.join(', ') : prod.tags,
                                    exportConfig.customTag.trim(),
                                  ].filter(Boolean).join(', ') || '-'}
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>

                    {filteredProducts.length > 150 && (
                      <div className="p-2 text-center text-xs text-zinc-500 border-t border-border">
                        {t('table.preview_limit', { count: filteredProducts.length })}
                      </div>
                    )}
                  </Card>
                )}
              </TabsContent>

              {/* TAB 2: COLLECTIONS */}
              <TabsContent value="collections">
                {discoveredCollections.length === 0 && collections.length === 0 ? (
                  <Card className="border border-border/70 p-12 text-center bg-card/60 rounded-xl space-y-3">
                    <Layers className="h-10 w-10 text-zinc-600 mx-auto" />
                    <h3 className="text-sm font-semibold text-zinc-200">{t('collections_tab.empty_title')}</h3>
                    <p className="text-xs text-zinc-500 max-w-sm mx-auto">
                      {t('collections_tab.empty_desc')}
                    </p>
                  </Card>
                ) : (
                  <Card className="border-border bg-card overflow-hidden rounded-xl">
                    <div className="max-h-[640px] overflow-auto">
                      <Table>
                        <TableHeader className="bg-zinc-900/90 sticky top-0 z-10 backdrop-blur-md">
                          <TableRow className="border-b border-border">
                            <TableHead className="w-[50px] text-xs font-semibold text-zinc-400">{t('collections_tab.col_image')}</TableHead>
                            <TableHead className="text-xs font-semibold text-zinc-400">{t('collections_tab.col_title')}</TableHead>
                            <TableHead className="text-xs font-semibold text-zinc-400">{t('collections_tab.col_handle')}</TableHead>
                            <TableHead className="text-xs font-semibold text-zinc-400">{t('collections_tab.col_products')}</TableHead>
                            <TableHead className="text-xs font-semibold text-zinc-400">{t('collections_tab.col_sort')}</TableHead>
                            <TableHead className="text-xs font-semibold text-zinc-400">{t('collections_tab.col_action')}</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {(discoveredCollections.length > 0 ? discoveredCollections : collections).map((col) => {
                            const isSelected = selectedCollectionHandles.includes(col.handle);
                            const colTitle = col.title || col.handle;
                            const scrapedCount = products.filter((p) => {
                              if (!p.collections || p.collections.length === 0) return false;
                              return p.collections.some((c) => c.trim().toLowerCase() === colTitle.trim().toLowerCase());
                            }).length;

                            return (
                              <TableRow key={col.id || col.handle} className="hover:bg-zinc-800/30 border-b border-border/50">
                                <TableCell className="p-2.5">
                                  {col.image?.src ? (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img
                                      src={col.image.src}
                                      alt={col.title}
                                      className="h-9 w-9 rounded object-cover bg-zinc-800 border border-zinc-700/60"
                                      loading="lazy"
                                    />
                                  ) : (
                                    <div className="h-9 w-9 rounded bg-zinc-900 flex items-center justify-center text-[10px] text-zinc-500 border border-zinc-800">
                                      📁
                                    </div>
                                  )}
                                </TableCell>
                                <TableCell className="font-medium text-xs text-zinc-200">
                                  {col.title}
                                </TableCell>
                                <TableCell className="font-mono text-[11px] text-zinc-400">
                                  /collections/{col.handle}
                                </TableCell>
                                <TableCell className="font-mono text-xs text-zinc-300">
                                  <div>{col.products_count ?? '-'}</div>
                                  {scrapedCount > 0 && (
                                    <div className="text-[10px] text-emerald-400 font-medium">
                                      {t('collections_tab.crawled', { count: scrapedCount })}
                                    </div>
                                  )}
                                </TableCell>
                                <TableCell className="text-xs text-zinc-500">
                                  {col.sort_order || 'best-selling'}
                                </TableCell>
                                <TableCell>
                                  <div className="flex items-center gap-1.5">
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant={isSelected ? 'default' : 'outline'}
                                      onClick={() => handleToggleCollection(col.handle)}
                                      className="h-7 text-xs rounded px-2.5"
                                    >
                                      {isSelected ? t('collections_tab.selected') : t('collections_tab.add')}
                                    </Button>
                                    {scrapedCount > 0 && (
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        onClick={() => handleExportSingleCollection(col)}
                                        className="h-7 text-[11px] rounded px-2 border-emerald-700/60 text-emerald-300 hover:bg-emerald-950/50 hover:text-emerald-200"
                                        title={t('collections_tab.export_tooltip', { title: colTitle, count: scrapedCount })}
                                      >
                                        <Download className="h-3 w-3 mr-1" /> CSV ({scrapedCount})
                                      </Button>
                                    )}
                                  </div>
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

              {/* TAB 3: LOGS */}
              <TabsContent value="logs">
                <Card className="border-border bg-zinc-950 p-4 font-mono text-xs text-zinc-300 max-h-[500px] overflow-y-auto space-y-1 rounded-xl">
                  {logs.length === 0 ? (
                    <span className="text-zinc-600">{t('logs.empty')}</span>
                  ) : (
                    logs.map((log, idx) => (
                      <div key={idx} className="flex gap-2 leading-relaxed">
                        <span className="text-zinc-300">{log}</span>
                      </div>
                    ))
                  )}
                </Card>
              </TabsContent>

              {/* TAB 4: GUIDE */}
              <TabsContent value="guide">
                <Card className="border-border bg-card p-6 space-y-6 rounded-xl">
                  <div className="flex items-center gap-2.5 text-zinc-100 font-semibold text-base">
                    <HelpCircle className="h-5 w-5 text-emerald-400" />
                    <span>{t('guide.title')}</span>
                  </div>

                  <div className="space-y-4 text-xs leading-relaxed">
                    <div className="flex gap-3">
                      <div className="h-6 w-6 rounded bg-zinc-800 text-zinc-300 font-mono font-bold flex items-center justify-center shrink-0 text-xs border border-zinc-700">
                        1
                      </div>
                      <div>
                        <h4 className="font-semibold text-zinc-200">{t('guide.step1_title')}</h4>
                        <p className="text-zinc-400 mt-0.5">
                          {t('guide.step1_desc')}
                        </p>
                      </div>
                    </div>

                    <div className="flex gap-3">
                      <div className="h-6 w-6 rounded bg-zinc-800 text-zinc-300 font-mono font-bold flex items-center justify-center shrink-0 text-xs border border-zinc-700">
                        2
                      </div>
                      <div>
                        <h4 className="font-semibold text-zinc-200">{t('guide.step2_title')}</h4>
                        <p className="text-zinc-400 mt-0.5">
                          {t('guide.step2_desc')}
                        </p>
                      </div>
                    </div>

                    <div className="flex gap-3">
                      <div className="h-6 w-6 rounded bg-zinc-800 text-zinc-300 font-mono font-bold flex items-center justify-center shrink-0 text-xs border border-zinc-700">
                        3
                      </div>
                      <div>
                        <h4 className="font-semibold text-zinc-200">{t('guide.step3_title')}</h4>
                        <p className="text-zinc-400 mt-0.5">
                          {t('guide.step3_desc')}
                        </p>
                      </div>
                    </div>

                    <div className="flex gap-3">
                      <div className="h-6 w-6 rounded bg-zinc-800 text-zinc-300 font-mono font-bold flex items-center justify-center shrink-0 text-xs border border-zinc-700">
                        4
                      </div>
                      <div>
                        <h4 className="font-semibold text-zinc-200">{t('guide.step4_title')}</h4>
                        <p className="text-zinc-400 mt-0.5">
                          {t('guide.step4_desc')}
                        </p>
                      </div>
                    </div>
                  </div>
                </Card>
              </TabsContent>

              {/* TAB 5: DEPLOY */}
              <TabsContent value="deploy">
                <Card className="border-border bg-card p-6 space-y-6 rounded-xl">
                  <div className="flex items-center gap-2.5 text-zinc-100 font-semibold text-base">
                    <Rocket className="h-5 w-5 text-zinc-300" />
                    <span>{t('deploy.title')}</span>
                  </div>

                  <div className="space-y-4 text-xs">
                    <div className="flex gap-3">
                      <div className="h-6 w-6 rounded bg-zinc-800 text-zinc-300 font-mono font-bold flex items-center justify-center shrink-0 text-xs border border-zinc-700">
                        1
                      </div>
                      <div className="flex-1 space-y-2">
                        <h4 className="font-semibold text-zinc-200">{t('deploy.step1_title')}</h4>
                        <div className="relative">
                          <pre className="p-3 rounded-lg bg-zinc-950 font-mono text-[11px] text-zinc-300 border border-zinc-800 overflow-x-auto">
                            {`git add .
git commit -m "feat: complete enterprise UI per DESIGN.md"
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
                                `git add .\ngit commit -m "feat: complete enterprise UI per DESIGN.md"\ngit push -u origin main`,
                                'git'
                              )
                            }
                            className="absolute top-2 right-2 h-6 px-2 text-[11px] gap-1"
                          >
                            {copiedText === 'git' ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                            <span>{copiedText === 'git' ? t('deploy.copied') : t('deploy.copy')}</span>
                          </Button>
                        </div>
                      </div>
                    </div>

                    <div className="flex gap-3">
                      <div className="h-6 w-6 rounded bg-zinc-800 text-zinc-300 font-mono font-bold flex items-center justify-center shrink-0 text-xs border border-zinc-700">
                        2
                      </div>
                      <div>
                        <h4 className="font-semibold text-zinc-200">{t('deploy.step2_title')}</h4>
                        <p className="text-zinc-400 mt-0.5 leading-relaxed">
                          {t('deploy.step2_desc1')}<br />
                          {t('deploy.step2_desc2')}<br />
                          {t('deploy.step2_desc3')}
                        </p>
                      </div>
                    </div>
                  </div>
                </Card>
              </TabsContent>
            </Tabs>

          </div>
        </div>
      </main>

      {/* Minimal Enterprise Footer */}
      <footer className="border-t border-border/80 bg-card/40 mt-12 py-6">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-zinc-500">
          <div>
            {t('footer.legal', { year: new Date().getFullYear() })}
          </div>
          <div className="flex items-center gap-4 text-[11px]">
            <span>{t('footer.proxy_active')}</span>
            <span>&bull;</span>
            <span>{t('footer.auto_multi')}</span>
            <span>&bull;</span>
            <span>{t('footer.zip_ready')}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default function HomePage() {
  return (
    <LanguageProvider>
      <ScraperApp />
    </LanguageProvider>
  );
}
