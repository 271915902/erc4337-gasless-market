'use client';
import React, { useMemo } from 'react';
import { useAccount, useConnect, useDisconnect } from 'wagmi';
import { Button } from '../ui/button';
import { useGasless } from '../providers';

/**
 * 工具函数：截断地址，便于显示。
 *
 * 函数级注释：
 * 将地址格式化为 0x1234...abcd 的形式，提升可读性。
 */
function formatAddress(addr?: string) {
  if (!addr) return '';
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

/**
 * ConnectButton 组件：钱包连接/断开按钮，展示当前连接状态与 AA 开关提示。
 *
 * 函数级注释：
 * 使用 wagmi 的 useConnect/useDisconnect/useAccount 完成 EOA 钱包连接，
 * 并基于全局 AA 开关（useGasless）显示当前是否开启智能账户；
 * 在后续链上交互（如上架/购买）中可根据该状态切换交易方式。
 */
export function ConnectButton() {
  const { address, isConnected } = useAccount();
  const { connectors, connect, isPending } = useConnect();
  const { disconnect } = useDisconnect();
  const { enabled } = useGasless();

  const primary = useMemo(() => connectors[0], [connectors]);

  if (!isConnected) {
    return (
      <Button
        onClick={() => primary && connect({ connector: primary })}
        disabled={!primary || isPending}
      >
        {isPending ? '连接中...' : '连接钱包'}
      </Button>
    );
  }

  return (
    <div className="inline-flex items-center gap-3">
      <span className="text-sm">{formatAddress(address)}</span>
      <span className="text-xs rounded-full px-2 py-1 border border-black/[.08] dark:border-white/[.145]">
        {enabled ? 'AA: 开启' : 'AA: 关闭'}
      </span>
      <Button variant="outline" onClick={() => disconnect()}>
        断开
      </Button>
    </div>
  );
}
