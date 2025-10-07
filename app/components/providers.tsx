'use client';
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { WagmiProvider } from 'wagmi';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TxLoadingProvider } from './tx-loading-provider';
import { wagmiConfig } from '../lib/wagmi';

/**
 * Gasless（AA 开关）上下文类型定义。
 */
type GaslessContextValue = {
  enabled: boolean;
  setEnabled: (v: boolean) => void;
};

const GaslessContext = createContext<GaslessContextValue | undefined>(undefined);

/**
 * SmartAccountProvider 组件：提供 Gasless（AA）开关的全局状态。
 * - 初始化：从 localStorage 读取 gaslessEnabled 状态
 * - 持久化：状态变化时写回 localStorage
 *
 * 函数级注释：
 * 此 Provider 负责管理全局的“是否开启智能账户（4337）”开关，
 * 供页面与组件通过 useGasless() 读取与更新，从而在后续发起交易时
 * 决定走 EOA（普通签名）还是 AA（UserOperation）。
 */
export function SmartAccountProvider({ children }: { children: React.ReactNode }) {
  const [enabled, setEnabled] = useState<boolean>(false);

  useEffect(() => {
    try {
      const stored = localStorage.getItem('gaslessEnabled');
      if (stored != null) {
        setEnabled(stored === 'true');
      }
    } catch {
      /* 忽略非浏览器环境 */
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('gaslessEnabled', String(enabled));
    } catch {
      /* 忽略非浏览器环境 */
    }
  }, [enabled]);

  const value = useMemo(() => ({ enabled, setEnabled }), [enabled]);

  return <GaslessContext.Provider value={value}>{children}</GaslessContext.Provider>;
}

/**
 * useGasless Hook：读取并更新 Gasless（AA）开关状态。
 *
 * 函数级注释：
 * 提供访问 SmartAccountProvider 中上下文的简便接口，
 * 若未在 Provider 内使用，将抛出错误便于定位问题。
 */
export function useGasless() {
  const ctx = useContext(GaslessContext);
  if (!ctx) throw new Error('useGasless 必须在 SmartAccountProvider 内使用');
  return ctx;
}

/**
 * Providers 组件：应用顶层 Provider 组合（WagmiProvider + QueryClientProvider + SmartAccountProvider）。
 *
 * 函数级注释：
 * 统一提供区块链连接（wagmi）、数据缓存（react-query）与 AA 开关上下文，
 * 供 App Router 下的所有页面与组件使用。
 */
export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());

  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <SmartAccountProvider>
          <TxLoadingProvider>{children}</TxLoadingProvider>
        </SmartAccountProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
