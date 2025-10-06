'use client';
import { ListForm } from '../../components/list-form';

export default function ListPage() {
  return (
    <main className="p-4 space-y-6">
      <h2 className="text-lg font-medium">上架</h2>
      <p className="text-sm opacity-70">填写表单并提交链上上架交易（支持 ERC721/1155）。</p>
      <ListForm />
    </main>
  );
}
