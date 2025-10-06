'use client';
import React from 'react';
import Link from 'next/link';
import type { MarketplaceListing } from '../lib/abi/marketplace';

/**
 * ListingCard：展示单条上架项的基本信息。
 */
export function ListingCard({ item }: { item: MarketplaceListing }) {
  return (
    <Link
      href={`/item/${String(item.id)}`}
      className="border rounded-lg p-4 flex flex-col gap-2 hover:bg-black/[.02] dark:hover:bg-white/[.03]"
    >
      <div className="text-sm opacity-70">#{String(item.id)}</div>
      <div className="text-sm">合约：{item.asset}</div>
      <div className="text-sm">TokenId：{String(item.tokenId)}</div>
      <div className="text-sm">类型：{item.isERC1155 ? 'ERC1155' : 'ERC721'}</div>
      <div className="text-sm">数量：{String(item.amount)}</div>
      <div className="text-sm">价格（wei）：{String(item.price)}</div>
      <div className="text-sm">卖家：{item.seller}</div>
      <div className="text-xs mt-2 inline-block px-2 py-1 rounded border border-black/[.08] dark:border-white/[.145]">
        {item.active ? '可购买' : '已下架'}
      </div>
    </Link>
  );
}
