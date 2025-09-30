'use client';
import React from 'react';
import { useGasless } from './providers';

/**
 * GaslessToggle 组件：切换是否启用智能账户（AA）。
 *
 * 函数级注释：
 * 该组件提供一个复选框开关，更新全局 AA 状态并持久化到 localStorage，
 * 供页面与交易流程选择走 EOA 或 AA。
 */
export function GaslessToggle() {
  const { enabled, setEnabled } = useGasless();

  return (
    <label className="inline-flex items-center gap-2 cursor-pointer select-none">
      <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
      <span className="text-sm">智能账户（Gasless）</span>
    </label>
  );
}
