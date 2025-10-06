'use client';
import React, { useEffect, useMemo, useState } from 'react';
import { useAccount, usePublicClient, useChainId } from 'wagmi';
import { useListings } from '../../hooks/useListings';
import type { MarketplacePurchasedEvent } from '../../lib/abi/marketplace';
import { marketplaceAbi } from '../../lib/abi/marketplace';
import { fetchContractAddress } from '../../lib/deployments';
import { ListingCard } from '../../components/listing-card';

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
        const logs = await client.getLogs({
          address: mpAddr,
          abi: marketplaceAbi,
          eventName: 'Purchased',
          args: { buyer: address },
          fromBlock: 0n,
        });
        const items: MarketplacePurchasedEvent[] = logs.map((l) => ({
          listingId: BigInt(l.args.listingId as bigint),
          buyer: l.args.buyer as `0x${string}`,
          amount: BigInt(l.args.amount as bigint),
          totalPrice: BigInt(l.args.totalPrice as bigint),
          platformFee: BigInt(l.args.platformFee as bigint),
          royaltyFee: BigInt(l.args.royaltyFee as bigint),
          sellerProceeds: BigInt(l.args.sellerProceeds as bigint),
        }));
        setPurchased(items.reverse());
      } catch (e: any) {
        setEventError(e?.message || String(e));
      } finally {
        setLoadingEvents(false);
      }
    })();
  }, [address, client, chainId]);

  return (
    <main className="p-4 space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-medium">我的</h2>
        <button className="text-sm underline" onClick={() => refetch()}>
          刷新
        </button>
      </div>

      <section className="space-y-3">
        <h3 className="text-sm font-medium">我的上架</h3>
        {isLoading && <div>加载中...</div>}
        {error && <div className="text-red-600 text-sm">读取失败：{String(error.message)}</div>}
        {!isLoading &&
          !error &&
          (mine.length ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {mine.map((it) => (
                <ListingCard key={String(it.id)} item={it} />
              ))}
            </div>
          ) : (
            <div className="text-sm opacity-70">暂无上架记录</div>
          ))}
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-medium">我的成交</h3>
        {loadingEvents && <div>加载中...</div>}
        {eventError && <div className="text-red-600 text-sm">事件读取失败：{eventError}</div>}
        {!loadingEvents &&
          !eventError &&
          (purchased.length ? (
            <div className="space-y-2">
              {purchased.map((ev, idx) => (
                <div key={idx} className="border rounded p-3 text-sm flex flex-col gap-1">
                  <div>ListingId：{String(ev.listingId)}</div>
                  <div>数量：{String(ev.amount)}</div>
                  <div>总价（wei）：{String(ev.totalPrice)}</div>
                  <div>
                    平台费：{String(ev.platformFee)}；版税：{String(ev.royaltyFee)}；卖家收益：
                    {String(ev.sellerProceeds)}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-sm opacity-70">暂无成交记录</div>
          ))}
      </section>
    </main>
  );
}
