'use client';
import { ListForm } from '../../components/list-form';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '../../components/ui/card';

export default function ListPage() {
  return (
    <main className="space-y-8">
      {/* 头部介绍 */}
      <section className="rounded-2xl bg-gradient-to-br from-blue-50 via-indigo-50 to-purple-50 dark:from-blue-950/40 dark:via-indigo-950/40 dark:to-purple-950/40 p-6 md:p-8">
        <h2 className="text-2xl md:text-3xl font-bold tracking-tight">
          <span className="bg-gradient-to-r from-blue-600 via-purple-600 to-indigo-600 bg-clip-text text-transparent">
            上架你的 NFT
          </span>
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          支持 ERC721 与 ERC1155，零 Gas 费体验。
        </p>
      </section>

      {/* 上架表单 */}
      <Card>
        <CardHeader>
          <CardTitle>上架表单</CardTitle>
          <CardDescription>填写合约地址、TokenId 和价格，确认提交。</CardDescription>
        </CardHeader>
        <CardContent>
          <ListForm />
        </CardContent>
      </Card>
    </main>
  );
}
