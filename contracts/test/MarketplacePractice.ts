import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { network } from 'hardhat';

/**
 * Marketplace Practice 测试
 * 目标：从 0 开始，手把手写出两个可运行的测试用例（成功路径 + 失败路径）
 * - 用 AAA（Arrange-Act-Assert）组织代码：准备 -> 执行 -> 断言
 * - 统一使用 viem 的“具名字段”读取 struct（例如 info.active），避免数组下标
 * - 金额与数量均使用 BigInt（带 n 后缀）
 */
describe('Marketplace (Practice)', async function () {
  // 连接 hardhat-viem，拿到公共客户端与3个测试钱包
  const { viem } = await network.connect();
  const publicClient = await viem.getPublicClient();
  const [seller, buyer, other] = await viem.getWalletClients();
  const sellerAddr = seller.account!.address as `0x${string}`;
  const buyerAddr = buyer.account!.address as `0x${string}`;

  /**
   * 工具函数：读取并返回 listing 的核心字段
   * - 纯读取，不会修改链上状态
   * - 便于在断言中使用，减少重复代码
   */
  async function getLiteListing(market: any, id: bigint) {
    const l = await market.read.getListing([id]);
    return {
      active: l.active,
      amount: l.amount,
      price: l.price,
      seller: l.seller,
      token: l.token,
      tokenId: l.tokenId,
      standard: l.standard,
    };
  }

  /**
   * 用例一（成功路径）：从 0 开始，完成一次 ERC721 的上架与购买
   * 步骤（AAA）：
   * Arrange
   *  1) 部署合约实例 Marketplace 与 TestERC721
   *  2) mint 一个 tokenId 给卖家
   *  3) 卖家授权 Marketplace 进行转移（setApprovalForAll）
   *  4) 读取 nextListingId，并以上述 tokenId 和价格进行上架
   * Act
   *  5) 买家以精确 value 调用 buy 完成购买
   * Assert
   *  6) NFT 所有者应变为买家
   *  7) listing 应为非激活（inactive）
   *  8) 市场合约不应留存 ETH（立即转给卖家）
   */
  it('practice: list and buy one ERC721 successfully', async function () {
    // Arrange
    const market = await viem.deployContract('Marketplace');
    const erc721 = await viem.deployContract('TestERC721');

    const tokenId = 1001n;
    const price = 100n;

    // mint 给卖家
    await erc721.write.mint([sellerAddr, tokenId], { account: seller.account });
    // 授权 marketplace 可以转移卖家的 NFT
    await erc721.write.setApprovalForAll([market.address, true], { account: seller.account });

    // 获取下一个 listingId 并上架
    const nextId = await market.read.nextListingId();
    await market.write.listERC721([erc721.address, tokenId, price], { account: seller.account });

    // Act：买家用精确 value 购买 1 份 ERC721
    await market.write.buy([nextId, 1n], { account: buyer.account, value: price });

    // Assert
    // 1) 所有者应为买家
    const newOwner = await erc721.read.ownerOf([tokenId]);
    assert.equal(newOwner.toLowerCase(), buyerAddr.toLowerCase());

    // 2) listing 应为 inactive
    const info = await getLiteListing(market, nextId);
    assert.equal(info.active, false);

    // 3) 市场合约不应留存 ETH
    const marketBal = await publicClient.getBalance({ address: market.address as `0x${string}` });
    assert.equal(marketBal, 0n);
  });

  /**
   * 用例二（失败路径 + 状态回退）：ERC1155 取消上架后，买家无法再购买
   * 步骤（AAA）：
   * Arrange
   *  1) 部署 Marketplace 与 TestERC1155
   *  2) mint 3 份同一 tokenId 给卖家
   *  3) 卖家授权 Marketplace 并以上架 3 份，设定单价 price
   * Act
   *  4) 卖家调用 cancel 取消上架
   * Assert
   *  5) listing 应变为 inactive
   *  6) 市场合约不再持有该 tokenId（balanceOf(market, id) === 0）
   *  7) 卖家再次拥有 3 份（balanceOf(seller, id) === 3）
   *  8) 买家尝试购买应当 revert
   */
  it('practice: cancel ERC1155 listing and disallow further buys', async function () {
    // Arrange
    const market = await viem.deployContract('Marketplace');
    const erc1155 = await viem.deployContract('TestERC1155');

    const tokenId = 5001n;
    const amount = 3n;
    const price = 10n;

    // mint 3 份给卖家
    await erc1155.write.mint([sellerAddr, tokenId, amount], { account: seller.account });
    // 授权 marketplace
    await erc1155.write.setApprovalForAll([market.address, true], { account: seller.account });

    // 上架 3 份 ERC1155
    const nextId = await market.read.nextListingId();
    await market.write.listERC1155([erc1155.address, tokenId, amount, price], {
      account: seller.account,
    });

    // Act：卖家取消上架
    await market.write.cancel([nextId], { account: seller.account });

    // Assert
    // 1) listing inactive
    const info = await getLiteListing(market, nextId);
    assert.equal(info.active, false);

    // 2) 市场不再持有该 tokenId
    const balMarket = await erc1155.read.balanceOf([market.address as `0x${string}`, tokenId]);
    assert.equal(balMarket, 0n);

    // 3) 卖家重新持有 3 份
    const balSeller = await erc1155.read.balanceOf([sellerAddr, tokenId]);
    assert.equal(balSeller, amount);

    // 4) 买家尝试购买应当 revert（inactive）
    await assert.rejects(async () => {
      await market.write.buy([nextId, 1n], { account: buyer.account, value: price });
    });
  });
});
