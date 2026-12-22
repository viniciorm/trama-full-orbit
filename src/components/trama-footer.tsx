'use client';

import React from 'react';
import { useTramaI18n } from '@/lib/i18n';

export function TramaFooter() {
  const { t } = useTramaI18n();
  return (
    <footer className="border-t border-[#E2E8F0] bg-white py-6 text-center text-xs text-[#64748B]">
      <div className="mx-auto max-w-5xl px-4 leading-relaxed">
        {t(
          'TRAMA · Construido sobre Stellar, diseñado para todos · Custodia oficial Trustless Work V2 en Stellar Testnet · Cero datos personales en blockchain',
          'TRAMA · Built on Stellar. Designed for everyone. · Official Trustless Work V2 Escrow on Stellar Testnet · Zero personal data on-chain'
        )}
      </div>
    </footer>
  );
}
