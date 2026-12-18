import type { Metadata, Viewport } from 'next';
import { Inter, Manrope } from 'next/font/google';
import './globals.css';
import { WalletProvider } from '@/components/wallet-provider';
import { TramaHeader } from '@/components/trama-header';

const manrope = Manrope({
  subsets: ['latin'],
  variable: '--font-manrope',
  weight: ['600', '700', '800'],
});

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  weight: ['400', '500', '600'],
});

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
    <html lang="es" className={`${manrope.variable} ${inter.variable}`}>
      <body className="min-h-screen bg-[#F8FAF9] text-[#0F172A]">
        <WalletProvider>
          <div className="flex min-h-screen flex-col">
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
