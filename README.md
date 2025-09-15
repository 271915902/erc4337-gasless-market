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

## 合约设计（Day 2 草案）

目标：在不托管资产（escrowless）的前提下实现简单、可扩展、支持 ERC721 与 ERC1155 的挂牌/购买/取消/改价市场，后续在 Day 5 接入 EIP‑2981 版税结算，在 Day 6–7 接入 Paymaster（4337）。

### 实体与数据结构（草案）

- Listing（上架项）
  - id: uint256（自增 ID）
  - seller: address（卖家）
  - token: address（NFT 合约地址）
  - tokenId: uint256
  - amount: uint256（ERC721 固定 1；ERC1155 为可售数量）
  - pricePerUnit: uint256（单位价格，单位为 currency 的最小单位；若 currency 为原生 ETH 则为 wei）
  - currency: address（支付货币；address(0) 表示原生 ETH；非 0 表示 ERC20）
  - status: enum { Active, Cancelled, SoldOut }
  - createdAt: uint64
  - updatedAt: uint64

- 存储
  - listingIdCounter: uint256
  - listings: mapping(uint256 => Listing)
  - listingIdsBySeller: mapping(address => uint256[])（便于“我的”页面查询）
  - allowedCurrencies: mapping(address => bool)（address(0) 默认允许）
  - platformFeeBps: uint16（平台费万分比，最大 10000）
  - platformFeeRecipient: address

- 说明
  - 采用“非托管”模式：上架时不转移 NFT，仅校验授权；购买时再转移 NFT（需卖家仍然持有且授权有效）。
  - 版税采用 EIP‑2981 查询：在购买结算时计算并转给版税接收者（若支持）。

### 权限与安全（草案）

- AccessControl 角色
  - DEFAULT_ADMIN_ROLE：设置平台费、暂停权限、货币白名单等
  - FEE_SETTER_ROLE：更新平台费与接收地址
  - PAUSER_ROLE（可选）：紧急暂停

- 安全组件
  - ReentrancyGuard：保护购买等价值转移函数
  - Pausable（可选）：全局暂停功能

- 校验与边界
  - 平台费 bps ≤ 10000
  - 仅允许白名单内的 ERC20（或原生 ETH）作为 currency
  - 购买时二次校验：卖家仍拥有对应 token/amount 且合约有转移权限

### 事件与自定义错误（草案）

- 事件
  - Listed(id, seller, token, tokenId, amount, pricePerUnit, currency)
  - PriceUpdated(id, oldPricePerUnit, newPricePerUnit)
  - Cancelled(id)
  - Purchased(id, buyer, amount, totalPrice, currency, platformFee, royalty, sellerProceeds)
  - PlatformFeeUpdated(oldBps, newBps)
  - PlatformFeeRecipientUpdated(oldRecipient, newRecipient)
  - CurrencyAllowedUpdated(currency, allowed)
  - Paused(account) / Unpaused(account)

- 自定义错误（举例）
  - Unauthorized()
  - InvalidPrice()
  - ListingNotActive()
  - AmountExceedsAvailable()
  - UnsupportedCurrency()
  - InvalidFeeBps()
  - NotOwnerNorApproved()
  - InsufficientPayment()
  - TransferFailed()

### 接口草案（Solidity 伪代码）

```solidity
// 仅文档用途：函数签名草案（最终以实现为准）

/// @notice 上架 ERC721（amount 固定为 1）
function list721(address token, uint256 tokenId, uint256 pricePerUnit, address currency) external returns (uint256 id);

/// @notice 上架 ERC1155（支持部分购买）
function list1155(address token, uint256 tokenId, uint256 amount, uint256 pricePerUnit, address currency) external returns (uint256 id);

/// @notice 修改价格（仅卖家）
function updatePrice(uint256 id, uint256 newPricePerUnit) external;

/// @notice 取消上架（仅卖家，未成交/未售罄）
function cancel(uint256 id) external;

/// @notice 购买 listing 指定数量（ERC721 传 amount=1）。
/// @dev currency 为 0 表示原生 ETH，需附带 msg.value；为 ERC20 则走 safeTransferFrom。
function buy(uint256 id, uint256 amount) external payable;

/// @notice 设置平台费（bps）
function setPlatformFeeBps(uint16 bps) external;

/// @notice 设置平台费接收地址
function setPlatformFeeRecipient(address recipient) external;

/// @notice 设置/取消允许的货币（ERC20 或 address(0)）
function setCurrencyAllowed(address currency, bool allowed) external;

/// @notice 查询 Listing
function getListing(uint256 id) external view returns (/* Listing fields */);
```

### 费用结算顺序（草案）

- 总价：total = pricePerUnit × amount
- 平台费：fee = total × platformFeeBps / 10000
- 版税：若支持 ERC‑2981，(receiver, royalty) = royaltyInfo(tokenId, total)；需确保 fee + royalty ≤ total
- 卖家收益：sellerProceeds = total − fee − royalty
- 转账顺序：
  1. 买家支付 total（若原生 ETH：msg.value == total；若 ERC20：safeTransferFrom）
  2. 平台费 -> platformFeeRecipient
  3. 版税 -> receiver（若支持，否则为 0）
  4. 卖家收益 -> seller

### 存储与索引（草案）

- 主索引：id 自增的 listings 映射
- 辅助：listingIdsBySeller 便于“我的”页面
- 说明：链上不做复杂筛选，列表/搜索交由事件 + 前端索引器（或后端服务）来支持

### 流程图（Mermaid）

```mermaid
sequenceDiagram
  participant U as Buyer
  participant M as Marketplace
  participant S as Seller
  participant T as Token (ERC721/1155)
  participant C as Currency (ETH/ERC20)

  U->>M: buy(id, amount, msg.value)
  M->>M: 校验 listing 状态/数量/价格/货币白名单
  M->>S: 校验所有权与授权（ownerOf/balanceOf + isApprovedForAll）
  alt currency == ETH
    U->>M: 付 ETH (msg.value == total)
  else currency == ERC20
    U->>C: safeTransferFrom(U -> M, total)
  end
  M->>T: safeTransferFrom(S -> U, tokenId/amount)
  M->>C: 转平台费/版税/卖家收益
  M->>M: 更新 listing 数量/状态并记录事件
```

### 状态机（Listing）

```mermaid
stateDiagram-v2
  [*] --> Active: list
  Active --> Cancelled: cancel (by seller)
  Active --> SoldOut: buy 完成/售罄
  Cancelled --> [*]
  SoldOut --> [*]
```

### 与 ERC‑4337 的兼容性（提示）

- 合约对调用方是否为 EOA/智能账户无感；4337 的 Paymaster 逻辑在 Day 6–7 落地。
- 为配合 Paymaster 仅赞助指定方法，list/buy/cancel/updatePrice 等函数将被列入白名单校验（由 Paymaster 侧实现）。

### 实现注意点（Day 3 参考）

- 使用 OpenZeppelin 的 IERC721/IERC1155/IERC2981 接口与安全转账方法
- 非托管模式下，购买时需要再次校验卖家余额与授权
- 使用自定义错误与 unchecked 自增优化 gas；注意 rounding 与上溢
- 关键函数加 nonReentrant；必要时增加 Pausable
