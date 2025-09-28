# VerifyingPaymaster 接口说明

## 概述

本文档提供 VerifyingPaymaster 合约的完整接口说明，包括核心功能、管理接口、查询方法和集成指南。

## 1. 核心接口

### 1.1 IPaymaster 接口实现

```solidity
/**
 * @title VerifyingPaymaster
 * @notice 基于签名验证的 Paymaster 实现
 * @dev 实现 ERC-4337 IPaymaster 接口
 */
contract VerifyingPaymaster is IPaymaster, Ownable, Pausable, ReentrancyGuard {
  /**
   * @notice 验证 UserOperation 的 Paymaster 数据
   * @dev 实现 IPaymaster.validatePaymasterUserOp
   * @param userOp 用户操作数据
   * @param userOpHash 操作哈希
   * @param maxCost 最大成本
   * @return context 验证上下文数据
   * @return validationData 验证结果数据
   */
  function validatePaymasterUserOp(
    UserOperation calldata userOp,
    bytes32 userOpHash,
    uint256 maxCost
  ) external override returns (bytes memory context, uint256 validationData);

  /**
   * @notice 操作执行后的回调
   * @dev 实现 IPaymaster.postOp
   * @param mode 执行模式
   * @param context 验证时返回的上下文
   * @param actualGasCost 实际 gas 成本
   */
  function postOp(PostOpMode mode, bytes calldata context, uint256 actualGasCost) external override;
}
```

### 1.2 签名验证接口

```solidity
/**
 * @notice 验证赞助授权签名
 * @param request 赞助请求数据
 * @param signature 授权签名
 * @return isValid 签名是否有效
 * @return reason 验证失败原因
 */
function verifySignature(
  SponsorshipRequest memory request,
  bytes memory signature
) external view returns (bool isValid, string memory reason);

/**
 * @notice 批量验证签名
 * @param requests 批量请求
 * @param signatures 对应签名
 * @return results 验证结果数组
 */
function batchVerifySignatures(
  SponsorshipRequest[] memory requests,
  bytes[] memory signatures
) external view returns (bool[] memory results);

/**
 * @notice 获取用户下一个可用 nonce
 * @param user 用户地址
 * @param selector 方法选择器
 * @return nextNonce 下一个 nonce
 */
function getNextNonce(address user, bytes4 selector) external view returns (uint256 nextNonce);
```

## 2. 配额管理接口

### 2.1 配额查询

```solidity
/**
 * @notice 获取用户配额信息
 * @param user 用户地址
 * @return quota 配额详情
 */
function getUserQuota(address user) external view returns (UserQuota memory quota);

/**
 * @notice 检查用户是否有足够配额
 * @param user 用户地址
 * @param amount 所需金额
 * @return hasQuota 是否有足够配额
 * @return quotaType 配额类型（日/月）
 */
function checkQuota(
  address user,
  uint256 amount
) external view returns (bool hasQuota, string memory quotaType);

/**
 * @notice 获取用户剩余配额
 * @param user 用户地址
 * @return dailyRemaining 日剩余配额
 * @return monthlyRemaining 月剩余配额
 */
function getRemainingQuota(
  address user
) external view returns (uint256 dailyRemaining, uint256 monthlyRemaining);
```

### 2.2 配额管理（仅管理员）

```solidity
/**
 * @notice 设置用户配额
 * @param user 用户地址
 * @param dailyLimit 日限额
 * @param monthlyLimit 月限额
 */
function setUserQuota(address user, uint256 dailyLimit, uint256 monthlyLimit) external onlyAdmin;

/**
 * @notice 批量设置用户配额
 * @param users 用户地址数组
 * @param dailyLimits 日限额数组
 * @param monthlyLimits 月限额数组
 */
function batchSetUserQuota(
  address[] calldata users,
  uint256[] calldata dailyLimits,
  uint256[] calldata monthlyLimits
) external onlyAdmin;

/**
 * @notice 重置用户配额
 * @param user 用户地址
 * @param resetType 重置类型（0=日，1=月，2=全部）
 */
function resetUserQuota(address user, uint8 resetType) external onlyAdmin;

/**
 * @notice 激活/停用用户配额
 * @param user 用户地址
 * @param isActive 是否激活
 */
function setQuotaActive(address user, bool isActive) external onlyAdmin;
```

