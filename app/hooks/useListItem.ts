'use client';
import { useCallback, useState } from 'react';
import { useAccount, useChainId, useWriteContract, usePublicClient, useWalletClient } from 'wagmi';
import { fetchContractAddress } from '../lib/deployments';
import { marketplaceAbi } from '../lib/abi/marketplace';
import { useGasless } from '../components/providers';
import { erc721Abi } from '../lib/abi/erc721';
import { erc1155Abi } from '../lib/abi/erc1155';
import { erc165Abi } from '../lib/abi/erc165';
import { encodeFunctionData, http, formatEther, decodeEventLog } from 'viem';
import { sepolia } from 'viem/chains';
// permissionless 集成（简单账户）——使用 ESM import，便于 Next 打包
import { createSmartAccountClient } from 'permissionless';
import { createPimlicoClient } from 'permissionless/clients/pimlico';
import { toSimpleSmartAccount } from 'permissionless/accounts';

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

// EntryPoint 押金读取 ABI（用于区块内押金对比）
const entryPointBalanceOfAbi = [
  {
    type: 'function',
    name: 'balanceOf',
    stateMutability: 'view',
    inputs: [{ name: 'account', type: 'address' }],
    outputs: [{ type: 'uint256' }],
  },
] as const;

// EntryPoint 事件 ABI：用于解码 UserOperationEvent 获取实际 paymaster 地址
const entryPointEventsAbi = [
  {
    type: 'event',
    name: 'UserOperationEvent',
    inputs: [
      { name: 'userOpHash', type: 'bytes32', indexed: true },
      { name: 'sender', type: 'address', indexed: true },
      { name: 'paymaster', type: 'address', indexed: true },
      { name: 'nonce', type: 'uint256', indexed: false },
      { name: 'success', type: 'bool', indexed: false },
      { name: 'actualGasCost', type: 'uint256', indexed: false },
      { name: 'actualGasUsed', type: 'uint256', indexed: false },
    ],
  },
] as const;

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

  // 通过 permissionless 构建智能账户客户端
  async function getSmartAccountClient() {
    if (!walletClient) throw new Error('钱包客户端不可用，请重新连接钱包');
    if (!walletClient.account) throw new Error('钱包账户不可用，请确认钱包已授权地址');
    if (!BUNDLER_RPC) throw new Error('缺少 NEXT_PUBLIC_BUNDLER_RPC（Pimlico Bundler RPC）');
    // 使用内置 SimpleAccount（permissionless 内置已知地址），创建 SimpleSmartAccount
    const simpleAccount = await toSimpleSmartAccount({
      client,
      // 传入 WalletClient 作为 owner（符合 permissionless 文档：LocalAccount | EIP1193Provider | WalletClient）
      owner: walletClient,
      entryPoint: ENTRY_POINT,
    });

    // 创建 Paymaster 客户端（使用同一 Pimlico 端点），并注入到智能账户客户端
    const paymasterClient = createPimlicoClient({
      transport: http(BUNDLER_RPC),
      entryPoint: ENTRY_POINT,
    });

    const sac = createSmartAccountClient({
      account: simpleAccount,
      chain: sepolia,
      bundlerTransport: http(BUNDLER_RPC),
      paymaster: paymasterClient,
      userOperation: {
        estimateFeesPerGas: async () => (await paymasterClient.getUserOperationGasPrice()).fast,
      },
    });
    return sac;
  }

  // 读取 Paymaster 在 EntryPoint 的押金（兼容不同版本接口）
  async function readPaymasterDeposit(entryPointAddr: `0x${string}`, paymasterAddr: `0x${string}`) {
    // 优先尝试 balanceOf(address)
    const balanceOfAbi = [
      {
        type: 'function',
        name: 'balanceOf',
        stateMutability: 'view',
        inputs: [{ name: 'account', type: 'address' }],
        outputs: [{ type: 'uint256' }],
      },
    ] as const;
    try {
      const dep = await client.readContract({
        address: entryPointAddr,
        abi: balanceOfAbi,
        functionName: 'balanceOf',
        args: [paymasterAddr],
      });
      return dep as bigint;
    } catch (_) {
      // 退回尝试 getDeposit(address)
      const getDepositAbi = [
        {
          type: 'function',
          name: 'getDeposit',
          stateMutability: 'view',
          inputs: [{ name: 'account', type: 'address' }],
          outputs: [{ type: 'uint256' }],
        },
      ] as const;
      try {
        const dep = await client.readContract({
          address: entryPointAddr,
          abi: getDepositAbi,
          functionName: 'getDeposit',
          args: [paymasterAddr],
        });
        return dep as bigint;
      } catch (_) {
        // 最后尝试 getDepositInfo(address) {deposit:uint256,...}
        const getDepositInfoAbi = [
          {
            type: 'function',
            name: 'getDepositInfo',
            stateMutability: 'view',
            inputs: [{ name: 'account', type: 'address' }],
            outputs: [
              {
                type: 'tuple',
                components: [
                  { name: 'deposit', type: 'uint256' },
                  { name: 'staked', type: 'bool' },
                  { name: 'stake', type: 'uint256' },
                  { name: 'unstakeDelaySec', type: 'uint32' },
                  { name: 'withdrawTime', type: 'uint48' },
                ],
              },
            ],
          },
        ] as const;
        try {
          const info = (await client.readContract({
            address: entryPointAddr,
            abi: getDepositInfoAbi,
            functionName: 'getDepositInfo',
            args: [paymasterAddr],
          })) as { deposit: bigint };
          return info.deposit;
        } catch (err) {
          console.warn('读取 Paymaster 押金失败：EntryPoint 接口不兼容或未部署', err);
          return 0n;
        }
      }
    }
  }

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

        // 授权校验改为在具体分支中执行：
        // - AA 分支：检查智能账户持有与授权（必要时批量 setApprovalForAll）
        // - EOA 分支：沿用原有 isApprovedForAll/getApproved 检查

        // Gasless 集成：调用后端赞助服务获取 paymasterAndData
        if (gaslessEnabled && owner) {
          try {
            const resp = await fetch('/api/paymaster/sponsor', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ chainId, user: owner, func: 'listERC721' }),
            });
            const data = await resp.json();
            if (!resp.ok) {
              console.warn('赞助请求失败:', data?.error || data);
            } else {
              console.log(data, '赞助data');
              setSponsorInfo(data);
              setPaymasterAndData(data?.paymasterAndData as `0x${string}`);
              if (!data?.verify?.isValid) {
                console.warn('签名校验未通过:', data?.verify?.reason);
              } else {
                console.info('赞助授权成功，paymasterAndData 已生成');
              }
            }
          } catch (e: any) {
            console.warn('赞助服务异常:', e?.message || String(e));
          }
        }

        console.log(gaslessEnabled, paymasterAndData, 'gaslessEnabled');

        if (gaslessEnabled && paymasterAndData) {
          // 走 ERC-4337：构建 calldata 并通过 Bundler 发送 UserOperation
          const sac = await getSmartAccountClient();
          const sacAddr = sac.account.address as `0x${string}`;
          // 从 paymasterAndData 前 20 字节解析 Paymaster 地址
          const pmAddr = ('0x' + paymasterAndData.slice(2, 42)) as `0x${string}`;
          const depBefore = await readPaymasterDeposit(ENTRY_POINT.address, pmAddr);
          console.info('[Gasless][ERC721] 进入 ERC-4337 分支', {
            sac: sac,
            marketplace: address,
            paymaster: pmAddr,
            depositBeforeWei: depBefore.toString(),
            depositBeforeEth: formatEther(depBefore),
          });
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

          // 直接使用 sendUserOperation + paymaster/address 分离的数据
          const uoHash = await sac.sendUserOperation({ calls });
          setUserOpHash(uoHash);
          // 等待打包上链，拿到最终交易哈希
          const receipt = await sac.waitForUserOperationReceipt({ hash: uoHash });
          setTxHash(receipt?.receipt?.transactionHash as `0x${string}`);
          // 解码 EntryPoint 的 UserOperationEvent，确认实际使用的 Paymaster 地址
          let usedPaymasterAddr: `0x${string}` | null = null;
          try {
            const logs = (receipt?.receipt?.logs || []) as any[];
            for (const lg of logs) {
              if (!lg?.address || lg.address.toLowerCase() !== ENTRY_POINT.address.toLowerCase())
                continue;
              try {
                const ev = decodeEventLog({
                  abi: entryPointEventsAbi as any,
                  data: lg.data,
                  topics: lg.topics,
                });
                if (ev?.eventName === 'UserOperationEvent') {
                  const args: any = ev.args || {};
                  usedPaymasterAddr = (args.paymaster || null) as `0x${string}` | null;
                  break;
                }
              } catch (_) {
                // 忽略无法解码的日志
              }
            }
          } catch (_) {}

          const effectivePaymaster = usedPaymasterAddr ?? pmAddr;
          const paymasterMismatch =
            usedPaymasterAddr && usedPaymasterAddr.toLowerCase() !== pmAddr.toLowerCase();

          const depAfterLatest = await readPaymasterDeposit(
            ENTRY_POINT.address,
            effectivePaymaster,
          );
          const blockNumber = receipt?.receipt?.blockNumber;
          let depAfterAtBlock = depAfterLatest;
          if (blockNumber) {
            try {
              depAfterAtBlock = (await client.readContract({
                address: ENTRY_POINT.address,
                abi: entryPointBalanceOfAbi,
                functionName: 'balanceOf',
                args: [effectivePaymaster],
                // 读取该交易所在区块的押金，避免后续补仓干扰
                blockNumber,
              })) as bigint;
            } catch (e) {
              // 若区块读取失败，回退到最新值
              depAfterAtBlock = depAfterLatest;
            }
          }
          const deltaLatest = depBefore - depAfterLatest;
          const deltaAtBlock = depBefore - depAfterAtBlock;
          const actualGasUsed = receipt?.actualGasUsed ?? 0n;
          const actualGasCost = receipt?.actualGasCost ?? 0n;
          console.info('[Gasless][ERC721] 完成 ERC-4337 执行', {
            userOpHash: uoHash,
            txHash: receipt?.receipt?.transactionHash,
            entryPoint: ENTRY_POINT.address,
            paymasterFromEvent: usedPaymasterAddr || '0x0',
            paymasterFromSponsorData: pmAddr,
            effectivePaymaster,
            paymasterMismatch,
            // UserOp 成本（最可靠）
            actualGasUsed: actualGasUsed.toString(),
            actualGasCostWei: actualGasCost.toString(),
            actualGasCostEth: formatEther(actualGasCost),
            // Paymaster 押金对比（最新 vs 区块内）
            depositBeforeWei: depBefore.toString(),
            depositAfterLatestWei: depAfterLatest.toString(),
            depositAfterAtBlockWei: depAfterAtBlock.toString(),
            deltaLatestWei: deltaLatest.toString(),
            deltaLatestEth: formatEther(deltaLatest < 0n ? -deltaLatest : deltaLatest),
            deltaAtBlockWei: deltaAtBlock.toString(),
            deltaAtBlockEth: formatEther(deltaAtBlock < 0n ? -deltaAtBlock : deltaAtBlock),
          });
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
        if (gaslessEnabled && owner) {
          try {
            const resp = await fetch('/api/paymaster/sponsor', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ chainId, user: owner, func: 'listERC1155' }),
            });
            const data = await resp.json();
            if (!resp.ok) {
              console.warn('赞助请求失败:', data?.error || data);
            } else {
              setSponsorInfo(data);
              setPaymasterAndData(data?.paymasterAndData as `0x${string}`);
              if (!data?.verify?.isValid) {
                console.warn('签名校验未通过:', data?.verify?.reason);
              } else {
                console.info('赞助授权成功，paymasterAndData 已生成');
              }
            }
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
        console.log(gaslessEnabled, paymasterAndData, 'gaslessEnabled');
        if (gaslessEnabled && paymasterAndData) {
          // 走 ERC-4337：构建 calldata 并通过 Bundler 发送 UserOperation
          const sac = await getSmartAccountClient();
          const pmAddr = ('0x' + paymasterAndData.slice(2, 42)) as `0x${string}`;
          const depBefore = await readPaymasterDeposit(ENTRY_POINT.address, pmAddr);
          console.info('[Gasless][ERC1155] 进入 ERC-4337 分支', {
            marketplace: address,
            paymaster: pmAddr,
            depositBeforeWei: depBefore.toString(),
            depositBeforeEth: formatEther(depBefore),
          });
          const calldata = encodeFunctionData({
            abi: marketplaceAbi,
            functionName: 'listERC1155',
            args: [nft, tokenId, amount, priceWei],
          });
          const uoHash = await sac.sendUserOperation({
            calls: [{ to: address, value: 0n, data: calldata }],
          });
          setUserOpHash(uoHash);
          const receipt = await sac.waitForUserOperationReceipt({ hash: uoHash });
          setTxHash(receipt?.receipt?.transactionHash as `0x${string}`);
          const depAfter = await readPaymasterDeposit(ENTRY_POINT.address, pmAddr);
          const diff = depBefore - depAfter;
          console.info('[Gasless][ERC1155] 完成 ERC-4337 执行', {
            userOpHash: uoHash,
            txHash: receipt?.receipt?.transactionHash,
            depositAfterWei: depAfter.toString(),
            depositAfterEth: formatEther(depAfter),
            costWei: diff.toString(),
            costEth: formatEther(diff < 0n ? -diff : diff),
          });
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
