import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { network } from 'hardhat';

describe('Marketplace (Day 3)', async function () {
  const { viem } = await network.connect();
  const publicClient = await viem.getPublicClient();
  const [seller] = await viem.getWalletClients();
  const sellerAddr = seller.account!.address as `0x${string}`;

  it('should list ERC721 successfully with approval and escrow transfer', async function () {
    const market = await viem.deployContract('Marketplace');
    const erc721 = await viem.deployContract('TestERC721');

    // mint to seller
    await erc721.write.mint([sellerAddr, 1n]);

    // approve marketplace as operator
    await erc721.write.setApprovalForAll([market.address, true]);

    // list
    await market.write.listERC721([erc721.address, 1n, 100n]);

    // token should be held by marketplace after listing
    const newOwner = await erc721.read.ownerOf([1n]);
    assert.equal(newOwner.toLowerCase(), market.address.toLowerCase());
  });

  it('should revert when price is zero (ERC721)', async function () {
    const market = await viem.deployContract('Marketplace');
    const erc721 = await viem.deployContract('TestERC721');
    await erc721.write.mint([sellerAddr, 2n]);
    await erc721.write.setApprovalForAll([market.address, true]);

    await assert.rejects(async () => {
      await market.write.listERC721([erc721.address, 2n, 0n]);
    });
  });

  it('should fail without approval (ERC721)', async function () {
    const market = await viem.deployContract('Marketplace');
    const erc721 = await viem.deployContract('TestERC721');
    await erc721.write.mint([sellerAddr, 3n]);

    await assert.rejects(async () => {
      await market.write.listERC721([erc721.address, 3n, 100n]);
    });

    // owner should remain seller
    const owner = await erc721.read.ownerOf([3n]);
    assert.equal(owner.toLowerCase(), sellerAddr.toLowerCase());
  });

  it('should list ERC1155 successfully with approval and escrow transfer', async function () {
    const market = await viem.deployContract('Marketplace');
    const erc1155 = await viem.deployContract('TestERC1155');

    // mint to seller
    await erc1155.write.mint([sellerAddr, 10n, 5n]);

    // approve marketplace as operator
    await erc1155.write.setApprovalForAll([market.address, true]);

    // list amount 3
    await market.write.listERC1155([erc1155.address, 10n, 3n, 200n]);

    // balance in marketplace should be 3
    const bal = await erc1155.read.balanceOf([market.address as `0x${string}`, 10n]);
    assert.equal(bal, 3n);
  });

  it('should revert when amount is zero (ERC1155)', async function () {
    const market = await viem.deployContract('Marketplace');
    const erc1155 = await viem.deployContract('TestERC1155');

    await erc1155.write.mint([sellerAddr, 11n, 1n]);
    await erc1155.write.setApprovalForAll([market.address, true]);

    await assert.rejects(async () => {
      await market.write.listERC1155([erc1155.address, 11n, 0n, 123n]);
    });
  });
});
