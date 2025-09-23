// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

// OpenZeppelin
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {MessageHashUtils} from "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";

// ERC-4337
import {IEntryPoint} from "@account-abstraction/contracts/interfaces/IEntryPoint.sol";
import {IPaymaster} from "@account-abstraction/contracts/interfaces/IPaymaster.sol";
import {PackedUserOperation} from "@account-abstraction/contracts/interfaces/PackedUserOperation.sol";

/**
 * @title VerifyingPaymaster
 * @notice 基于签名验证与额度控制的 Verifying Paymaster（ERC-4337）
 * @dev 实现 IPaymaster 接口；为 Marketplace 指定方法提供赞助能力
 */
contract VerifyingPaymaster is IPaymaster, Ownable, Pausable, ReentrancyGuard {
    using ECDSA for bytes32;
    using MessageHashUtils for bytes32;

    // ==========================
    //          Structs
    // ==========================

    /**
     * @notice 用户配额信息（简化版本）
     */
    struct UserQuota {
        uint256 dailyLimit; // 每日限额（以 wei 计）
        uint256 dailyUsed; // 今日已使用（wei）
        uint256 lastResetDay; // 上次日重置的 UTC 天编号（或 timestamp/86400）
        bool isActive; // 是否激活（关闭则不能赞助）
        bool isWhitelisted; // 是否白名单（可用于提升默认额度）
    }

    /**
     * @notice 赞助请求（由后端签名授权）
     */
    struct SponsorshipRequest {
        address user; // 用户地址（用于配额、白名单）
        address target; // 目标合约（应为 Marketplace 地址）
        bytes4 selector; // 方法选择器（仅允许指定方法）
        uint256 maxGasLimit; // 单次操作最大 gas 限制
        uint256 validUntil; // 有效期（时间戳）
        uint256 nonce; // 防重放 nonce（按 user+selector 计）
    }

    /**
     * @notice 方法配置
     */
    struct MethodConfig {
        bool isSupported; // 是否支持
        uint256 maxGasLimit; // 允许的最大 gas 限制
        bool requiresWhitelist; // 是否要求用户在白名单
    }

    /**
     * @notice postOp 上下文
     */
    struct ContextData {
        address user;
        bytes32 userOpHash;
        uint256 maxCost;
    }

    // ==========================
    //          Events
    // ==========================

    /// @notice 操作被赞助
    event OperationSponsored(address indexed user, bytes32 indexed userOpHash, uint256 actualGasCost, uint256 maxCost);

    /// @notice 赞助被拒绝
    event SponsorshipDenied(address indexed user, bytes32 indexed userOpHash, string reason);

    /// @notice 签名者更新
    event SignerUpdated(address indexed oldSigner, address indexed newSigner);

    /// @notice 用户配额更新
    event QuotaUpdated(address indexed user, uint256 oldLimit, uint256 newLimit, bool isWhitelisted);

    // ==========================
    //       State & Config
    // ==========================

    IEntryPoint public immutable entryPoint; // EntryPoint 地址
    address public immutable marketplace; // 被赞助的目标合约（Marketplace）

    address public signer; // 后端签名地址

    // 默认额度（可按白名单提升）
    uint256 public defaultDailyLimit = 0.01 ether;
    uint256 public whitelistDailyLimit = 0.1 ether;

    // 方法支持与配置
    mapping(bytes4 => MethodConfig) public methodConfigs;

    // 用户配额
    mapping(address => UserQuota) public userQuotas;

    // user+selector 级别 nonce（用于签名防重放）
    mapping(address => mapping(bytes4 => uint256)) public nonces;

    // 统计
    uint256 public totalSponsoredOperations;
    uint256 public totalGasCostSponsored;

    // ==========================
    //        Constructor
    // ==========================

    /**
     * @param _entryPoint EntryPoint 地址
     * @param _marketplace Marketplace 合约地址
     * @param _signer 后端授权签名地址
     */
    constructor(IEntryPoint _entryPoint, address _marketplace, address _signer) Ownable(msg.sender) {
        require(address(_entryPoint) != address(0) && _marketplace != address(0) && _signer != address(0), "zero addr");
        entryPoint = _entryPoint;
        marketplace = _marketplace;
        signer = _signer;

        // 预置支持的方法（与 docs 一致）
        _setSupported(bytes4(keccak256("listERC721(address,uint256,uint256)")), true, 500_000, false);
        _setSupported(bytes4(keccak256("listERC1155(address,uint256,uint256,uint256)")), true, 700_000, false);
        _setSupported(bytes4(keccak256("buy(uint256,uint256)")), true, 700_000, false);
        _setSupported(bytes4(keccak256("cancel(uint256)")), true, 300_000, false);
        _setSupported(bytes4(keccak256("updatePrice(uint256,uint256)")), true, 300_000, false);
    }

    // ==========================
    //         Modifiers
    // ==========================

    modifier onlyEntryPoint() {
        require(msg.sender == address(entryPoint), "only EntryPoint");
        _;
    }

    // ==========================
    //      Admin Management
    // ==========================

    /**
     * @notice 设置签名者地址
     * @param newSigner 新签名者
     */
    function setSigner(address newSigner) external onlyOwner {
        require(newSigner != address(0), "zero address");
        address old = signer;
        signer = newSigner;
        emit SignerUpdated(old, newSigner);
    }

    /**
     * @notice 设置用户配额与白名单标记
     * @param user 用户地址
     * @param dailyLimit 每日额度
     * @param isWhitelisted 是否白名单
     */
    function setUserQuota(address user, uint256 dailyLimit, bool isWhitelisted) external onlyOwner {
        require(user != address(0), "zero user");
        UserQuota storage q = userQuotas[user];
        uint256 old = q.dailyLimit;
        q.dailyLimit = dailyLimit;
        q.isActive = dailyLimit > 0;
        q.isWhitelisted = isWhitelisted;
        emit QuotaUpdated(user, old, dailyLimit, isWhitelisted);
    }

    /**
     * @notice 设置方法配置
     * @param selector 方法选择器
     * @param isSupported 是否支持
     * @param maxGasLimit 允许的最大 gas 限制
     * @param requiresWhitelist 是否需要白名单
     */
    function setMethodConfig(
        bytes4 selector,
        bool isSupported,
        uint256 maxGasLimit,
        bool requiresWhitelist
    ) external onlyOwner {
        _setSupported(selector, isSupported, maxGasLimit, requiresWhitelist);
    }

    function _setSupported(bytes4 selector, bool supported, uint256 maxGasLimit, bool requiresWhitelist) internal {
        methodConfigs[selector] = MethodConfig({
            isSupported: supported,
            maxGasLimit: maxGasLimit,
            requiresWhitelist: requiresWhitelist
        });
    }

    // ==========================
    //        View Helpers
    // ==========================

    /**
     * @notice 检查方法是否支持
     */
    function isMethodSupported(bytes4 selector) external view returns (bool) {
        return methodConfigs[selector].isSupported;
    }

    /**
     * @notice 获取用户配额信息
     */
    function getUserQuota(address user) external view returns (UserQuota memory quota) {
        quota = userQuotas[user];

        // 若未初始化，根据默认值推导
        if (quota.dailyLimit == 0 && !quota.isActive) {
            bool isWL = quota.isWhitelisted; // false by default
            quota = UserQuota({
                dailyLimit: isWL ? whitelistDailyLimit : defaultDailyLimit,
                dailyUsed: 0,
                lastResetDay: _currentDay(),
                isActive: true,
                isWhitelisted: isWL
            });
        }
    }

    /**
     * @notice 检查是否有足够配额
     * @param user 用户地址
     * @param amount 需要的金额（wei）
     * @return hasQuota 是否足够
     * @return quotaType 描述（"day"）
     */
    function checkQuota(address user, uint256 amount) external view returns (bool hasQuota, string memory quotaType) {
        UserQuota memory q = _snapshotQuota(user);
        quotaType = "day";
        if (!q.isActive) return (false, quotaType);
        if (q.dailyUsed + amount > q.dailyLimit) return (false, quotaType);
        return (true, quotaType);
    }

    /**
     * @notice 获取用户下一个可用 nonce（按 selector 维度）
     */
    function getNextNonce(address user, bytes4 selector) external view returns (uint256 nextNonce) {
        return nonces[user][selector];
    }

    /**
     * @notice 计算赞助请求的 Digest（供前端/测试签名使用）
     */
    function calcDigest(SponsorshipRequest memory request) public pure returns (bytes32) {
        return
            keccak256(
                abi.encode(
                    request.user,
                    request.target,
                    request.selector,
                    request.maxGasLimit,
                    request.validUntil,
                    request.nonce
                )
            );
    }

    /**
     * @notice 验证授权签名与有效期、nonce 等（只读）
     * @return isValid 是否有效
     * @return reason 失败原因
     */
    function verifySignature(
        SponsorshipRequest memory request,
        bytes memory signature
    ) public view returns (bool isValid, string memory reason) {
        // 1) 有效期检查
        if (request.validUntil < block.timestamp) {
            return (false, "signature expired");
        }

        // 2) 目标与方法检查
        if (request.target != marketplace) {
            return (false, "unsupported target");
        }
        MethodConfig memory mc = methodConfigs[request.selector];
        if (!mc.isSupported) {
            return (false, "unsupported method");
        }

        // 3) nonce 检查（只读验证不递增）
        if (request.nonce != nonces[request.user][request.selector]) {
            return (false, "invalid nonce");
        }

        // 4) ECDSA 恢复签名者
        bytes32 digest = calcDigest(request);
        address recovered = ECDSA.recover(MessageHashUtils.toEthSignedMessageHash(digest), signature);
        if (recovered != signer) {
            return (false, "bad signature");
        }

        // 5) 白名单需求
        if (mc.requiresWhitelist) {
            UserQuota memory q = userQuotas[request.user];
            if (!q.isWhitelisted) return (false, "whitelist required");
        }

        return (true, "");
    }

    // ==========================
    //   IPaymaster: validation
    // ==========================

    /**
     * @notice 验证 UserOperation 的 Paymaster 数据
     * @dev 按本地编码解码 paymasterAndData：abi.encode(SponsorshipRequest, signature)
     */
    function validatePaymasterUserOp(
        PackedUserOperation calldata userOp,
        bytes32 userOpHash,
        uint256 maxCost
    ) external override onlyEntryPoint returns (bytes memory context, uint256 validationData) {
        // 解码 paymasterAndData
        (SponsorshipRequest memory req, bytes memory sig) = abi.decode(
            userOp.paymasterAndData[20:],
            (SponsorshipRequest, bytes)
        );

        // 基础校验
        (bool ok, string memory reason) = verifySignature(req, sig);
        if (!ok) {
            emit SponsorshipDenied(req.user, userOpHash, reason);
            // 非零表示失败，返回 signature validation error（按照 4337 的编码，可简化为 type(uint256).max）
            return (bytes(""), type(uint256).max);
        }

        // gas 限制与配额快照检查（使用 maxCost 作为成本上界）
        MethodConfig memory mc = methodConfigs[req.selector];
        require(req.maxGasLimit <= mc.maxGasLimit, "gas limit too high");

        UserQuota memory q = _snapshotQuota(req.user);
        require(q.isActive, "quota inactive");
        require(q.dailyUsed + maxCost <= q.dailyLimit, "quota exceeded");

        // 通过：递增 nonce（防重放）
        nonces[req.user][req.selector] = req.nonce + 1;

        // 返回上下文供 postOp 使用
        context = abi.encode(ContextData({user: req.user, userOpHash: userOpHash, maxCost: maxCost}));
        validationData = 0; // 0 表示通过
    }

    // ==========================
    //     IPaymaster: postOp
    // ==========================

    /**
     * @notice 操作执行后的回调，更新配额与统计
     */
    function postOp(
        IPaymaster.PostOpMode /*mode*/,
        bytes calldata context,
        uint256 actualGasCost,
        uint256 /*actualUserOpFeePerGas*/
    ) external override onlyEntryPoint {
        ContextData memory ctx = abi.decode(context, (ContextData));

        // 更新配额（以实际成本计）
        UserQuota storage q = userQuotas[ctx.user];
        _maybeReset(q);
        q.dailyUsed += actualGasCost;

        // 统计
        totalSponsoredOperations += 1;
        totalGasCostSponsored += actualGasCost;

        emit OperationSponsored(ctx.user, ctx.userOpHash, actualGasCost, ctx.maxCost);
    }

    // ==========================
    //          Utils
    // ==========================

    function _snapshotQuota(address user) internal view returns (UserQuota memory q) {
        q = userQuotas[user];
        if (q.dailyLimit == 0 && !q.isActive) {
            // 使用默认额度
            bool isWL = q.isWhitelisted;
            q.dailyLimit = isWL ? whitelistDailyLimit : defaultDailyLimit;
            q.dailyUsed = 0;
            q.lastResetDay = _currentDay();
            q.isActive = true;
            q.isWhitelisted = isWL;
        } else {
            // 拷贝后进行重置模拟（不影响存储）
            uint256 curDay = _currentDay();
            if (q.lastResetDay != curDay) {
                q.dailyUsed = 0;
                q.lastResetDay = curDay;
            }
        }
    }

    function _maybeReset(UserQuota storage q) internal {
        uint256 curDay = _currentDay();
        if (q.lastResetDay != curDay) {
            q.dailyUsed = 0;
            q.lastResetDay = curDay;
        }
    }

    function _currentDay() internal view returns (uint256) {
        return block.timestamp / 1 days;
    }

    // ==========================
    //   Helpers for test usage
    // ==========================

    function selector_listERC721() external pure returns (bytes4) {
        return bytes4(keccak256("listERC721(address,uint256,uint256)"));
    }

    function selector_listERC1155() external pure returns (bytes4) {
        return bytes4(keccak256("listERC1155(address,uint256,uint256,uint256)"));
    }

    function selector_buy() external pure returns (bytes4) {
        return bytes4(keccak256("buy(uint256,uint256)"));
    }

    function selector_cancel() external pure returns (bytes4) {
        return bytes4(keccak256("cancel(uint256)"));
    }

    function selector_updatePrice() external pure returns (bytes4) {
        return bytes4(keccak256("updatePrice(uint256,uint256)"));
    }
}
