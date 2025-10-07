import { http, formatEther, decodeEventLog } from 'viem';
import { createSmartAccountClient } from 'permissionless';
import { createPimlicoClient } from 'permissionless/clients/pimlico';
import { toSimpleSmartAccount } from 'permissionless/accounts';
import { sepolia } from 'viem/chains';

export type SponsorVerify = {
  isValid: boolean;
  reason?: string;
};

export type SponsorResponse = {
  paymasterAndData?: `0x${string}`;
  verify?: SponsorVerify;
  [key: string]: any;
};

/**
 * Request AA sponsorship from backend service.
 * Returns paymasterAndData and the raw sponsor response for logging.
 */
export async function requestSponsorship(params: {
  chainId: number;
  user: `0x${string}`;
  func: string;
}): Promise<{ paymasterAndData: `0x${string}` | null; sponsorInfo: SponsorResponse | null }> {
  const { chainId, user, func } = params;
  try {
    const res = await fetch('/api/paymaster/sponsor', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chainId, user, func }),
    });

    const data: SponsorResponse = await res.json();

    if (!res.ok) {
      console.warn('[Gasless] 赞助接口响应非 200', { status: res.status, data });
      return { paymasterAndData: null, sponsorInfo: data ?? null };
    }

    const pmd = data?.paymasterAndData ?? null;
    if (!pmd) {
      console.warn('[Gasless] 赞助接口未返回 paymasterAndData', data);
    }

    return { paymasterAndData: pmd, sponsorInfo: data ?? null };
  } catch (err: any) {
    console.warn('[Gasless] 赞助接口调用异常', err?.message || String(err));
    return { paymasterAndData: null, sponsorInfo: null };
  }
}

/**
 * Extract paymaster address from paymasterAndData (first 20 bytes after 0x).
 */
export function extractPaymasterAddress(paymasterAndData: `0x${string}`): `0x${string}` {
  return ('0x' + paymasterAndData.slice(2, 42)) as `0x${string}`;
}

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
/**
 * Create AA client (permissionless SimpleSmartAccount) with Pimlico bundler + paymaster.
 */
export async function createAAClient(params: {
  client: any; // viem PublicClient
  walletClient: any; // viem WalletClient
  entryPoint: { address: `0x${string}`; version: '0.6' | '0.7' };
  bundlerRpc: string;
}) {
  const { client, walletClient, entryPoint, bundlerRpc } = params;
  if (!walletClient) throw new Error('钱包客户端不可用，请重新连接钱包');
  if (!walletClient.account) throw new Error('钱包账户不可用，请确认钱包已授权地址');
  if (!bundlerRpc) throw new Error('缺少 NEXT_PUBLIC_BUNDLER_RPC（Pimlico Bundler RPC）');

  const simpleAccount = await toSimpleSmartAccount({
    client,
    owner: walletClient,
    entryPoint,
  });

  const paymasterClient = createPimlicoClient({ transport: http(bundlerRpc), entryPoint });

  const sac = createSmartAccountClient({
    account: simpleAccount,
    chain: sepolia,
    bundlerTransport: http(bundlerRpc),
    paymaster: paymasterClient,
    userOperation: {
      estimateFeesPerGas: async () => (await paymasterClient.getUserOperationGasPrice()).fast,
    },
  });
  return sac;
}

/**
 * Read Paymaster deposit on EntryPoint with compatibility fallbacks.
 */
