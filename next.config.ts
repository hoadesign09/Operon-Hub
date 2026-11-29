import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ['mysql2', 'pdfmake', 'exceljs'],
  experimental: {
    optimizePackageImports: [
      '@tabler/icons-react',
      'recharts',
      'dayjs',
      '@dnd-kit/core',
      '@dnd-kit/sortable',
      '@dnd-kit/utilities',
    ],
  },
};

export default nextConfig;
