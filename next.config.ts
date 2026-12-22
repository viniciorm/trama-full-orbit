import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  serverExternalPackages: ['pg'],
  webpack(config) {
    // smart-account-kit's optional StellarWalletsKitAdapter pulls Stellar Wallets Kit's MetaMask module,
    // whose dependency (@metamask/connect-stellar@0.3.0) imports the legacy v1 package name and breaks bundling.
    // TRAMA never uses that MetaMask module (excluded in StellarWalletsKitV2Adapter), so it is aliased out.
    config.resolve = config.resolve || {};
    config.resolve.alias = {
      ...(config.resolve.alias || {}),
      '@metamask/connect-stellar': false,
    };
    return config;
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=()',
          },
        ],
      },
    ];
  },
};

export default nextConfig;
