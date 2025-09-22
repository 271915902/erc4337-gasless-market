# VerifyingPaymaster 设计文档

## 概述

VerifyingPaymaster 是基于 ERC-4337 标准的 Paymaster 实现，专门为 Marketplace 合约提供 gasless 交易赞助服务。通过离线签名授权机制，确保只有经过验证的用户操作才能获得 gas 费赞助。

## 设计目标

1. **精确赞助**：仅赞助 Marketplace 合约的特定方法
2. **安全可控**：通过多重安全机制防止滥用
3. **灵活配置**：支持动态调整赞助策略
4. **成本可控**：通过额度和速率限制控制成本

## 赞助范围

### 支持的 Marketplace 方法

基于现有 Marketplace 合约分析，Paymaster 将赞助以下核心交易方法：

1. **listERC721(address nft, uint256 tokenId, uint256 price)**
   - 上架 ERC721 NFT
   - 用户体验：免 gas 上架，降低参与门槛

2. **listERC1155(address nft, uint256 tokenId, uint256 amount, uint256 price)**
   - 上架 ERC1155 NFT
   - 用户体验：批量上架时节省大量 gas

3. **buy(uint256 listingId, uint256 amount)**
   - 购买 NFT
   - 用户体验：买家免 gas，提升购买转化率

4. **cancel(uint256 listingId)**
   - 取消上架
   - 用户体验：免费取消，避免用户犹豫

5. **updatePrice(uint256 listingId, uint256 newPrice)**
   - 更新价格
   - 用户体验：动态调价无成本

### 不支持的方法

- 管理员方法（setPlatformFeeRate, setPlatformFeeRecipient）
- 查询方法（已经是 view 函数，无需 gas）

## 安全策略设计

### 1. 方法白名单验证

```solidity
// 支持的方法选择器
mapping(bytes4 => bool) public supportedSelectors;

// 初始化时设置
supportedSelectors[bytes4(keccak256("listERC721(address,uint256,uint256)"))] = true;
supportedSelectors[bytes4(keccak256("listERC1155(address,uint256,uint256,uint256)"))] = true;
supportedSelectors[bytes4(keccak256("buy(uint256,uint256)"))] = true;
supportedSelectors[bytes4(keccak256("cancel(uint256)"))] = true;
supportedSelectors[bytes4(keccak256("updatePrice(uint256,uint256)"))] = true;
```

### 2. 用户额度管理

```solidity
struct UserQuota {
    uint256 dailyLimit;        // 每日 gas 额度（wei）
    uint256 usedToday;         // 今日已使用额度
    uint256 lastResetTime;     // 上次重置时间
    bool isWhitelisted;        // 是否在白名单中
}

mapping(address => UserQuota) public userQuotas;
```

**额度策略**：

- 普通用户：每日 0.01 ETH gas 额度
- 白名单用户：每日 0.1 ETH gas 额度
- 每日 UTC 0点重置

### 3. 速率限制

```solidity
struct RateLimit {
    uint256 lastCallTime;      // 上次调用时间
    uint256 callCount;         // 时间窗口内调用次数
    uint256 windowStart;       // 时间窗口开始时间
}

mapping(address => RateLimit) public rateLimits;

// 配置参数
uint256 public constant RATE_LIMIT_WINDOW = 1 hours;  // 1小时时间窗口
uint256 public constant MAX_CALLS_PER_WINDOW = 10;    // 每小时最多10次
uint256 public constant MIN_CALL_INTERVAL = 30;       // 最小调用间隔30秒
```

### 4. 离线签名授权

```solidity
struct SponsorshipRequest {
  address user; // 用户地址
  address target; // 目标合约（Marketplace）
  bytes4 selector; // 方法选择器
  uint256 maxGasLimit; // 最大 gas 限制
  uint256 validUntil; // 签名有效期
  uint256 nonce; // 防重放攻击
}
```

**签名流程**：

1. 用户发起交易前，向后端请求赞助授权
2. 后端验证用户资格（额度、速率、白名单）
3. 后端生成签名授权，包含有效期和 gas 限制
4. 用户携带签名发起 UserOperation
5. Paymaster 验证签名和参数有效性

## 数据结构设计

### 状态变量

```solidity
contract VerifyingPaymaster {
  // ============ 核心配置 ============
  IEntryPoint public immutable entryPoint;
  address public immutable marketplaceContract;
  address public owner;
  address public signer; // 后端签名地址

  // ============ 赞助配置 ============
  uint256 public defaultDailyLimit = 0.01 ether;
  uint256 public whitelistDailyLimit = 0.1 ether;
  uint256 public maxGasPerOperation = 500000; // 单次操作最大 gas

  // ============ 安全配置 ============
  uint256 public constant SIGNATURE_VALIDITY = 5 minutes; // 签名有效期
  uint256 public constant RATE_LIMIT_WINDOW = 1 hours;
  uint256 public constant MAX_CALLS_PER_WINDOW = 10;
  uint256 public constant MIN_CALL_INTERVAL = 30;

  // ============ 状态存储 ============
  mapping(bytes4 => bool) public supportedSelectors;
  mapping(address => UserQuota) public userQuotas;
  mapping(address => RateLimit) public rateLimits;
  mapping(address => uint256) public nonces;

  // ============ 统计数据 ============
  uint256 public totalSponsoredGas;
  uint256 public totalSponsoredOperations;
  mapping(address => uint256) public userSponsoredGas;
}
```

