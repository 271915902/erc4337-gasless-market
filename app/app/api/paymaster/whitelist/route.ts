import { NextRequest } from 'next/server';

type WL = { isWhitelisted: boolean; dailyLimit?: bigint };
const whitelistStore = new Map<string, WL>();

// 针对 BigInt 的安全序列化（统一转换为字符串）
function stringifySafe(data: any): string {
  return JSON.stringify(data, (_, v) => (typeof v === 'bigint' ? v.toString() : v));
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const chainId = Number(searchParams.get('chainId'));
    const user = searchParams.get('user');
    if (!chainId || !user) {
      return new Response(stringifySafe({ error: '缺少必要参数: chainId/user' }), { status: 400 });
    }
    const key = `${chainId}:${user.toLowerCase()}`;
    const current = whitelistStore.get(key) || { isWhitelisted: false };
    return new Response(stringifySafe({ chainId, user, ...current }), { status: 200 });
  } catch (e: any) {
    return new Response(stringifySafe({ error: e?.message || String(e) }), { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = req.headers.get('authorization');
    const expected = process.env.ADMIN_TOKEN ? `Bearer ${process.env.ADMIN_TOKEN}` : null;
    if (!expected || auth !== expected) {
      return new Response(
        stringifySafe({ error: '未授权：请配置 ADMIN_TOKEN 并在 Authorization 头中携带' }),
        { status: 401 },
      );
    }

    const body = await req.json();
    const chainId = Number(body.chainId);
    const user = String(body.user);
    const isWhitelisted = Boolean(body.isWhitelisted);
    const dailyLimit = body.dailyLimit !== undefined ? BigInt(body.dailyLimit) : undefined;
    if (!chainId || !user) {
      return new Response(stringifySafe({ error: '缺少必要参数: chainId/user' }), { status: 400 });
    }

    const key = `${chainId}:${user.toLowerCase()}`;
    const value: WL = { isWhitelisted, dailyLimit };
    whitelistStore.set(key, value);
    return new Response(stringifySafe({ ok: true, chainId, user, ...value }), { status: 200 });
  } catch (e: any) {
    return new Response(stringifySafe({ error: e?.message || String(e) }), { status: 500 });
  }
}
