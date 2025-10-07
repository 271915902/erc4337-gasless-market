import { NextRequest } from 'next/server';
import { getPublicClient } from '@/lib/server/viem';
import { fetchDeployment, getContractAddress } from '@/lib/deployments';
import { paymasterAbi } from '@/lib/abi/paymaster';

// 针对 BigInt 的安全序列化（统一转换为字符串）
function stringifySafe(data: any): string {
  return JSON.stringify(data, (_, v) => (typeof v === 'bigint' ? v.toString() : v));
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const chainId = Number(searchParams.get('chainId'));
    const user = searchParams.get('user') as `0x${string}` | null;
    const amount = searchParams.get('amount');
    if (!chainId || !user) {
      return new Response(stringifySafe({ error: '缺少必要参数: chainId/user' }), { status: 400 });
    }

    const deployment = await fetchDeployment(chainId);
    const paymaster = getContractAddress(deployment, 'paymaster');
    if (!paymaster)
      return new Response(stringifySafe({ error: '缺少 paymaster 地址' }), { status: 500 });

    const client = getPublicClient(chainId);
    const quota = await client.readContract({
      address: paymaster,
      abi: paymasterAbi,
      functionName: 'getUserQuota',
      args: [user],
    });
    let check: { hasQuota: boolean; quotaType: string } | null = null;
    if (amount) {
      const [hasQuota, quotaType] = await client.readContract({
        address: paymaster,
        abi: paymasterAbi,
        functionName: 'checkQuota',
        args: [user, BigInt(amount)],
      });
      check = { hasQuota, quotaType };
    }

    return new Response(stringifySafe({ chainId, paymaster, user, quota, check }), { status: 200 });
  } catch (e: any) {
    return new Response(stringifySafe({ error: e?.message || String(e) }), { status: 500 });
  }
}
