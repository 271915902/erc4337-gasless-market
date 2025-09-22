# Paymaster 离线签名授权设计

## 概述

离线签名授权是 VerifyingPaymaster 的核心安全机制，通过后端服务生成授权签名，确保只有经过验证的用户操作才能获得 gas 费赞助。本文档详细描述签名生成、验证和管理的完整流程。

## 1. 签名数据结构

### 1.1 核心签名数据

```solidity
/**
 * @notice 赞助请求的核心数据结构
 * @dev 用于生成和验证签名的标准化数据格式
 */
struct SponsorshipRequest {
  address user; // 用户地址
  address target; // 目标合约地址（Marketplace）
  bytes4 selector; // 方法选择器
  uint256 maxGasLimit; // 最大允许的 gas 限制
  uint256 maxGasPrice; // 最大允许的 gas 价格
  uint256 validUntil; // 签名有效期（时间戳）
  uint256 nonce; // 用户 nonce（防重放）
  bytes32 userOpHash; // UserOperation 哈希（可选，用于绑定特定操作）
}

/**
 * @notice 扩展的赞助上下文
 * @dev 包含额外的验证和限制信息
 */
struct SponsorshipContext {
  SponsorshipRequest request;
  uint256 quotaUsed; // 当前已使用配额
  uint256 quotaLimit; // 配额限制
  bool isWhitelisted; // 是否在白名单中
  uint256 riskScore; // 风险评分
  bytes32 contextHash; // 上下文哈希
}
```

### 1.2 签名类型定义

```solidity
// EIP-712 域分隔符
bytes32 public constant DOMAIN_TYPEHASH = keccak256(
    "EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"
);

// 赞助请求类型哈希
bytes32 public constant SPONSORSHIP_REQUEST_TYPEHASH = keccak256(
    "SponsorshipRequest(address user,address target,bytes4 selector,uint256 maxGasLimit,uint256 maxGasPrice,uint256 validUntil,uint256 nonce,bytes32 userOpHash)"
);

// 域分隔符
bytes32 public immutable DOMAIN_SEPARATOR;

constructor() {
    DOMAIN_SEPARATOR = keccak256(abi.encode(
        DOMAIN_TYPEHASH,
        keccak256("VerifyingPaymaster"),
        keccak256("1"),
        block.chainid,
        address(this)
    ));
}
```

## 2. 签名生成流程

### 2.1 后端签名服务架构

```typescript
// 后端签名服务接口定义
interface PaymasterSigningService {
  // 申请赞助授权
  requestSponsorship(request: SponsorshipRequestInput): Promise<SponsorshipResponse>;

  // 查询用户配额
  getUserQuota(userAddress: string): Promise<UserQuotaInfo>;

  // 验证用户资格
  validateUserEligibility(userAddress: string, operation: string): Promise<EligibilityResult>;
}

// 赞助请求输入
interface SponsorshipRequestInput {
  user: string; // 用户地址
  target: string; // 目标合约
  selector: string; // 方法选择器
  estimatedGas: number; // 预估 gas 消耗
  maxGasPrice: string; // 最大 gas 价格
  userOpHash?: string; // UserOperation 哈希
}

// 赞助响应
interface SponsorshipResponse {
  success: boolean;
  signature?: string; // 授权签名
  validUntil?: number; // 有效期
  nonce?: number; // nonce
  maxGasLimit?: number; // 最大 gas 限制
  error?: string; // 错误信息
  quotaRemaining?: string; // 剩余配额
}
```

### 2.2 签名生成算法