## 3. 白名单管理接口

### 3.1 白名单查询

```solidity
/**
 * @notice 检查用户是否在白名单中
 * @param user 用户地址
 * @return isWhitelisted 是否在白名单中
 */
function isWhitelisted(address user) external view returns (bool isWhitelisted);

/**
 * @notice 获取白名单用户列表（分页）
 * @param offset 偏移量
 * @param limit 限制数量
 * @return users 用户地址数组
 * @return total 总数量
 */
function getWhitelistedUsers(
  uint256 offset,
  uint256 limit
) external view returns (address[] memory users, uint256 total);
```

### 3.2 白名单管理（仅管理员）

```solidity
/**
 * @notice 添加用户到白名单
 * @param user 用户地址
 * @param reason 添加原因
 */
function addToWhitelist(address user, string calldata reason) external onlyAdmin;

/**
 * @notice 从白名单移除用户
 * @param user 用户地址
 * @param reason 移除原因
 */
function removeFromWhitelist(address user, string calldata reason) external onlyAdmin;

/**
 * @notice 批量更新白名单
 * @param users 用户地址数组
 * @param statuses 对应状态数组
 * @param reason 操作原因
 */
function batchUpdateWhitelist(
  address[] calldata users,
  bool[] calldata statuses,
  string calldata reason
) external onlyAdmin;
```

## 4. 方法配置接口

### 4.1 方法配置查询

```solidity
/**
 * @notice 获取方法配置
 * @param selector 方法选择器
 * @return config 方法配置
 */
function getMethodConfig(bytes4 selector) external view returns (MethodConfig memory config);

/**
 * @notice 检查方法是否支持赞助
 * @param selector 方法选择器
 * @return isSupported 是否支持
 */
function isMethodSupported(bytes4 selector) external view returns (bool isSupported);

/**
 * @notice 获取所有支持的方法
 * @return selectors 方法选择器数组
 * @return configs 对应配置数组
 */
function getSupportedMethods()
  external
  view
  returns (bytes4[] memory selectors, MethodConfig[] memory configs);
```

### 4.2 方法配置管理（仅管理员）

```solidity
/**
 * @notice 设置方法配置
 * @param selector 方法选择器
 * @param config 方法配置
 */
function setMethodConfig(bytes4 selector, MethodConfig calldata config) external onlyAdmin;

/**
 * @notice 启用/禁用方法支持
 * @param selector 方法选择器
 * @param isSupported 是否支持
 */
function setMethodSupported(bytes4 selector, bool isSupported) external onlyAdmin;

/**
 * @notice 批量设置方法配置
 * @param selectors 方法选择器数组
 * @param configs 配置数组
 */
function batchSetMethodConfig(
  bytes4[] calldata selectors,
  MethodConfig[] calldata configs
) external onlyAdmin;
```

## 5. 安全管理接口

### 5.1 速率限制

```solidity
/**
 * @notice 获取用户速率限制状态
 * @param user 用户地址
 * @return rateLimit 速率限制信息
 */
function getUserRateLimit(address user) external view returns (RateLimit memory rateLimit);

/**
 * @notice 检查用户是否被速率限制
 * @param user 用户地址
 * @return isLimited 是否被限制
 * @return resetTime 重置时间
 */
function isRateLimited(address user) external view returns (bool isLimited, uint256 resetTime);

/**
 * @notice 设置用户速率限制
 * @param user 用户地址
 * @param maxRequests 最大请求数
 * @param windowDuration 时间窗口
 */
function setUserRateLimit(
  address user,
  uint256 maxRequests,
  uint256 windowDuration
) external onlyAdmin;

/**
 * @notice 重置用户速率限制
 * @param user 用户地址
 */
function resetUserRateLimit(address user) external onlyAdmin;
```

