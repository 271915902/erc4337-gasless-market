# erc4337-gasless-market

语言 | Language: [English](./README.en.md) | [中文](./README.md)
一个基于 ERC‑4337（Account Abstraction）的免 Gas（Gasless/赞助）NFT 市场示例工程。包含 Solidity 合约（Marketplace、VerifyingPaymaster）、前端（Next.js + wagmi + viem）、以及完整的工程化与部署指引。

## 技术亮点

- AA/EOA 双路径：同一前端同时支持普通钱包与智能账户提交流程
- Gasless 赞助：通过 Paymaster 与 Bundler 演示免 Gas 交互（本地/服务端签名接口）
- 全局交互体验：统一加载遮罩与文案（授权提交中/上架提交中等），防重复提交
- 版税支持：EIP‑2981 版税查询与结算（合约与测试）
- 工程化：npm workspaces、Commitlint + Husky、`.env.example` 与脚本、文档齐备

## 目录结构

```
./
├─ app/                # 前端（Next.js 15 + wagmi + viem）
│  ├─ app/             # App Router 页面（/、/list、/item/[id]、/profile）
│  ├─ components/      # UI 组件、Provider（含全局加载遮罩）
│  ├─ hooks/           # 链上交互与数据查询（授权/上架/购买/事件聚合）
│  └─ lib/             # wagmi/viem 配置、gasless 封装、ABI/部署信息
├─ contracts/          # Solidity 合约与 Hardhat 脚本/测试
│  ├─ contracts/       # Marketplace、VerifyingPaymaster、测试代币
│  ├─ scripts/         # 部署/验证/注资/测试代币脚本
│  └─ test/            # 合约测试（含 EIP‑2981）
├─ docs/               # Paymaster 设计、安全评估、亮点总结、演示脚本
└─ scripts/            # 根层辅助脚本（如部署信息同步）
```

## 快速开始

前置要求：Node.js ≥ 18，建议使用 Windows/PowerShell（命令示例为 Windows）。

1. 安装依赖（根目录）

```powershell
npm install
```

2. 运行前端（开发）

```powershell
cd app
copy .env.example .env
# 编辑 .env，填写公开 RPC/Bundler 等（不要在前端暴露私钥）
npm run dev
```

打开 `http://localhost:3000`，可访问：

- `/` 首页：浏览上架列表
- `/list` 上架：先授权（Approve），后提交（Submit）
- `/item/[id]` 详情：购买、取消、改价；展示 AA/EOA 路径与全局遮罩
- `/profile` 我的：我的上架与成交记录（分段事件查询聚合）

3. 合约测试与脚本（Sepolia 示例）

```powershell
cd contracts
copy .env.example .env
# 填写 SEPOLIA_RPC_URL、SEPOLIA_PRIVATE_KEY、ETHERSCAN_API_KEY 等
npm run test
npm run deploy:marketplace
npm run deploy:paymaster
npm run fund:paymaster
npm run verify
```

部署后可将地址写入 `contracts/.env` 的 `MARKETPLACE_ADDRESS` / `PAYMASTER_ADDRESS`，并在前端 `app/public/deployments/` 对齐或通过根脚本 `npm run sync:deployments` 同步。

## 配置说明（.env）

前端（`app/.env`，浏览器可见的仅 `NEXT_PUBLIC_*`）：

```
NEXT_PUBLIC_RPC_URL=https://rpc.sepolia.org
NEXT_PUBLIC_BUNDLER_RPC=https://bundler.example.org
NEXT_PUBLIC_SITE_URL=http://localhost:3000
# 仅服务端路由本地演示使用（勿在生产前端暴露）：
PAYMASTER_SIGNER_PRIVATE_KEY=0xYOUR_LOCAL_DEMO_PRIVATE_KEY
# Node 环境下服务端直连 RPC（非浏览器）
RPC_URL=https://rpc.sepolia.org
```

合约（`contracts/.env`）：

```
SEPOLIA_RPC_URL=https://rpc.sepolia.org
SEPOLIA_PRIVATE_KEY=0xYOUR_DEPLOYER_PRIVATE_KEY
ETHERSCAN_API_KEY=your_etherscan_key
PLATFORM_FEE_RECIPIENT=0xYourPlatformFeeRecipient
PAYMASTER_SIGNER=0xYourSignerAddress
FUND_AMOUNT=0.1
MARKETPLACE_ADDRESS=0xDeployedMarketplaceAddress
PAYMASTER_ADDRESS=0xDeployedPaymasterAddress
```

## 部署指南（Vercel）

- 绑定 GitHub 仓库，自动构建 `app`
- 配置环境变量（仅公开项）：

```
NEXT_PUBLIC_RPC_URL
NEXT_PUBLIC_BUNDLER_RPC
NEXT_PUBLIC_SITE_URL
```

- 注意：不要在前端暴露任何私钥；赞助签名仅用于服务端接口/本地演示。

## 常用脚本

- 根目录：`npm run sync:deployments`（同步合约部署信息到前端）
- 前端：`npm run dev` / `npm run build` / `npm run start`
- 合约（在 `contracts` 目录下）：
  - `npm run test`（Hardhat 测试）
  - `npm run deploy:marketplace` / `npm run deploy:paymaster` / `npm run deploy:all`
  - `npm run fund:paymaster`（为 Paymaster 注资）
  - `npm run verify`（Etherscan 验证）
  - `npm run deploy:test721`（部署测试 ERC721）

## 架构与交互概览

- 合约：Marketplace（上架/购买/取消/改价）、VerifyingPaymaster（赞助校验）
- 前端：Next.js（App Router）、wagmi/viem、shadcn/ui
- 交互：
  - EOA：常规 `writeContract` 路径，含 simulate 捕获潜在 revert
  - AA：赞助签名 → Bundler `UserOperation` 提交 → 成交事件聚合
  - 事件：分段查询（<=10 区块）聚合与排序，兼容免费 RPC 限制

## 文档索引

- 合约部署说明：`contracts/DEPLOYMENT.md`