```typescript
/**
 * 生成赞助授权签名
 */
async function generateSponsorshipSignature(
  request: SponsorshipRequestInput,
  signerPrivateKey: string,
): Promise<SponsorshipResponse> {
  // 1. 验证用户资格
  const eligibility = await validateUserEligibility(request.user, request.selector);
  if (!eligibility.eligible) {
    return { success: false, error: eligibility.reason };
  }

  // 2. 检查配额限制
  const quota = await getUserQuota(request.user);
  const estimatedCost = BigInt(request.estimatedGas) * BigInt(request.maxGasPrice);

  if (quota.remaining < estimatedCost) {
    return { success: false, error: 'Insufficient quota' };
  }

  // 3. 生成 nonce
  const nonce = await getNextNonce(request.user);

  // 4. 构建签名数据
  const sponsorshipRequest = {
    user: request.user,
    target: request.target,
    selector: request.selector,
    maxGasLimit: Math.min(request.estimatedGas * 1.2, MAX_GAS_LIMIT), // 增加20%缓冲
    maxGasPrice: request.maxGasPrice,
    validUntil: Math.floor(Date.now() / 1000) + SIGNATURE_VALIDITY_DURATION,
    nonce: nonce,
    userOpHash:
      request.userOpHash || '0x0000000000000000000000000000000000000000000000000000000000000000',
  };

  // 5. 计算 EIP-712 哈希
  const structHash = keccak256(
    defaultAbiCoder.encode(
      [
        'bytes32',
        'address',
        'address',
        'bytes4',
        'uint256',
        'uint256',
        'uint256',
        'uint256',
        'bytes32',
      ],
      [
        SPONSORSHIP_REQUEST_TYPEHASH,
        sponsorshipRequest.user,
        sponsorshipRequest.target,
        sponsorshipRequest.selector,
        sponsorshipRequest.maxGasLimit,
        sponsorshipRequest.maxGasPrice,
        sponsorshipRequest.validUntil,
        sponsorshipRequest.nonce,
        sponsorshipRequest.userOpHash,
      ],
    ),
  );

  const digest = keccak256(
    solidityPack(['string', 'bytes32', 'bytes32'], ['\x19\x01', DOMAIN_SEPARATOR, structHash]),
  );

  // 6. 生成签名
  const signingKey = new ethers.utils.SigningKey(signerPrivateKey);
  const signature = signingKey.signDigest(digest);

  // 7. 记录签名使用
  await recordSignatureUsage(request.user, nonce, estimatedCost);

  return {
    success: true,
    signature: ethers.utils.joinSignature(signature),
    validUntil: sponsorshipRequest.validUntil,
    nonce: sponsorshipRequest.nonce,
    maxGasLimit: sponsorshipRequest.maxGasLimit,
    quotaRemaining: (quota.remaining - estimatedCost).toString(),
  };
}
```

## 3. 签名验证机制

### 3.1 合约端验证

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
) public view returns (bool isValid, string memory reason) {
  // 1. 检查签名格式
  if (signature.length != 65) {
    return (false, 'Invalid signature length');
  }

  // 2. 检查有效期
  if (block.timestamp > request.validUntil) {
    return (false, 'Signature expired');
  }

  // 3. 检查 nonce
  if (request.nonce <= nonces[request.user]) {
    return (false, 'Invalid nonce');
  }

  // 4. 检查目标合约
  if (request.target != marketplaceContract) {
    return (false, 'Invalid target contract');
  }

  // 5. 检查方法选择器
  if (!supportedSelectors[request.selector]) {
    return (false, 'Unsupported method selector');
  }

  // 6. 重构签名哈希
  bytes32 structHash = keccak256(
    abi.encode(
      SPONSORSHIP_REQUEST_TYPEHASH,
      request.user,
      request.target,
      request.selector,
      request.maxGasLimit,
      request.maxGasPrice,
      request.validUntil,
      request.nonce,
      request.userOpHash
    )
  );

  bytes32 digest = keccak256(abi.encodePacked('\x19\x01', DOMAIN_SEPARATOR, structHash));

  // 7. 恢复签名者地址
  address recoveredSigner = ECDSA.recover(digest, signature);

  // 8. 验证签名者
  if (recoveredSigner != signer) {
    return (false, 'Invalid signer');
  }

  return (true, '');
}
```

### 3.2 UserOperation 验证集成

```solidity
/**
 * @notice 验证 UserOperation 的 Paymaster 数据
 * @param userOp 用户操作
 * @param userOpHash 操作哈希
 * @param maxCost 最大成本
 */
