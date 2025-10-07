'use client';
import React, { useMemo, useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useAccount, usePublicClient, useWalletClient } from 'wagmi';
import { Button } from '../../../components/ui/button';
import { Badge } from '../../../components/ui/badge';
import { Card, CardHeader, CardTitle, CardContent } from '../../../components/ui/card';
import { formatEther } from 'viem';
import { useItem } from '../../../hooks/useItem';
import { useItemActions } from '../../../hooks/useItemActions';
import { useGasless } from '../../../components/providers';
import { createAAClient } from '../../../lib/gasless';

export default function ItemDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const id = useMemo(() => {
    try {
      return BigInt(params?.id ?? '0');
    } catch {
      return 0n;
    }
  }, [params]);

  const { item, isLoading, error, refetch } = useItem(id);
  const { address } = useAccount();
  const client = usePublicClient();
  const { data: walletClient } = useWalletClient();
  const { enabled: gaslessEnabled } = useGasless();
  const [amount, setAmount] = useState('1');
  const [newPrice, setNewPrice] = useState('');
  const actions = useItemActions({ id, price: item?.price, isERC1155: item?.isERC1155 });

  // 操作成功后刷新并提示
  useEffect(() => {
    if (actions.txHash && !actions.isPending) {
      const t = setTimeout(() => refetch(), 1200);
      return () => clearTimeout(t);
    }
  }, [actions.txHash, actions.isPending, refetch]);

  const [isOwnerOfSeller, setIsOwnerOfSeller] = useState(false);
  const isSeller = item && address && item.seller?.toLowerCase() === address?.toLowerCase();
  const canBuy = item?.active && !(isSeller || isOwnerOfSeller);

  // 顶部余额与购买路径提示（EOA 与 AA）
  const [eoaBalance, setEoaBalance] = useState<bigint | null>(null);
  const [aaAddress, setAaAddress] = useState<`0x${string}` | null>(null);
  const [aaBalance, setAaBalance] = useState<bigint | null>(null);

  useEffect(() => {
    (async () => {
      try {
        if (client && address) {
          const bal = await client.getBalance({ address: address as `0x${string}` });
          setEoaBalance(bal);
        }
      } catch {
        setEoaBalance(null);
      }
    })();
  }, [client, address]);

  useEffect(() => {
    (async () => {
      try {
        setAaAddress(null);
        setAaBalance(null);
        const BUNDLER_RPC = process.env.NEXT_PUBLIC_BUNDLER_RPC as string | undefined;
        const ENTRY_POINT = {
          address: '0x5FF137D4b0FDCD49DcA30c7CF57E578a026d2789' as const,
          version: '0.6' as const,
        };
        if (!gaslessEnabled || !client || !walletClient || !BUNDLER_RPC) return;
        const sac = await createAAClient({
          client,
          walletClient,
          entryPoint: ENTRY_POINT,
          bundlerRpc: BUNDLER_RPC,
        });
        const sacAddr = sac.account.address as `0x${string}`;
        setAaAddress(sacAddr);
        try {
          const bal = await client.getBalance({ address: sacAddr });
          setAaBalance(bal);
        } catch {
          setAaBalance(null);
        }
      } catch {
        setAaAddress(null);
        setAaBalance(null);
      }
    })();
  }, [gaslessEnabled, client, walletClient]);

  // 当卖家是 SimpleAccount（或具有 owner() 的合约）且 owner == 当前地址时，禁用购买
  useEffect(() => {
    (async () => {
      try {
        setIsOwnerOfSeller(false);
        if (!item?.seller || !address || !client) return;
        const ownerAbi = [
          {
            type: 'function',
            name: 'owner',
            stateMutability: 'view',
            inputs: [],
            outputs: [{ type: 'address' }],
          },
        ] as const;
        const ownerAddr = (await client.readContract({
          address: item.seller as `0x${string}`,
          abi: ownerAbi,
          functionName: 'owner',
        })) as `0x${string}`;
        if (ownerAddr && ownerAddr.toLowerCase() === address.toLowerCase()) {
          setIsOwnerOfSeller(true);
        }
      } catch (_) {
        // 非合约地址或无 owner() 接口时忽略
      }
    })();
  }, [item?.seller, address, client]);

  const totalWei = useMemo(() => {
    try {
      const amt = BigInt(amount || '0');
      return (item?.price ?? 0n) * amt;
    } catch {
      return 0n;
    }
  }, [amount, item?.price]);

  return (
    <main className="space-y-8">
      <section className="rounded-2xl bg-gradient-to-br from-blue-50 via-indigo-50 to-purple-50 dark:from-blue-950/40 dark:via-indigo-950/40 dark:to-purple-950/40 p-6 md:p-8">
        <div className="flex items-center justify-between">
          <h2 className="text-2xl md:text-3xl font-bold tracking-tight">
            <span className="bg-gradient-to-r from-blue-600 via-purple-600 to-indigo-600 bg-clip-text text-transparent">
              详情
            </span>
          </h2>
          <Button variant="outline" onClick={() => router.push('/')}>
            返回
          </Button>
        </div>
        <p className="mt-2 text-sm text-muted-foreground">查看商品信息并进行购买或卖家操作</p>
        {/* 余额提示与购买路径 */}
        <div className="mt-4">
          <Card className="bg-background/60">
            <CardContent className="pt-6 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
              <div className="text-sm">
                <span className="opacity-70">当前购买路径：</span>
                <Badge variant="outline" className="ml-2">
                  {gaslessEnabled ? 'AA + Paymaster（免gas）' : 'EOA 普通交易'}
                </Badge>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge variant="secondary">
                  EOA 余额：{eoaBalance != null ? `${formatEther(eoaBalance)} ETH` : '--'}
                </Badge>
                {gaslessEnabled && (
                  <Badge variant="secondary">
                    AA 余额：{aaBalance != null ? `${formatEther(aaBalance)} ETH` : '--'}
                  </Badge>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </section>

      {isLoading && (
        <Card>
          <CardContent className="pt-6">
            <div className="animate-pulse space-y-4">
              <div className="h-6 w-40 bg-muted rounded" />
              <div className="h-4 w-full bg-muted rounded" />
              <div className="h-4 w-5/6 bg-muted rounded" />
              <div className="h-4 w-2/3 bg-muted rounded" />
            </div>
          </CardContent>
        </Card>
      )}
      {error && <div className="text-sm text-destructive">读取失败：{String(error.message)}</div>}

      {!isLoading && !error && item && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>商品信息</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="opacity-70">#{String(id)}</div>
              <div>合约：{item.asset}</div>
              <div>TokenId：{String(item.tokenId)}</div>
              <div>类型：{item.isERC1155 ? 'ERC1155' : 'ERC721'}</div>
              <div>剩余数量：{String(item.amount)}</div>
              <div>单价：{formatEther(item.price)} ETH</div>
              <div>卖家：{item.seller}</div>
              <Badge variant={item.active ? 'secondary' : 'outline'}>
                {item.active ? '可购买' : '已下架'}
              </Badge>
            </CardContent>
          </Card>

          {/* 购买区域 */}
          {canBuy && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">购买</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                {item.isERC1155 ? (
                  <div className="space-y-2">
                    <label className="block text-sm">数量</label>
                    <input
                      className="w-full border border-input rounded-md h-10 px-3 bg-background"
                      type="number"
                      min={1}
                      max={Number(item.amount)}
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                    />
                  </div>
                ) : (
                  <div className="text-sm opacity-70">ERC721 固定购买 1</div>
                )}
                <div className="text-sm">合计：{formatEther(totalWei)} ETH</div>
                <div className="flex items-center gap-3">
                  <Button
                    disabled={actions.isPending}
                    onClick={() => actions.buy(item.isERC1155 ? BigInt(amount || '0') : 1n)}
                  >
                    {actions.isPending ? '提交中...' : '确认购买'}
                  </Button>
                  {actions.txHash && (
                    <a
                      className="text-sm underline"
                      href={`https://sepolia.etherscan.io/tx/${actions.txHash}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      查看交易
                    </a>
                  )}
                </div>
                {actions.isPending && (
                  <div className="text-xs text-muted-foreground">
                    已提交交易，请在钱包确认并等待链上打包。
                  </div>
                )}
                {actions.error && (
                  <div className="text-sm text-destructive">错误：{actions.error}</div>
                )}
              </CardContent>
            </Card>
          )}

          {/* 不可购买提示 */}
          {!canBuy && item?.active && (
            <Card>
              <CardContent className="text-sm pt-6 text-muted-foreground">
                你是卖家或其 AA 的所有者，无法购买自己的商品。
              </CardContent>
            </Card>
          )}

          {/* 卖家操作区域：取消与改价 */}
          {item.active && (isSeller || isOwnerOfSeller) && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">卖家操作</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div className="flex items-center gap-3">
                  <Button
                    variant="destructive"
                    disabled={actions.isPending}
                    onClick={() => actions.cancel()}
                  >
                    {actions.isPending ? '提交中...' : '取消上架'}
                  </Button>
                  {actions.txHash && (
                    <a
                      className="text-sm underline"
                      href={`https://sepolia.etherscan.io/tx/${actions.txHash}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      查看交易
                    </a>
                  )}
                </div>
                <div className="space-y-2">
                  <label className="block text-sm">新价格（wei）</label>
                  <input
                    className="w-full border border-input rounded-md h-10 px-3 bg-background"
                    type="number"
                    min={1}
                    value={newPrice}
                    onChange={(e) => setNewPrice(e.target.value)}
                  />
                </div>
                <Button
                  disabled={actions.isPending || !newPrice || BigInt(newPrice) <= 0n}
                  onClick={() => actions.updatePrice(BigInt(newPrice))}
                >
                  {actions.isPending ? '提交中...' : '确认改价'}
                </Button>
                {actions.isPending && (
                  <div className="text-xs text-muted-foreground">
                    已提交交易，请在钱包确认并等待链上打包。
                  </div>
                )}
                {actions.error && (
                  <div className="text-sm text-destructive">错误：{actions.error}</div>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </main>
  );
}
