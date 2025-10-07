'use client';
import { useCallback, useState } from 'react';
import { useAccount, useChainId, useWriteContract, usePublicClient, useWalletClient } from 'wagmi';
import { fetchContractAddress } from '../lib/deployments';
import { marketplaceAbi } from '../lib/abi/marketplace';
import { useGasless } from '../components/providers';
import { useTxLoading } from '../components/tx-loading-provider';
import { erc721Abi } from '../lib/abi/erc721';
import { erc1155Abi } from '../lib/abi/erc1155';
import { erc165Abi } from '../lib/abi/erc165';
import { requestSponsorship, createAAClient, sendSponsoredUserOperation } from '../lib/gasless';
import { encodeFunctionData } from 'viem';

type ListERC721Args = { nft: `0x${string}`; tokenId: bigint; priceWei: bigint };
type ListERC1155Args = { nft: `0x${string}`; tokenId: bigint; amount: bigint; priceWei: bigint };

// 最小 ERC721 ABI（仅用于迁移调用 transferFrom）
const erc721TransferAbi = [
  {
    type: 'function',
    name: 'transferFrom',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'from', type: 'address' },
      { name: 'to', type: 'address' },
      { name: 'tokenId', type: 'uint256' },
    ],
    outputs: [],
  },
] as const;

/**
 * useListItem：封装上架操作（支持占位 Gasless）

 */
