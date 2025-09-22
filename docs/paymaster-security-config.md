# Paymaster 安全策略配置

## 1. 用户额度管理策略

### 1.1 基础额度配置

```solidity
// 默认配置常量
uint256 public constant DEFAULT_DAILY_LIMIT = 0.01 ether;      // 普通用户每日限额
uint256 public constant WHITELIST_DAILY_LIMIT = 0.1 ether;     // 白名单用户每日限额
uint256 public constant VIP_DAILY_LIMIT = 0.5 ether;           // VIP用户每日限额
uint256 public constant MAX_DAILY_LIMIT = 1 ether;             // 最大每日限额

// 用户等级枚举
enum UserTier {
    NORMAL,     // 普通用户
    WHITELIST,  // 白名单用户
    VIP,        // VIP用户
    BANNED      // 被禁用户
}
```

### 1.2 动态额度调整

```solidity
struct UserProfile {
    UserTier tier;                 // 用户等级
    uint256 customDailyLimit;      // 自定义每日限额（0表示使用默认值）
    uint256 totalSponsoredGas;     // 历史总赞助gas
    uint256 successfulOperations;  // 成功操作次数
    uint256 lastActiveTime;        // 最后活跃时间
    bool isActive;                 // 是否活跃用户
}

mapping(address => UserProfile) public userProfiles;
```

**等级提升规则**：

- **NORMAL → WHITELIST**：成功操作 ≥ 50次 且 历史赞助 ≥ 0.1 ETH
- **WHITELIST → VIP**：成功操作 ≥ 200次 且 历史赞助 ≥ 1 ETH 且 连续活跃 ≥ 30天

### 1.3 额度重置机制

```solidity
struct DailyQuota {
    uint256 limit;           // 每日限额
    uint256 used;            // 已使用额度
    uint256 resetTime;       // 下次重置时间（UTC 0点）
    uint256 rolloverAmount;  // 可结转额度（未使用的部分）
}

mapping(address => DailyQuota) public dailyQuotas;

// 额度重置逻辑
function resetDailyQuota(address user) internal {
    DailyQuota storage quota = dailyQuotas[user];

    // 计算可结转额度（最多结转50%）
    uint256 unused = quota.limit > quota.used ? quota.limit - quota.used : 0;
    uint256 rollover = unused > quota.limit / 2 ? quota.limit / 2 : unused;

    // 重置配额
    quota.used = 0;
    quota.rolloverAmount = rollover;
    quota.resetTime = getNextMidnightUTC();

    // 更新限额（基础限额 + 结转额度）
    quota.limit = getUserBaseDailyLimit(user) + rollover;
}
```

## 2. 速率限制策略

### 2.1 多层级速率限制

```solidity
struct RateLimitConfig {
    uint256 windowDuration;    // 时间窗口长度
    uint256 maxOperations;     // 窗口内最大操作数
    uint256 minInterval;       // 最小操作间隔
    uint256 burstLimit;        // 突发限制
}

// 不同操作类型的速率限制
mapping(bytes4 => RateLimitConfig) public selectorRateLimits;

// 初始化速率限制配置
function initializeRateLimits() internal {
    // listERC721 - 上架操作相对宽松
    selectorRateLimits[bytes4(keccak256("listERC721(address,uint256,uint256)"))] = RateLimitConfig({
        windowDuration: 1 hours,
        maxOperations: 20,
        minInterval: 60,      // 1分钟间隔
        burstLimit: 5         // 允许5次突发
    });

    // buy - 购买操作最宽松
    selectorRateLimits[bytes4(keccak256("buy(uint256,uint256)"))] = RateLimitConfig({
        windowDuration: 1 hours,
        maxOperations: 50,
        minInterval: 10,      // 10秒间隔
        burstLimit: 10        // 允许10次突发
    });

    // cancel - 取消操作中等限制
    selectorRateLimits[bytes4(keccak256("cancel(uint256)"))] = RateLimitConfig({
        windowDuration: 1 hours,
        maxOperations: 30,
        minInterval: 30,      // 30秒间隔
        burstLimit: 3         // 允许3次突发
    });

    // updatePrice - 改价操作较严格
    selectorRateLimits[bytes4(keccak256("updatePrice(uint256,uint256)"))] = RateLimitConfig({
        windowDuration: 1 hours,
        maxOperations: 15,
        minInterval: 120,     // 2分钟间隔
        burstLimit: 2         // 允许2次突发
    });
}
```

### 2.2 自适应速率调整

```solidity
struct NetworkCondition {
    uint256 avgGasPrice;       // 平均gas价格
    uint256 networkCongestion; // 网络拥堵程度 (0-100)
    uint256 lastUpdateTime;    // 最后更新时间
}

NetworkCondition public networkCondition;

/**
 * @notice 根据网络状况自适应调整速率限制
 */
function adjustRateLimitsForNetwork() external {
    uint256 congestionLevel = networkCondition.networkCongestion;

    if (congestionLevel > 80) {
        // 高拥堵：严格限制
        _applyRateLimitMultiplier(50); // 减少50%
    } else if (congestionLevel > 60) {
        // 中等拥堵：适度限制
        _applyRateLimitMultiplier(75); // 减少25%
    } else if (congestionLevel < 20) {
        // 低拥堵：放宽限制
        _applyRateLimitMultiplier(150); // 增加50%
    }
    // 正常拥堵：保持默认配置
}
```

