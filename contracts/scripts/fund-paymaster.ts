import { network } from 'hardhat';
import fs from 'fs';
import path from 'path';
import * as dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { parseEther } from 'viem';

dotenv.config();

// ESM 环境下计算 __dirname 和 __filename
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * @function getOptionalEnv
 * @description 读取可选环境变量，若未设置则返回 undefined；同时将类似 'your_*' 的占位符视为未设置
 * @param {string} name 变量名
 * @returns {string | undefined} 变量值或 undefined
 */
function getOptionalEnv(name: string): string | undefined {
  const raw = process.env[name];
  const v = raw?.trim();
  if (!v) return undefined;
  const lower = v.toLowerCase();
  // 过滤常见占位符（例如 your_deployed_paymaster_address）
  if (lower.startsWith('your_') || lower.includes('your_deployed')) return undefined;
  return v;
}

/**
 * @notice 向 Paymaster 合约充值脚本
 * @dev 从最新部署文件读取 Paymaster 地址，或从 .env 指定；支持自定义金额
 */
async function main() {
  const { viem } = await network.connect();
  const [wallet] = await viem.getWalletClients();
  const publicClient = await viem.getPublicClient();
  const chainId = await publicClient.getChainId();

  // 读取金额，默认 0.1 ETH
  const amountEth = getOptionalEnv('FUND_AMOUNT') ?? '0.1';

  // 优先从 .env 指定的地址读取，否则从最新部署文件读取
  let paymasterAddress = getOptionalEnv('PAYMASTER_ADDRESS');
  if (!paymasterAddress) {
    const deploymentsDir = path.join(__dirname, '..', 'deployments');
    const latestFile = path.join(deploymentsDir, `latest-${chainId}.json`);
    if (!fs.existsSync(latestFile)) {
      throw new Error(`未找到 ${latestFile}，请先运行部署脚本或在 .env 中设置 PAYMASTER_ADDRESS`);
    }
    const latest = JSON.parse(fs.readFileSync(latestFile, 'utf8'));
    paymasterAddress = latest?.contracts?.paymaster?.address;
  }

  if (!paymasterAddress) throw new Error('无法确定 Paymaster 地址，请检查部署记录或 .env 配置');

  console.log('⛽ 向 Paymaster 充值...');
  console.log('当前余额:', await publicClient.getBalance({ address: wallet.account.address }));
  console.log('  - Paymaster 地址:', paymasterAddress);
  console.log('  - 充值金额:', amountEth, 'ETH');

  // 通过已部署的 VerifyingPaymaster 读取 EntryPoint 地址
  const paymaster = await viem.getContractAt(
    'VerifyingPaymaster',
    paymasterAddress as `0x${string}`,
  );
  const entryPointAddress = await paymaster.read.entryPoint();

  // 最小 ABI：仅包含 EntryPoint 的 depositTo(address) 可支付函数
  const entryPointAbi = [
    {
      type: 'function',
      name: 'depositTo',
      stateMutability: 'payable',
      inputs: [{ name: 'account', type: 'address', internalType: 'address' }],
      outputs: [],
    },
  ] as const;

  // 向 EntryPoint 为 Paymaster 入金（deposit）
  const hash = await wallet.writeContract({
    address: entryPointAddress as `0x${string}`,
    abi: entryPointAbi,
    functionName: 'depositTo',
    args: [paymasterAddress as `0x${string}`],
    value: parseEther(amountEth),
  });

  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  console.log('✅ 充值成功，交易哈希:', receipt.transactionHash);
}

main().catch((e) => {
  console.error('❌ 充值失败:', e);
  process.exit(1);
});
