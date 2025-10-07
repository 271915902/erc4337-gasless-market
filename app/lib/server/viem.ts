import { createPublicClient, http } from 'viem';
import { mainnet, sepolia } from 'viem/chains';

/**
 * 服务器端 viem PublicClient 工具：按 chainId 构建只读客户端。
 * 优先使用服务端专用 `RPC_URL`，否则回退到 `NEXT_PUBLIC_RPC_URL`，再回退到默认公共 RPC。
 */
export function getPublicClient(chainId: number) {
  const rpcUrl = process.env.RPC_URL || process.env.NEXT_PUBLIC_RPC_URL;
  const chain = chainId === mainnet.id ? mainnet : sepolia; // 目前支持 mainnet/sepolia
  const url =
    rpcUrl ||
    (chainId === mainnet.id
      ? 'https://rpc.ankr.com/eth'
      : chainId === sepolia.id
        ? 'https://rpc.sepolia.org'
        : '');

  return createPublicClient({
    chain,
    transport: http(url),
  });
}
