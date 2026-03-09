import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Enable experimental features if needed
  // experimental: {},

  // Configure image domains for external images (GitHub avatars)
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'avatars.githubusercontent.com',
        pathname: '/u/**',
      },
    ],
  },

  // Transpile packages if needed
  transpilePackages: [],

  // Externalize native/WASM packages for server-only use
  serverExternalPackages: [
    '@astrojs/compiler',
    'tree-sitter',
    'tree-sitter-javascript',
    'tree-sitter-typescript',
    'tree-sitter-python',
    'svelte',
    'tiktoken', // WASM-based tokenizer for server-side token counting
  ],

  // Empty Turbopack config to silence webpack warning in Next.js 16
  turbopack: {
    // Note: WASM handling is automatic in Turbopack, but we need to mark tiktoken for server-only use
  },

  // Configure webpack to handle native modules (still needed for webpack mode)
  webpack: (config, { isServer }) => {
    if (!isServer) {
      // Completely exclude native/WASM packages from client bundle
      config.externals = config.externals || [];

      const externals = [
        '@astrojs/compiler',
        'tree-sitter',
        'tree-sitter-javascript',
        'tree-sitter-typescript',
        'tree-sitter-python',
        'svelte',
      ];

      if (Array.isArray(config.externals)) {
        config.externals.push(...externals);
      }

      // Also set fallbacks to false
      config.resolve.fallback = {
        ...config.resolve.fallback,
        ...Object.fromEntries(externals.map(pkg => [pkg, false])),
      };
    }

    return config;
  },
};

export default nextConfig;
