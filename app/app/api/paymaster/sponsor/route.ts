import { NextRequest } from 'next/server';
import { keccak256, toBytes, encodeAbiParameters, hexToBytes } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { getPublicClient } from '@/lib/server/viem';
import { fetchDeployment, getContractAddress } from '@/lib/deployments';
import { paymasterAbi, type SponsorshipRequest } from '@/lib/abi/paymaster';

// 针对 BigInt 的安全序列化（统一转换为字符串）
function stringifySafe(data: any): string {
  return JSON.stringify(data, (_, v) => (typeof v === 'bigint' ? v.toString() : v));
}

type Body = {
  chainId: number;
  user: `0x${string}`;
  func: 'listERC721' | 'listERC1155' | 'buy' | 'cancel' | 'updatePrice';
  maxGasLimit?: number; // 可选，默认按方法给出一个上限
};

function selectorFor(fn: Body['func']): `0x${string}` {
  const sig =
    fn === 'listERC721'
      ? 'listERC721(address,uint256,uint256)'
      : fn === 'listERC1155'
        ? 'listERC1155(address,uint256,uint256,uint256)'
        : fn === 'buy'
          ? 'buy(uint256,uint256)'
          : fn === 'cancel'
            ? 'cancel(uint256)'
            : 'updatePrice(uint256,uint256)';
  const h = keccak256(toBytes(sig));
  return `0x${h.slice(2, 10)}` as `0x${string}`; // 前 4 字节
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Body;
    const { chainId, user, func } = body;
    if (!chainId || !user || !func) {
      return new Response(stringifySafe({ error: '缺少必要参数: chainId/user/func' }), {
        status: 400,
      });
    }

    const deployment = await fetchDeployment(chainId);
    const marketplace = getContractAddress(deployment, 'marketplace');
    const paymaster = getContractAddress(deployment, 'paymaster');
    if (!marketplace || !paymaster) {
      return new Response(stringifySafe({ error: '部署信息缺少 marketplace/paymaster 地址' }), {
        status: 500,
      });
    }

    const client = getPublicClient(chainId);
    const selector = selectorFor(func);

    const nonce = await client.readContract({
      address: paymaster,
      abi: paymasterAbi,
      functionName: 'getNextNonce',
      args: [user, selector],
    });

    const nowSec = Math.floor(Date.now() / 1000);
    const validUntil = BigInt(nowSec + 300); // 5 分钟有效期
    const maxGasDefault =
      func === 'listERC1155' || func === 'buy'
        ? 700_000
        : func === 'listERC721'
          ? 500_000
          : 300_000;
    const reqObj: SponsorshipRequest = {
      user,
      target: marketplace,
      selector,
      maxGasLimit: BigInt(body.maxGasLimit ?? maxGasDefault),
      validUntil,
      nonce: BigInt(nonce),
    };

    // 计算 digest（与合约 calcDigest 一致）
    const encodedReq = encodeAbiParameters(
      [
        {
          type: 'tuple',
          components: [
            { name: 'user', type: 'address' },
            { name: 'target', type: 'address' },
            { name: 'selector', type: 'bytes4' },
            { name: 'maxGasLimit', type: 'uint256' },
            { name: 'validUntil', type: 'uint256' },
            { name: 'nonce', type: 'uint256' },
          ],
        },
      ],
      [reqObj],
    );
    const digest = keccak256(hexToBytes(encodedReq));

    // 使用后端私钥进行 EIP-191（Eth Signed Message）签名
    const pk = process.env.PAYMASTER_SIGNER_PRIVATE_KEY;
    if (!pk) {
      return new Response(
        stringifySafe({ error: '缺少服务端密钥: PAYMASTER_SIGNER_PRIVATE_KEY' }),
        { status: 500 },
      );
    }
    const account = privateKeyToAccount(pk as `0x${string}`);
    const signature = await account.signMessage({ message: { raw: digest } });

    // paymasterAndData: paymaster地址(20字节) + abi.encode(request, signature)
    const encodedTail = encodeAbiParameters(
      [
        {
          type: 'tuple',
          components: [
            { name: 'user', type: 'address' },
            { name: 'target', type: 'address' },
            { name: 'selector', type: 'bytes4' },
            { name: 'maxGasLimit', type: 'uint256' },
            { name: 'validUntil', type: 'uint256' },
            { name: 'nonce', type: 'uint256' },
          ],
        },
        { type: 'bytes' },
      ],
      [reqObj, signature as `0x${string}`],
    );
    const paymasterAndData = (paymaster + encodedTail.slice(2)) as `0x${string}`;

    // 额外校验：调用合约 verifySignature（只读）
    const [isValid, reason] = await client.readContract({
      address: paymaster,
      abi: paymasterAbi,
      functionName: 'verifySignature',
      args: [reqObj, signature as `0x${string}`],
    });

    return new Response(
      stringifySafe({
        chainId,
        paymaster,
        marketplace,
        func,
        selector,
        nonce: reqObj.nonce.toString(),
        validUntil: Number(validUntil),
        request: reqObj,
        signature,
        paymasterAndData,
        verify: { isValid, reason },
      }),
      { status: 200 },
    );
  } catch (e: any) {
    return new Response(stringifySafe({ error: e?.message || String(e) }), { status: 500 });
  }
}
