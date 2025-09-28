import { network } from 'hardhat';
import fs from 'fs';
import path from 'path';
import * as dotenv from 'dotenv';
import { fileURLToPath } from 'url';

dotenv.config();

// ESM 环境下计算 __dirname 和 __filename
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * @function getOptionalEnv
 * @description 读取可选环境变量，若不存在或为空字符串则返回 undefined
 * @param {string} name 变量名
 * @returns {string | undefined} 变量值或 undefined
 */
function getOptionalEnv(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim() !== '' ? v : undefined;
}

/**
 * @notice 单独部署 Marketplace 脚本
 * @dev 使用 sendDeploymentTransaction 获取部署交易哈希并等待确认
 */
async function main() {
  console.log('🚀 开始部署 Marketplace 合约...');

  const { viem } = await network.connect();
  const [deployer] = await viem.getWalletClients();
  const publicClient = await viem.getPublicClient();
  const chainId = await publicClient.getChainId();

  const platformFeeRecipient = getOptionalEnv('PLATFORM_FEE_RECIPIENT') || deployer.account.address;
  console.log('💰 平台费接收地址:', platformFeeRecipient);

  const { deploymentTransaction } = await viem.sendDeploymentTransaction('Marketplace', [
    platformFeeRecipient,
  ]);
  console.log('📤 已发送 Marketplace 部署交易:', deploymentTransaction.hash);

  const receipt = await publicClient.waitForTransactionReceipt({
    hash: deploymentTransaction.hash,
    confirmations: 2,
  });

  const marketplaceAddress = receipt.contractAddress as `0x${string}`;
  const marketplace = await viem.getContractAt('Marketplace', marketplaceAddress);

  console.log('✅ Marketplace 已部署:', marketplace.address);

  // 保存简单的部署结果
  const deploymentsDir = path.join(__dirname, '..', 'deployments');
  if (!fs.existsSync(deploymentsDir)) fs.mkdirSync(deploymentsDir, { recursive: true });
  const file = path.join(deploymentsDir, `marketplace-${chainId}-${Date.now()}.json`);
  fs.writeFileSync(
    file,
    JSON.stringify(
      {
        chainId,
        deployer: deployer.account.address,
        marketplace: {
          address: marketplace.address,
          deploymentHash: deploymentTransaction.hash,
          constructorArgs: [platformFeeRecipient],
        },
      },
      null,
      2,
    ),
  );

  console.log('\n💾 部署信息已保存:', file);
}

main().catch((e) => {
  console.error('❌ 部署失败:', e);
  process.exit(1);
});