function validatePaymasterUserOp(
  UserOperation calldata userOp,
  bytes32 userOpHash,
  uint256 maxCost
) external override returns (bytes memory context, uint256 validationData) {
  // 1. 解析 paymasterAndData
  (SponsorshipRequest memory request, bytes memory signature) = _parsePaymasterAndData(
    userOp.paymasterAndData
  );

  // 2. 验证 UserOperation 匹配
  if (request.user != userOp.sender) {
    return ('', _packValidationData(true, 0, 0));
  }

  if (request.userOpHash != bytes32(0) && request.userOpHash != userOpHash) {
    return ('', _packValidationData(true, 0, 0));
  }

  // 3. 验证签名
  (bool isValid, string memory reason) = verifySignature(request, signature);
  if (!isValid) {
    emit SponsorshipDenied(request.user, userOpHash, reason);
    return ('', _packValidationData(true, 0, 0));
  }

  // 4. 检查 gas 限制
  if (userOp.callGasLimit > request.maxGasLimit) {
    emit SponsorshipDenied(request.user, userOpHash, 'Gas limit exceeded');
    return ('', _packValidationData(true, 0, 0));
  }

  // 5. 检查 gas 价格
  uint256 gasPrice = userOp.maxFeePerGas;
  if (gasPrice > request.maxGasPrice) {
    emit SponsorshipDenied(request.user, userOpHash, 'Gas price exceeded');
    return ('', _packValidationData(true, 0, 0));
  }

  // 6. 检查用户配额
  if (!_checkUserQuota(request.user, maxCost)) {
    emit SponsorshipDenied(request.user, userOpHash, 'Quota exceeded');
    return ('', _packValidationData(true, 0, 0));
  }

  // 7. 更新 nonce
  nonces[request.user] = request.nonce;

  // 8. 记录赞助上下文
  bytes memory sponsorshipContext = abi.encode(request, maxCost, block.timestamp);

  emit OperationSponsored(request.user, userOpHash, 0, maxCost);

  return (sponsorshipContext, _packValidationData(false, request.validUntil, 0));
}
```

## 4. Nonce 管理策略

### 4.1 分层 Nonce 系统

```solidity
/**
 * @notice 分层 nonce 管理
 * @dev 支持并发操作和批量处理
 */
struct NonceManager {
    uint256 globalNonce;       // 全局 nonce
    mapping(bytes4 => uint256) selectorNonces;  // 按方法的 nonce
    mapping(uint256 => bool) usedNonces;        // 已使用的 nonce
    uint256 lastResetTime;     // 上次重置时间
}

mapping(address => NonceManager) public nonceManagers;

/**
 * @notice 获取下一个可用 nonce
 * @param user 用户地址
 * @param selector 方法选择器
 * @return nextNonce 下一个 nonce
 */
function getNextNonce(address user, bytes4 selector) external view returns (uint256 nextNonce) {
    NonceManager storage manager = nonceManagers[user];

    // 使用全局 nonce + 方法特定偏移
    uint256 selectorOffset = manager.selectorNonces[selector];
    nextNonce = manager.globalNonce + selectorOffset + 1;

    // 确保 nonce 未被使用
    while (manager.usedNonces[nextNonce]) {
        nextNonce++;
    }

    return nextNonce;
}

/**
 * @notice 消费 nonce
 * @param user 用户地址
 * @param nonce 要消费的 nonce
 * @param selector 方法选择器
 */
function consumeNonce(address user, uint256 nonce, bytes4 selector) internal {
    NonceManager storage manager = nonceManagers[user];

    require(!manager.usedNonces[nonce], "Nonce already used");
    require(nonce > manager.globalNonce, "Nonce too old");

    manager.usedNonces[nonce] = true;
    manager.selectorNonces[selector] = nonce - manager.globalNonce;

    // 更新全局 nonce（如果需要）
    if (nonce > manager.globalNonce + 100) {
        _cleanupOldNonces(user);
        manager.globalNonce = nonce - 50; // 保留一些缓冲
    }
}
```

### 4.2 Nonce 清理机制

```solidity
/**
 * @notice 清理过期的 nonce 记录
 * @param user 用户地址
 */
function _cleanupOldNonces(address user) internal {
  NonceManager storage manager = nonceManagers[user];
  uint256 cutoff = manager.globalNonce;

  // 清理过期的 nonce（这里简化处理，实际可能需要更复杂的逻辑）
  // 在实际实现中，可能需要使用链表或其他数据结构来高效管理

  emit NonceCleanup(user, cutoff, block.timestamp);
}
```

## 5. 签名缓存和优化

### 5.1 签名预生成

```typescript
/**
 * 为活跃用户预生成签名
 */
class SignaturePreGenerator {
  private preGeneratedSignatures = new Map<string, SponsorshipResponse[]>();