### 5.2 风险管理

```solidity
/**
 * @notice 获取用户风险评分
 * @param user 用户地址
 * @return riskScore 风险评分（0-100）
 */
function getUserRiskScore(address user) external view returns (uint256 riskScore);

/**
 * @notice 设置用户风险评分
 * @param user 用户地址
 * @param riskScore 风险评分
 */
function setUserRiskScore(address user, uint256 riskScore) external onlyAdmin;

/**
 * @notice 获取用户安全事件
 * @param user 用户地址
 * @param offset 偏移量
 * @param limit 限制数量
 * @return events 安全事件数组
 */
function getUserSecurityEvents(
  address user,
  uint256 offset,
  uint256 limit
) external view returns (SecurityEvent[] memory events);
```

## 6. 统计查询接口

### 6.1 全局统计

```solidity
/**
 * @notice 获取全局统计信息
 * @return stats 全局统计数据
 */
function getGlobalStats() external view returns (SponsorshipStats memory stats);

/**
 * @notice 获取用户统计信息
 * @param user 用户地址
 * @return stats 用户统计数据
 */
function getUserStats(address user) external view returns (SponsorshipStats memory stats);

/**
 * @notice 获取方法使用统计
 * @param selector 方法选择器
 * @return totalCalls 总调用次数
 * @return totalGasUsed 总 gas 使用量
 * @return totalCost 总成本
 */
function getMethodStats(
  bytes4 selector
) external view returns (uint256 totalCalls, uint256 totalGasUsed, uint256 totalCost);
```

### 6.2 历史查询

```solidity
/**
 * @notice 获取用户操作历史
 * @param user 用户地址
 * @param offset 偏移量
 * @param limit 限制数量
 * @return operations 操作历史数组
 */
function getUserOperationHistory(
  address user,
  uint256 offset,
  uint256 limit
) external view returns (OperationContext[] memory operations);

/**
 * @notice 按时间范围查询操作
 * @param user 用户地址
 * @param startTime 开始时间
 * @param endTime 结束时间
 * @return operations 操作数组
 */
function getOperationsByTimeRange(
  address user,
  uint256 startTime,
  uint256 endTime
) external view returns (OperationContext[] memory operations);
```

## 7. 系统管理接口

### 7.1 基础管理

```solidity
/**
 * @notice 设置签名者地址
 * @param newSigner 新签名者地址
 */
function setSigner(address newSigner) external onlyOwner;

/**
 * @notice 设置目标合约地址
 * @param newTarget 新目标合约地址
 */
function setTargetContract(address newTarget) external onlyOwner;

/**
 * @notice 暂停/恢复合约
 * @param isPaused 是否暂停
 * @param reason 原因
 */
function setPaused(bool isPaused, string calldata reason) external onlyOwner;

/**
 * @notice 紧急停止
 * @param reason 停止原因
 */
function emergencyStop(string calldata reason) external onlyOwner;
```

### 7.2 资金管理

```solidity
/**
 * @notice 存入资金
 */
function deposit() external payable onlyOwner;

/**
 * @notice 提取资金
 * @param to 接收地址
 * @param amount 提取金额
 */
function withdraw(address payable to, uint256 amount) external onlyOwner;

/**
 * @notice 获取合约余额
 * @return balance 当前余额
 */
function getBalance() external view returns (uint256 balance);

/**
 * @notice 添加质押
 * @param unstakeDelaySec 解质押延迟时间
 */
function addStake(uint32 unstakeDelaySec) external payable onlyOwner;

/**
 * @notice 解锁质押
 */
function unlockStake() external onlyOwner;

/**
 * @notice 提取质押
 * @param withdrawAddress 提取地址
 */
function withdrawStake(address payable withdrawAddress) external onlyOwner;
```

