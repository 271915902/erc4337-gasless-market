import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { network } from 'hardhat';

describe('Marketplace (Day 4)', async function () {
  const { viem } = await network.connect();
  const publicClient = await viem.getPublicClient();
  const [seller, buyer, other, platformFeeRecipient] = await viem.getWalletClients();
  const sellerAddr = seller.account!.address as `0x${string}`;
  const buyerAddr = buyer.account!.address as `0x${string}`;
  const platformAddr = platformFeeRecipient.account!.address as `0x${string}`;

  it('should list and buy ERC721 successfully', async function () {
    const market = await viem.deployContract('Marketplace', [platformAddr]);
    const erc721 = await viem.deployContract('TestERC721');

    // mint to seller
    await erc721.write.mint([sellerAddr, 100n], { account: seller.account });

    // approve
    await erc721.write.setApprovalForAll([market.address, true], { account: seller.account });

    // next id and list
    const nextId = await market.read.nextListingId();
    const price = 100n;
    await market.write.listERC721([erc721.address, 100n, price], { account: seller.account });

    // buy as buyer with exact value
    await market.write.buy([nextId, 1n], { account: buyer.account, value: price });

    // token should be owned by buyer
    const newOwner = await erc721.read.ownerOf([100n]);
    assert.equal(newOwner.toLowerCase(), buyerAddr.toLowerCase());

    // listing should be inactive
    const info = await market.read.getListing([nextId]);
    assert.equal(info.active, false);

    // market should not hold ETH
    const marketBal = await publicClient.getBalance({ address: market.address as `0x${string}` });
    assert.equal(marketBal, 0n);
  });

  it('should support partial buy for ERC1155 and close when sold out', async function () {
    const market = await viem.deployContract('Marketplace', [platformAddr]);
    const erc1155 = await viem.deployContract('TestERC1155');

    await erc1155.write.mint([sellerAddr, 501n, 5n], { account: seller.account });
    await erc1155.write.setApprovalForAll([market.address, true], { account: seller.account });

    const nextId = await market.read.nextListingId();
    const price = 200n;
    await market.write.listERC1155([erc1155.address, 501n, 5n, price], { account: seller.account });

    // first buy 2
    await market.write.buy([nextId, 2n], { account: buyer.account, value: price * 2n });

    // remaining should be 3 and still active; market should hold 3
    const infoAfter1 = await market.read.getListing([nextId]);
    assert.equal(infoAfter1.amount, 3n);
    assert.equal(infoAfter1.active, true);
    const balAfter1 = await erc1155.read.balanceOf([market.address as `0x${string}`, 501n]);
    assert.equal(balAfter1, 3n);

    // buy remaining 3
    await market.write.buy([nextId, 3n], { account: buyer.account, value: price * 3n });
    const infoAfter2 = await market.read.getListing([nextId]);
    assert.equal(infoAfter2.amount, 0n);
    assert.equal(infoAfter2.active, false);

    // market should no longer hold the token id
    const balAfter2 = await erc1155.read.balanceOf([market.address as `0x${string}`, 501n]);
    assert.equal(balAfter2, 0n);
  });

  it('should allow seller to cancel listing and get NFT back (ERC721)', async function () {
    const market = await viem.deployContract('Marketplace', [platformAddr]);
    const erc721 = await viem.deployContract('TestERC721');

    await erc721.write.mint([sellerAddr, 777n], { account: seller.account });
    await erc721.write.setApprovalForAll([market.address, true], { account: seller.account });

    const nextId = await market.read.nextListingId();
    await market.write.listERC721([erc721.address, 777n, 123n], { account: seller.account });

    await market.write.cancel([nextId], { account: seller.account });

    // owner back to seller
    const owner = await erc721.read.ownerOf([777n]);
    assert.equal(owner.toLowerCase(), sellerAddr.toLowerCase());

    const info = await market.read.getListing([nextId]);
    assert.equal(info.active, false);
  });

  it('should update price by seller and use new price to buy', async function () {
    const market = await viem.deployContract('Marketplace', [platformAddr]);
    const erc1155 = await viem.deployContract('TestERC1155');

    await erc1155.write.mint([sellerAddr, 900n, 2n], { account: seller.account });
    await erc1155.write.setApprovalForAll([market.address, true], { account: seller.account });

    const nextId = await market.read.nextListingId();
    await market.write.listERC1155([erc1155.address, 900n, 2n, 100n], { account: seller.account });

    // update price
    await market.write.updatePrice([nextId, 150n], { account: seller.account });

    // verify price updated
    const info = await market.read.getListing([nextId]);
    assert.equal(info.price, 150n);

    // buy 1 with new price
    await market.write.buy([nextId, 1n], { account: buyer.account, value: 150n });

    // remaining 1
    const info2 = await market.read.getListing([nextId]);
    assert.equal(info2.amount, 1n);
    assert.equal(info2.price, 150n);
  });

  it('should revert on wrong value / invalid amount / unauthorized actions', async function () {
    const market = await viem.deployContract('Marketplace', [platformAddr]);
    const erc1155 = await viem.deployContract('TestERC1155');

    await erc1155.write.mint([sellerAddr, 1000n, 3n], { account: seller.account });
    await erc1155.write.setApprovalForAll([market.address, true], { account: seller.account });

    const nextId = await market.read.nextListingId();
    await market.write.listERC1155([erc1155.address, 1000n, 3n, 10n], { account: seller.account });

    // wrong value
    await assert.rejects(async () => {
      await market.write.buy([nextId, 2n], { account: buyer.account, value: 19n });
    });

    // invalid amount (> remaining)
    await assert.rejects(async () => {
      await market.write.buy([nextId, 4n], { account: buyer.account, value: 40n });
    });

    // unauthorized cancel
    await assert.rejects(async () => {
      await market.write.cancel([nextId], { account: buyer.account });
    });

    // unauthorized updatePrice
    await assert.rejects(async () => {
      await market.write.updatePrice([nextId, 9n], { account: buyer.account });
    });

    // cancel by seller, then buy should fail (inactive)
    await market.write.cancel([nextId], { account: seller.account });
    await assert.rejects(async () => {
      await market.write.buy([nextId, 1n], { account: buyer.account, value: 10n });
    });
  });
});
