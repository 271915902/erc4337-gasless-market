import { createConfig, http } from 'wagmi';
import { sepolia, mainnet } from 'wagmi/chains';
import { injected } from 'wagmi/connectors';

/**
 * 创建并导出 wagmi 配置对象，包含默认链与连接器。
 * - 链：mainnet 与 sepolia
 * - 传输：使用公共 RPC（可通过 NEXT_PUBLIC_RPC_URL 覆盖）
 * - 连接器：Injected（浏览器钱包，如 MetaMask）
 *
 * 函数级注释：
 * 本函数负责集中管理 wagmi 的配置，供应用顶层 Provider 使用，
 * 以便统一链与连接器设置，后续可在此扩展 WalletConnect 或其他连接器。
 */
export function createWagmiConfig() {
  const rpcUrl = process.env.NEXT_PUBLIC_RPC_URL;
  console.log(process.env.NEXT_PUBLIC_RPC_URL, '6666666');
  const transports = {
    [mainnet.id]: http(rpcUrl || 'https://rpc.ankr.com/eth'),
    [sepolia.id]: http(rpcUrl || 'https://rpc.sepolia.org'),
  } as const;

  return createConfig({
    chains: [mainnet, sepolia],
    transports,
    connectors: [
      injected({
        shimDisconnect: true,
      }),
    ],
    ssr: true,
  });
}

/**
 * 导出全局 wagmi 配置实例。
 * 使用统一实例避免多处重复创建，确保 Provider 正常工作。
 */
export const wagmiConfig = createWagmiConfig();
