// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.28;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {IERC1155} from "@openzeppelin/contracts/token/ERC1155/IERC1155.sol";
import {ERC721Holder} from "@openzeppelin/contracts/token/ERC721/utils/ERC721Holder.sol";
import {ERC1155Holder} from "@openzeppelin/contracts/token/ERC1155/utils/ERC1155Holder.sol";
import {IERC2981} from "@openzeppelin/contracts/interfaces/IERC2981.sol";
import {ERC165Checker} from "@openzeppelin/contracts/utils/introspection/ERC165Checker.sol";

/**
 * @title Marketplace (Day 5：平台费与版税)
 * @notice 支持托管式上架 ERC721 与 ERC1155，提供购买、取消上架与改价功能，
 *         集成 ERC-2981 版税标准和可配置的平台费。
 * @dev 继承 AccessControl 便于后续扩展平台角色；继承 ReentrancyGuard 防止重入；
 *      继承 ERC721Holder 与 ERC1155Holder 以接收 safeTransferFrom。
 *      结算顺序：买家支付 → 平台费 → 版税 → 卖家收益
 */
contract Marketplace is AccessControl, ReentrancyGuard, ERC721Holder, ERC1155Holder {
    // ============ Roles ============
    bytes32 public constant ADMIN_ROLE = DEFAULT_ADMIN_ROLE;

    // ============ Platform Fee ============
    /// @notice 平台费率，以基点表示（1 基点 = 0.01%，10000 基点 = 100%）
    uint256 public platformFeeRate = 250; // 默认 2.5%
    /// @notice 平台费接收地址
    address public platformFeeRecipient;
    /// @notice 最大平台费率（10%）
    uint256 public constant MAX_PLATFORM_FEE_RATE = 1000;

    // ============ Types ============
    struct Listing {
        address seller; // 出售方
        address asset; // NFT 合约地址
        uint256 tokenId; // 代币 ID（对 ERC1155 同样适用）
        uint256 amount; // 数量：ERC721=1，ERC1155>=1（剩余可售数量）
        uint256 price; // 单价（以 wei 为单位）；初期仅支持原生 ETH
        bool isERC1155; // 是否为 ERC1155
        bool active; // 是否有效（已上架且未成交/取消）
    }

    // ============ Storage ============
    uint256 public nextListingId = 1;
    mapping(uint256 => Listing) public listings;

    // ============ Events & Errors ============
    event Listed(
        uint256 indexed listingId,
        address indexed seller,
        address indexed asset,
        uint256 tokenId,
        uint256 amount,
        uint256 price,
        bool isERC1155
    );

    // 新增事件：购买/取消/改价
    event Purchased(
        uint256 indexed listingId,
        address indexed buyer,
        uint256 amount,
        uint256 totalPrice,
        uint256 platformFee,
        uint256 royaltyFee,
        uint256 sellerProceeds
    );
    event Cancelled(uint256 indexed listingId);
    event PriceUpdated(uint256 indexed listingId, uint256 oldPrice, uint256 newPrice);

    // 平台费相关事件
    event PlatformFeeUpdated(uint256 oldRate, uint256 newRate);
    event PlatformFeeRecipientUpdated(address oldRecipient, address newRecipient);

    // 错误
    error PriceZero();
    error AmountZero();
    error NotOwner();
    error InsufficientBalance();
    error NotActive();
    error NotSeller();
    error InvalidAmount();
    error ValueMismatch();
    error ETHTransferFailed();
    error InvalidFeeRate();
    error ZeroAddress();

    /**
     * @notice 构造函数，授予部署者管理员角色，设置平台费接收人。
     * @param _platformFeeRecipient 平台费接收地址
     */
    constructor(address _platformFeeRecipient) {
        if (_platformFeeRecipient == address(0)) revert ZeroAddress();
        _grantRole(ADMIN_ROLE, msg.sender);
        platformFeeRecipient = _platformFeeRecipient;
    }

    /**
     * @notice 获取指定上架信息。
     * @param listingId 上架 ID
     * @return info 上架详情
     */
    function getListing(uint256 listingId) external view returns (Listing memory info) {
        info = listings[listingId];
    }

    /**
     * @notice 计算购买费用分配：平台费、版税、卖家收益
     * @param asset NFT 合约地址
     * @param tokenId 代币 ID
     * @param totalPrice 总价格
     * @return platformFee 平台费
     * @return royaltyFee 版税费用
     * @return royaltyRecipient 版税接收人
     * @return sellerProceeds 卖家收益
     */
    function calculateFees(
        address asset,
        uint256 tokenId,
        uint256 totalPrice
    ) public view returns (uint256 platformFee, uint256 royaltyFee, address royaltyRecipient, uint256 sellerProceeds) {
        // 计算平台费
        platformFee = (totalPrice * platformFeeRate) / 10000;

        // 检查是否支持 ERC-2981 版税标准
        if (ERC165Checker.supportsInterface(asset, type(IERC2981).interfaceId)) {
            (royaltyRecipient, royaltyFee) = IERC2981(asset).royaltyInfo(tokenId, totalPrice);
        } else {
            royaltyFee = 0;
            royaltyRecipient = address(0);
        }

        // 确保总费用不超过总价格
        uint256 totalFees = platformFee + royaltyFee;
        if (totalFees > totalPrice) {
            // 按比例缩减费用
            uint256 scale = (totalPrice * 10000) / totalFees;
            platformFee = (platformFee * scale) / 10000;
            royaltyFee = (royaltyFee * scale) / 10000;
        }

        // 卖家收益 = 总价格 - 平台费 - 版税
        sellerProceeds = totalPrice - platformFee - royaltyFee;
    }

    /**
     * @notice 设置平台费率（仅管理员）
     * @param _platformFeeRate 新的平台费率（基点，最大 1000 = 10%）
     */
    function setPlatformFeeRate(uint256 _platformFeeRate) external onlyRole(ADMIN_ROLE) {
        if (_platformFeeRate > MAX_PLATFORM_FEE_RATE) revert InvalidFeeRate();

        uint256 oldRate = platformFeeRate;
        platformFeeRate = _platformFeeRate;

        emit PlatformFeeUpdated(oldRate, _platformFeeRate);
    }

    /**
     * @notice 设置平台费接收人（仅管理员）
     * @param _platformFeeRecipient 新的平台费接收地址
     */
    function setPlatformFeeRecipient(address _platformFeeRecipient) external onlyRole(ADMIN_ROLE) {
        if (_platformFeeRecipient == address(0)) revert ZeroAddress();

        address oldRecipient = platformFeeRecipient;
        platformFeeRecipient = _platformFeeRecipient;

        emit PlatformFeeRecipientUpdated(oldRecipient, _platformFeeRecipient);
    }

    /**
     * @notice 上架 ERC721：将 NFT 托管至本合约保管。
     * @dev 需要先对本合约进行 approve 或 setApprovalForAll。
     * @param nft ERC721 合约地址
     * @param tokenId 代币 ID
     * @param price 上架价格（wei），必须大于 0
     * @return listingId 生成的上架 ID
     */
    function listERC721(address nft, uint256 tokenId, uint256 price) external nonReentrant returns (uint256 listingId) {
        if (price == 0) revert PriceZero();

        IERC721 token = IERC721(nft);
        if (token.ownerOf(tokenId) != msg.sender) revert NotOwner();

        // 将 NFT 托管到市场合约（需要预授权）
        token.safeTransferFrom(msg.sender, address(this), tokenId);

        listingId = nextListingId++;
        listings[listingId] = Listing({
            seller: msg.sender,
            asset: nft,
            tokenId: tokenId,
            amount: 1,
            price: price,
            isERC1155: false,
            active: true
        });

        emit Listed(listingId, msg.sender, nft, tokenId, 1, price, false);
    }

    /**
     * @notice 上架 ERC1155：将 NFT 托管至本合约保管。
     * @dev 需要先对本合约进行 setApprovalForAll。
     * @param nft ERC1155 合约地址
     * @param tokenId 代币 ID
     * @param amount 上架数量，必须大于 0
     * @param price 单价（wei），必须大于 0
     * @return listingId 生成的上架 ID
     */
    function listERC1155(
        address nft,
        uint256 tokenId,
        uint256 amount,
        uint256 price
    ) external nonReentrant returns (uint256 listingId) {
        if (price == 0) revert PriceZero();
        if (amount == 0) revert AmountZero();

        IERC1155 token = IERC1155(nft);
        uint256 bal = token.balanceOf(msg.sender, tokenId);
        if (bal < amount) revert InsufficientBalance();

        // 将 ERC1155 托管到市场合约（需要预授权）
        token.safeTransferFrom(msg.sender, address(this), tokenId, amount, "");

        listingId = nextListingId++;
        listings[listingId] = Listing({
            seller: msg.sender,
            asset: nft,
            tokenId: tokenId,
            amount: amount,
            price: price,
            isERC1155: true,
            active: true
        });

        emit Listed(listingId, msg.sender, nft, tokenId, amount, price, true);
    }

    /**
     * @notice 购买指定 listing 的指定数量。
     * @dev 仅支持原生 ETH 支付；采用 Checks-Effects-Interactions，函数带 nonReentrant 保护。
     *      结算顺序：买家支付 → 平台费 → 版税 → 卖家收益
     * @param listingId 上架 ID
     * @param amount 购买数量；ERC721 必须为 1；ERC1155 必须 1..剩余
     */
    function buy(uint256 listingId, uint256 amount) external payable nonReentrant {
        Listing storage lst = listings[listingId];
        if (!lst.active) revert NotActive();

        if (lst.isERC1155) {
            if (amount == 0 || amount > lst.amount) revert InvalidAmount();
        } else {
            if (amount != 1) revert InvalidAmount();
        }

        uint256 totalPrice = lst.price * amount;
        if (msg.value != totalPrice) revert ValueMismatch();

        // 计算费用分配
        (uint256 platformFee, uint256 royaltyFee, address royaltyRecipient, uint256 sellerProceeds) = calculateFees(
            lst.asset,
            lst.tokenId,
            totalPrice
        );

        // Effects
        if (lst.isERC1155) {
            unchecked {
                lst.amount -= amount;
            }
            if (lst.amount == 0) lst.active = false;
        } else {
            lst.active = false;
        }

        // Interactions：先转移 NFT，再按顺序分配资金
        if (lst.isERC1155) {
            IERC1155(lst.asset).safeTransferFrom(address(this), msg.sender, lst.tokenId, amount, "");
        } else {
            IERC721(lst.asset).safeTransferFrom(address(this), msg.sender, lst.tokenId);
        }

        // 资金分配：平台费 → 版税 → 卖家收益
        // 1. 平台费
        if (platformFee > 0) {
            (bool platformOk, ) = payable(platformFeeRecipient).call{value: platformFee}("");
            if (!platformOk) revert ETHTransferFailed();
        }

        // 2. 版税
        if (royaltyFee > 0 && royaltyRecipient != address(0)) {
            (bool royaltyOk, ) = payable(royaltyRecipient).call{value: royaltyFee}("");
            if (!royaltyOk) revert ETHTransferFailed();
        }

        // 3. 卖家收益
        if (sellerProceeds > 0) {
            (bool sellerOk, ) = payable(lst.seller).call{value: sellerProceeds}("");
            if (!sellerOk) revert ETHTransferFailed();
        }

        emit Purchased(listingId, msg.sender, amount, totalPrice, platformFee, royaltyFee, sellerProceeds);
    }

    /**
     * @notice 卖家取消上架，取回托管中的 NFT。
     * @dev 仅允许 listing.seller 调用；状态变更在前，转移在后；nonReentrant 防重入。
     * @param listingId 上架 ID
     */
    function cancel(uint256 listingId) external nonReentrant {
        Listing storage lst = listings[listingId];
        if (!lst.active) revert NotActive();
        if (lst.seller != msg.sender) revert NotSeller();

        // Effects
        lst.active = false;
        uint256 remaining = lst.amount;

        // Interactions：将托管中的 NFT 归还给卖家
        if (lst.isERC1155) {
            IERC1155(lst.asset).safeTransferFrom(address(this), msg.sender, lst.tokenId, remaining, "");
        } else {
            IERC721(lst.asset).safeTransferFrom(address(this), msg.sender, lst.tokenId);
        }

        emit Cancelled(listingId);
    }

    /**
     * @notice 卖家修改 listing 单价。
     * @dev 仅 active 的 listing 可改价；新价格必须 > 0。
     * @param listingId 上架 ID
     * @param newPrice 新的单价（wei）
     */
    function updatePrice(uint256 listingId, uint256 newPrice) external {
        if (newPrice == 0) revert PriceZero();

        Listing storage lst = listings[listingId];
        if (!lst.active) revert NotActive();
        if (lst.seller != msg.sender) revert NotSeller();

        uint256 old = lst.price;
        lst.price = newPrice;

        emit PriceUpdated(listingId, old, newPrice);
    }

    /**
     * @notice 获取当前平台费率
     * @return 平台费率（基点）
     */
    function getPlatformFeeRate() external view returns (uint256) {
        return platformFeeRate;
    }

    /**
     * @notice 获取平台费接收人地址
     * @return 平台费接收人地址
     */
    function getPlatformFeeRecipient() external view returns (address) {
        return platformFeeRecipient;
    }

    /**
     * @notice 获取最大平台费率限制
     * @return 最大平台费率（基点）
     */
    function getMaxPlatformFeeRate() external pure returns (uint256) {
        return MAX_PLATFORM_FEE_RATE;
    }

    /**
     * @inheritdoc AccessControl
     */
    function supportsInterface(bytes4 interfaceId) public view override(AccessControl, ERC1155Holder) returns (bool) {
        return super.supportsInterface(interfaceId);
    }
}
