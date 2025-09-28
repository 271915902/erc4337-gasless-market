import { run, network } from 'hardhat';
import fs from 'fs';
import path from 'path';

/**
 * @notice 验证已部署的合约代码
 * @dev 从部署记录文件中读取合约地址和构造函数参数
 */
async function main() {
  console.log('🔍 开始验证合约代码...');

  // 通过 HRE 连接以获取 viem 客户端，从链上获取链 ID
  const { viem } = await network.connect();
  const publicClient = await viem.getPublicClient();
  const chainId = await publicClient.getChainId();

  const networkLabel =
    chainId === 11155111 ? 'sepolia' : chainId === 1 ? 'mainnet' : `chain-${chainId}`;
  console.log('🌐 目标网络:', networkLabel);
  console.log('🆔 链 ID:', chainId);

  // 读取部署记录
  const deploymentsDir = path.join(__dirname, '..', 'deployments');
  const latestFile = path.join(deploymentsDir, `latest-${chainId}.json`);

  if (!fs.existsSync(latestFile)) {
    throw new Error(`❌ 找不到部署记录文件: ${latestFile}`);
  }

  const deploymentData = JSON.parse(fs.readFileSync(latestFile, 'utf8'));
  console.log('📋 读取部署记录:', latestFile);

  const { marketplace, paymaster } = deploymentData.contracts;

  if (!marketplace || !paymaster) {
    throw new Error('❌ 部署记录中缺少合约信息');
  }

  console.log('\n📍 待验证合约:');
  console.log('  Marketplace:', marketplace.address);
  console.log('  VerifyingPaymaster:', paymaster.address);

  try {
    // 验证 Marketplace 合约
    console.log('\n🔍 验证 Marketplace 合约...');
    await run('verify:verify', {
      address: marketplace.address,
      constructorArguments: marketplace.constructorArgs,
      contract: 'contracts/Marketplace.sol:Marketplace',
    });
    console.log('✅ Marketplace 验证成功!');
  } catch (error: any) {
    if (error.message.includes('Already Verified')) {
      console.log('ℹ️  Marketplace 已经验证过了');
    } else {
      console.error('❌ Marketplace 验证失败:', error.message);
    }
  }

  try {
    // 验证 VerifyingPaymaster 合约
    console.log('\n🔍 验证 VerifyingPaymaster 合约...');
    await run('verify:verify', {
      address: paymaster.address,
      constructorArguments: paymaster.constructorArgs,
      contract: 'contracts/VerifyingPaymaster.sol:VerifyingPaymaster',
    });
    console.log('✅ VerifyingPaymaster 验证成功!');
  } catch (error: any) {
    if (error.message.includes('Already Verified')) {
      console.log('ℹ️  VerifyingPaymaster 已经验证过了');
    } else {
      console.error('❌ VerifyingPaymaster 验证失败:', error.message);
    }
  }

  // 输出验证结果链接
  const explorerBaseUrl =
    chainId === 11155111 ? 'https://sepolia.etherscan.io/address' : 'https://etherscan.io/address';

  console.log('\n🔗 验证结果链接:');
  console.log('='.repeat(60));
  console.log(`Marketplace: ${explorerBaseUrl}/${marketplace.address}#code`);
  console.log(`VerifyingPaymaster: ${explorerBaseUrl}/${paymaster.address}#code`);
  console.log('='.repeat(60));

  console.log('\n✅ 合约验证流程完成!');
  console.log('💡 现在可以在区块链浏览器上查看和交互合约代码了');
}

// 执行验证
main()
  .then(() => {
    console.log('🎉 验证完成!');
    process.exit(0);
  })
  .catch((error) => {
    console.error('❌ 验证失败:', error);
    process.exit(1);
  });
