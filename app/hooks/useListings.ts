'use client';
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useChainId, useReadContract, useReadContracts } from 'wagmi';
import { fetchContractAddress } from '../lib/deployments';
import { marketplaceAbi, MarketplaceListing } from '../lib/abi/marketplace';

// 读取逻辑改为优先使用 wagmi 的读取钩子

type ListingsResult = {
  items: MarketplaceListing[];
  total: bigint;
};

/**
 * useListings：读取 Marketplace 上架列表（最新分页，默认 20 条）
 * - 读取 nextListingId，按倒序遍历至 1，过滤 active=true
 * - 可扩展分页参数 page 与 pageSize（当前仅返回第一页）
 */
export function useListings({ pageSize = 20 }: { pageSize?: number } = {}) {
  const chainId = useChainId();

  // 1) 读取部署地址（保持 TanStack Query，用于异步静态资源读取）
  const {
    data: address,
    isLoading: addrLoading,
    error: addrError,
    refetch: refetchAddress,
  } = useQuery<`0x${string}` | undefined, Error>({
    queryKey: ['marketplaceAddress', chainId],
    queryFn: () => fetchContractAddress(chainId, 'marketplace'),
    staleTime: 10_000,
  });

  // 2) wagmi 读取 nextListingId
  const {
    data: totalData,
    isLoading: totalLoading,
    error: totalError,
    refetch: refetchTotal,
  } = useReadContract({
    address,
    abi: marketplaceAbi,
    functionName: 'nextListingId',
    chainId,
    query: { enabled: !!address, staleTime: 10_000 },
  });

  const total = totalData ?? 0n;

  // 3) 计算分页区间
  const range = useMemo(() => {
    const start = Number(total > 0n ? total - 1n : 0n);
    const end = Math.max(start - pageSize + 1, 1);
    const ids: number[] = [];
    for (let i = start; i >= end; i--) ids.push(i);
    return ids;
  }, [total, pageSize]);

  // 4) wagmi 批量读取 listings
  const contracts = useMemo(
    () =>
      (address && range.length
        ? range.map((i) => ({
            address,
            abi: marketplaceAbi,
            functionName: 'listings' as const,
            args: [BigInt(i)] as const,
            chainId,
          }))
        : []) as Parameters<typeof useReadContracts>[0]['contracts'],
    [address, range, chainId],
  );

  const {
    data: listingsData,
    isLoading: listingsLoading,
    error: listingsError,
    refetch: refetchListings,
  } = useReadContracts({
    contracts,
    query: { enabled: !!address && range.length > 0, staleTime: 10_000 },
  });
  console.log(listingsData, 'wagmi 批量读取 listings');
  const items: MarketplaceListing[] = useMemo(() => {
    if (!listingsData) return [];
    const out: MarketplaceListing[] = [];
    listingsData.forEach((res, idx) => {
      const id = BigInt(range[idx]);
      const value = res?.result as unknown as
        | [`0x${string}`, `0x${string}`, bigint, bigint, bigint, boolean, boolean]
        | undefined;
      if (!value) return;
      const [seller, asset, tokenId, amount, price, isERC1155, active] = value;
      if (active) {
        out.push({ id, seller, asset, tokenId, amount, price, isERC1155, active });
      }
    });
    return out;
  }, [listingsData, range]);

  const isLoading = addrLoading || totalLoading || listingsLoading;
  const error =
    (addrError as Error | undefined) ||
    (totalError as Error | undefined) ||
    (listingsError as Error | undefined) ||
    undefined;

  const refetch = async () => {
    await Promise.allSettled([refetchAddress(), refetchTotal(), refetchListings()]);
  };

  return {
    data: { items, total },
    isLoading,
    error,
    refetch,
  } as const;
}
