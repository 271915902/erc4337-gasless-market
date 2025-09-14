# erc4337-gasless-market

一个基于 ERC‑4337（Account Abstraction）的“免 Gas/赞助 Gas”市场示例工程。面向前端转 Web3 开发者，聚焦从合约到前端再到工程化与部署的全链路实践。

## 技术栈

- Solidity / OpenZeppelin
- Hardhat 3（含 Solidity 测试与 node:test 测试）
- TypeScript / Viem
- React / Next.js 15 / shadcn/ui / wagmi（后续子项目）

## 仓库结构（Monorepo）

```
.
├─ contracts/              # Hardhat 合约工程（已可运行测试）
│  ├─ contracts/           # Solidity 合约
│  ├─ test/                # node:test + viem 测试
│  ├─ scripts/             # 脚本（部署、调用等）
│  └─ hardhat.config.ts    # Hardhat 配置
├─ tasks.md                # 交付任务与验收标准
├─ learningTasks.md        # 每日学习与实操计划（Day1–Day14）
└─ README.md               # 项目说明（本文件）
```

## 快速开始（Windows）

- 前置要求
  - Node.js >= 18（LTS 推荐）
  - npm（随 Node 安装）
- Monorepo 安装与测试（推荐）
  - 在根目录安装所有工作区依赖：
    ```powershell
    npm install
    ```
  - 运行所有工作区测试：
    ```powershell
    npm test
    ```
  - 预期：contracts 工作区的 Solidity 测试与 node:test 测试均通过。
- 单独操作某个工作区
  - 仅测试合约：`npm run test -w contracts`
  - 仅安装合约依赖：`npm install -w contracts`

## 常用命令（Cheat Sheet）

- 所有工作区测试：`npm test`（根目录执行）
- 合约测试：`npm run test -w contracts`
- 合约编译：`cd contracts && npx hardhat compile`
- 合约部署（占位）：`scripts/deploy`（将于 Day 8 提供）
- 代码格式化：`npm run format`（根目录聚合，需各工作区配置）
- 代码检查：`npm run lint`（根目录聚合，需各工作区配置）

## 架构图（占位）

- docs/architecture.svg（预留位置，后续补充）
  - 合约：Marketplace、Paymaster（VerifyingPaymaster）
  - 前端：Next.js（App Router）、wagmi/viem
  - 交互：EOA/智能账户、4337 流程（UserOperation）

## 路线图与任务

- 交付任务与验收：<mcfile name="tasks.md" path="e:\web3项目\erc4337-gasless-market\tasks.md"></mcfile>
- 每日学习计划：<mcfile name="learningTasks.md" path="e:\web3项目\erc4337-gasless-market\learningTasks.md"></mcfile>
- 当前进度（Day 1）：
  - 仓库结构已梳理，`contracts` 子项目测试通过
  - 下一步：补充代码规范（Prettier、EditorConfig，兼容 Windows CRLF）

## 工程化

- 代码规范：已配置 Prettier + .editorconfig（统一 LF 换行，兼容 Windows）
- Monorepo 管理：npm workspaces，根目录聚合脚本
- Git 提交规范：Commitlint + Husky（预提交格式化与规范检查）
- 分支策略：main（稳定发布）、feat/_（功能开发）、chore/_（工程化）、docs/\*（文档）

## 贡献与开发规范（占位）

- 提交信息建议：`feat/`, `fix/`, `chore/`, `docs/`, `refactor/`, `test/`
- PR 流程与代码评审（后续补充）

## 许可证

- ISC（见 package.json）

## 致谢

- OpenZeppelin、Hardhat、Viem 以及相关开源社区
