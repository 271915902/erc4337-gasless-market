# Paymaster 事件、错误与数据结构设计

## 概述

本文档定义了 VerifyingPaymaster 合约的完整事件系统、错误处理机制和核心数据结构，确保合约具备完善的监控、调试和状态管理能力。

## 1. 核心数据结构

### 1.1 用户配额管理

```solidity
/**
 * @notice 用户配额信息
 * @dev 管理每个用户的 gas 费赞助配额
 */
struct UserQuota {
  uint256 dailyLimit; // 每日限额（wei）
  uint256 dailyUsed; // 今日已使用（wei）
  uint256 monthlyLimit; // 每月限额（wei）
  uint256 monthlyUsed; // 本月已使用（wei）
  uint256 totalUsed; // 总计使用（wei）
  uint256 lastResetDay; // 上次日重置时间戳
  uint256 lastResetMonth; // 上次月重置时间戳
  bool isActive; // 配额是否激活
  uint256 riskScore; // 用户风险评分（0-100）
}

/**
 * @notice 速率限制信息
 * @dev 防止用户短时间内过度使用
 */
struct RateLimit {
  uint256 windowStart; // 时间窗口开始时间
  uint256 requestCount; // 当前窗口内请求次数
  uint256 maxRequests; // 最大请求次数
  uint256 windowDuration; // 时间窗口长度（秒）
  bool isBlocked; // 是否被阻止
  uint256 blockUntil; // 阻止到期时间
}

/**
 * @notice 方法配置信息
 * @dev 每个支持的方法的配置参数
 */
struct MethodConfig {
  bool isSupported; // 是否支持赞助
  uint256 maxGasLimit; // 最大 gas 限制
  uint256 baseCost; // 基础成本估算
  uint256 priorityLevel; // 优先级（1-5）
  uint256 riskWeight; // 风险权重
  bool requiresWhitelist; // 是否需要白名单
}

/**
 * @notice 赞助统计信息
 * @dev 用于监控和分析的统计数据
 */
struct SponsorshipStats {
  uint256 totalSponsored; // 总赞助次数
  uint256 totalGasSponsored; // 总赞助 gas 量
  uint256 totalCostSponsored; // 总赞助成本（wei）
  uint256 successfulOps; // 成功操作数
  uint256 failedOps; // 失败操作数
  uint256 lastUpdateTime; // 最后更新时间
}
```

### 1.2 安全与监控结构

```solidity
/**
 * @notice 安全事件记录
 * @dev 记录可疑活动和安全事件
 */
struct SecurityEvent {
  address user; // 相关用户
  uint256 timestamp; // 事件时间
  SecurityEventType eventType; // 事件类型
  bytes32 details; // 事件详情哈希
  uint256 severity; // 严重程度（1-5）
  bool resolved; // 是否已解决
}

/**
 * @notice 安全事件类型枚举
 */
enum SecurityEventType {
  QUOTA_EXCEEDED, // 配额超限
  RATE_LIMIT_TRIGGERED, // 速率限制触发
  INVALID_SIGNATURE, // 无效签名
  SUSPICIOUS_PATTERN, // 可疑模式
  UNAUTHORIZED_ACCESS, // 未授权访问
  GAS_PRICE_MANIPULATION, // Gas 价格操纵
  REPLAY_ATTACK, // 重放攻击
  CONTRACT_INTERACTION // 异常合约交互
}

/**
 * @notice 操作上下文
 * @dev 记录每次赞助操作的完整上下文
 */
struct OperationContext {
  address user; // 用户地址
  bytes32 userOpHash; // UserOperation 哈希
  address target; // 目标合约
  bytes4 selector; // 方法选择器
  uint256 gasLimit; // Gas 限制
  uint256 gasPrice; // Gas 价格
  uint256 actualGasUsed; // 实际使用的 gas
  uint256 actualCost; // 实际成本
  uint256 timestamp; // 操作时间戳
  bool success; // 操作是否成功
  bytes failureReason; // 失败原因
}
```

## 2. 事件定义

### 2.1 核心业务事件

