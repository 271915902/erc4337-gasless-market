import { network } from 'hardhat';
// import { configVariable } from 'hardhat/config';
import * as dotenv from 'dotenv';

dotenv.config();

/**
 * @function requireEnv
 * @description 读取必填环境变量，若未设置则抛出错误
 * @param {string} name 变量名
 * @returns {string} 变量值
 */
function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v || v.trim() === '') {
    throw new Error(`❌ 未设置必填环境变量 ${name}，请在 contracts/.env 中配置`);
  }
  return v;
}

/**
 * @function getOptionalEnv
 * @description 读取可选环境变量，若未设置则返回 undefined
 * @param {string} name 变量名
 * @returns {string | undefined} 变量值或 undefined
 */
function getOptionalEnv(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim() !== '' ? v : undefined;
}

/**
 * @function main
 * @description 部署 VerifyingPaymaster 合约到目标网络。
 * 依赖 .env 配置变量：ENTRYPOINT_ADDRESS、MARKETPLACE_ADDRESS、（可选）PAYMASTER_SIGNER。
 */
async function main() {
  console.log('🚀 开始部署 VerifyingPaymaster 合约...');

  // 通过 HRE 连接，获取 viem 客户端
  const { viem } = await network.connect();

  // 获取部署账户
  const [deployer] = await viem.getWalletClients();
  const publicClient = await viem.getPublicClient();

  console.log('📝 部署账户:', deployer.account.address);
  console.log('🌐 网络:', await publicClient.getChainId());

  // 获取构造函数参数
  const entryPointAddress = requireEnv('ENTRYPOINT_ADDRESS');
  const marketplaceAddress = requireEnv('MARKETPLACE_ADDRESS');
  const signerAddress = getOptionalEnv('PAYMASTER_SIGNER') || deployer.account.address;

  console.log('🔗 EntryPoint 地址:', entryPointAddress);
  console.log('🏪 Marketplace 地址:', marketplaceAddress);
  console.log('✍️  签名者地址:', signerAddress);

  // 部署合约
  const paymaster = await viem.deployContract('VerifyingPaymaster', [
    entryPointAddress,
    marketplaceAddress,
    signerAddress,
  ]);

  console.log('✅ VerifyingPaymaster 合约已部署!');
  console.log('📍 合约地址:', paymaster.address);
}

// 执行部署
main()
  .then(() => {
    console.log('🎉 VerifyingPaymaster 部署完成!');
    process.exit(0);
  })
  .catch((error) => {
    console.error('❌ 部署失败:', error);
    process.exit(1);
  });