  async preGenerateSignatures(userAddress: string, operations: string[]) {
    const signatures: SponsorshipResponse[] = [];

    for (const operation of operations) {
      const request: SponsorshipRequestInput = {
        user: userAddress,
        target: MARKETPLACE_CONTRACT,
        selector: operation,
        estimatedGas: await estimateGasForOperation(operation),
        maxGasPrice: (await getCurrentGasPrice()) * 1.2, // 20% 缓冲
      };

      const signature = await generateSponsorshipSignature(request, SIGNER_PRIVATE_KEY);
      if (signature.success) {
        signatures.push(signature);
      }
    }

    this.preGeneratedSignatures.set(userAddress, signatures);
  }

  getPreGeneratedSignature(userAddress: string, operation: string): SponsorshipResponse | null {
    const signatures = this.preGeneratedSignatures.get(userAddress) || [];
    return signatures.find((sig) => sig.selector === operation) || null;
  }
}
```

### 5.2 批量签名优化

```solidity
/**
 * @notice 批量验证签名
 * @param requests 批量请求
 * @param signatures 对应签名
 * @return results 验证结果
 */
function batchVerifySignatures(
  SponsorshipRequest[] memory requests,
  bytes[] memory signatures
) external view returns (bool[] memory results) {
  require(requests.length == signatures.length, 'Array length mismatch');

  results = new bool[](requests.length);

  for (uint256 i = 0; i < requests.length; i++) {
    (bool isValid, ) = verifySignature(requests[i], signatures[i]);
    results[i] = isValid;
  }

  return results;
}
```

## 6. 安全考虑

### 6.1 签名重放防护

```solidity
/**
 * @notice 检查签名重放攻击
 */
function _checkReplayProtection(
  address user,
  uint256 nonce,
  bytes32 userOpHash
) internal view returns (bool) {
  // 检查 nonce 顺序
  if (nonce <= nonces[user]) {
    return false;
  }

  // 检查 UserOperation 哈希唯一性
  if (userOpHash != bytes32(0) && usedUserOpHashes[userOpHash]) {
    return false;
  }

  return true;
}
```

### 6.2 签名者密钥管理

```typescript
/**
 * 签名者密钥轮换机制
 */
class SignerKeyManager {
  private currentSigner: string;
  private backupSigners: string[];
  private keyRotationInterval = 7 * 24 * 60 * 60 * 1000; // 7天

  async rotateSignerKey() {
    const newSigner = await generateNewSignerKey();

    // 更新合约中的签名者地址
    await updateContractSigner(newSigner);

    // 备份旧密钥
    this.backupSigners.push(this.currentSigner);
    this.currentSigner = newSigner;

    // 清理过期备份
    if (this.backupSigners.length > 3) {
      this.backupSigners.shift();
    }
  }

  async emergencyKeyRevocation() {
    // 紧急情况下撤销所有密钥
    await pausePaymasterContract();
    await notifyAdministrators('Emergency key revocation triggered');
  }
}
```

## 7. 监控和日志

### 7.1 签名使用统计

```solidity
struct SignatureStats {
    uint256 totalGenerated;    // 总生成数
    uint256 totalUsed;         // 总使用数
    uint256 totalExpired;      // 总过期数
    uint256 totalInvalid;      // 总无效数
    mapping(address => uint256) userUsage;  // 用户使用统计
}

SignatureStats public signatureStats;

/**
 * @notice 记录签名使用情况
 */
function _recordSignatureUsage(address user, bool success, string memory reason) internal {
    if (success) {
        signatureStats.totalUsed++;
        signatureStats.userUsage[user]++;
    } else {
        signatureStats.totalInvalid++;
    }

    emit SignatureUsageRecorded(user, success, reason, block.timestamp);
}
```

### 7.2 异常检测和告警

```typescript
/**
 * 签名异常检测
 */
class SignatureAnomalyDetector {
  async detectAnomalies() {
    const stats = await getSignatureStats();

    // 检测异常高的失败率
    const failureRate = stats.totalInvalid / stats.totalGenerated;
    if (failureRate > 0.1) {
      // 10% 失败率阈值
      await sendAlert('High signature failure rate detected', { failureRate });
    }

    // 检测异常的用户行为
    for (const [user, usage] of Object.entries(stats.userUsage)) {
      if (usage > 100) {
        // 每日100次阈值
        await sendAlert('Suspicious user activity detected', { user, usage });
      }
    }
  }
}
```

---

此离线签名授权设计为 Paymaster 提供了安全、高效的授权机制，确保只有经过验证的操作才能获得 gas 费赞助。
