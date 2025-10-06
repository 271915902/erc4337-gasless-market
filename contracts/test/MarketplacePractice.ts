import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { network } from 'hardhat';

describe('市场合约测试用例', async () => {
  const { viem } = await network.connect();
  const [seller, buyer] = await viem.getWalletClients();
  const sellerAddr = seller.account.address as `0x${string}`;
  const buyerAddr = buyer.account.address as `0x${string}`;

  it('测试ERC721是否可以铸造成功', async () => {
    const erc721 = await viem.deployContract('TestERC721');
    console.log('erc721.address', erc721.address);
    // 判断有没有部署成功
    assert.ok(erc721.address);
    await erc721.write.mint([sellerAddr, 10n], { account: seller.account });
    const owner = await erc721.read.ownerOf([10n]);
    // 判断是否铸造成功
    assert.strictEqual(
      owner.toLowerCase(),
      sellerAddr.toLowerCase(),
      `TokenId 10 的所有者应该是 ${sellerAddr}`,
    );
  });
});
