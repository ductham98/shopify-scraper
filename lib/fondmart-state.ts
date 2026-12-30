import acorn from 'next/dist/compiled/acorn';
import type { ShopifyProduct, ShopifyVariant, ShopifyImage } from '../types/shopify';
import { isFondmartProductPath } from './fondmart-url';

// Nuxt 2 serializes its public state as literals and a de-duplicating IIFE.
// Parse only this data grammar. Never eval, run the page script, or invoke its functions.
type Ast = { type: string; [key: string]: any };
type Data = null | boolean | number | string | Data[] | { [key: string]: Data };
const dictionary = (value: unknown): Record<string, any> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, any> : {};
const str = (value: unknown): string => typeof value === 'string' ? value.trim() : '';
const bad = (message: string): never => { throw new Error(`FondMart: ${message}`); };

export function readNuxtProductState(html: string): Record<string, any> | null {
  const script = Array.from(html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)).map(m => m[1]).find(s => /^\s*window\.__NUXT__\s*=/.test(s));
  if (!script) return null;
  const start = script.match(/^\s*window\.__NUXT__\s*=\s*/)?.[0].length ?? 0;
  const tree = acorn.parseExpressionAt(script, start, { ecmaVersion: 2020 }) as Ast;
  const env = new Map<string, Data>();
  let steps = 0;
  function read(node: Ast, depth = 0): Data {
    if (!node || depth > 100 || ++steps > 150000) return bad('Dữ liệu Nuxt vượt giới hạn hoặc không hợp lệ.');
    if (node.type === 'Literal' && (node.value === null || ['string', 'number', 'boolean'].includes(typeof node.value))) return node.value;
    if (node.type === 'Identifier' && env.has(node.name)) return env.get(node.name)!;
    if (node.type === 'UnaryExpression' && node.operator === '-' && node.argument.type === 'Literal' && typeof node.argument.value === 'number') return -node.argument.value;
    if (node.type === 'ArrayExpression') return node.elements.map((n: Ast) => n ? read(n, depth + 1) : null);
    if (node.type === 'ObjectExpression') {
      const obj: Record<string, Data> = Object.create(null);
      for (const p of node.properties) {
        if (p.type !== 'Property' || p.kind !== 'init' || p.computed || p.method || p.shorthand) return bad('Thuộc tính Nuxt không được hỗ trợ.');
        const key = p.key.type === 'Identifier' ? p.key.name : p.key.type === 'Literal' ? String(p.key.value) : '';
        if (!key || ['__proto__', 'prototype', 'constructor'].includes(key)) return bad('Tên trường Nuxt không hợp lệ.');
        obj[key] = read(p.value, depth + 1);
      }
      return obj;
    }
    // The serializer uses Array(n) followed by numeric index assignments; construct locally.
    if (node.type === 'CallExpression' && node.callee.type === 'Identifier' && node.callee.name === 'Array' && node.arguments.length === 1 && node.arguments[0].type === 'Literal') {
      const size = node.arguments[0].value;
      if (Number.isInteger(size) && size >= 0 && size <= 10000) return Array(size).fill(null);
    }
    return bad('Kiểu dữ liệu Nuxt không được hỗ trợ.');
  }
  let root: Ast = tree;
  if (tree.type === 'CallExpression' && tree.callee.type === 'FunctionExpression') {
    const fn = tree.callee;
    if (fn.params.length !== tree.arguments.length || fn.params.some((p: Ast) => p.type !== 'Identifier')) return bad('Tham số Nuxt không hợp lệ.');
    const args = tree.arguments.map((arg: Ast) => read(arg));
    fn.params.forEach((p: Ast, i: number) => env.set(p.name, args[i]));
    const statements: Ast[] = fn.body.body;
    const last = statements.pop();
    if (last?.type !== 'ReturnStatement') return bad('Thiếu dữ liệu trả về Nuxt.');
    for (const statement of statements) {
      const e = statement.expression;
      if (statement.type !== 'ExpressionStatement' || e?.type !== 'AssignmentExpression' || e.operator !== '=' || e.left.type !== 'MemberExpression' || !e.left.computed || e.left.object.type !== 'Identifier' || e.left.property.type !== 'Literal') return bad('Cấu trúc Nuxt không được hỗ trợ.');
      const array = env.get(e.left.object.name);
      const index = e.left.property.value;
      if (!Array.isArray(array) || !Number.isInteger(index) || index < 0 || index >= array.length) return bad('Chỉ số Nuxt không hợp lệ.');
      array[index] = read(e.right);
    }
    root = last.argument;
  }
  // Read only the product page's data; navigation, recommendations and unrelated state are not needed.
  if (root.type !== 'ObjectExpression') return bad('Không tìm thấy dữ liệu Nuxt.');
  const dataNode = root.properties.find((p: Ast) => p.type === 'Property' && !p.computed && (p.key.name === 'data' || p.key.value === 'data'))?.value;
  if (dataNode?.type !== 'ArrayExpression') return bad('Không tìm thấy dữ liệu trang sản phẩm.');
  const entry = dataNode.elements.find((n: Ast) => n?.type === 'ObjectExpression' && n.properties.some((p: Ast) => p.type === 'Property' && !p.computed && (p.key.name === 'productDetail' || p.key.value === 'productDetail')));
  if (!entry) return bad('Không tìm thấy productDetail trong Nuxt.');
  // Extract only fields required for the product, not other page data.
  const result: Record<string, any> = Object.create(null);
  for (const property of entry.properties) {
    const key = property.key?.name ?? property.key?.value;
    if (property.type === 'Property' && !property.computed && ['productDetail', 'navigation'].includes(key)) result[key] = read(property.value);
  }
  return result;
}

