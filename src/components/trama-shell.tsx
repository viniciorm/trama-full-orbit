'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import { TramaHeader } from './trama-header';
import { TramaFooter } from './trama-footer';

export function TramaShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isLanding = pathname === '/';

  return (
    <div
      className={`flex min-h-screen flex-col overflow-x-clip ${
        isLanding ? 'bg-[#FAF8F4] text-[#0B1020]' : 'bg-[#F8FAF9] text-[#0F172A]'
      }`}
    >
      <TramaHeader isLanding={isLanding} />
      {isLanding ? (
        <main
          id="main-content"
          tabIndex={-1}
          className="w-full flex-1 focus:outline-none"
        >
          {children}
        </main>
      ) : (
        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-5xl flex-1 px-3 py-5 focus:outline-none sm:px-6 lg:py-10"
        >
          {children}
        </main>
      )}
      <TramaFooter isLanding={isLanding} />
    </div>
  );
}
