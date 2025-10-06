'use client';
import { useCallback, useState } from 'react';
import { useAccount, useChainId, useWriteContract } from 'wagmi';
import { fetchContractAddress } from '../lib/deployments';
import { marketplaceAbi } from '../lib/abi/marketplace';
import { useGasless } from '../components/providers';

/**
 * useItemActions：封装购买/取消/改价操作（占位 Gasless）
 */
export function useItemActions(listing?: { id: bigint; price?: bigint; isERC1155?: boolean }) {
  const chainId = useChainId();
  const { isConnected, address } = useAccount();
  const { enabled: gaslessEnabled } = useGasless();
  const { writeContractAsync } = useWriteContract();

  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<`0x${string}` | null>(null);

  const buy = useCallback(
    async (amount: bigint) => {
      setError(null);
      setTxHash(null);
      setIsPending(true);
      try {
        if (!isConnected) throw new Error('请先连接钱包');
        const addressMp = await fetchContractAddress(chainId, 'marketplace');
        if (!addressMp) throw new Error('缺少 Marketplace 部署地址');
        if (listing?.id === undefined || listing?.price === undefined)
          throw new Error('缺少上架信息');

        if (gaslessEnabled) console.warn('Gasless 占位：当前仍以 EOA 发送，待 Day12 接入');

        const value = (listing.price || 0n) * amount;
        const hash = await writeContractAsync({
          address: addressMp,
          abi: marketplaceAbi,
          functionName: 'buy',
          args: [listing.id, amount],
          chainId,
          value,
        });
        setTxHash(hash);
      } catch (e: any) {
        setError(e?.message || String(e));
      } finally {
        setIsPending(false);
      }
    },
    [isConnected, chainId, gaslessEnabled, writeContractAsync, listing],
  );

  const cancel = useCallback(async () => {
    setError(null);
    setTxHash(null);
    setIsPending(true);
    try {
      if (!isConnected) throw new Error('请先连接钱包');
      const addressMp = await fetchContractAddress(chainId, 'marketplace');
      if (!addressMp) throw new Error('缺少 Marketplace 部署地址');
      if (listing?.id === undefined) throw new Error('缺少上架信息');

      const hash = await writeContractAsync({
        address: addressMp,
        abi: marketplaceAbi,
        functionName: 'cancel',
        args: [listing.id],
        chainId,
      });
      setTxHash(hash);
    } catch (e: any) {
      setError(e?.message || String(e));
    } finally {
      setIsPending(false);
    }
  }, [isConnected, chainId, writeContractAsync, listing]);

  const updatePrice = useCallback(
    async (newPrice: bigint) => {
      setError(null);
      setTxHash(null);
      setIsPending(true);
      try {
        if (!isConnected) throw new Error('请先连接钱包');
        const addressMp = await fetchContractAddress(chainId, 'marketplace');
        if (!addressMp) throw new Error('缺少 Marketplace 部署地址');
        if (listing?.id === undefined) throw new Error('缺少上架信息');
        if (newPrice <= 0n) throw new Error('新价格必须 > 0');

        const hash = await writeContractAsync({
          address: addressMp,
          abi: marketplaceAbi,
          functionName: 'updatePrice',
          args: [listing.id, newPrice],
          chainId,
        });
        setTxHash(hash);
      } catch (e: any) {
        setError(e?.message || String(e));
      } finally {
        setIsPending(false);
      }
    },
    [isConnected, chainId, writeContractAsync, listing],
  );

  return { buy, cancel, updatePrice, isPending, error, txHash } as const;
}
