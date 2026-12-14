import type {NextConfig} from 'next';

const nextConfig: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ["pdfjs-dist"],
  outputFileTracingIncludes: {
    '/api/integrations/sisrun': ['./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs'],
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          {key: 'X-Content-Type-Options', value: 'nosniff'},
          {key: 'Referrer-Policy', value: 'no-referrer'},
          {key: 'X-Frame-Options', value: 'DENY'},
        ],
      },
    ];
  },
};

export default nextConfig;