```solidity
/**
 * @notice 操作被赞助事件
 * @param user 用户地址
 * @param userOpHash UserOperation 哈希
 * @param actualGasCost 实际 gas 成本
 * @param maxCost 最大预估成本
 */
event OperationSponsored(
  address indexed user,
  bytes32 indexed userOpHash,
  uint256 actualGasCost,
  uint256 maxCost
);

/**
 * @notice 赞助被拒绝事件
 * @param user 用户地址
 * @param userOpHash UserOperation 哈希
 * @param reason 拒绝原因
 */
event SponsorshipDenied(address indexed user, bytes32 indexed userOpHash, string reason);

/**
 * @notice 用户配额更新事件
 * @param user 用户地址
 * @param quotaType 配额类型（0=日，1=月）
 * @param oldLimit 旧限额
 * @param newLimit 新限额
 * @param updatedBy 更新者
 */
event QuotaUpdated(
  address indexed user,
  uint8 quotaType,
  uint256 oldLimit,
  uint256 newLimit,
  address indexed updatedBy
);

/**
 * @notice 配额重置事件
 * @param user 用户地址
 * @param resetType 重置类型（0=日，1=月）
 * @param previousUsed 之前使用量
 * @param timestamp 重置时间
 */
event QuotaReset(address indexed user, uint8 resetType, uint256 previousUsed, uint256 timestamp);

/**
 * @notice 方法配置更新事件
 * @param selector 方法选择器
 * @param isSupported 是否支持
 * @param maxGasLimit 最大 gas 限制
 * @param updatedBy 更新者
 */
event MethodConfigUpdated(
  bytes4 indexed selector,
  bool isSupported,
  uint256 maxGasLimit,
  address indexed updatedBy
);
```

### 2.2 安全与监控事件

```solidity
/**
 * @notice 速率限制触发事件
 * @param user 用户地址
 * @param requestCount 当前请求数
 * @param maxRequests 最大请求数
 * @param windowDuration 时间窗口
 * @param blockUntil 阻止到期时间
 */
event RateLimitTriggered(
  address indexed user,
  uint256 requestCount,
  uint256 maxRequests,
  uint256 windowDuration,
  uint256 blockUntil
);

/**
 * @notice 安全事件记录
 * @param user 相关用户
 * @param eventType 事件类型
 * @param severity 严重程度
 * @param details 事件详情
 * @param timestamp 事件时间
 */
event SecurityEventLogged(
  address indexed user,
  SecurityEventType indexed eventType,
  uint256 severity,
  bytes32 details,
  uint256 timestamp
);

/**
 * @notice 签名验证失败事件
 * @param user 用户地址
 * @param nonce 使用的 nonce
 * @param reason 失败原因
 * @param signature 失败的签名
 */
event SignatureVerificationFailed(
  address indexed user,
  uint256 nonce,
  string reason,
  bytes signature
);

/**
 * @notice 可疑活动检测事件
 * @param user 用户地址
 * @param pattern 可疑模式描述
 * @param riskScore 风险评分
 * @param actionTaken 采取的行动
 */
event SuspiciousActivityDetected(
  address indexed user,
  string pattern,
  uint256 riskScore,
  string actionTaken
);

/**
 * @notice 白名单更新事件
 * @param user 用户地址
 * @param isWhitelisted 是否在白名单中
 * @param updatedBy 更新者
 * @param reason 更新原因
 */
event WhitelistUpdated(
  address indexed user,
  bool isWhitelisted,
  address indexed updatedBy,
  string reason
);
```

### 2.3 管理与维护事件

```solidity
/**
 * @notice 签名者更新事件
 * @param oldSigner 旧签名者
 * @param newSigner 新签名者
 * @param updatedBy 更新者
 */
event SignerUpdated(
  address indexed oldSigner,
  address indexed newSigner,
  address indexed updatedBy
);

/**
 * @notice 合约暂停/恢复事件
 * @param isPaused 是否暂停
 * @param operator 操作者
 * @param reason 原因
 */
event ContractPauseToggled(bool isPaused, address indexed operator, string reason);

/**
 * @notice 资金存取事件
 * @param operator 操作者
 * @param amount 金额
 * @param isDeposit 是否为存款
 * @param balance 操作后余额
 */
event FundsManaged(address indexed operator, uint256 amount, bool isDeposit, uint256 balance);

/**
 * @notice Nonce 清理事件
 * @param user 用户地址
 * @param cutoffNonce 清理截止 nonce
 * @param timestamp 清理时间
 */
event NonceCleanup(address indexed user, uint256 cutoffNonce, uint256 timestamp);

/**
 * @notice 统计数据更新事件
 * @param totalOperations 总操作数
 * @param totalGasSponsored 总赞助 gas
 * @param totalCostSponsored 总赞助成本
 * @param updateTime 更新时间
 */
event StatsUpdated(
  uint256 totalOperations,
  uint256 totalGasSponsored,
  uint256 totalCostSponsored,
  uint256 updateTime
);
```

