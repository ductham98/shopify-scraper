import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const targetUrl = searchParams.get('url');

  if (!targetUrl) {
    return NextResponse.json({ error: 'Thiếu tham số url.' }, { status: 400 });
  }

  try {
    const cleanBase = targetUrl.replace(/\/+$/, '');
    const testProductsUrl = `${cleanBase}/products.json?limit=1&country=US&currency=USD`;
    const testCollectionsUrl = `${cleanBase}/collections.json?limit=1&country=US&currency=USD`;

    const headers = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
      'Accept': 'application/json',
      'Accept-Language': 'en-US,en;q=0.9',
      'Cookie': 'localization=US; cart_currency=USD',
    };

    const [prodRes, colRes] = await Promise.allSettled([
      fetch(testProductsUrl, { headers, cache: 'no-store' }),
      fetch(testCollectionsUrl, { headers, cache: 'no-store' }),
    ]);

    let productsAccessible = false;
    let collectionsAccessible = false;
    let firstProductSample = null;

    if (prodRes.status === 'fulfilled' && prodRes.value.ok) {
      try {
        const prodData = await prodRes.value.json();
        if (prodData && Array.isArray(prodData.products)) {
          productsAccessible = true;
          firstProductSample = prodData.products[0] || null;
        }
      } catch {
        // Ignored
      }
    }

    if (colRes.status === 'fulfilled' && colRes.value.ok) {
      try {
        const colData = await colRes.value.json();
        if (colData && Array.isArray(colData.collections)) {
          collectionsAccessible = true;
        }
      } catch {
        // Ignored
      }
    }

    return NextResponse.json({
      success: true,
      baseUrl: cleanBase,
      productsAccessible,
      collectionsAccessible,
      sampleProduct: firstProductSample ? {
        title: firstProductSample.title,
        handle: firstProductSample.handle,
        vendor: firstProductSample.vendor,
        image: firstProductSample.images?.[0]?.src || null,
      } : null,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
