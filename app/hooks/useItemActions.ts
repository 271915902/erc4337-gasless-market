'use client';
import { useCallback, useState } from 'react';
import { useAccount, useChainId, useWriteContract, usePublicClient, useWalletClient } from 'wagmi';
import { fetchContractAddress } from '../lib/deployments';
import { marketplaceAbi } from '../lib/abi/marketplace';
import { useGasless } from '../components/providers';
import { requestSponsorship, createAAClient, sendSponsoredUserOperation } from '../lib/gasless';
import { useTxLoading } from '@/components/tx-loading-provider';
import { encodeFunctionData } from 'viem';

/**
 * useItemActions：封装购买/取消/改价操作（占位 Gasless）
 */
export function useItemActions(listing?: { id: bigint; price?: bigint; isERC1155?: boolean }) {
  const chainId = useChainId();
  const { isConnected, address } = useAccount();
  const { enabled: gaslessEnabled } = useGasless();
  const { writeContractAsync } = useWriteContract();
  const client = usePublicClient();
  const { data: walletClient } = useWalletClient();
  const { start: startLoading, stop: stopLoading } = useTxLoading();

  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<`0x${string}` | null>(null);

  // EntryPoint v0.6（Sepolia），与 useListItem 保持一致
  const ENTRY_POINT = {
    address: '0x5FF137D4b0FDCD49DcA30c7CF57E578a026d2789' as const,
    version: '0.6' as const,
  };
  const BUNDLER_RPC = process.env.NEXT_PUBLIC_BUNDLER_RPC as string | undefined;

  const buy = useCallback(
    async (amount: bigint) => {
      setError(null);
      setTxHash(null);
      setIsPending(true);
      startLoading('购买交易提交中');
      try {
        if (!isConnected) throw new Error('请先连接钱包');
        const addressMp = await fetchContractAddress(chainId, 'marketplace');
        if (!addressMp) throw new Error('缺少 Marketplace 部署地址');
        if (listing?.id === undefined || listing?.price === undefined)
          throw new Error('缺少上架信息');

        const value = (listing.price || 0n) * amount;

        if (gaslessEnabled) {
          const { paymasterAndData, sponsorInfo } = await requestSponsorship({
            chainId,
            user: address as `0x${string}`,
            func: 'buy',
          });

          if (paymasterAndData && sponsorInfo?.verify?.isValid) {
            if (!client || !walletClient) throw new Error('缺少客户端或钱包上下文');
            if (!BUNDLER_RPC) throw new Error('缺少 NEXT_PUBLIC_BUNDLER_RPC');
            const sac = await createAAClient({
              client,
              walletClient,
              entryPoint: ENTRY_POINT,
              bundlerRpc: BUNDLER_RPC,
            });

            // 智能账户余额不足则回退到 EOA 购买（gas 赞助仅覆盖 gas，不覆盖商品价格）
            try {
              const sacAddr = sac.account.address as `0x${string}`;
              const bal = await client.getBalance({ address: sacAddr });
              if (bal < value) {
                console.warn(`[Gasless][Buy] AA 余额不足 (${bal} < ${value})，回退为 EOA 交易。`);
                // 直接走 EOA 写入
                const hash = await writeContractAsync({
                  address: addressMp,
                  abi: marketplaceAbi,
                  functionName: 'buy',
                  args: [listing.id, amount],
                  chainId,
                  value,
                });
                setTxHash(hash);
                return;
              }
            } catch (balErr) {
              console.warn('[Gasless][Buy] 读取 AA 余额失败，继续尝试 AA 路径:', balErr);
            }
            const data = encodeFunctionData({
              abi: marketplaceAbi,
              functionName: 'buy',
              args: [listing.id, amount],
            });
            const res = await sendSponsoredUserOperation({
              client,
              entryPointAddr: ENTRY_POINT.address,
              paymasterAndData,
              sac,
              calls: [{ to: addressMp, value, data }],
              label: '[Gasless][Buy]',
            });
            setTxHash(res.txHash || null);
            return;
          }
        }

        // 回退 EOA 交易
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
        stopLoading();
      }
    },
    [isConnected, chainId, gaslessEnabled, writeContractAsync, listing, startLoading, stopLoading],
  );

  const cancel = useCallback(async () => {
    setError(null);
    setTxHash(null);
    setIsPending(true);
    startLoading('取消上架提交中');
    try {
      if (!isConnected) throw new Error('请先连接钱包');
      const addressMp = await fetchContractAddress(chainId, 'marketplace');
      if (!addressMp) throw new Error('缺少 Marketplace 部署地址');
      if (listing?.id === undefined) throw new Error('缺少上架信息');

      if (gaslessEnabled) {
        const { paymasterAndData, sponsorInfo } = await requestSponsorship({
          chainId,
          user: address as `0x${string}`,
          func: 'cancel',
        });

        if (paymasterAndData && sponsorInfo?.verify?.isValid) {
          if (!client || !walletClient) throw new Error('缺少客户端或钱包上下文');
          if (!BUNDLER_RPC) throw new Error('缺少 NEXT_PUBLIC_BUNDLER_RPC');
          const sac = await createAAClient({
            client,
            walletClient,
            entryPoint: ENTRY_POINT,
            bundlerRpc: BUNDLER_RPC,
          });

          // 读取链上 seller，若与智能账户地址不一致，则回退到 EOA
          try {
            const info = (await client.readContract({
              address: addressMp,
              abi: marketplaceAbi,
              functionName: 'getListing',
              args: [listing.id],
            })) as any;
            const sellerOnChain = (info?.seller ?? info?.[0]) as `0x${string}` | undefined;
            const sacAddr = sac.account.address as `0x${string}`;
            if (!sellerOnChain || sellerOnChain.toLowerCase() !== sacAddr.toLowerCase()) {
              console.warn('[Gasless][Cancel] Seller 与 AA 不匹配，回退到 EOA 交易');
              const hash = await writeContractAsync({
                address: addressMp,
                abi: marketplaceAbi,
                functionName: 'cancel',
                args: [listing.id],
                chainId,
              });
              setTxHash(hash);
              return;
            }
          } catch (readErr) {
            console.warn('[Gasless][Cancel] 读取 listing 失败，回退到 EOA:', readErr);
            const hash = await writeContractAsync({
              address: addressMp,
              abi: marketplaceAbi,
              functionName: 'cancel',
              args: [listing.id],
              chainId,
            });
            setTxHash(hash);
            return;
          }
          const data = encodeFunctionData({
            abi: marketplaceAbi,
            functionName: 'cancel',
            args: [listing.id],
          });
          const res = await sendSponsoredUserOperation({
            client,
            entryPointAddr: ENTRY_POINT.address,
            paymasterAndData,
            sac,
            calls: [{ to: addressMp, value: 0n, data }],
            label: '[Gasless][Cancel]',
          });
          setTxHash(res.txHash || null);
          return;
        }
      }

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
      stopLoading();
    }
  }, [isConnected, chainId, writeContractAsync, listing, startLoading, stopLoading]);

  const updatePrice = useCallback(
    async (newPrice: bigint) => {
      setError(null);
      setTxHash(null);
      setIsPending(true);
      startLoading('改价提交中');
      try {
        if (!isConnected) throw new Error('请先连接钱包');
        const addressMp = await fetchContractAddress(chainId, 'marketplace');
        if (!addressMp) throw new Error('缺少 Marketplace 部署地址');
        if (listing?.id === undefined) throw new Error('缺少上架信息');
        if (newPrice <= 0n) throw new Error('新价格必须 > 0');

        if (gaslessEnabled) {
          const { paymasterAndData, sponsorInfo } = await requestSponsorship({
            chainId,
            user: address as `0x${string}`,
            func: 'updatePrice',
          });

          if (paymasterAndData && sponsorInfo?.verify?.isValid) {
            if (!client || !walletClient) throw new Error('缺少客户端或钱包上下文');
            if (!BUNDLER_RPC) throw new Error('缺少 NEXT_PUBLIC_BUNDLER_RPC');
            const sac = await createAAClient({
              client,
              walletClient,
              entryPoint: ENTRY_POINT,
              bundlerRpc: BUNDLER_RPC,
            });

            // 读取链上 seller，若与智能账户地址不一致，则回退到 EOA
            try {
              const info = (await client.readContract({
                address: addressMp,
                abi: marketplaceAbi,
                functionName: 'getListing',
                args: [listing.id],
              })) as any;
              const sellerOnChain = (info?.seller ?? info?.[0]) as `0x${string}` | undefined;
              const sacAddr = sac.account.address as `0x${string}`;
              if (!sellerOnChain || sellerOnChain.toLowerCase() !== sacAddr.toLowerCase()) {
                console.warn('[Gasless][UpdatePrice] Seller 与 AA 不匹配，回退到 EOA 交易');
                const hash = await writeContractAsync({
                  address: addressMp,
                  abi: marketplaceAbi,
                  functionName: 'updatePrice',
                  args: [listing.id, newPrice],
                  chainId,
                });
                setTxHash(hash);
                return;
              }
            } catch (readErr) {
              console.warn('[Gasless][UpdatePrice] 读取 listing 失败，回退到 EOA:', readErr);
              const hash = await writeContractAsync({
                address: addressMp,
                abi: marketplaceAbi,
                functionName: 'updatePrice',
                args: [listing.id, newPrice],
                chainId,
              });
              setTxHash(hash);
              return;
            }
            const data = encodeFunctionData({
              abi: marketplaceAbi,
              functionName: 'updatePrice',
              args: [listing.id, newPrice],
            });
            const res = await sendSponsoredUserOperation({
              client,
              entryPointAddr: ENTRY_POINT.address,
              paymasterAndData,
              sac,
              calls: [{ to: addressMp, value: 0n, data }],
              label: '[Gasless][UpdatePrice]',
            });
            setTxHash(res.txHash || null);
            return;
          }
        }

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
        stopLoading();
      }
    },
    [isConnected, chainId, writeContractAsync, listing, startLoading, stopLoading],
  );

  return { buy, cancel, updatePrice, isPending, error, txHash } as const;
}