## 事件设计

```solidity
// ============ 赞助相关事件 ============
event OperationSponsored(
  address indexed user,
  bytes32 indexed userOpHash,
  uint256 gasUsed,
  uint256 gasCost
);

event SponsorshipDenied(address indexed user, bytes32 indexed userOpHash, string reason);

// ============ 配置变更事件 ============
event SignerUpdated(address indexed oldSigner, address indexed newSigner);
event QuotaUpdated(address indexed user, uint256 oldLimit, uint256 newLimit);
event WhitelistUpdated(address indexed user, bool isWhitelisted);

// ============ 安全事件 ============
event RateLimitExceeded(address indexed user, uint256 attempts);
event QuotaExceeded(address indexed user, uint256 requested, uint256 available);
event InvalidSignature(address indexed user, bytes32 indexed userOpHash);

// ============ 资金管理事件 ============
event Deposited(address indexed account, uint256 amount);
event Withdrawn(address indexed account, uint256 amount);
```

## 错误定义

```solidity
// ============ 授权错误 ============
error UnauthorizedOperation();
error InvalidSignature();
error SignatureExpired();
error InvalidNonce();

// ============ 限制错误 ============
error QuotaExceeded(uint256 requested, uint256 available);
error RateLimitExceeded();
error UnsupportedMethod(bytes4 selector);
error UnsupportedTarget(address target);

// ============ 配置错误 ============
error InvalidGasLimit();
error InvalidTimeWindow();
error ZeroAddress();

// ============ 资金错误 ============
error InsufficientDeposit();
error WithdrawalFailed();
```

## 核心接口

### 1. 赞助验证接口

```solidity
/**
 * @notice 验证 UserOperation 是否可以获得赞助
 * @param userOp 用户操作
 * @param userOpHash 操作哈希
 * @param maxCost 最大成本
 * @return context 验证上下文
 * @return validationData 验证数据
 */
function validatePaymasterUserOp(
  UserOperation calldata userOp,
  bytes32 userOpHash,
  uint256 maxCost
) external returns (bytes memory context, uint256 validationData);
```

### 2. 后处理接口

```solidity
/**
 * @notice 操作执行后的处理
 * @param mode 执行模式
 * @param context 验证上下文
 * @param actualGasCost 实际 gas 成本
 */
function postOp(PostOpMode mode, bytes calldata context, uint256 actualGasCost) external;
```

### 3. 管理接口

```solidity
/**
 * @notice 设置用户配额
 */
function setUserQuota(address user, uint256 dailyLimit, bool isWhitelisted) external onlyOwner;

/**
 * @notice 更新签名者地址
 */
function setSigner(address newSigner) external onlyOwner;

/**
 * @notice 添加/移除支持的方法
 */
function setSupportedSelector(bytes4 selector, bool supported) external onlyOwner;
```

## 风险评估与缓解

### 1. 经济风险

**风险**：恶意用户大量消耗 gas 额度
**缓解**：

- 严格的每日额度限制
- 速率限制防止短时间内大量操作
- 白名单机制优先服务可信用户

### 2. 技术风险

**风险**：签名重放攻击
**缓解**：

- 使用 nonce 防重放
- 签名包含有效期限制
- 签名绑定具体操作参数

### 3. 运营风险

**风险**：后端签名服务故障
**缓解**：

- 多签名者备份机制
- 紧急暂停功能
- 监控和告警系统

## 部署和配置

### 1. 构造函数参数

```solidity
constructor(
    IEntryPoint _entryPoint,
    address _marketplaceContract,
    address _signer,
    address _owner
)
```

### 2. 初始化配置

1. 设置支持的方法选择器
2. 配置默认额度和限制
3. 向 EntryPoint 存入初始资金
4. 设置监控和告警

### 3. 运营监控

- Gas 消耗统计
- 用户行为分析
- 异常操作检测
- 成本效益分析

## 后续优化方向

1. **动态定价**：根据网络拥堵情况调整赞助策略
2. **积分系统**：活跃用户获得更高额度
3. **批量操作**：支持批量上架等操作的优化赞助
4. **跨链支持**：扩展到其他 EVM 兼容链

---

本设计文档为 Day 6 的产出物，后续将在 Day 7 进行具体实现。