## 3. 错误定义

### 3.1 验证错误

```solidity
/**
 * @notice 签名验证相关错误
 */
error InvalidSignature(address user, uint256 nonce, string reason);
error SignatureExpired(address user, uint256 validUntil, uint256 currentTime);
error InvalidNonce(address user, uint256 provided, uint256 expected);
error SignerNotAuthorized(address providedSigner, address expectedSigner);

/**
 * @notice UserOperation 验证错误
 */
error InvalidUserOperation(address user, string reason);
error GasLimitExceeded(uint256 requested, uint256 maximum);
error GasPriceExceeded(uint256 requested, uint256 maximum);
error UnsupportedMethod(bytes4 selector);
error InvalidTargetContract(address provided, address expected);

/**
 * @notice 数据格式错误
 */
error InvalidPaymasterData(string reason);
error MalformedSignature(uint256 length);
error InvalidAddress(address provided);
```

### 3.2 配额与限制错误

```solidity
/**
 * @notice 配额相关错误
 */
error QuotaExceeded(address user, uint256 requested, uint256 available, string quotaType);
error InsufficientQuota(address user, uint256 required, uint256 remaining);
error QuotaNotActive(address user);
error InvalidQuotaAmount(uint256 amount, uint256 minimum, uint256 maximum);

/**
 * @notice 速率限制错误
 */
error RateLimitExceeded(
  address user,
  uint256 requests,
  uint256 maxRequests,
  uint256 windowDuration
);
error UserBlocked(address user, uint256 blockUntil);
error InvalidRateLimitConfig(uint256 maxRequests, uint256 windowDuration);

/**
 * @notice 白名单错误
 */
error UserNotWhitelisted(address user);
error WhitelistRequired(bytes4 selector);
error InvalidWhitelistOperation(address user, string reason);
```

### 3.3 安全与权限错误

```solidity
/**
 * @notice 权限控制错误
 */
error UnauthorizedAccess(address caller, bytes32 role);
error OnlyOwner(address caller, address owner);
error OnlyAdmin(address caller);
error OnlySigner(address caller, address signer);

/**
 * @notice 安全检查错误
 */
error SecurityViolation(address user, SecurityEventType eventType, string details);
error SuspiciousActivity(address user, string pattern, uint256 riskScore);
error ReplayAttackDetected(address user, uint256 nonce, bytes32 userOpHash);
error ContractPaused();
error EmergencyStop(string reason);

/**
 * @notice 资金管理错误
 */
error InsufficientBalance(uint256 required, uint256 available);
error WithdrawalFailed(address to, uint256 amount);
error DepositFailed(uint256 amount);
error InvalidAmount(uint256 amount);
```

### 3.4 配置与状态错误

```solidity
/**
 * @notice 配置错误
 */
error InvalidConfiguration(string parameter, string reason);
error ConfigurationNotSet(string parameter);
error InvalidMethodConfig(bytes4 selector, string reason);
error UnsupportedChain(uint256 chainId);

/**
 * @notice 状态错误
 */
error InvalidState(string currentState, string requiredState);
error OperationNotAllowed(string operation, string reason);
error ContractNotInitialized();
error AlreadyInitialized();

/**
 * @notice 时间相关错误
 */
error OperationExpired(uint256 deadline, uint256 currentTime);
error TooEarly(uint256 earliestTime, uint256 currentTime);
error InvalidTimeWindow(uint256 start, uint256 end);
```

## 4. 状态变量定义

### 4.1 核心状态变量

