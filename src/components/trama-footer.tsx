'use client';

import React from 'react';
import { ExternalLink } from 'lucide-react';
import { useTramaI18n } from '@/lib/i18n';

export function TramaFooter({ isLanding = false }: { isLanding?: boolean }) {
  const { isAdvancedView, setViewMode, t } = useTramaI18n();

  if (isLanding) {
    return (
      <footer className="border-t border-white/10 bg-[#0B1020] py-7 text-xs text-[#CBD5E1]">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 sm:flex-row sm:px-6">
          <div className="text-center leading-relaxed sm:text-left">
            <p className="font-semibold text-[#F5F7FB]">
              TRAMA — Trust in Every Milestone. ·{' '}
              <span className="text-[#42E8B4]">
                Built on Stellar. Designed for everyone.
              </span>
            </p>
            <p className="mt-0.5 text-[11px] text-[#94A3B8]">
              {t(
                'Entorno exclusivo de práctica en Stellar Testnet (USDC de prueba sin valor monetario real) · Custodia oficial Trustless Work V2 · Cero datos personales en blockchain',
                'Stellar Testnet practice environment only (test USDC with zero real monetary value) · Official Trustless Work V2 Escrow · Zero personal data on-chain'
              )}
            </p>
          </div>

          <nav
            aria-label={t(
              'Enlaces de evaluación y proyecto',
              'Project & evaluator links'
            )}
            className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-[11px] font-semibold"
          >
            <a
              href="https://youtu.be/NnNQRZPsFJM"
              target="_blank"
              rel="noreferrer"
              data-testid="footer-demo-video-link"
              className="inline-flex items-center gap-1 text-[#42E8B4] hover:underline"
            >
              {t('Video Oficial (1:56)', 'Official Video (1:56)')}
              <ExternalLink className="h-3 w-3" />
            </a>
            <a
              href="https://github.com/viniciorm/trama-full-orbit"
              target="_blank"
              rel="noreferrer"
              data-testid="footer-github-link"
              className="inline-flex items-center gap-1 text-[#F5F7FB] hover:underline"
            >
              GitHub
              <ExternalLink className="h-3 w-3" />
            </a>
            <a
              href="https://github.com/viniciorm/trama-full-orbit/blob/main/docs/EVALUATION-GUIDE-3-MIN.md"
              target="_blank"
              rel="noreferrer"
              data-testid="footer-eval-guide-link"
              className="inline-flex items-center gap-1 text-[#F5F7FB] hover:underline"
            >
              {t('Guía de Evaluación (3 min)', 'Evaluation Guide (3 min)')}
              <ExternalLink className="h-3 w-3" />
            </a>
            <button
              type="button"
              onClick={() => setViewMode(isAdvancedView ? 'simple' : 'advanced')}
              data-testid="footer-toggle-view-mode-btn"
              className="min-h-[32px] rounded-md border border-white/20 bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white hover:border-[#42E8B4]"
            >
              {isAdvancedView
                ? t('Cambiar a Modo Simple', 'Switch to Simple Mode')
                : t('Activar Modo Avanzado', 'Enable Advanced Mode')}
            </button>
          </nav>
        </div>
      </footer>
    );
  }

  return (
    <footer className="border-t border-[#E2E8F0] bg-white py-6 text-xs text-[#475569]">
      <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-3 px-4 sm:flex-row">
        <div className="text-center leading-relaxed sm:text-left">
          <p className="font-semibold text-[#0F172A]">
            TRAMA — Trust in Every Milestone.
          </p>
          <p className="mt-0.5 text-[11px] text-[#475569]">
            {t(
              'Construido sobre Stellar, diseñado para todos · Custodia oficial Trustless Work V2 en Stellar Testnet · Cero datos personales en blockchain',
              'Built on Stellar. Designed for everyone. · Official Trustless Work V2 Escrow on Stellar Testnet · Zero personal data on-chain'
            )}
          </p>
        </div>

        <nav
          aria-label={t(
            'Enlaces de evaluación y proyecto',
            'Project & evaluator links'
          )}
          className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-[11px] font-semibold"
        >
          <a
            href="https://youtu.be/NnNQRZPsFJM"
            target="_blank"
            rel="noreferrer"
            data-testid="footer-demo-video-link"
            className="inline-flex items-center gap-1 text-[#047857] hover:underline"
          >
            {t('Video Demo (1:56)', 'Demo Video (1:56)')}
            <ExternalLink className="h-3 w-3" />
          </a>
          <a
            href="https://github.com/viniciorm/trama-full-orbit"
            target="_blank"
            rel="noreferrer"
            data-testid="footer-github-link"
            className="inline-flex items-center gap-1 text-[#0F172A] hover:underline"
          >
            GitHub
            <ExternalLink className="h-3 w-3" />
          </a>
          <a
            href="https://github.com/viniciorm/trama-full-orbit/blob/main/docs/EVALUATION-GUIDE-3-MIN.md"
            target="_blank"
            rel="noreferrer"
            data-testid="footer-eval-guide-link"
            className="inline-flex items-center gap-1 text-[#0F172A] hover:underline"
          >
            {t('Guía 3 min', '3-Min Guide')}
            <ExternalLink className="h-3 w-3" />
          </a>
          <button
            type="button"
            onClick={() => setViewMode(isAdvancedView ? 'simple' : 'advanced')}
            data-testid="footer-toggle-view-mode-btn"
            className="min-h-[32px] rounded-md border border-[#CBD5E1] bg-[#F8FAF9] px-2.5 py-1 text-[11px] font-semibold text-[#0F172A] hover:border-[#047857]"
          >
            {isAdvancedView
              ? t('Cambiar a Modo Simple', 'Switch to Simple Mode')
              : t('Activar Auditoría · Web3', 'Enable Audit · Web3')}
          </button>
        </nav>
      </div>
    </footer>
  );
}