function money(value: unknown): number | null {
  if ((typeof value !== 'string' && typeof value !== 'number') || String(value).trim() === '' || !/^\d+(?:\.\d+)?$/.test(String(value))) return null;
  const n = Number(value); return Number.isFinite(n) && n >= 0 ? n : null;
}
function quantity(value: unknown): number | undefined {
  const n = money(value); return n !== null && Number.isSafeInteger(n) ? n : undefined;
}
const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function urls(value: unknown, base: string): string[] {
  const list = Array.isArray(value) ? value : typeof value === 'string' ? value.split(';') : [];
  return list.flatMap(item => {
    if (typeof item !== 'string' || !item.trim()) return [];
    try { const u = new URL(item.trim(), base); return ['http:', 'https:'].includes(u.protocol) && !u.username && !u.password && !/\/no-image\./i.test(u.pathname) ? [u.href] : []; } catch { return []; }
  });
}

export function normalizeFondmartState(state: Record<string, any>, html: string, targetUrl: string): ShopifyProduct & { _currency: string; _source: string; _url: string } {
  const product = dictionary(state.productDetail);
  const path = new URL(targetUrl).pathname;
  const sku = str(product.sku);
  const title = str(product.title);
  if (!isFondmartProductPath(path) || !sku || !title || !path.toLowerCase().endsWith(`-${sku.toLowerCase()}.html`)) return bad('Dữ liệu không khớp URL sản phẩm.');
  // Public storefront labels the variant prices USD; don't export an unverified other currency.
  const body = html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]*>/g, ' ');
  if (!/\bUSD\s*\d/i.test(body)) return bad('Không xác minh được giá USD trên trang.');
  const gallery: ShopifyImage[] = [];
  const imageIds = new Map<string, number>();
  const addImages = (value: unknown): number | undefined => {
    let first: number | undefined;
    for (const src of urls(value, targetUrl)) {
      if (!imageIds.has(src)) { const id = gallery.length + 1; imageIds.set(src, id); gallery.push({ id, position: id, src, alt: title }); }
      first ??= imageIds.get(src);
    }
    return first;
  };
  addImages(product.image); addImages(product.imageList);
  const groups = dictionary(product.variantColorGroupInfo);
  const variants: ShopifyVariant[] = [];
  const colors = new Set<string>(), sizes = new Set<string>(), combinations = new Set<string>(), ids = new Set<string>();
  for (const [rawColor, rows] of Object.entries(groups)) {
    const color = rawColor.trim();
    if (!color || !Array.isArray(rows) || !rows.length) return bad('Nhóm màu không có dữ liệu size.');
    for (const row of rows) {
      const v = dictionary(row);
      const size = str(v.size);
      const variantId = str(v.code) || str(v.sonSku);
      const price = money(v.actualPrice ?? v.price);
      const regular = money(v.price);
      const inventory = quantity(v.channelInventory);
      if (!size || !variantId || price === null || inventory === undefined || (str(v.sku) && str(v.sku) !== sku)) return bad('Thiếu giá, SKU hoặc tồn kho của một biến thể.');
      const combination = JSON.stringify([color.toLowerCase(), size.toLowerCase()]);
      if (combinations.has(combination) || ids.has(variantId)) return bad('Biến thể bị trùng trong dữ liệu nguồn.');
      combinations.add(combination); ids.add(variantId); colors.add(color); sizes.add(size);
      const image_id = addImages(v.picture);
      const grams = quantity(v.weight);
      variants.push({ id: variantId, title: `${color} / ${size}`, sku: str(v.sonSku) || null, price: price.toFixed(2), compare_at_price: regular !== null && regular > price ? regular.toFixed(2) : null,
        position: variants.length + 1, option1: color, option2: size, option3: null, inventory_quantity: inventory === 0 ? 0 : undefined, image_id, grams, requires_shipping: true });
    }
  }
  if (!variants.length || !gallery.length) return bad('Không có ảnh hoặc danh sách biến thể trong Nuxt.');
  const attributes = Array.isArray(product.descText) ? product.descText.flatMap((entry: any) => {
    const name = str(entry?.attributeEnName), value = str(entry?.attributeValueEnName);
    return name && value ? [`<li><strong>${escape(name)}:</strong> ${escape(value)}</li>`] : [];
  }) : [];
  if (!attributes.length) return bad('Không có mô tả thuộc tính sản phẩm.');
  const categories: string[] = Array.isArray(state.navigation) ? Array.from(new Set<string>(state.navigation.map((n: any) => str(n?.name)).filter((name: string) => name && name.toLowerCase() !== 'home'))) : [];
  const handle = path.split('/').filter(Boolean).pop()!.replace(/\.html$/i, '').toLowerCase();
  return { id: sku, title, handle, vendor: str(product.supplier), body_html: `<ul>${attributes.join('')}</ul>`, product_type: categories[categories.length - 1] || '', tags: categories.join(', '), collections: categories,
    variants, images: gallery, options: [{ name: 'Color', position: 1, values: Array.from(colors) }, { name: 'Size', position: 2, values: Array.from(sizes) }], status: variants.every(v => v.inventory_quantity === 0) ? 'draft' : 'active', _currency: 'USD', _source: 'fondmart', _url: targetUrl };
}
