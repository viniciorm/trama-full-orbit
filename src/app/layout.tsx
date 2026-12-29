import type { Metadata, Viewport } from 'next';
import './globals.css';
import { TramaI18nProvider } from '@/lib/i18n';
import { WalletProvider } from '@/components/wallet-provider';
import { TramaHeader } from '@/components/trama-header';
import { TramaFooter } from '@/components/trama-footer';

export const metadata: Metadata = {
  title: 'TRAMA — Trust in Every Milestone | Acuerdos y Pagos Protegidos',
  description:
    'TRAMA — Trust in Every Milestone. Built on Stellar. Designed for everyone. Protected milestone agreements, verifiable evidence, and Passkey-powered USDC escrow.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#f8faf9',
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
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Manrope:wght@600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-[#F8FAF9] text-[#0F172A]">
        <TramaI18nProvider>
          <WalletProvider>
            <div className="flex min-h-screen flex-col overflow-x-clip">
              <TramaHeader />
              <main
                id="main-content"
                tabIndex={-1}
                className="mx-auto w-full max-w-5xl flex-1 px-3 py-5 focus:outline-none sm:px-6 lg:py-10"
              >
                {children}
              </main>
              <TramaFooter />
            </div>
          </WalletProvider>
        </TramaI18nProvider>
      </body>
    </html>
  );
}
