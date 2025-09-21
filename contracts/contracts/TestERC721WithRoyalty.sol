// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import "@openzeppelin/contracts/interfaces/IERC2981.sol";
import "@openzeppelin/contracts/utils/introspection/ERC165.sol";

/**
 * @title TestERC721WithRoyalty
 * @notice 支持 ERC-2981 版税标准的测试 ERC721 合约
 */
contract TestERC721WithRoyalty is ERC721, IERC2981 {
    // 版税接收人
    address public royaltyRecipient;
    // 版税费率（基点，例如 500 = 5%）
    uint256 public royaltyRate;

    /**
     * @notice 构造函数
     * @param _royaltyRecipient 版税接收人地址
     * @param _royaltyRate 版税费率（基点）
     */
    constructor(address _royaltyRecipient, uint256 _royaltyRate) ERC721("TestNFTWithRoyalty", "TNFTR") {
        royaltyRecipient = _royaltyRecipient;
        royaltyRate = _royaltyRate;
    }

    /**
     * @notice 铸造 NFT
     * @param to 接收者地址
     * @param tokenId 代币 ID
     */
    function mint(address to, uint256 tokenId) external {
        _mint(to, tokenId);
    }

    /**
     * @notice 设置版税信息
     * @param _royaltyRecipient 新的版税接收人
     * @param _royaltyRate 新的版税费率
     */
    function setRoyalty(address _royaltyRecipient, uint256 _royaltyRate) external {
        royaltyRecipient = _royaltyRecipient;
        royaltyRate = _royaltyRate;
    }

    /**
     * @notice 实现 ERC-2981 版税信息查询
     * @param tokenId 代币 ID
     * @param salePrice 销售价格
     * @return receiver 版税接收人
     * @return royaltyAmount 版税金额
     */
    function royaltyInfo(
        uint256 tokenId,
        uint256 salePrice
    ) external view override returns (address receiver, uint256 royaltyAmount) {
        // 避免未使用变量警告
        tokenId;

        receiver = royaltyRecipient;
        royaltyAmount = (salePrice * royaltyRate) / 10000;
    }

    /**
     * @notice 检查接口支持
     * @param interfaceId 接口 ID
     * @return 是否支持该接口
     */
    function supportsInterface(bytes4 interfaceId) public view virtual override(ERC721, IERC165) returns (bool) {
        return interfaceId == type(IERC2981).interfaceId || super.supportsInterface(interfaceId);
    }
}
