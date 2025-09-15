// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.28;

import {ERC1155} from '@openzeppelin/contracts/token/ERC1155/ERC1155.sol';

/**
 * @title TestERC1155
 * @notice 简化的可铸造 ERC1155（测试用）。
 */
contract TestERC1155 is ERC1155 {
  constructor() ERC1155('') {}

  /**
   * @notice 测试用铸造函数。
   * @param to 接收地址
   * @param id 代币 ID
   * @param amount 数量
   */
  function mint(address to, uint256 id, uint256 amount) external {
    _mint(to, id, amount, '');
  }
}
