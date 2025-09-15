// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.28;

import {ERC721} from '@openzeppelin/contracts/token/ERC721/ERC721.sol';

/**
 * @title TestERC721
 * @notice 简化的可铸造 ERC721（测试用）。
 */
contract TestERC721 is ERC721 {
  constructor() ERC721('Test721', 'T721') {}

  /**
   * @notice 测试用铸造函数。
   * @param to 接收地址
   * @param tokenId 代币 ID
   */
  function mint(address to, uint256 tokenId) external {
    _mint(to, tokenId);
  }
}
