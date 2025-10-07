import fs from 'node:fs';
import path from 'node:path';
import { network } from 'hardhat';

import { fileURLToPath } from 'url';

// ESM 环境下计算 __dirname 和 __filename
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
/**
 * 部署 TestERC721 到指定网络（默认 Sepolia），并可选自动 mint 一枚 NFT。
 * 环境变量（在 contracts/.env 设置，可选）：
 * - MINT_TO_ADDRESS: 首次铸造接收地址，默认使用部署者地址
 * - MINT_TOKEN_ID: 首次铸造的 tokenId，默认 1
 */
async function main() {
  console.log('🚀 开始部署 TestERC721...');
  const { viem } = await network.connect();
  const [deployer] = await viem.getWalletClients();
  const publicClient = await viem.getPublicClient();
  const chainId = await publicClient.getChainId();

  console.log('📝 部署账户:', deployer.account.address);
  console.log('🌐 网络 ID:', chainId);

  // 1) 部署合约
  const erc721 = await viem.deployContract('TestERC721');
  console.log('✅ TestERC721 已部署:', erc721.address);

  // 2) 可选：首次铸造
  const to = (process.env.MINT_TO_ADDRESS || deployer.account.address) as `0x${string}`;
  const tokenIdEnv = process.env.MINT_TOKEN_ID;
  const tokenId = tokenIdEnv ? BigInt(tokenIdEnv) : 1n;
  try {
    await erc721.write.mintWithURI(
      [
        to,
        tokenId,
        'https://creepy-fuchsia-horse.myfilebase.com/ipfs/QmeL7J4MQQJ7fT4byGpy4MySuTuL5m8nW7SCyee7BZEEhJ',
      ],
      { account: deployer.account },
    );
    console.log(`✅ 已铸造 tokenId=${tokenId.toString()} 给 ${to}`);
  } catch (e: any) {
    console.warn('⚠️ 首次铸造失败（忽略）：', e?.message || String(e));
  }

  // 3) 保存部署记录（单独保存 TestERC721 的最新记录）
  const deploymentsDir = path.join(__dirname, '..', 'deployments');
  const testDir = path.join(deploymentsDir, 'test-tokens');
  if (!fs.existsSync(testDir)) fs.mkdirSync(testDir, { recursive: true });

  const record = {
    chainId,
    contract: 'TestERC721',
    address: erc721.address,
    deployer: deployer.account.address,
    timestamp: new Date().toISOString(),
    mint: { to, tokenId: tokenId.toString() },
  };

  const file = path.join(testDir, `test-erc721-${chainId}-${Date.now()}.json`);
  fs.writeFileSync(file, JSON.stringify(record, null, 2));
  const latest = path.join(testDir, `latest-test-erc721-${chainId}.json`);
  fs.writeFileSync(latest, JSON.stringify(record, null, 2));
  console.log('💾 部署记录已保存到:', file);

  // 4) 输出区块浏览器链接（Sepolia）
  const explorerBaseUrl =
    chainId === 11155111 ? 'https://sepolia.etherscan.io/address' : 'https://etherscan.io/address';
  console.log(`🔗 浏览器链接: ${explorerBaseUrl}/${erc721.address}#code`);

  console.log('\n🎉 完成! 将该地址填入前端上架表单的 NFT 合约地址字段即可。');
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('❌ 部署失败:', error);
    process.exit(1);
  });
