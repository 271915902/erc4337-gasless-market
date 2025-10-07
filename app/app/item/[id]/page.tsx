'use client';
import React, { useMemo, useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useAccount } from 'wagmi';
import { Button } from '../../../components/ui/button';
import { Badge } from '../../../components/ui/badge';
import { Card, CardHeader, CardTitle, CardContent } from '../../../components/ui/card';
import { formatEther } from 'viem';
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
    <main className="space-y-8">
      <section className="rounded-2xl bg-gradient-to-br from-blue-50 via-indigo-50 to-purple-50 dark:from-blue-950/40 dark:via-indigo-950/40 dark:to-purple-950/40 p-6 md:p-8">
        <div className="flex items-center justify-between">
          <h2 className="text-2xl md:text-3xl font-bold tracking-tight">
            <span className="bg-gradient-to-r from-blue-600 via-purple-600 to-indigo-600 bg-clip-text text-transparent">
              详情
            </span>
          </h2>
          <Button variant="outline" onClick={() => router.push('/')}>
            返回
          </Button>
        </div>
        <p className="mt-2 text-sm text-muted-foreground">查看商品信息并进行购买或卖家操作</p>
      </section>

      {isLoading && <div className="text-sm text-muted-foreground">加载中...</div>}
      {error && <div className="text-sm text-destructive">读取失败：{String(error.message)}</div>}

      {!isLoading && !error && item && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>商品信息</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="opacity-70">#{String(id)}</div>
              <div>合约：{item.asset}</div>
              <div>TokenId：{String(item.tokenId)}</div>
              <div>类型：{item.isERC1155 ? 'ERC1155' : 'ERC721'}</div>
              <div>剩余数量：{String(item.amount)}</div>
              <div>单价：{formatEther(item.price)} ETH</div>
              <div>卖家：{item.seller}</div>
              <Badge variant={item.active ? 'secondary' : 'outline'}>
                {item.active ? '可购买' : '已下架'}
              </Badge>
            </CardContent>
          </Card>

          {/* 购买区域 */}
          {canBuy && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">购买</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                {item.isERC1155 ? (
                  <div className="space-y-2">
                    <label className="block text-sm">数量</label>
                    <input
                      className="w-full border border-input rounded-md h-10 px-3 bg-background"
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
                <div className="text-sm">合计：{formatEther(totalWei)} ETH</div>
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
                {actions.error && (
                  <div className="text-sm text-destructive">错误：{actions.error}</div>
                )}
              </CardContent>
            </Card>
          )}

          {/* 卖家操作区域：取消与改价 */}
          {isSeller && item.active && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">卖家操作</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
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
                    className="w-full border border-input rounded-md h-10 px-3 bg-background"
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
                {actions.error && (
                  <div className="text-sm text-destructive">错误：{actions.error}</div>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </main>
  );
}
