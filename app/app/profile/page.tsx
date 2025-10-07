'use client';
import React, { useEffect, useMemo, useState } from 'react';
import { useAccount, usePublicClient, useChainId } from 'wagmi';
import { useListings } from '../../hooks/useListings';
import type { MarketplacePurchasedEvent } from '../../lib/abi/marketplace';
import { marketplaceAbi } from '../../lib/abi/marketplace';
import { fetchContractAddress } from '../../lib/deployments';
import { ListingCard } from '../../components/listing-card';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import { formatEther } from 'viem';

export default function ProfilePage() {
  const { address } = useAccount();
  const { data, isLoading, error, refetch } = useListings({ pageSize: 50 });
  const mine = useMemo(
    () =>
      address ? data.items.filter((i) => i.seller.toLowerCase() === address.toLowerCase()) : [],
    [data.items, address],
  );

  const client = usePublicClient();
  const chainId = useChainId();
  const [purchased, setPurchased] = useState<MarketplacePurchasedEvent[]>([]);
  const [eventError, setEventError] = useState<string | null>(null);
  const [loadingEvents, setLoadingEvents] = useState(false);

  useEffect(() => {
    (async () => {
      if (!address) return;
      setLoadingEvents(true);
      setEventError(null);
      try {
        const mpAddr = await fetchContractAddress(chainId, 'marketplace');
        if (!mpAddr) throw new Error('缺少 Marketplace 部署地址');

        // Alchemy 免费层对 eth_getLogs 查询区间限制为最多 10 个区块
        // 这里按 10 区块为窗口，回溯最近 1000 个区块以获取购买事件
        const latest = await client.getBlockNumber();
        const WINDOW: bigint = 10n;
        const LOOKBACK: bigint = 1000n; // 可根据需要调整查询深度
        const start = latest > LOOKBACK ? latest - LOOKBACK + 1n : 0n;

        const allLogs: any[] = [];
        for (let from = start; from <= latest; from += WINDOW) {
          const to = from + WINDOW - 1n <= latest ? from + WINDOW - 1n : latest;
          const windowLogs = await client.getLogs({
            address: mpAddr,
            abi: marketplaceAbi,
            eventName: 'Purchased',
            args: { buyer: address },
            fromBlock: from,
            toBlock: to,
          });
          if (windowLogs.length) allLogs.push(...windowLogs);
        }

        // 组装并按区块高度/日志索引倒序
        const items: MarketplacePurchasedEvent[] = allLogs
          .sort((a, b) => {
            const bnA = (a.blockNumber ?? 0n) as bigint;
            const bnB = (b.blockNumber ?? 0n) as bigint;
            if (bnA !== bnB) return bnB > bnA ? 1 : -1;
            const liA = (a.logIndex ?? 0) as number;
            const liB = (b.logIndex ?? 0) as number;
            return liB - liA;
          })
          .map((l) => ({
            listingId: BigInt(l.args.listingId as bigint),
            buyer: l.args.buyer as `0x${string}`,
            amount: BigInt(l.args.amount as bigint),
            totalPrice: BigInt(l.args.totalPrice as bigint),
            platformFee: BigInt(l.args.platformFee as bigint),
            royaltyFee: BigInt(l.args.royaltyFee as bigint),
            sellerProceeds: BigInt(l.args.sellerProceeds as bigint),
          }));
        setPurchased(items);
      } catch (e: any) {
        setEventError(e?.message || String(e));
      } finally {
        setLoadingEvents(false);
      }
    })();
  }, [address, client, chainId]);

  return (
    <main className="space-y-8">
      <section className="rounded-2xl bg-gradient-to-br from-blue-50 via-indigo-50 to-purple-50 dark:from-blue-950/40 dark:via-indigo-950/40 dark:to-purple-950/40 p-6 md:p-8">
        <div className="flex items-center justify-between">
          <h2 className="text-2xl md:text-3xl font-bold tracking-tight">
            <span className="bg-gradient-to-r from-blue-600 via-purple-600 to-indigo-600 bg-clip-text text-transparent">
              我的
            </span>
          </h2>
          <Button variant="outline" onClick={() => refetch()}>
            刷新
          </Button>
        </div>
        <p className="mt-2 text-sm text-muted-foreground">查看你的上架与购买记录</p>
      </section>

      <section className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>我的上架</CardTitle>
          </CardHeader>
          <CardContent>
            {isLoading && <div className="text-sm text-muted-foreground">加载中...</div>}
            {error && (
              <div className="text-sm text-destructive">读取失败：{String(error.message)}</div>
            )}
            {!isLoading &&
              !error &&
              (mine.length ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {mine.map((it) => (
                    <ListingCard key={String(it.id)} item={it} />
                  ))}
                </div>
              ) : (
                <div className="text-sm text-muted-foreground">暂无上架记录</div>
              ))}
          </CardContent>
        </Card>
      </section>

      <section className="space-y-4">
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>我的成交</CardTitle>
            <Button variant="ghost" onClick={() => refetch()}>
              刷新列表
            </Button>
          </CardHeader>
          <CardContent>
            {loadingEvents && <div className="text-sm text-muted-foreground">加载中...</div>}
            {eventError && (
              <div className="text-sm text-destructive">事件读取失败：{eventError}</div>
            )}
            {!loadingEvents &&
              !eventError &&
              (purchased.length ? (
                <div className="space-y-3">
                  {purchased.map((ev, idx) => (
                    <Card key={idx}>
                      <CardContent className="p-4 text-sm">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div>ListingId：{String(ev.listingId)}</div>
                          <div>数量：{String(ev.amount)}</div>
                          <div>总价：{formatEther(ev.totalPrice)} ETH</div>
                          <div>
                            平台费：{formatEther(ev.platformFee)} ETH；版税：
                            {formatEther(ev.royaltyFee)} ETH；卖家收益：
                            {formatEther(ev.sellerProceeds)} ETH
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              ) : (
                <div className="text-sm text-muted-foreground">暂无成交记录</div>
              ))}
          </CardContent>
        </Card>
      </section>
    </main>
  );
}
