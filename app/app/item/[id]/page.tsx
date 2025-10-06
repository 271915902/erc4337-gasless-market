'use client';
import React, { useMemo, useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useAccount } from 'wagmi';
import { Button } from '../../../components/ui/button';
import { useItem } from '../../../hooks/useItem';
import { useItemActions } from '../../../hooks/useItemActions';

export default function ItemDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const id = useMemo(() => {
    try {
      return BigInt(params?.id ?? '0');
    } catch {
      return 0n;
    }
  }, [params]);

  const { item, isLoading, error, refetch } = useItem(id);
  const { address } = useAccount();
  const [amount, setAmount] = useState('1');
  const [newPrice, setNewPrice] = useState('');
  const actions = useItemActions({ id, price: item?.price, isERC1155: item?.isERC1155 });

  // 操作成功后刷新并提示
  useEffect(() => {
    if (actions.txHash && !actions.isPending) {
      const t = setTimeout(() => refetch(), 1200);
      return () => clearTimeout(t);
    }
  }, [actions.txHash, actions.isPending, refetch]);

  const isSeller = item && address && item.seller?.toLowerCase() === address?.toLowerCase();
  const canBuy = item?.active && !isSeller;

  const totalWei = useMemo(() => {
    try {
      const amt = BigInt(amount || '0');
      return (item?.price ?? 0n) * amt;
    } catch {
      return 0n;
    }
  }, [amount, item?.price]);

  return (
    <main className="p-4 space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-medium">详情</h2>
        <Button variant="outline" onClick={() => router.push('/')}>
          返回
        </Button>
      </div>

      {isLoading && <div>加载中...</div>}
      {error && <div className="text-red-600 text-sm">读取失败：{String(error.message)}</div>}

      {!isLoading && !error && item && (
        <div className="space-y-4">
          <div className="border rounded p-4 space-y-2">
            <div className="text-sm opacity-70">#{String(id)}</div>
            <div className="text-sm">合约：{item.asset}</div>
            <div className="text-sm">TokenId：{String(item.tokenId)}</div>
            <div className="text-sm">类型：{item.isERC1155 ? 'ERC1155' : 'ERC721'}</div>
            <div className="text-sm">剩余数量：{String(item.amount)}</div>
            <div className="text-sm">单价（wei）：{String(item.price)}</div>
            <div className="text-sm">卖家：{item.seller}</div>
            <div className="text-xs inline-block px-2 py-1 rounded border border-black/[.08] dark:border-white/[.145]">
              {item.active ? '可购买' : '已下架'}
            </div>
          </div>

          {/* 购买区域 */}
          {canBuy && (
            <div className="border rounded p-4 space-y-3">
              <h3 className="text-sm font-medium">购买</h3>
              {item.isERC1155 ? (
                <div className="space-y-2">
                  <label className="block text-sm">数量</label>
                  <input
                    className="w-full border rounded h-10 px-3"
                    type="number"
                    min={1}
                    max={Number(item.amount)}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </div>
              ) : (
                <div className="text-sm opacity-70">ERC721 固定购买 1</div>
              )}
              <div className="text-sm">合计（wei）：{String(totalWei)}</div>
              <div className="flex items-center gap-3">
                <Button
                  disabled={actions.isPending}
                  onClick={() => actions.buy(item.isERC1155 ? BigInt(amount || '0') : 1n)}
                >
                  {actions.isPending ? '提交中...' : '确认购买'}
                </Button>
                {actions.txHash && (
                  <a
                    className="text-sm underline"
                    href={`https://sepolia.etherscan.io/tx/${actions.txHash}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    查看交易
                  </a>
                )}
              </div>
              {actions.error && <div className="text-sm text-red-600">错误：{actions.error}</div>}
            </div>
          )}

          {/* 卖家操作区域：取消与改价 */}
          {isSeller && item.active && (
            <div className="border rounded p-4 space-y-3">
              <h3 className="text-sm font-medium">卖家操作</h3>
              <div className="flex items-center gap-3">
                <Button
                  variant="destructive"
                  disabled={actions.isPending}
                  onClick={() => actions.cancel()}
                >
                  {actions.isPending ? '提交中...' : '取消上架'}
                </Button>
                {actions.txHash && (
                  <a
                    className="text-sm underline"
                    href={`https://sepolia.etherscan.io/tx/${actions.txHash}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    查看交易
                  </a>
                )}
              </div>
              <div className="space-y-2">
                <label className="block text-sm">新价格（wei）</label>
                <input
                  className="w-full border rounded h-10 px-3"
                  type="number"
                  min={1}
                  value={newPrice}
                  onChange={(e) => setNewPrice(e.target.value)}
                />
              </div>
              <Button
                disabled={actions.isPending || !newPrice || BigInt(newPrice) <= 0n}
                onClick={() => actions.updatePrice(BigInt(newPrice))}
              >
                {actions.isPending ? '提交中...' : '确认改价'}
              </Button>
              {actions.error && <div className="text-sm text-red-600">错误：{actions.error}</div>}
            </div>
          )}
        </div>
      )}
    </main>
  );
}
