'use client';
import { useCallback, useState } from 'react';
import { useAccount, useChainId, useWriteContract, usePublicClient } from 'wagmi';
import { fetchContractAddress } from '../lib/deployments';
import { marketplaceAbi } from '../lib/abi/marketplace';
import { useGasless } from '../components/providers';
import { erc721Abi } from '../lib/abi/erc721';
import { erc1155Abi } from '../lib/abi/erc1155';
import { erc165Abi } from '../lib/abi/erc165';

type ListERC721Args = { nft: `0x${string}`; tokenId: bigint; priceWei: bigint };
type ListERC1155Args = { nft: `0x${string}`; tokenId: bigint; amount: bigint; priceWei: bigint };

/**
 * useListItem：封装上架操作（支持占位 Gasless）
 * - 当开启 gasless 时，暂以 EOA 发送并提示“已走占位路径”，为 Day12 预留
 * - 正常 EOA 路径：使用浏览器钱包签名并发送交易
 */
export function useListItem() {
  const chainId = useChainId();
  const { isConnected, address: owner } = useAccount();
  const { enabled: gaslessEnabled } = useGasless();
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<`0x${string}` | null>(null);
  const { writeContractAsync } = useWriteContract();
  const client = usePublicClient();

  const listERC721 = useCallback(
    async ({ nft, tokenId, priceWei }: ListERC721Args) => {
      setError(null);
      setTxHash(null);
      setIsPending(true);
      try {
        if (!isConnected) throw new Error('请先连接钱包');
        const address = await fetchContractAddress(chainId, 'marketplace');
        if (!address) throw new Error('缺少 Marketplace 部署地址');
        if (!owner) throw new Error('请先连接钱包');

        // 前置授权校验：先用 ERC165 检查接口支持，再检查授权
        try {
          const supports721 = await client.readContract({
            address: nft,
            abi: erc165Abi,
            functionName: 'supportsInterface',
            args: ['0x80ac58cd'], // ERC721 接口 ID
          });
          if (!supports721) {
            throw new Error('该合约不支持 ERC721（ERC165）。请确认 NFT 地址与当前网络一致。');
          }
        } catch (e: any) {
          const msg = String(e?.message || e);
          if (msg.includes('returned no data') || msg.includes('not a contract')) {
            throw new Error('无法读取合约接口：该地址可能不是合约或不在当前网络。');
          }
          throw e;
        }

        let ok = false;
        try {
          const approvedAll = await client.readContract({
            address: nft,
            abi: erc721Abi,
            functionName: 'isApprovedForAll',
            args: [owner, address],
          });
          ok = Boolean(approvedAll);
        } catch (e: any) {
          const msg = String(e?.message || e);
          if (msg.includes('returned no data') || msg.includes('not a contract')) {
            throw new Error('读取授权状态失败：NFT 地址在当前网络无合约代码或不兼容 ERC721。');
          }
          throw e;
        }

        if (!ok) {
          try {
            const approvedForToken = await client.readContract({
              address: nft,
              abi: erc721Abi,
              functionName: 'getApproved',
              args: [tokenId],
            });
            ok = (approvedForToken as `0x${string}`)?.toLowerCase() === address.toLowerCase();
          } catch (e: any) {
            const msg = String(e?.message || e);
            if (msg.includes('returned no data') || msg.includes('not a contract')) {
              throw new Error('读取单个授权失败：请确认 NFT 地址、网络及是否为 ERC721 合约。');
            }
            throw e;
          }
          if (!ok)
            throw new Error('未授权：请先在表单中点击“授权给市场”或对该 tokenId 执行 approve');
        }

        // 占位：gasless 开启时先提示，仍走 EOA 发送
        if (gaslessEnabled) console.warn('Gasless 占位：当前仍以 EOA 发送，待 Day12 接入');

        const hash = await writeContractAsync({
          address,
          abi: marketplaceAbi,
          functionName: 'listERC721',
          args: [nft, tokenId, priceWei],
          chainId,
        });
        setTxHash(hash);
      } catch (e: any) {
        setError(e?.message || String(e));
      } finally {
        setIsPending(false);
      }
    },
    [chainId, isConnected, owner, gaslessEnabled, writeContractAsync, client],
  );

  const listERC1155 = useCallback(
    async ({ nft, tokenId, amount, priceWei }: ListERC1155Args) => {
      setError(null);
      setTxHash(null);
      setIsPending(true);
      try {
        if (!isConnected) throw new Error('请先连接钱包');
        const address = await fetchContractAddress(chainId, 'marketplace');
        if (!address) throw new Error('缺少 Marketplace 部署地址');
        if (!owner) throw new Error('请先连接钱包');

        // 前置授权校验：ERC165 检查接口支持 + isApprovedForAll
        try {
          const supports1155 = await client.readContract({
            address: nft,
            abi: erc165Abi,
            functionName: 'supportsInterface',
            args: ['0xd9b67a26'], // ERC1155 接口 ID
          });
          if (!supports1155) {
            throw new Error('该合约不支持 ERC1155（ERC165）。请确认 NFT 地址与当前网络一致。');
          }
        } catch (e: any) {
          const msg = String(e?.message || e);
          if (msg.includes('returned no data') || msg.includes('not a contract')) {
            throw new Error('无法读取合约接口：该地址可能不是合约或不在当前网络。');
          }
          throw e;
        }

        try {
          const approvedAll = await client.readContract({
            address: nft,
            abi: erc1155Abi,
            functionName: 'isApprovedForAll',
            args: [owner, address],
          });
          if (!approvedAll) {
            throw new Error('未授权：请先在表单中点击“授权给市场”');
          }
        } catch (e: any) {
          const msg = String(e?.message || e);
          if (msg.includes('returned no data') || msg.includes('not a contract')) {
            throw new Error('读取授权状态失败：NFT 地址在当前网络无合约代码或不兼容 ERC1155。');
          }
          throw e;
        }

        if (gaslessEnabled) console.warn('Gasless 占位：当前仍以 EOA 发送，待 Day12 接入');

        const hash = await writeContractAsync({
          address,
          abi: marketplaceAbi,
          functionName: 'listERC1155',
          args: [nft, tokenId, amount, priceWei],
          chainId,
        });
        setTxHash(hash);
      } catch (e: any) {
        setError(e?.message || String(e));
      } finally {
        setIsPending(false);
      }
    },
    [chainId, isConnected, owner, gaslessEnabled, writeContractAsync, client],
  );

  return { listERC721, listERC1155, isPending, error, txHash };
}
