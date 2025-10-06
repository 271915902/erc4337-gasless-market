'use client';
import { useMemo } from 'react';
import { useChainId, useReadContract } from 'wagmi';
import { marketplaceAbi, MarketplaceListing } from '../lib/abi/marketplace';
import { fetchContractAddress } from '../lib/deployments';
import { useQuery } from '@tanstack/react-query';

/**
 * useItem：读取单个 listing 详情
 * - 通过 getListing(listingId) 获取结构体
 * - 提供刷新与加载/错误状态
 */
export function useItem(id?: bigint) {
  const chainId = useChainId();

  const { data: address } = useQuery<`0x${string}` | undefined, Error>({
    queryKey: ['marketplaceAddress', chainId],
    queryFn: () => fetchContractAddress(chainId, 'marketplace'),
    staleTime: 10_000,
  });

  const { data, isLoading, error, refetch } = useReadContract({
    address,
    abi: marketplaceAbi,
    functionName: 'getListing',
    args: id !== undefined ? [id] : undefined,
    chainId,
    query: { enabled: !!address && id !== undefined },
  });

  const item: MarketplaceListing | undefined = useMemo(() => {
    const v = data as unknown as MarketplaceListing | undefined;
    if (!v) return undefined;
    return { ...v, id: id ?? 0n } as MarketplaceListing;
  }, [data, id]);

  return { item, isLoading, error: error as Error | undefined, refetch } as const;
}
