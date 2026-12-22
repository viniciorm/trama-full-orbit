import type { Metadata, Viewport } from 'next';
import './globals.css';
import { WalletProvider } from '@/components/wallet-provider';
import { TramaHeader } from '@/components/trama-header';

export const metadata: Metadata = {
  title: 'TRAMA — Acuerdos y Pagos Protegidos por Hitos',
  description:
    'Contratación directa, verificación de cumplimiento y custodia programable en dólares digitales sobre Stellar.',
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
    <html lang="es">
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
        <WalletProvider>
          <div className="flex min-h-screen flex-col overflow-x-clip">
            <TramaHeader />
            <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 lg:py-10">
              {children}
            </main>
            <footer className="border-t border-[#E2E8F0] bg-white py-6 text-center text-xs text-[#64748B]">
              <div className="mx-auto max-w-5xl px-4">
                TRAMA · Custodia por hitos con Trustless Work sobre Stellar Testnet · Cero datos personales en blockchain
              </div>
            </footer>
          </div>
        </WalletProvider>
      </body>
    </html>
  );
}
