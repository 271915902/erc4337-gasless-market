import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  /* config options here */
  // 转译 ESM 包，避免客户端去请求包内部源文件导致 404 噪音
  transpilePackages: ['viem', 'permissionless'],
};

export default nextConfig;
