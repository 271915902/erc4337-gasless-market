'use client';
import React, { useEffect, useMemo, useState } from 'react';
import { Button } from './ui/button';
import { useListItem } from '../hooks/useListItem';
import { useNftApproval } from '../hooks/useNftApproval';
import { useRouter } from 'next/navigation';

/**
 * ListForm：上架表单（支持 ERC721/1155），包含基础校验与提交流程。
 */
export function ListForm() {
  const [nftType, setNftType] = useState<'ERC721' | 'ERC1155'>('ERC721');
  const [nft, setNft] = useState('');
  const [tokenId, setTokenId] = useState('');
  const [amount, setAmount] = useState('1');
  const [price, setPrice] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const { listERC721, listERC1155, isPending, error, txHash } = useListItem();
  const router = useRouter();

  // 授权状态与操作（operator 为 Marketplace 地址）
  const nftAddr = useMemo(
    () => (nft && /^0x[0-9a-fA-F]{40}$/.test(nft) ? (nft as `0x${string}`) : undefined),
    [nft],
  );
  const {
    operator,
    approvedAll,
    approveAll,
    isPending: approvePending,
    txHash: approveTx,
    error: approveError,
  } = useNftApproval(nftType, nftAddr);

  const canSubmit = () => {
    if (!nft || !/^0x[0-9a-fA-F]{40}$/.test(nft)) return false;
    if (!tokenId || Number(tokenId) <= 0) return false;
    if (nftType === 'ERC1155' && (!amount || Number(amount) <= 0)) return false;
    if (!price || Number(price) <= 0) return false;
    return true;
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      if (!canSubmit()) throw new Error('请检查表单字段是否有效');
      const argsCommon = {
        nft: nft as `0x${string}`,
        tokenId: BigInt(tokenId),
        priceWei: BigInt(price),
      };
      if (nftType === 'ERC721') {
        await listERC721(argsCommon);
      } else {
        await listERC1155({ ...argsCommon, amount: BigInt(amount) });
      }
      setMsg('提交成功，等待确认');
    } catch (e: any) {
      setMsg(e?.message || String(e));
    }
  };

  // 成功后跳转到主页并提示
  // useEffect(() => {
  //   if (txHash && !isPending) {
  //     setMsg('已提交成功，即将返回主页...');
  //     const t = setTimeout(() => {
  //       router.push('/');
  //     }, 1500);
  //     return () => clearTimeout(t);
  //   }
  // }, [txHash, isPending, router]);

  return (
    <form onSubmit={onSubmit} className="max-w-xl space-y-4">
      <div className="space-y-2">
        <label className="block text-sm">NFT 类型</label>
        <select
          className="w-full border rounded h-10 px-3"
          value={nftType}
          onChange={(e) => setNftType(e.target.value as any)}
        >
          <option value="ERC721">ERC721</option>
          <option value="ERC1155">ERC1155</option>
        </select>
      </div>

      <div className="space-y-2">
        <label className="block text-sm">合约地址</label>
        <input
          className="w-full border rounded h-10 px-3"
          placeholder="0x..."
          value={nft}
          onChange={(e) => setNft(e.target.value)}
        />
      </div>

      <div className="space-y-2">
        <label className="block text-sm">TokenId</label>
        <input
          className="w-full border rounded h-10 px-3"
          type="number"
          min={1}
          value={tokenId}
          onChange={(e) => setTokenId(e.target.value)}
        />
      </div>

      {nftType === 'ERC1155' && (
        <div className="space-y-2">
          <label className="block text-sm">数量</label>
          <input
            className="w-full border rounded h-10 px-3"
            type="number"
            min={1}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </div>
      )}

      <div className="space-y-2">
        <label className="block text-sm">价格（wei）</label>
        <input
          className="w-full border rounded h-10 px-3"
          type="number"
          min={1}
          value={price}
          onChange={(e) => setPrice(e.target.value)}
        />
      </div>

      {/* 授权状态与操作 */}
      <div className="space-y-2">
        <div className="text-sm">
          {approvedAll ? (
            <span className="inline-block px-2 py-1 rounded border border-green-600 text-green-700">
              已授权给市场（operator: {operator})
            </span>
          ) : (
            <span className="inline-block px-2 py-1 rounded border border-amber-600 text-amber-700">
              未授权，需先授权 NFT 给市场
            </span>
          )}
        </div>
        {!approvedAll && (
          <Button type="button" onClick={() => approveAll()} disabled={!nftAddr || approvePending}>
            {approvePending ? '授权中...' : '授权给市场'}
          </Button>
        )}
        {approveTx && (
          <a
            className="text-sm underline"
            href={`https://sepolia.etherscan.io/tx/${approveTx}`}
            target="_blank"
            rel="noreferrer"
          >
            查看授权交易
          </a>
        )}
        {approveError && <div className="text-sm text-red-600">授权失败：{approveError}</div>}
      </div>

      {/* 提交按钮：仅在授权通过后显示 */}
      {approvedAll ? (
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={!canSubmit() || isPending}>
            {isPending ? '提交中...' : '提交上架'}
          </Button>
          {txHash && (
            <a
              className="text-sm underline"
              href={`https://sepolia.etherscan.io/tx/${txHash}`}
              target="_blank"
              rel="noreferrer"
            >
              查看交易
            </a>
          )}
        </div>
      ) : (
        <div className="text-xs text-muted-foreground">
          请先完成授权，授权成功后将显示提交按钮。
        </div>
      )}

      {(error || msg) && (
        <div className={`text-sm ${error ? 'text-red-600' : 'text-green-700'}`}>
          {error ? `错误：${error}` : msg}
        </div>
      )}
    </form>
  );
}
