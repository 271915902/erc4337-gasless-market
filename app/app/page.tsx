'use client';
import Link from 'next/link';
import { useListings } from '../hooks/useListings';
import { ListingCard } from '../components/listing-card';

export default function Home() {
  const { data, isLoading, error, refetch } = useListings({ pageSize: 20 });

  return (
    <main className="p-4 space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-medium">探索（最新上架）</h2>
        <Link href="/list" className="text-sm underline">
          去上架 →
        </Link>
      </div>

      {isLoading && <div>加载中...</div>}
      {error && <div className="text-red-600 text-sm">读取失败：{error.message}</div>}

      {!isLoading &&
        !error &&
        (data?.items?.length ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {data!.items.map((it) => (
              <ListingCard key={String(it.id)} item={it} />
            ))}
          </div>
        ) : (
          <div className="text-sm opacity-70">暂无上架，快去上架一个吧～</div>
        ))}

      <div>
        <button className="text-sm underline" onClick={() => refetch()}>
          刷新
        </button>
      </div>
    </main>
  );
}
