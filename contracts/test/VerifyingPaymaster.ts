import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { network } from 'hardhat';
import { encodeAbiParameters, parseAbiParameters, keccak256 } from 'viem';

/**
 * Day7 - VerifyingPaymaster 合约测试
 *
 * 覆盖核心能力：
 * 1) 基本部署与方法白名单检查
 * 2) verifySignature 成功/失败路径（过期、错误签名者、错误 nonce）
 * 3) 用户配额读写（管理员更新额度）
 */

describe('VerifyingPaymaster', async function () {
  const { viem } = await network.connect();
  const publicClient = await viem.getPublicClient();
  const [deployer, platformFeeRecipient, user, backendSigner] = await viem.getWalletClients();

  /**
   * 用例：部署合约并检查基础配置（方法白名单、默认配额）
   */
  it('should deploy and verify basic config', async function () {
    // 使用一个占位合约地址作为 EntryPoint（不在本测试中调用 onlyEntryPoint 的方法）
    const dummyEntryPoint = await viem.deployContract('Counter');
    const market = await viem.deployContract('Marketplace', [
      platformFeeRecipient.account!.address as `0x${string}`,
    ]);

    const paymaster = await viem.deployContract('VerifyingPaymaster', [
      dummyEntryPoint.address,
      market.address,
      backendSigner.account!.address,
    ]);

    // 目标：buy 方法应被支持
    const selBuy = await paymaster.read.selector_buy();
    const supported = await paymaster.read.isMethodSupported([selBuy]);
    assert.equal(supported, true);

    // 目标：默认返回的配额结构应为激活状态
    const quotaInfo = await paymaster.read.getUserQuota([user.account!.address as `0x${string}`]);
    assert.equal(quotaInfo.isActive, true);
  });

  /**
   * 用例：verifySignature 的成功与失败路径
   * - 成功：正确签名、未过期、nonce 匹配
   * - 失败：签名过期、错误签名者、nonce 不匹配
   */
  it('verifySignature pass/fail: ok, expired, bad signer, invalid nonce', async function () {
    const dummyEntryPoint = await viem.deployContract('Counter');
    const market = await viem.deployContract('Marketplace', [
      platformFeeRecipient.account!.address as `0x${string}`,
    ]);

    const paymaster = await viem.deployContract('VerifyingPaymaster', [
      dummyEntryPoint.address,
      market.address,
      backendSigner.account!.address,
    ]);

    // selector buy(uint256,uint256)
    const selector = await paymaster.read.selector_buy();
    const userAddr = user.account!.address as `0x${string}`;
    const now = BigInt(Math.floor(Date.now() / 1000));

    // SponsorshipRequest 元组（与合约字段顺序保持一致）
    const reqOk = [
      userAddr,
      market.address as `0x${string}`,
      selector as `0x${string}`,
      500000n, // maxGasLimit
      now + 300n, // validUntil
      0n, // nonce
    ] as const;

    // digest = keccak256(abi.encode(...))，随后做 EIP-191 eth_sign
    const encodedOk = encodeAbiParameters(
      parseAbiParameters('address,address,bytes4,uint256,uint256,uint256'),
      reqOk as unknown as [`0x${string}`, `0x${string}`, `0x${string}`, bigint, bigint, bigint],
    );
    const digestOk = keccak256(encodedOk);

    const sigOk = await backendSigner.signMessage({ message: { raw: digestOk as `0x${string}` } });
    const resOk = await paymaster.read.verifySignature([reqOk, sigOk]);
    assert.equal(resOk[0], true);

    // 过期 case
    const reqExpired = [reqOk[0], reqOk[1], reqOk[2], reqOk[3], now - 1n, reqOk[5]] as const;
    const digestExp = keccak256(
      encodeAbiParameters(
        parseAbiParameters('address,address,bytes4,uint256,uint256,uint256'),
        reqExpired as unknown as any,
      ),
    );
    const sigExp = await backendSigner.signMessage({
      message: { raw: digestExp as `0x${string}` },
    });
    const resExp = await paymaster.read.verifySignature([reqExpired, sigExp]);
    assert.equal(resExp[0], false);

    // 错误签名者 case（使用 deployer 来签名）
    const sigWrong = await deployer.signMessage({ message: { raw: digestOk as `0x${string}` } });
    const resWrong = await paymaster.read.verifySignature([reqOk, sigWrong]);
    assert.equal(resWrong[0], false);

    // 非法 nonce case（应为 0，给 1）
    const reqBadNonce = [reqOk[0], reqOk[1], reqOk[2], reqOk[3], reqOk[4], 1n] as const;
    const digestNonce = keccak256(
      encodeAbiParameters(
        parseAbiParameters('address,address,bytes4,uint256,uint256,uint256'),
        reqBadNonce as unknown as any,
      ),
    );
    const sigNonce = await backendSigner.signMessage({
      message: { raw: digestNonce as `0x${string}` },
    });
    const resNonce = await paymaster.read.verifySignature([reqBadNonce, sigNonce]);
    assert.equal(resNonce[0], false);
  });

  /**
   * 用例：管理员更新用户配额，读取应与预期一致
   */
  it('quota check and owner update', async function () {
    const dummyEntryPoint = await viem.deployContract('Counter');
    const market = await viem.deployContract('Marketplace', [
      platformFeeRecipient.account!.address as `0x${string}`,
    ]);
    const paymaster = await viem.deployContract('VerifyingPaymaster', [
      dummyEntryPoint.address,
      market.address,
      backendSigner.account!.address,
    ]);

    const before = await paymaster.read.getUserQuota([user.account!.address as `0x${string}`]);

    // 仅管理员可更新：这里部署者即 owner
    await paymaster.write.setUserQuota(
      [
        user.account!.address as `0x${string}`,
        before.dailyLimit + 10n ** 15n, // +0.001 ether
        false,
      ],
      { account: deployer.account },
    );

    const after = await paymaster.read.getUserQuota([user.account!.address as `0x${string}`]);
    assert.equal(after.dailyLimit, before.dailyLimit + 10n ** 15n);
  });
});
