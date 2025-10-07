'use client';
import Link from 'next/link';
import { useListings } from '../hooks/useListings';
import { ListingCard } from '../components/listing-card';
import { Sparkles, Zap, Shield } from 'lucide-react';

export default function Home() {
  const { data, isLoading, error, refetch } = useListings({ pageSize: 20 });

  return (
    <main className="space-y-12">
      {/* Hero Section */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-blue-50 via-indigo-50 to-purple-50 dark:from-blue-950/50 dark:via-indigo-950/50 dark:to-purple-950/50 p-8 md:p-12">
        <div className="relative z-10">
          <div className="max-w-3xl">
            <h1 className="text-4xl md:text-6xl font-bold tracking-tight mb-6">
              <span className="bg-gradient-to-r from-blue-600 via-purple-600 to-indigo-600 bg-clip-text text-transparent">
                无手续费
              </span>
              <br />
              <span className="text-foreground">NFT 交易市场</span>
            </h1>
            <p className="text-xl text-muted-foreground mb-8 leading-relaxed">
              基于 ERC4337 Account Abstraction 技术，享受零 Gas 费的 NFT 交易体验。 支持 ERC721 和
              ERC1155 标准，让数字资产交易更简单、更便宜。
            </p>
            <div className="flex flex-wrap gap-6">
              <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                <Zap className="h-4 w-4 text-yellow-500" />
                零手续费交易
              </div>
              <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                <Shield className="h-4 w-4 text-green-500" />
                安全可靠
              </div>
              <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                <Sparkles className="h-4 w-4 text-purple-500" />
                现代化体验
              </div>
            </div>
          </div>
        </div>

        {/* 装饰性背景元素 */}
        <div className="absolute top-0 right-0 -translate-y-12 translate-x-12 opacity-20">
          <div className="h-64 w-64 rounded-full bg-gradient-to-br from-blue-400 to-purple-600 blur-3xl"></div>
        </div>
        <div className="absolute bottom-0 left-0 translate-y-12 -translate-x-12 opacity-20">
          <div className="h-48 w-48 rounded-full bg-gradient-to-br from-indigo-400 to-cyan-600 blur-3xl"></div>
        </div>
      </section>

      {/* Marketplace Section */}
      <section className="p-4">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h2 className="text-3xl font-bold tracking-tight">探索市场</h2>
            <p className="text-muted-foreground mt-2">发现独特的数字资产和收藏品</p>
          </div>
          <div className="flex items-center gap-4">
            {!isLoading && data?.items?.length && (
              <span className="text-sm text-muted-foreground">{data.items.length} 个商品在售</span>
            )}
            <Link href="/list" className="text-sm underline">
              去上架 →
            </Link>
          </div>
        </div>

        {/* Loading State */}
        {isLoading && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {[...Array(8)].map((_, i) => (
              <div key={i} className="animate-pulse">
                <div className="bg-muted rounded-xl h-64 mb-4"></div>
                <div className="space-y-2">
                  <div className="h-4 bg-muted rounded w-3/4"></div>
                  <div className="h-4 bg-muted rounded w-1/2"></div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Error State */}
        {error && (
          <div className="text-center py-12">
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-red-100 dark:bg-red-900/20 mb-4">
              <svg
                className="w-8 h-8 text-red-600 dark:text-red-400"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
            </div>
            <h3 className="text-lg font-semibold mb-2">加载失败</h3>
            <p className="text-muted-foreground mb-4">无法加载市场数据，请稍后重试</p>
            <p className="text-sm text-red-600 dark:text-red-400">{error.message}</p>
            <button className="mt-4 text-sm underline" onClick={() => refetch()}>
              重新加载
            </button>
          </div>
        )}

        {/* Empty State */}
        {!isLoading && !error && !data?.items?.length && (
          <div className="text-center py-12">
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-muted mb-4">
              <Sparkles className="w-8 h-8 text-muted-foreground" />
            </div>
            <h3 className="text-lg font-semibold mb-2">暂无商品</h3>
            <p className="text-muted-foreground">市场中还没有任何商品，成为第一个上架者吧！</p>
          </div>
        )}

        {/* Listings Grid */}
        {!isLoading && !error && data?.items?.length && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {data.items.map((it) => (
              <ListingCard key={String(it.id)} item={it} />
            ))}
          </div>
        )}

        {/* Refresh Button */}
        {!isLoading && (
          <div className="text-center mt-8">
            <button className="text-sm underline" onClick={() => refetch()}>
              刷新
            </button>
          </div>
        )}
      </section>
    </main>
  );
}
