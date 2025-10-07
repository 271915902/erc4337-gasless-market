import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import './globals.css';
import Link from 'next/link';
import { Providers } from '../components/providers';
import { ConnectButton } from '../components/wallet/connect-button';
import { GaslessToggle } from '../components/gasless-toggle';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: 'ERC4337 Gasless Market',
  description: '基于ERC4337协议的无手续费NFT市场',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className={`${geistSans.variable} ${geistMono.variable} antialiased`}>
        <Providers>
          <div className="min-h-screen flex flex-col">
            {/* 现代化导航栏 */}
            <header className="sticky top-0 z-50 w-full border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
              <div className="container mx-auto px-4 sm:px-6 lg:px-8">
                <div className="flex h-16 items-center justify-between">
                  {/* Logo和导航 */}
                  <div className="flex items-center space-x-8">
                    <Link href="/" className="flex items-center space-x-2">
                      <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center">
                        <span className="text-white font-bold text-sm">GM</span>
                      </div>
                      <span className="text-xl font-bold bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent">
                        Gasless Market
                      </span>
                    </Link>

                    {/* 导航链接 */}
                    <nav className="hidden md:flex items-center space-x-6">
                      <Link
                        href="/"
                        className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
                      >
                        探索
                      </Link>
                      <Link
                        href="/list"
                        className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
                      >
                        上架
                      </Link>
                      <Link
                        href="/profile"
                        className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
                      >
                        我的
                      </Link>
                    </nav>
                  </div>

                  {/* 右侧操作区 */}
                  <div className="flex items-center space-x-4">
                    <GaslessToggle />
                    <ConnectButton />
                  </div>
                </div>
              </div>
            </header>

            {/* 主内容区 */}
            <main className="flex-1">
              <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-8">{children}</div>
            </main>

            {/* 页脚 */}
            <footer className="border-t bg-muted/50">
              <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-6">
                <div className="flex flex-col md:flex-row justify-between items-center space-y-4 md:space-y-0">
                  <div className="text-sm text-muted-foreground">
                    © 2024 ERC4337 Gasless Market. 基于Account Abstraction技术构建。
                  </div>
                  <div className="flex items-center space-x-4 text-sm text-muted-foreground">
                    <span>支持 ERC721 & ERC1155</span>
                    <span>•</span>
                    <span>无手续费交易</span>
                  </div>
                </div>
              </div>
            </footer>
          </div>
        </Providers>
      </body>
    </html>
  );
}
