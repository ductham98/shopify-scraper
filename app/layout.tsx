import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  icons: {
    icon: '/favicon.png',
  },
  title: 'Shopify Store Scraper & CSV Exporter | Cào & Xuất CSV Chuẩn Shopify',
  description: 'Công cụ cào toàn bộ sản phẩm, bộ sưu tập (collections), hình ảnh và biến thể từ bất kỳ store Shopify nào, tự động xuất file CSV chuẩn 100% để import vào Shopify.',
  keywords: ['shopify scraper', 'shopify product import csv', 'shopify collection exporter', 'shopify crawler', 'cào sản phẩm shopify'],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@300;400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="bg-background text-foreground antialiased min-h-screen">
        {children}
      </body>
    </html>
  );
}
