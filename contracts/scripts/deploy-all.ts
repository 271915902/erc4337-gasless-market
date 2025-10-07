import { network } from 'hardhat';
import fs from 'fs';
import path from 'path';
// import { configVariable } from 'hardhat/config';
import * as dotenv from 'dotenv';
import { fileURLToPath } from 'url';

// ESM 环境下计算 __dirname 和 __filename
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 加载环境变量
dotenv.config();

/**
 * @function requireEnv
 * @description 读取必填环境变量，未设置时抛出友好错误
 * @param {string} name 变量名
 * @returns {string} 变量值
 */
function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v || v.trim() === '') {
    throw new Error(`❌ 未设置 ${name}，请在 contracts/.env 中设置该变量`);
  }
  return v;
}

/**
 * @notice 统一部署脚本：按顺序部署 Marketplace 和 VerifyingPaymaster
 * @dev 自动处理依赖关系，保存部署结果到 JSON 文件
 */
async function main() {
  console.log('🚀 开始统一部署流程...');
  console.log('='.repeat(60));

  // 使用 Hardhat Runtime Environment 连接以获取 viem 客户端
  const { viem } = await network.connect();

  // 获取部署账户和网络信息
  const [deployer] = await viem.getWalletClients();
  const publicClient = await viem.getPublicClient();
  const chainId = await publicClient.getChainId();

  console.log('📝 部署账户:', deployer.account.address);
  console.log('🌐 网络 ID:', chainId);
  console.log('⏰ 部署时间:', new Date().toISOString());
  console.log('='.repeat(60));

  // 从 .env 读取配置变量
  const entryPointAddress = requireEnv('ENTRYPOINT_ADDRESS');
  const platformFeeRecipient = process.env.PLATFORM_FEE_RECIPIENT || deployer.account.address;
  const signerAddress = process.env.PAYMASTER_SIGNER || deployer.account.address;

  const deploymentResults: any = {
    chainId,
    deployer: deployer.account.address,
    deploymentTime: new Date().toISOString(),
    contracts: {},
  };

  try {
    // 1. 部署 Marketplace
    console.log('\n📦 第 1 步：部署 Marketplace 合约');
    console.log('💰 平台费接收地址:', platformFeeRecipient);

    // 改为仅发送部署交易，然后等待指定确认数，再获取合约实例
    const { deploymentTransaction: marketplaceDeploymentTx } = await viem.sendDeploymentTransaction(
      'Marketplace',
      [platformFeeRecipient],
    );
    console.log('📤 已发送 Marketplace 部署交易:', marketplaceDeploymentTx.hash);

    const marketplaceReceipt = await publicClient.waitForTransactionReceipt({
      hash: marketplaceDeploymentTx.hash,
      confirmations: 2,
    });

    const marketplaceAddress = marketplaceReceipt.contractAddress as `0x${string}`;
    const marketplace = await viem.getContractAt('Marketplace', marketplaceAddress);

    console.log('✅ Marketplace 已部署:', marketplace.address);

    deploymentResults.contracts.marketplace = {
      address: marketplace.address,
      deploymentHash: marketplaceDeploymentTx.hash,
      constructorArgs: [platformFeeRecipient],
    };

    // 2. 部署 VerifyingPaymaster
    console.log('\n📦 第 2 步：部署 VerifyingPaymaster 合约');
    console.log('🔗 EntryPoint:', entryPointAddress);
    console.log('🏪 Marketplace:', marketplace.address);
    console.log('✍️  签名者:', signerAddress);

    const { deploymentTransaction: paymasterDeploymentTx } = await viem.sendDeploymentTransaction(
      'VerifyingPaymaster',
      [entryPointAddress, marketplace.address, signerAddress],
    );
    console.log('📤 已发送 VerifyingPaymaster 部署交易:', paymasterDeploymentTx.hash);

    const paymasterReceipt = await publicClient.waitForTransactionReceipt({
      hash: paymasterDeploymentTx.hash,
      confirmations: 2,
    });

    const paymasterAddress = paymasterReceipt.contractAddress as `0x${string}`;
    const paymaster = await viem.getContractAt('VerifyingPaymaster', paymasterAddress);

    console.log('✅ VerifyingPaymaster 已部署:', paymaster.address);

    deploymentResults.contracts.paymaster = {
      address: paymaster.address,
      deploymentHash: paymasterDeploymentTx.hash,
      constructorArgs: [entryPointAddress, marketplace.address, signerAddress],
    };

    // 3. 验证部署结果
    console.log('\n🔍 验证部署结果...');

    const marketplaceFeeRecipient = await marketplace.read.platformFeeRecipient();
    const marketplaceFeeRate = await marketplace.read.platformFeeRate();
    const paymasterEntryPoint = await paymaster.read.entryPoint();
    const paymasterMarketplace = await paymaster.read.marketplace();
    const paymasterSigner = await paymaster.read.signer();

    console.log('Marketplace 验证:');
    console.log('  - 平台费接收地址:', marketplaceFeeRecipient);
    console.log('  - 平台费率:', marketplaceFeeRate.toString(), '基点');

    console.log('VerifyingPaymaster 验证:');
    console.log('  - EntryPoint:', paymasterEntryPoint);
    console.log('  - Marketplace:', paymasterMarketplace);
    console.log('  - 签名者:', paymasterSigner);

    // 4. 保存部署结果
    const deploymentsDir = path.join(__dirname, '..', 'deployments');
    if (!fs.existsSync(deploymentsDir)) {
      fs.mkdirSync(deploymentsDir, { recursive: true });
    }

    const deploymentFile = path.join(deploymentsDir, `deployment-${chainId}-${Date.now()}.json`);
    fs.writeFileSync(deploymentFile, JSON.stringify(deploymentResults, null, 2));

    // 也保存一个最新的部署文件
    const latestFile = path.join(deploymentsDir, `latest-${chainId}.json`);
    fs.writeFileSync(latestFile, JSON.stringify(deploymentResults, null, 2));

    console.log('\n💾 部署结果已保存到:', deploymentFile);

    // 5. 输出最终摘要
    console.log('\n🎉 部署完成摘要:');
    console.log('='.repeat(60));
    console.log(`网络 ID: ${chainId}`);
    console.log(`Marketplace: ${marketplace.address}`);
    console.log(`VerifyingPaymaster: ${paymaster.address}`);
    console.log(`部署者: ${deployer.account.address}`);
    console.log('='.repeat(60));

    console.log('\n💡 下一步操作:');
    console.log('1. 向 Paymaster 合约充值 ETH:');
    console.log(`   npx hardhat run scripts/fund-paymaster.ts --network sepolia`);
    console.log('2. 验证合约代码:');
    console.log(`   npx hardhat run scripts/verify-contracts.ts --network sepolia`);
    console.log('3. 回到前端目录更新前端配置文件中的合约地址:');
    console.log(`   npm run sync:deployments -- 11155111`);

    return deploymentResults;
  } catch (error) {
    console.error('❌ 部署过程中出现错误:', error);

    // 保存失败的部署记录
    deploymentResults.error = error instanceof Error ? error.message : String(error);
    const deploymentsDir = path.join(__dirname, '..', 'deployments');
    if (!fs.existsSync(deploymentsDir)) {
      fs.mkdirSync(deploymentsDir, { recursive: true });
    }
    const errorFile = path.join(deploymentsDir, `failed-deployment-${chainId}-${Date.now()}.json`);
    fs.writeFileSync(errorFile, JSON.stringify(deploymentResults, null, 2));

    throw error;
  }
}

// 执行部署
main()
  .then((result) => {
    console.log('🎉 所有合约部署完成!');
    process.exit(0);
  })
  .catch((error) => {
    console.error('❌ 部署失败:', error);
    process.exit(1);
  });