```solidity
/**
 * @notice 核心配置状态
 */
address public immutable entryPoint;           // EntryPoint 合约地址
address public immutable marketplaceContract;  // Marketplace 合约地址
address public signer;                         // 授权签名者地址
address public owner;                          // 合约所有者
bool public paused;                           // 合约暂停状态

/**
 * @notice 用户数据映射
 */
mapping(address => UserQuota) public userQuotas;           // 用户配额
mapping(address => RateLimit) public rateLimits;          // 速率限制
mapping(address => uint256) public nonces;                // 用户 nonce
mapping(address => bool) public whitelist;                // 白名单
mapping(address => uint256) public riskScores;            // 风险评分

/**
 * @notice 方法配置映射
 */
mapping(bytes4 => MethodConfig) public methodConfigs;     // 方法配置
mapping(bytes4 => bool) public supportedSelectors;       // 支持的方法选择器

/**
 * @notice 安全与监控映射
 */
mapping(address => SecurityEvent[]) public securityEvents; // 安全事件记录
mapping(bytes32 => bool) public usedUserOpHashes;         // 已使用的 UserOp 哈希
mapping(address => OperationContext[]) public operationHistory; // 操作历史

/**
 * @notice 统计数据
 */
SponsorshipStats public globalStats;                      // 全局统计
mapping(address => SponsorshipStats) public userStats;    // 用户统计
```

### 4.2 配置常量

```solidity
/**
 * @notice 系统配置常量
 */
uint256 public constant MAX_DAILY_QUOTA = 1 ether;        // 最大日配额
uint256 public constant MAX_MONTHLY_QUOTA = 10 ether;     // 最大月配额
uint256 public constant MIN_QUOTA = 0.001 ether;          // 最小配额
uint256 public constant DEFAULT_RATE_LIMIT = 10;          // 默认速率限制
uint256 public constant RATE_LIMIT_WINDOW = 3600;         // 速率限制时间窗口（1小时）
uint256 public constant MAX_GAS_LIMIT = 500000;           // 最大 gas 限制
uint256 public constant SIGNATURE_VALIDITY = 300;         // 签名有效期（5分钟）
uint256 public constant NONCE_CLEANUP_THRESHOLD = 1000;   // Nonce 清理阈值
uint256 public constant MAX_RISK_SCORE = 100;             // 最大风险评分
uint256 public constant RISK_THRESHOLD = 80;              // 风险阈值

/**
 * @notice EIP-712 相关常量
 */
bytes32 public constant DOMAIN_TYPEHASH = keccak256(
    "EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"
);

bytes32 public constant SPONSORSHIP_REQUEST_TYPEHASH = keccak256(
    "SponsorshipRequest(address user,address target,bytes4 selector,uint256 maxGasLimit,uint256 maxGasPrice,uint256 validUntil,uint256 nonce,bytes32 userOpHash)"
);

bytes32 public immutable DOMAIN_SEPARATOR;
```

## 5. 事件使用示例

### 5.1 监控仪表板集成

```typescript
/**
 * 事件监听器示例
 */
class PaymasterEventMonitor {
  async setupEventListeners() {
    // 监听赞助操作
    this.contract.on('OperationSponsored', (user, userOpHash, actualGasCost, maxCost) => {
      this.updateDashboard({
        type: 'sponsorship_success',
        user,
        cost: actualGasCost,
        efficiency: actualGasCost / maxCost,
      });
    });

    // 监听安全事件
    this.contract.on('SecurityEventLogged', (user, eventType, severity, details) => {
      if (severity >= 4) {
        // 高严重程度
        this.sendAlert({
          type: 'security_alert',
          user,
          eventType,
          severity,
          details,
        });
      }
    });

    // 监听配额超限
    this.contract.on('QuotaExceeded', (user, requested, available, quotaType) => {
      this.logQuotaViolation(user, requested, available, quotaType);
    });
  }
}
```

### 5.2 错误处理示例

```solidity
/**
 * @notice 错误处理示例函数
 */
function validateAndSponsor(
  UserOperation calldata userOp,
  bytes32 userOpHash
) external returns (bytes memory context, uint256 validationData) {
  try this._validateUserOperation(userOp, userOpHash) returns (bool success) {
    if (!success) {
      revert InvalidUserOperation(userOp.sender, 'Validation failed');
    }
  } catch Error(string memory reason) {
    emit SponsorshipDenied(userOp.sender, userOpHash, reason);
    revert InvalidUserOperation(userOp.sender, reason);
  } catch (bytes memory lowLevelData) {
    emit SponsorshipDenied(userOp.sender, userOpHash, 'Low level error');
    revert InvalidUserOperation(userOp.sender, 'Unknown error');
  }

  // 继续处理...
}
```

---

此事件、错误和数据结构设计为 Paymaster 提供了完整的监控、调试和状态管理能力，确保系统的可观测性和可维护性。
