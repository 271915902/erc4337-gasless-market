'use client';
import { useCallback, useEffect, useState } from 'react';
import { useAccount, useChainId, useReadContract, useWriteContract } from 'wagmi';
import { erc721Abi } from '../lib/abi/erc721';
import { erc1155Abi } from '../lib/abi/erc1155';
import { fetchContractAddress } from '../lib/deployments';
import { useTxLoading } from '../components/tx-loading-provider';

type NftType = 'ERC721' | 'ERC1155';

/**
 * useNftApproval：查询与设置 NFT 授权（operator 为 Marketplace 地址）
 */
export function useNftApproval(nftType: NftType, nft: `0x${string}` | undefined) {
  const chainId = useChainId();
  const { address: owner } = useAccount();
  const { writeContractAsync } = useWriteContract();
  const { start: startLoading, stop: stopLoading } = useTxLoading();
  const [txHash, setTxHash] = useState<`0x${string}` | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);

  // operator（Marketplace 地址）
  const [operator, setOperator] = useState<`0x${string}` | undefined>(undefined);
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const addr = await fetchContractAddress(chainId, 'marketplace');
        if (mounted) setOperator(addr);
      } catch {}
    })();
    return () => {
      mounted = false;
    };
  }, [chainId]);

  // 读取 isApprovedForAll
  const { data: approvedAll, refetch: refetchApprovedAll } = useReadContract({
    address: nft,
    abi: nftType === 'ERC721' ? erc721Abi : erc1155Abi,
    functionName: 'isApprovedForAll',
    args: owner && operator ? [owner, operator] : undefined,
    chainId,
    query: { enabled: !!owner && !!operator && !!nft },
  });

  const approveAll = useCallback(async () => {
    setError(null);
    setTxHash(null);
    setIsPending(true);
    startLoading('授权提交中');
    try {
      if (!owner) throw new Error('请先连接钱包');
      if (!operator) throw new Error('缺少 Marketplace 地址');
      if (!nft) throw new Error('缺少 NFT 合约地址');

      const hash = await writeContractAsync({
        address: nft,
        abi: nftType === 'ERC721' ? erc721Abi : erc1155Abi,
        functionName: 'setApprovalForAll',
        args: [operator, true],
        chainId,
      });
      setTxHash(hash);
      // 触发刷新授权状态
      await refetchApprovedAll();
      // 轻微延迟后再次刷新（等待区块确认）
      setTimeout(() => {
        refetchApprovedAll().catch(() => {});
      }, 1500);
    } catch (e: any) {
      setError(e?.message || String(e));
    } finally {
      setIsPending(false);
      stopLoading();
    }
  }, [owner, operator, nft, nftType, chainId, writeContractAsync]);

  return {
    operator,
    approvedAll: Boolean(approvedAll),
    approveAll,
    isPending,
    txHash,
    error,
  } as const;
}