export function useListItem() {
  const chainId = useChainId();
  const { isConnected, address: owner } = useAccount();
  const { enabled: gaslessEnabled } = useGasless();
  const { start: startLoading, stop: stopLoading } = useTxLoading();
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<`0x${string}` | null>(null);
  const [userOpHash, setUserOpHash] = useState<`0x${string}` | null>(null);
  const [paymasterAndData, setPaymasterAndData] = useState<`0x${string}` | null>(null);
  const [sponsorInfo, setSponsorInfo] = useState<any | null>(null);
  const { writeContractAsync } = useWriteContract();
  const client = usePublicClient();
  const { data: walletClient } = useWalletClient();

  // EntryPoint v0.6 地址（Sepolia）。显式声明版本以避免不兼容默认 v0.7 行为
  const ENTRY_POINT = {
    address: '0x5FF137D4b0FDCD49DcA30c7CF57E578a026d2789' as const,
    version: '0.6' as const,
  };
  const BUNDLER_RPC = process.env.NEXT_PUBLIC_BUNDLER_RPC as string | undefined;

  const listERC721 = useCallback(
    async ({ nft, tokenId, priceWei }: ListERC721Args) => {
      setError(null);
      setTxHash(null);
      setIsPending(true);
      startLoading('上架提交中');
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

        // 授权校验改为在具体分支中执行：
        // - AA 分支：检查智能账户持有与授权（必要时批量 setApprovalForAll）
        // - EOA 分支：沿用原有 isApprovedForAll/getApproved 检查

        // Gasless 集成：调用后端赞助服务获取 paymasterAndData
        // 使用本地变量承载，避免首轮 setState 尚未生效导致读取为 null
        let localPaymasterAndData: `0x${string}` | null = paymasterAndData;
        if (gaslessEnabled && owner) {
          try {
            const { paymasterAndData: pmd, sponsorInfo } = await requestSponsorship({
              chainId,
              user: owner as `0x${string}`,
              func: 'listERC721',
            });
            if (sponsorInfo) setSponsorInfo(sponsorInfo);
            if (!sponsorInfo?.verify?.isValid) {
              console.warn('签名校验未通过:', sponsorInfo?.verify?.reason);
            } else if (pmd) {
              console.info('赞助授权成功，paymasterAndData 已生成');
            }
            localPaymasterAndData = pmd ?? null;
            setPaymasterAndData(localPaymasterAndData);
          } catch (e: any) {
            console.warn('赞助服务异常:', e?.message || String(e));
          }
        }

        console.log(gaslessEnabled, localPaymasterAndData, 'gaslessEnabled');

        if (gaslessEnabled && localPaymasterAndData) {
          // 走 ERC-4337：构建 calldata 并通过 Bundler 发送 UserOperation
          const sac = await createAAClient({
            client,
            walletClient,
            entryPoint: ENTRY_POINT,
            bundlerRpc: BUNDLER_RPC as string,
          });
          const sacAddr = sac.account.address as `0x${string}`;
          // 进入 ERC-4337 分支
          // AA 上架要求：NFT 必须先由智能账户地址持有
          const tokenOwner = (await client.readContract({
            address: nft,
            abi: erc721Abi,
            functionName: 'ownerOf',
            args: [tokenId],
          })) as `0x${string}`;
          if (tokenOwner.toLowerCase() !== sacAddr.toLowerCase()) {
            // 若连接的 EOA 就是当前持有者，则先执行迁移：把 NFT 转到智能账户地址
            if (owner && tokenOwner.toLowerCase() === owner.toLowerCase()) {
              console.info('[Gasless][ERC721] 检测到 EOA 持有，开始迁移到智能账户', {
                from: owner,
                to: sacAddr,
                tokenId: tokenId.toString(),
              });
              const migrateHash = await writeContractAsync({
                address: nft,
                abi: erc721TransferAbi,
                functionName: 'transferFrom',
                args: [owner as `0x${string}`, sacAddr, tokenId],
                chainId,
              });
              await client.waitForTransactionReceipt({ hash: migrateHash });
              const newOwner = (await client.readContract({
                address: nft,
                abi: erc721Abi,
                functionName: 'ownerOf',
                args: [tokenId],
              })) as `0x${string}`;
              if (newOwner.toLowerCase() !== sacAddr.toLowerCase()) {
                throw new Error(
                  '迁移失败：交易已发送但持有者尚未切换为智能账户。请稍后重试或检查交易状态。',
                );
              }
              console.info('[Gasless][ERC721] 迁移完成，智能账户已成为持有者');
            } else {
              throw new Error(
                `AA 上架失败：当前 token 持有者为 ${tokenOwner}，请先将该 NFT 转到智能账户地址 ${sacAddr}（当前持有者不是连接的钱包，无法自动迁移）。`,
              );
            }
          }

          // 检查智能账户到 Marketplace 的授权，不足则先批量 setApprovalForAll
          const approvedAllBySA = await client.readContract({
            address: nft,
            abi: erc721Abi,
            functionName: 'isApprovedForAll',
            args: [sacAddr, address],
          });

          const calls: { to: `0x${string}`; value: bigint; data: `0x${string}` }[] = [];
          if (!approvedAllBySA) {
            const approveCalldata = encodeFunctionData({
              abi: erc721Abi,
              functionName: 'setApprovalForAll',
              args: [address, true],
            });
            calls.push({ to: nft, value: 0n, data: approveCalldata });
          }

          const listCalldata = encodeFunctionData({
            abi: marketplaceAbi,
            functionName: 'listERC721',
            args: [nft, tokenId, priceWei],
          });
          calls.push({ to: address, value: 0n, data: listCalldata });

          const exec = await sendSponsoredUserOperation({
            client,
            entryPointAddr: ENTRY_POINT.address,
            paymasterAndData: localPaymasterAndData as `0x${string}`,
            sac,
            calls,
            label: '[Gasless][ERC721]',
          });
          setUserOpHash(exec.userOpHash);
          if (exec.txHash) setTxHash(exec.txHash);
        } else {
          // 回退到 EOA 交易：执行 EOA 授权检查与仿真
          let ok = false;
          try {
            const approvedAll = await client.readContract({
              address: nft,
              abi: erc721Abi,
              functionName: 'isApprovedForAll',
              args: [owner as `0x${string}`, address],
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

          // 发送前仿真执行（EOA 路径）
          try {
            await client.simulateContract({
              address,
              abi: marketplaceAbi,
              functionName: 'listERC721',
              args: [nft, tokenId, priceWei],
              chainId,
              account: owner,
            });
          } catch (simErr: any) {
            const msg = simErr?.shortMessage || simErr?.message || String(simErr);
            const details = simErr?.details ? String(simErr.details) : '';
            try {
              const dataHex = (simErr?.data || simErr?.cause?.data) as `0x${string}` | undefined;
              if (dataHex) {
                const { decodeErrorResult } = await import('viem');
                const decoded = decodeErrorResult({ abi: marketplaceAbi as any, data: dataHex });
                const readable = decoded?.errorName ? ` | 错误：${decoded.errorName}` : '';
                throw new Error(
                  `交易预执行失败：${msg}${readable}${details ? ` | 详情：${details}` : ''}`,
                );
              }
            } catch (_) {}
            throw new Error(`交易预执行失败：${msg}${details ? ` | 详情：${details}` : ''}`);
          }
          // 回退到 EOA 交易
          const hash = await writeContractAsync({
            address,
            abi: marketplaceAbi,
            functionName: 'listERC721',
            args: [nft, tokenId, priceWei],
            chainId,
          });
          setTxHash(hash);
        }
      } catch (e: any) {
        console.log(e, '报错了');
        setError(e?.message || String(e));
      } finally {
        setIsPending(false);
        stopLoading();
      }
    },
    [
      chainId,
      isConnected,
      owner,
      gaslessEnabled,
      writeContractAsync,
      client,
      paymasterAndData,
      walletClient,
    ],
  );

  const listERC1155 = useCallback(
    async ({ nft, tokenId, amount, priceWei }: ListERC1155Args) => {
      setError(null);
      setTxHash(null);
      setIsPending(true);
      startLoading('上架提交中');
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

        // Gasless 集成：调用后端赞助服务获取 paymasterAndData
        // 使用本地变量承载，避免首轮 setState 尚未生效导致读取为 null
        let localPaymasterAndData1155: `0x${string}` | null = paymasterAndData;
        if (gaslessEnabled && owner) {
          try {
            const { paymasterAndData: pmd, sponsorInfo } = await requestSponsorship({
              chainId,
              user: owner as `0x${string}`,
              func: 'listERC1155',
            });
            if (sponsorInfo) setSponsorInfo(sponsorInfo);
            if (!sponsorInfo?.verify?.isValid) {
              console.warn('签名校验未通过:', sponsorInfo?.verify?.reason);
            } else if (pmd) {
              console.info('赞助授权成功，paymasterAndData 已生成');
            }
            localPaymasterAndData1155 = pmd ?? null;
            setPaymasterAndData(localPaymasterAndData1155);
          } catch (e: any) {
            console.warn('赞助服务异常:', e?.message || String(e));
          }
        }

        // 发送前仿真执行，捕获潜在的 revert 原因
        // try {
        //   await client.simulateContract({
        //     address,
        //     abi: marketplaceAbi,
        //     functionName: 'listERC1155',
        //     args: [nft, tokenId, amount, priceWei],
        //     chainId,
        //     account: owner,
        //   });
        // } catch (simErr: any) {
        //   const msg = simErr?.shortMessage || simErr?.message || String(simErr);
        //   const details = simErr?.details ? String(simErr.details) : '';
        //   throw new Error(`交易预执行失败：${msg}${details ? ` | 详情：${details}` : ''}`);
        // }
        console.log(gaslessEnabled, localPaymasterAndData1155, 'gaslessEnabled');
        if (gaslessEnabled && localPaymasterAndData1155) {
          // 走 ERC-4337：构建 calldata 并通过 Bundler 发送 UserOperation
          const sac = await createAAClient({
            client,
            walletClient,
            entryPoint: ENTRY_POINT,
            bundlerRpc: BUNDLER_RPC as string,
          });
          const calldata = encodeFunctionData({
            abi: marketplaceAbi,
            functionName: 'listERC1155',
            args: [nft, tokenId, amount, priceWei],
          });
          const exec = await sendSponsoredUserOperation({
            client,
            entryPointAddr: ENTRY_POINT.address,
            paymasterAndData: localPaymasterAndData1155 as `0x${string}`,
            sac,
            calls: [{ to: address, value: 0n, data: calldata }],
            label: '[Gasless][ERC1155]',
          });
          setUserOpHash(exec.userOpHash);
          if (exec.txHash) setTxHash(exec.txHash);
        } else {
          console.log('EOA 交易模式');
          // 回退到 EOA 交易
          const hash = await writeContractAsync({
            address,
            abi: marketplaceAbi,
            functionName: 'listERC1155',
            args: [nft, tokenId, amount, priceWei],
            chainId,
          });
          setTxHash(hash);
        }
      } catch (e: any) {
        setError(e?.message || String(e));
      } finally {
        setIsPending(false);
        stopLoading();
      }
    },
    [
      chainId,
      isConnected,
      owner,
      gaslessEnabled,
      writeContractAsync,
      client,
      paymasterAndData,
      walletClient,
    ],
  );

  return {
    listERC721,
    listERC1155,
    isPending,
    error,
    txHash,
    userOpHash,
    paymasterAndData,
    sponsorInfo,
  };
}