## 3. 白名单管理策略

### 3.1 多维度白名单

```solidity
struct WhitelistEntry {
    bool isWhitelisted;        // 基础白名单状态
    bool isVIP;               // VIP状态
    bool isPartner;           // 合作伙伴状态
    uint256 customLimit;      // 自定义限额
    uint256 addedTime;        // 添加时间
    string reason;            // 添加原因
}

mapping(address => WhitelistEntry) public whitelist;

// 白名单类型
enum WhitelistType {
    BASIC,      // 基础白名单
    VIP,        // VIP用户
    PARTNER,    // 合作伙伴
    DEVELOPER,  // 开发者
    TESTER      // 测试用户
}
```

### 3.2 自动白名单机制

```solidity
/**
 * @notice 检查用户是否符合自动白名单条件
 */
function checkAutoWhitelistEligibility(
  address user
) public view returns (bool eligible, string memory reason) {
  UserProfile memory profile = userProfiles[user];

  // 条件1：活跃用户（连续30天有操作）
  if (block.timestamp - profile.lastActiveTime <= 30 days && profile.successfulOperations >= 50) {
    return (true, 'Active user with 50+ operations');
  }

  // 条件2：高价值用户（历史赞助超过阈值）
  if (profile.totalSponsoredGas >= 0.1 ether) {
    return (true, 'High-value user with 0.1+ ETH sponsored');
  }

  // 条件3：NFT持有者（持有平台相关NFT）
  if (_isNFTHolder(user)) {
    return (true, 'Platform NFT holder');
  }

  return (false, 'Does not meet auto-whitelist criteria');
}
```

## 4. 反滥用检测策略

### 4.1 异常行为检测

```solidity
struct AbuseMetrics {
    uint256 failedOperations;     // 失败操作次数
    uint256 suspiciousPatterns;   // 可疑模式计数
    uint256 lastViolationTime;    // 最后违规时间
    bool isUnderReview;           // 是否在审查中
}

mapping(address => AbuseMetrics) public abuseMetrics;

/**
 * @notice 检测可疑行为模式
 */
function detectSuspiciousActivity(address user, bytes4 selector) internal returns (bool suspicious) {
    AbuseMetrics storage metrics = abuseMetrics[user];

    // 检测1：短时间内大量失败操作
    if (metrics.failedOperations > 10 && block.timestamp - metrics.lastViolationTime < 1 hours) {
        metrics.suspiciousPatterns++;
        return true;
    }

    // 检测2：异常操作模式（如只上架不购买）
    if (_detectAbnormalPattern(user, selector)) {
        metrics.suspiciousPatterns++;
        return true;
    }

    // 检测3：与已知恶意地址的关联
    if (_checkMaliciousAssociation(user)) {
        metrics.suspiciousPatterns++;
        return true;
    }

    return false;
}
```

### 4.2 动态风险评分

```solidity
/**
 * @notice 计算用户风险评分 (0-100, 100为最高风险)
 */
function calculateRiskScore(address user) public view returns (uint256 score) {
  UserProfile memory profile = userProfiles[user];
  AbuseMetrics memory abuse = abuseMetrics[user];

  // 基础分数
  score = 0;

  // 账户年龄因子（新账户风险较高）
  if (profile.lastActiveTime == 0 || block.timestamp - profile.lastActiveTime > 90 days) {
    score += 20; // 新用户或长期不活跃
  }

  // 失败率因子
  if (profile.successfulOperations > 0) {
    uint256 failureRate = (abuse.failedOperations * 100) /
      (profile.successfulOperations + abuse.failedOperations);
    score += failureRate / 2; // 失败率的一半作为风险分
  }

  // 可疑行为因子
  score += abuse.suspiciousPatterns * 10;

  // 最近违规因子
  if (abuse.lastViolationTime > 0 && block.timestamp - abuse.lastViolationTime < 7 days) {
    score += 15; // 最近有违规行为
  }

  // 确保分数不超过100
  return score > 100 ? 100 : score;
}
```

## 5. 时间窗口策略

### 5.1 多级时间窗口

```solidity
struct TimeWindow {
    uint256 duration;          // 窗口持续时间
    uint256 maxOperations;     // 最大操作数
    uint256 currentCount;      // 当前计数
    uint256 windowStart;       // 窗口开始时间
}

// 不同时间级别的窗口
mapping(address => TimeWindow) public minuteWindows;   // 分钟级
mapping(address => TimeWindow) public hourWindows;     // 小时级
mapping(address => TimeWindow) public dayWindows;      // 天级

/**
 * @notice 检查所有时间窗口限制
 */
function checkTimeWindowLimits(address user) internal returns (bool allowed) {
    // 检查分钟级限制（防止短时间爆发）
    if (!_checkAndUpdateWindow(minuteWindows[user], 1 minutes, 3)) {
        return false;
    }

    // 检查小时级限制（防止持续滥用）
    if (!_checkAndUpdateWindow(hourWindows[user], 1 hours, 20)) {
        return false;
    }

    // 检查天级限制（防止长期滥用）
    if (!_checkAndUpdateWindow(dayWindows[user], 1 days, 100)) {
        return false;
    }

    return true;
}
```

