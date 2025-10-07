// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.28;

import "@openzeppelin/contracts/token/ERC721/extensions/ERC721URIStorage.sol";

/**
 * @title TestERC721
 * @notice 简化的可铸造 ERC721（测试用）。
 */
contract TestERC721 is ERC721URIStorage {
    constructor() ERC721("Test721", "T721") {}

    /**
     * @notice 测试用铸造函数。
     * @param to 接收地址
     * @param tokenId 代币 ID
     */
    function mint(address to, uint256 tokenId) external {
        _mint(to, tokenId);
    }

    function mintWithURI(address to, uint256 tokenId, string memory uri) external {
        _mint(to, tokenId);
        _setTokenURI(tokenId, uri);
    }

    function setTokenURI(uint256 tokenId, string memory uri) external {
        address owner = ownerOf(tokenId);
        require(
            msg.sender == owner || getApproved(tokenId) == msg.sender || isApprovedForAll(owner, msg.sender),
            "Not owner nor approved"
        );
        _setTokenURI(tokenId, uri);
    }
}
