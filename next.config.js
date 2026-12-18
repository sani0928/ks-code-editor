/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Keep canonical, sharing and verification tags in the initial head for every reader.
  htmlLimitedBots: /.*/,
  // monaco-vim must use the same editor API as @monaco-editor/react's AMD loader.
  turbopack: {
    resolveAlias: {
      'monaco-editor/esm/vs/editor/editor.api': './lib/vimMonacoApi.js',
    },
  },
  async headers() {
    return [
      {
        source: '/musics/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
    ];
  },
};

module.exports = nextConfig;