### 5.2 智能窗口调整

```solidity
/**
 * @notice 根据用户行为智能调整时间窗口
 */
function adjustTimeWindowsForUser(address user) internal {
  uint256 riskScore = calculateRiskScore(user);
  UserTier tier = userProfiles[user].tier;

  // 高风险用户：收紧限制
  if (riskScore > 70) {
    _applyWindowMultiplier(user, 50); // 减少50%限制
  }
  // VIP用户：放宽限制
  else if (tier == UserTier.VIP) {
    _applyWindowMultiplier(user, 200); // 增加100%限制
  }
  // 白名单用户：适度放宽
  else if (tier == UserTier.WHITELIST) {
    _applyWindowMultiplier(user, 150); // 增加50%限制
  }
}
```

## 6. 紧急响应机制

### 6.1 自动暂停触发器

```solidity
struct EmergencyTrigger {
    uint256 maxGasPerHour;        // 每小时最大gas消耗
    uint256 maxFailureRate;       // 最大失败率
    uint256 maxSuspiciousUsers;   // 最大可疑用户数
    bool isActive;                // 是否激活
}

EmergencyTrigger public emergencyConfig;

/**
 * @notice 检查是否需要触发紧急暂停
 */
function checkEmergencyConditions() external view returns (bool shouldPause, string memory reason) {
    // 检查gas消耗异常
    if (getHourlyGasConsumption() > emergencyConfig.maxGasPerHour) {
        return (true, "Excessive gas consumption detected");
    }

    // 检查失败率异常
    if (getHourlyFailureRate() > emergencyConfig.maxFailureRate) {
        return (true, "High failure rate detected");
    }

    // 检查可疑用户数量
    if (getSuspiciousUserCount() > emergencyConfig.maxSuspiciousUsers) {
        return (true, "Too many suspicious users detected");
    }

    return (false, "");
}
```

### 6.2 分级响应策略

```solidity
enum ResponseLevel {
    NORMAL,     // 正常运行
    CAUTION,    // 谨慎模式（收紧限制）
    RESTRICTED, // 限制模式（仅白名单）
    EMERGENCY   // 紧急模式（暂停服务）
}

ResponseLevel public currentResponseLevel = ResponseLevel.NORMAL;

/**
 * @notice 根据响应级别调整策略
 */
function applyResponseLevel(ResponseLevel level) internal {
    currentResponseLevel = level;

    if (level == ResponseLevel.CAUTION) {
        // 收紧所有限制50%
        _globalRateLimitMultiplier = 50;
    } else if (level == ResponseLevel.RESTRICTED) {
        // 仅允许白名单用户
        _whitelistOnlyMode = true;
    } else if (level == ResponseLevel.EMERGENCY) {
        // 暂停所有赞助
        _emergencyPaused = true;
    } else {
        // 恢复正常
        _globalRateLimitMultiplier = 100;
        _whitelistOnlyMode = false;
        _emergencyPaused = false;
    }
}
```

## 7. 监控和告警配置

### 7.1 关键指标监控

```solidity
struct MonitoringMetrics {
    uint256 totalOperations;      // 总操作数
    uint256 totalGasSponsored;    // 总赞助gas
    uint256 averageGasPerOp;      // 平均每操作gas
    uint256 failureRate;          // 失败率
    uint256 suspiciousActivity;   // 可疑活动数
    uint256 lastUpdateTime;       // 最后更新时间
}

MonitoringMetrics public metrics;

/**
 * @notice 更新监控指标
 */
function updateMetrics(bool success, uint256 gasUsed) internal {
    metrics.totalOperations++;

    if (success) {
        metrics.totalGasSponsored += gasUsed;
        metrics.averageGasPerOp = metrics.totalGasSponsored / (metrics.totalOperations - getFailedOperationsCount());
    }

    metrics.lastUpdateTime = block.timestamp;

    // 检查是否需要发出告警
    _checkAlertConditions();
}
```

### 7.2 告警阈值配置

```solidity
struct AlertThresholds {
    uint256 maxHourlyGas;         // 每小时最大gas告警阈值
    uint256 maxFailureRate;       // 最大失败率告警阈值
    uint256 maxSuspiciousRate;    // 最大可疑活动率告警阈值
    uint256 minSuccessRate;       // 最小成功率告警阈值
}

AlertThresholds public alertThresholds = AlertThresholds({
    maxHourlyGas: 1 ether,        // 每小时1 ETH
    maxFailureRate: 20,           // 20%失败率
    maxSuspiciousRate: 10,        // 10%可疑活动率
    minSuccessRate: 80            // 80%最小成功率
});
```

---

此安全策略配置为 Paymaster 提供了全面的保护机制，确保系统的安全性和可持续性。
