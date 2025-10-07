'use client';
import React from 'react';
import Link from 'next/link';
import type { MarketplaceListing } from '../lib/abi/marketplace';
import { Badge } from './ui/badge';
import { Card, CardContent } from './ui/card';
import { formatEther } from 'viem';
import { ImageIcon, ExternalLink } from 'lucide-react';
import { useNftMetadata } from '../hooks/useNftMetadata';

interface ListingCardProps {
  item: MarketplaceListing;
}

/**
 * 商品卡片组件 - 显示NFT商品信息
 * @param item - 市场商品数据
 */
export function ListingCard({ item }: ListingCardProps) {
  // 格式化价格显示
  const formattedPrice = formatEther(item.price);

  // 截断地址显示
  const truncateAddress = (address: string) => {
    return `${address.slice(0, 6)}...${address.slice(-4)}`;
  };

  // 读取 NFT 元数据（名称与图片）
  const { metadata, imageUrl } = useNftMetadata({
    contract: item.asset as `0x${string}`,
    tokenId: item.tokenId,
    isERC1155: item.isERC1155,
  });

  return (
    <Link href={`/item/${String(item.id)}`} className="group">
      <Card className="overflow-hidden transition-all duration-300 hover:shadow-lg hover:shadow-primary/10 hover:-translate-y-1 border-0 bg-card/50 backdrop-blur-sm">
        <div className="relative">
          {/* NFT 图片占位符 */}
          <div className="aspect-square bg-gradient-to-br from-muted/50 to-muted flex items-center justify-center relative overflow-hidden">
            {imageUrl ? (
              <img
                src={imageUrl}
                alt={metadata?.name || `Token ${String(item.tokenId)}`}
                className="h-full w-full object-cover"
              />
            ) : (
              <ImageIcon className="h-12 w-12 text-muted-foreground/50" />
            )}

            {/* 悬停时的遮罩层 */}
            <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors duration-300 flex items-center justify-center">
              <ExternalLink className="h-6 w-6 text-white opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
            </div>

            {/* 状态标识 */}
            <div className="absolute top-3 left-3">
              <Badge variant={item.active ? 'default' : 'secondary'} className="text-xs">
                {item.active ? '可购买' : '已下架'}
              </Badge>
            </div>

            {/* 类型标识 */}
            <div className="absolute top-3 right-3">
              <Badge variant="outline" className="text-xs bg-background/80 backdrop-blur-sm">
                {item.isERC1155 ? 'ERC1155' : 'ERC721'}
              </Badge>
            </div>
          </div>
        </div>

        <CardContent className="p-4 space-y-3">
          {/* 商品标题区域 */}
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-sm text-foreground/90 group-hover:text-foreground transition-colors">
                {metadata?.name || `Token #${String(item.tokenId)}`}
              </h3>
              <span className="text-xs text-muted-foreground">ID: {String(item.id)}</span>
            </div>

            {/* 合约地址 */}
            <p className="text-xs text-muted-foreground font-mono">{truncateAddress(item.asset)}</p>
          </div>

          {/* 数量信息（仅ERC1155显示） */}
          {item.isERC1155 && (
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">数量:</span>
              <Badge variant="secondary" className="text-xs">
                {String(item.amount)}
              </Badge>
            </div>
          )}

          {/* 价格区域 */}
          <div className="space-y-2">
            <div className="flex items-baseline gap-1">
              <span className="text-lg font-bold text-foreground">{formattedPrice}</span>
              <span className="text-sm text-muted-foreground font-medium">ETH</span>
            </div>

            {/* 卖家信息 */}
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">卖家:</span>
              <span className="font-mono text-muted-foreground">
                {truncateAddress(item.seller)}
              </span>
            </div>
          </div>

          {/* 底部操作提示 */}
          <div className="pt-2 border-t border-border/50">
            <div className="flex items-center justify-center text-xs text-muted-foreground group-hover:text-primary transition-colors">
              <span>点击查看详情</span>
              <ExternalLink className="h-3 w-3 ml-1" />
            </div>
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}
