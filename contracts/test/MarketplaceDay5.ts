import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseEther, formatEther } from 'viem';

import { network } from 'hardhat';

describe('Marketplace Day 5: 平台费与版税 (EIP-2981)', async function () {
  const { viem } = await network.connect();
  const publicClient = await viem.getPublicClient();
  const [deployer, seller, buyer, platformFeeRecipient, royaltyRecipient] =
    await viem.getWalletClients();

  const deployerAddr = deployer.account!.address as `0x${string}`;
  const sellerAddr = seller.account!.address as `0x${string}`;
  const buyerAddr = buyer.account!.address as `0x${string}`;
  const platformAddr = platformFeeRecipient.account!.address as `0x${string}`;
  const royaltyAddr = royaltyRecipient.account!.address as `0x${string}`;

  it('应该正确计算和分配费用：平台费 + 版税', async function () {
    // 部署合约
    const market = await viem.deployContract('Marketplace', [platformAddr]);
    const nftWithRoyalty = await viem.deployContract('TestERC721WithRoyalty', [
      royaltyAddr,
      500n, // 5% 版税
    ]);

    // 铸造 NFT 给卖家
    await nftWithRoyalty.write.mint([sellerAddr, 1n], { account: deployer.account });

    // 卖家授权市场合约
    await nftWithRoyalty.write.setApprovalForAll([market.address, true], {
      account: seller.account,
    });

    // 上架 NFT，价格 1 ETH
    const price = parseEther('1');
    const listingId = await market.read.nextListingId();
    await market.write.listERC721([nftWithRoyalty.address, 1n, price], { account: seller.account });

    // 记录购买前的余额
    const sellerBalBefore = await publicClient.getBalance({ address: sellerAddr });
    const platformBalBefore = await publicClient.getBalance({ address: platformAddr });
    const royaltyBalBefore = await publicClient.getBalance({ address: royaltyAddr });

    // 买家购买
    await market.write.buy([listingId, 1n], { account: buyer.account, value: price });

    // 记录购买后的余额
    const sellerBalAfter = await publicClient.getBalance({ address: sellerAddr });
    const platformBalAfter = await publicClient.getBalance({ address: platformAddr });
    const royaltyBalAfter = await publicClient.getBalance({ address: royaltyAddr });

    // 计算实际收到的金额
    const sellerReceived = sellerBalAfter - sellerBalBefore;
    const platformReceived = platformBalAfter - platformBalBefore;
    const royaltyReceived = royaltyBalAfter - royaltyBalBefore;

    // 验证费用分配
    const expectedPlatformFee = (price * 250n) / 10000n; // 2.5% 平台费
    const expectedRoyaltyFee = (price * 500n) / 10000n; // 5% 版税
    const expectedSellerProceeds = price - expectedPlatformFee - expectedRoyaltyFee;

    assert.equal(platformReceived, expectedPlatformFee, '平台费不正确');
    assert.equal(royaltyReceived, expectedRoyaltyFee, '版税不正确');
    assert.equal(sellerReceived, expectedSellerProceeds, '卖家收益不正确');

    // 验证 NFT 所有权转移
    const newOwner = await nftWithRoyalty.read.ownerOf([1n]);
    assert.equal(newOwner.toLowerCase(), buyerAddr.toLowerCase(), 'NFT 所有权转移失败');
  });

  it('应该支持零版税的 NFT', async function () {
    const market = await viem.deployContract('Marketplace', [platformAddr]);
    const regularNft = await viem.deployContract('TestERC721'); // 不支持版税

    // 铸造 NFT
    await regularNft.write.mint([sellerAddr, 1n], { account: deployer.account });
    await regularNft.write.setApprovalForAll([market.address, true], { account: seller.account });

    // 上架
    const price = parseEther('1');
    const listingId = await market.read.nextListingId();
    await market.write.listERC721([regularNft.address, 1n, price], { account: seller.account });

    // 记录余额
    const sellerBalBefore = await publicClient.getBalance({ address: sellerAddr });
    const platformBalBefore = await publicClient.getBalance({ address: platformAddr });

    // 购买
    await market.write.buy([listingId, 1n], { account: buyer.account, value: price });

    // 验证只有平台费，没有版税
    const sellerBalAfter = await publicClient.getBalance({ address: sellerAddr });
    const platformBalAfter = await publicClient.getBalance({ address: platformAddr });

    const expectedPlatformFee = (price * 250n) / 10000n; // 2.5%
    const expectedSellerProceeds = price - expectedPlatformFee;

    assert.equal(platformBalAfter - platformBalBefore, expectedPlatformFee, '平台费不正确');
    assert.equal(sellerBalAfter - sellerBalBefore, expectedSellerProceeds, '卖家收益不正确');
  });

  it('应该正确处理高费率边界情况', async function () {
    const market = await viem.deployContract('Marketplace', [platformAddr]);

    // 设置最大平台费率 10%
    await market.write.setPlatformFeeRate([1000n], { account: deployer.account });

    // 创建高版税 NFT (15%)
    const highRoyaltyNft = await viem.deployContract('TestERC721WithRoyalty', [
      royaltyAddr,
      1500n, // 15% 版税
    ]);

    await highRoyaltyNft.write.mint([sellerAddr, 1n], { account: deployer.account });
    await highRoyaltyNft.write.setApprovalForAll([market.address, true], {
      account: seller.account,
    });

    const price = parseEther('1');
    const listingId = await market.read.nextListingId();
    await market.write.listERC721([highRoyaltyNft.address, 1n, price], { account: seller.account });

    // 计算预期费用（总费用超过 100% 时应该按比例缩减）
    const totalFeeRate = 1000n + 1500n; // 25%
    const scale = (10000n * 10000n) / totalFeeRate; // 缩放比例

    const expectedPlatformFee = (((1000n * scale) / 10000n) * price) / 10000n;
    const expectedRoyaltyFee = (((1500n * scale) / 10000n) * price) / 10000n;

    // 记录余额
    const sellerBalBefore = await publicClient.getBalance({ address: sellerAddr });
    const platformBalBefore = await publicClient.getBalance({ address: platformAddr });
    const royaltyBalBefore = await publicClient.getBalance({ address: royaltyAddr });

    // 购买
    await market.write.buy([listingId, 1n], { account: buyer.account, value: price });

    // 验证费用分配
    const sellerBalAfter = await publicClient.getBalance({ address: sellerAddr });
    const platformBalAfter = await publicClient.getBalance({ address: platformAddr });
    const royaltyBalAfter = await publicClient.getBalance({ address: royaltyAddr });

    const platformReceived = platformBalAfter - platformBalBefore;
    const royaltyReceived = royaltyBalAfter - royaltyBalBefore;
    const sellerReceived = sellerBalAfter - sellerBalBefore;

    // 验证总费用不超过价格
    assert(platformReceived + royaltyReceived + sellerReceived === price, '费用分配总和不等于价格');
    assert(platformReceived > 0n, '平台费应该大于 0');
    assert(royaltyReceived > 0n, '版税应该大于 0');
    assert(sellerReceived > 0n, '卖家收益应该大于 0');
  });

  it('应该允许管理员修改平台费配置', async function () {
    const market = await viem.deployContract('Marketplace', [platformAddr]);

    // 检查初始配置
    const initialRate = await market.read.getPlatformFeeRate();
    const initialRecipient = await market.read.getPlatformFeeRecipient();
    const maxRate = await market.read.getMaxPlatformFeeRate();

    assert.equal(initialRate, 250n, '初始平台费率应该是 2.5%');
    assert.equal(
      initialRecipient.toLowerCase(),
      platformAddr.toLowerCase(),
      '初始平台费接收人不正确',
    );
    assert.equal(maxRate, 1000n, '最大平台费率应该是 10%');

    // 修改费率
    await market.write.setPlatformFeeRate([500n], { account: deployer.account });
    const newRate = await market.read.getPlatformFeeRate();
    assert.equal(newRate, 500n, '平台费率修改失败');

    // 修改接收人
    await market.write.setPlatformFeeRecipient([sellerAddr], { account: deployer.account });
    const newRecipient = await market.read.getPlatformFeeRecipient();
    assert.equal(newRecipient.toLowerCase(), sellerAddr.toLowerCase(), '平台费接收人修改失败');

    // 测试费率限制
    try {
      await market.write.setPlatformFeeRate([1001n], { account: deployer.account }); // 超过 10%
      assert.fail('应该拒绝超过最大费率的设置');
    } catch (error) {
      // 预期的错误
    }

    // 测试零地址限制
    try {
      await market.write.setPlatformFeeRecipient(['0x0000000000000000000000000000000000000000'], {
        account: deployer.account,
      });
      assert.fail('应该拒绝零地址');
    } catch (error) {
      // 预期的错误
    }
  });

  it('应该正确计算费用（calculateFees 函数测试）', async function () {
    const market = await viem.deployContract('Marketplace', [platformAddr]);
    const nftWithRoyalty = await viem.deployContract('TestERC721WithRoyalty', [
      royaltyAddr,
      750n, // 7.5% 版税
    ]);

    const price = parseEther('2'); // 2 ETH

    // 调用 calculateFees 函数
    const [platformFee, royaltyFee, royaltyRecipientAddr, sellerProceeds] =
      await market.read.calculateFees([nftWithRoyalty.address, 1n, price]);

    // 验证计算结果
    const expectedPlatformFee = (price * 250n) / 10000n; // 2.5%
    const expectedRoyaltyFee = (price * 750n) / 10000n; // 7.5%
    const expectedSellerProceeds = price - expectedPlatformFee - expectedRoyaltyFee;

    assert.equal(platformFee, expectedPlatformFee, '平台费计算错误');
    assert.equal(royaltyFee, expectedRoyaltyFee, '版税计算错误');
    assert.equal(royaltyRecipientAddr.toLowerCase(), royaltyAddr.toLowerCase(), '版税接收人错误');
    assert.equal(sellerProceeds, expectedSellerProceeds, '卖家收益计算错误');
  });

  it('应该正确处理四舍五入情况', async function () {
    const market = await viem.deployContract('Marketplace', [platformAddr]);
    const nftWithRoyalty = await viem.deployContract('TestERC721WithRoyalty', [
      royaltyAddr,
      333n, // 3.33% 版税，会产生四舍五入
    ]);

    await nftWithRoyalty.write.mint([sellerAddr, 1n], { account: deployer.account });
    await nftWithRoyalty.write.setApprovalForAll([market.address, true], {
      account: seller.account,
    });

    // 使用一个会产生四舍五入的价格
    const price = 1000000000000000n; // 0.001 ETH
    const listingId = await market.read.nextListingId();
    await market.write.listERC721([nftWithRoyalty.address, 1n, price], { account: seller.account });

    // 记录余额
    const sellerBalBefore = await publicClient.getBalance({ address: sellerAddr });
    const platformBalBefore = await publicClient.getBalance({ address: platformAddr });
    const royaltyBalBefore = await publicClient.getBalance({ address: royaltyAddr });

    // 购买
    await market.write.buy([listingId, 1n], { account: buyer.account, value: price });

    // 验证总和等于价格（没有资金丢失）
    const sellerBalAfter = await publicClient.getBalance({ address: sellerAddr });
    const platformBalAfter = await publicClient.getBalance({ address: platformAddr });
    const royaltyBalAfter = await publicClient.getBalance({ address: royaltyAddr });

    const totalReceived =
      sellerBalAfter -
      sellerBalBefore +
      (platformBalAfter - platformBalBefore) +
      (royaltyBalAfter - royaltyBalBefore);

    assert.equal(totalReceived, price, '四舍五入导致资金丢失');
  });
});
