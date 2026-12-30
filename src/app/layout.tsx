import type { Metadata, Viewport } from 'next';
import './globals.css';
import { TramaI18nProvider } from '@/lib/i18n';
import { WalletProvider } from '@/components/wallet-provider';
import { TramaShell } from '@/components/trama-shell';

export const metadata: Metadata = {
  title: 'TRAMA — Trust in Every Milestone | Acuerdos y Pagos Protegidos',
  description:
    'TRAMA — Trust in Every Milestone. Built on Stellar. Designed for everyone. Tu trabajo vale. Tu dinero también.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0B1020',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Manrope:wght@600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-[#FAF8F4] text-[#0F172A]">
        <TramaI18nProvider>
          <WalletProvider>
            <TramaShell>{children}</TramaShell>
          </WalletProvider>
        </TramaI18nProvider>
      </body>
    </html>
  );
}
