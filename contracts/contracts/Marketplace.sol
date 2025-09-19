// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.28;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {IERC1155} from "@openzeppelin/contracts/token/ERC1155/IERC1155.sol";
import {ERC721Holder} from "@openzeppelin/contracts/token/ERC721/utils/ERC721Holder.sol";
import {ERC1155Holder} from "@openzeppelin/contracts/token/ERC1155/utils/ERC1155Holder.sol";

/**
 * @title Marketplace (Day 4：购/撤/改价)
 * @notice 支持托管式上架 ERC721 与 ERC1155，并提供购买、取消上架与改价功能。
 * @dev 继承 AccessControl 便于后续扩展平台角色；继承 ReentrancyGuard 防止重入；
 *      继承 ERC721Holder 与 ERC1155Holder 以接收 safeTransferFrom。
 */
contract Marketplace is AccessControl, ReentrancyGuard, ERC721Holder, ERC1155Holder {
    // ============ Roles ============
    bytes32 public constant ADMIN_ROLE = DEFAULT_ADMIN_ROLE;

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
    event Purchased(uint256 indexed listingId, address indexed buyer, uint256 amount, uint256 totalPrice);
    event Cancelled(uint256 indexed listingId);
    event PriceUpdated(uint256 indexed listingId, uint256 oldPrice, uint256 newPrice);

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

    /**
     * @notice 构造函数，授予部署者管理员角色。
     */
    constructor() {
        _grantRole(ADMIN_ROLE, msg.sender);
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

        uint256 total = lst.price * amount;
        if (msg.value != total) revert ValueMismatch();

        // Effects
        if (lst.isERC1155) {
            unchecked {
                lst.amount -= amount;
            }
            if (lst.amount == 0) lst.active = false;
        } else {
            lst.active = false;
        }

        // Interactions：先转移 NFT，再将款项转给卖家；任一步失败都会整体回滚
        if (lst.isERC1155) {
            IERC1155(lst.asset).safeTransferFrom(address(this), msg.sender, lst.tokenId, amount, "");
        } else {
            IERC721(lst.asset).safeTransferFrom(address(this), msg.sender, lst.tokenId);
        }

        (bool ok, ) = payable(lst.seller).call{value: total}("");
        if (!ok) revert ETHTransferFailed();

        emit Purchased(listingId, msg.sender, amount, total);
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
     * @inheritdoc AccessControl
     */
    function supportsInterface(bytes4 interfaceId) public view override(AccessControl, ERC1155Holder) returns (bool) {
        return super.supportsInterface(interfaceId);
    }
}