export async function readPaymasterDeposit(
  client: any,
  entryPointAddr: `0x${string}`,
  paymasterAddr: `0x${string}`,
) {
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

export type SponsoredExecutionResult = {
  userOpHash: `0x${string}`;
  txHash?: `0x${string}`;
  paymasterFromEvent?: `0x${string}` | null;
  paymasterFromSponsorData: `0x${string}`;
  effectivePaymaster: `0x${string}`;
  isSponsored: boolean;
  actualGasUsed: bigint;
  actualGasCost: bigint;
  depositBeforeWei: bigint;
  depositAfterLatestWei: bigint;
  depositAfterAtBlockWei: bigint;
  deltaLatestWei: bigint;
  deltaAtBlockWei: bigint;
};

/**
 * Send a sponsored UserOperation and produce standardized logs and metrics.
 */
export async function sendSponsoredUserOperation(params: {
  client: any; // viem PublicClient
  entryPointAddr: `0x${string}`;
  paymasterAndData: `0x${string}`;
  sac: any; // SmartAccountClient
  calls: { to: `0x${string}`; value: bigint; data: `0x${string}` }[];
  label?: string; // e.g. '[Gasless][ERC721]'
}): Promise<SponsoredExecutionResult> {
  const { client, entryPointAddr, paymasterAndData, sac, calls, label } = params;
  const pmAddr = extractPaymasterAddress(paymasterAndData);
  const depBeforeSponsor = await readPaymasterDeposit(client, entryPointAddr, pmAddr);
  if (label) {
    console.info(`${label} 进入 ERC-4337 分支`, {
      paymaster: pmAddr,
      depositBeforeWeiSponsor: depBeforeSponsor.toString(),
      depositBeforeEthSponsor: formatEther(depBeforeSponsor),
    });
  }

  const uoHash = await sac.sendUserOperation({ calls });
  const receipt = await sac.waitForUserOperationReceipt({ hash: uoHash });
  const txHash = receipt?.receipt?.transactionHash as `0x${string}` | undefined;

  // Decode EntryPoint event to get actual paymaster address
  let usedPaymasterAddr: `0x${string}` | null = null;
  try {
    const logs = (receipt?.receipt?.logs || []) as any[];
    for (const lg of logs) {
      if (!lg?.address || lg.address.toLowerCase() !== entryPointAddr.toLowerCase()) continue;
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
      } catch (_) {}
    }
  } catch (_) {}

  const effectivePaymaster = (usedPaymasterAddr ?? pmAddr) as `0x${string}`;
  const paymasterMismatch =
    usedPaymasterAddr && usedPaymasterAddr.toLowerCase() !== pmAddr.toLowerCase();

  const depBeforeEffective = await readPaymasterDeposit(client, entryPointAddr, effectivePaymaster);
  const depAfterLatest = await readPaymasterDeposit(client, entryPointAddr, effectivePaymaster);
  const blockNumber = receipt?.receipt?.blockNumber;
  let depAfterAtBlock = depAfterLatest;
  if (blockNumber) {
    try {
      depAfterAtBlock = (await client.readContract({
        address: entryPointAddr,
        abi: entryPointBalanceOfAbi,
        functionName: 'balanceOf',
        args: [effectivePaymaster],
        blockNumber,
      })) as bigint;
    } catch (_) {}
  }
  const deltaLatest = depBeforeEffective - depAfterLatest;
  const deltaAtBlock = depBeforeEffective - depAfterAtBlock;
  const actualGasUsed = (receipt?.actualGasUsed ?? 0n) as bigint;
  const actualGasCost = (receipt?.actualGasCost ?? 0n) as bigint;
  const ZERO_ADDR = '0x0000000000000000000000000000000000000000';
  const isSponsored = !!usedPaymasterAddr && usedPaymasterAddr !== ZERO_ADDR;

  if (label) {
    console.info(`${label} 完成 ERC-4337 执行`, {
      userOpHash: uoHash,
      txHash,
      entryPoint: entryPointAddr,
      paymasterFromEvent: usedPaymasterAddr || '0x0',
      paymasterFromSponsorData: pmAddr,
      effectivePaymaster,
      paymasterMismatch,
      isSponsored,
      actualGasUsed: actualGasUsed.toString(),
      actualGasCostWei: actualGasCost.toString(),
      actualGasCostEth: formatEther(actualGasCost),
      depositBeforeWei: depBeforeEffective.toString(),
      depositAfterLatestWei: depAfterLatest.toString(),
      depositAfterAtBlockWei: depAfterAtBlock.toString(),
      deltaLatestWei: deltaLatest.toString(),
      deltaLatestEth: formatEther(deltaLatest < 0n ? -deltaLatest : deltaLatest),
      deltaAtBlockWei: deltaAtBlock.toString(),
      deltaAtBlockEth: formatEther(deltaAtBlock < 0n ? -deltaAtBlock : deltaAtBlock),
      depositBeforeWeiSponsor: depBeforeSponsor.toString(),
      depositBeforeEthSponsor: formatEther(depBeforeSponsor),
    });
  }

  return {
    userOpHash: uoHash,
    txHash,
    paymasterFromEvent: usedPaymasterAddr,
    paymasterFromSponsorData: pmAddr,
    effectivePaymaster,
    isSponsored,
    actualGasUsed,
    actualGasCost,
    depositBeforeWei: depBeforeEffective,
    depositAfterLatestWei: depAfterLatest,
    depositAfterAtBlockWei: depAfterAtBlock,
    deltaLatestWei: deltaLatest,
    deltaAtBlockWei: deltaAtBlock,
  };
}