## 8. 集成指南

### 8.1 前端集成示例

```typescript
/**
 * 前端集成示例
 */
import { ethers } from 'ethers';

class PaymasterClient {
  private contract: ethers.Contract;
  private signingService: string;

  constructor(contractAddress: string, provider: ethers.Provider, signingServiceUrl: string) {
    this.contract = new ethers.Contract(contractAddress, PAYMASTER_ABI, provider);
    this.signingService = signingServiceUrl;
  }

  /**
   * 请求赞助授权
   */
  async requestSponsorship(userOp: UserOperation): Promise<SponsorshipResponse> {
    const request = {
      user: userOp.sender,
      target: userOp.callData.slice(0, 10), // 提取目标合约
      selector: userOp.callData.slice(10, 18), // 提取方法选择器
      estimatedGas: parseInt(userOp.callGasLimit),
      maxGasPrice: parseInt(userOp.maxFeePerGas),
    };

    const response = await fetch(`${this.signingService}/request-sponsorship`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    });

    return await response.json();
  }

  /**
   * 构建 paymasterAndData
   */
  buildPaymasterAndData(sponsorship: SponsorshipResponse): string {
    const request = {
      user: sponsorship.user,
      target: sponsorship.target,
      selector: sponsorship.selector,
      maxGasLimit: sponsorship.maxGasLimit,
      maxGasPrice: sponsorship.maxGasPrice,
      validUntil: sponsorship.validUntil,
      nonce: sponsorship.nonce,
      userOpHash: sponsorship.userOpHash || ethers.constants.HashZero,
    };

    const encodedRequest = ethers.utils.defaultAbiCoder.encode(
      ['tuple(address,address,bytes4,uint256,uint256,uint256,uint256,bytes32)'],
      [Object.values(request)],
    );

    return ethers.utils.hexConcat([this.contract.address, encodedRequest, sponsorship.signature]);
  }

  /**
   * 检查用户配额
   */
  async checkUserQuota(userAddress: string): Promise<{ daily: string; monthly: string }> {
    const [dailyRemaining, monthlyRemaining] = await this.contract.getRemainingQuota(userAddress);
    return {
      daily: ethers.utils.formatEther(dailyRemaining),
      monthly: ethers.utils.formatEther(monthlyRemaining),
    };
  }
}
```

### 8.2 后端签名服务示例

```typescript
/**
 * 后端签名服务示例
 */
import express from 'express';
import { ethers } from 'ethers';

const app = express();
app.use(express.json());

class PaymasterSigningService {
  private signer: ethers.Wallet;
  private contract: ethers.Contract;

  constructor(privateKey: string, contractAddress: string, provider: ethers.Provider) {
    this.signer = new ethers.Wallet(privateKey, provider);
    this.contract = new ethers.Contract(contractAddress, PAYMASTER_ABI, provider);
  }

  async requestSponsorship(req: express.Request, res: express.Response) {
    try {
      const { user, target, selector, estimatedGas, maxGasPrice } = req.body;

      // 验证用户资格
      const isWhitelisted = await this.contract.isWhitelisted(user);
      if (!isWhitelisted) {
        return res.status(403).json({ error: 'User not whitelisted' });
      }

      // 检查配额
      const [dailyRemaining] = await this.contract.getRemainingQuota(user);
      const estimatedCost = ethers.BigNumber.from(estimatedGas).mul(maxGasPrice);

      if (dailyRemaining.lt(estimatedCost)) {
        return res.status(429).json({ error: 'Insufficient quota' });
      }

      // 生成签名
      const signature = await this.generateSignature({
        user,
        target,
        selector,
        maxGasLimit: estimatedGas * 1.2, // 20% 缓冲
        maxGasPrice,
        validUntil: Math.floor(Date.now() / 1000) + 300, // 5分钟有效期
        nonce: await this.contract.getNextNonce(user, selector),
        userOpHash: ethers.constants.HashZero,
      });

      res.json({
        success: true,
        signature,
        validUntil: Math.floor(Date.now() / 1000) + 300,
        maxGasLimit: estimatedGas * 1.2,
      });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  private async generateSignature(request: SponsorshipRequest): Promise<string> {
    const domain = {
      name: 'VerifyingPaymaster',
      version: '1',
      chainId: await this.signer.getChainId(),
      verifyingContract: this.contract.address,
    };

    const types = {
      SponsorshipRequest: [
        { name: 'user', type: 'address' },
        { name: 'target', type: 'address' },
        { name: 'selector', type: 'bytes4' },
        { name: 'maxGasLimit', type: 'uint256' },
        { name: 'maxGasPrice', type: 'uint256' },
        { name: 'validUntil', type: 'uint256' },
        { name: 'nonce', type: 'uint256' },
        { name: 'userOpHash', type: 'bytes32' },
      ],
    };

    return await this.signer._signTypedData(domain, types, request);
  }
}

// 路由设置
const signingService = new PaymasterSigningService(
  configVariable('SIGNER_PRIVATE_KEY')!,
  configVariable('PAYMASTER_CONTRACT')!,
  new ethers.providers.JsonRpcProvider(configVariable('RPC_URL')!),
);

app.post('/request-sponsorship', signingService.requestSponsorship.bind(signingService));

app.listen(3000, () => {
  console.log('Paymaster signing service running on port 3000');
});
```

## 9. 部署配置

### 9.1 构造函数参数

```solidity
/**
 * @notice 合约构造函数
 * @param _entryPoint EntryPoint 合约地址
 * @param _marketplaceContract Marketplace 合约地址
 * @param _signer 初始签名者地址
 * @param _owner 合约所有者地址
 */
constructor(
    address _entryPoint,
    address _marketplaceContract,
    address _signer,
    address _owner
) {
    require(_entryPoint != address(0), "Invalid EntryPoint");
    require(_marketplaceContract != address(0), "Invalid Marketplace");
    require(_signer != address(0), "Invalid signer");
    require(_owner != address(0), "Invalid owner");

    entryPoint = _entryPoint;
    marketplaceContract = _marketplaceContract;
    signer = _signer;
    _transferOwnership(_owner);

    // 初始化支持的方法
    _initializeSupportedMethods();

    // 设置 EIP-712 域分隔符
    DOMAIN_SEPARATOR = keccak256(abi.encode(
        DOMAIN_TYPEHASH,
        keccak256("VerifyingPaymaster"),
        keccak256("1"),
        block.chainid,
        address(this)
    ));
}
```

### 9.2 初始化配置

```solidity
/**
 * @notice 初始化支持的方法
 */
function _initializeSupportedMethods() private {
  // Marketplace 方法配置
  bytes4[] memory selectors = new bytes4[](5);
  selectors[0] = bytes4(keccak256('listERC721(uint256,uint256)'));
  selectors[1] = bytes4(keccak256('listERC1155(uint256,uint256,uint256)'));
  selectors[2] = bytes4(keccak256('buy(uint256)'));
  selectors[3] = bytes4(keccak256('cancel(uint256)'));
  selectors[4] = bytes4(keccak256('updatePrice(uint256,uint256)'));

  for (uint256 i = 0; i < selectors.length; i++) {
    supportedSelectors[selectors[i]] = true;
    methodConfigs[selectors[i]] = MethodConfig({
      isSupported: true,
      maxGasLimit: 300000,
      baseCost: 0.001 ether,
      priorityLevel: 3,
      riskWeight: 1,
      requiresWhitelist: false
    });
  }
}
```

---

此接口说明文档提供了 VerifyingPaymaster 的完整 API 参考，便于开发者集成和使用。
