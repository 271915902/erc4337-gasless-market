import fs from "fs";
import path from "path";

/**
 * 将 contracts/deployments/latest-<chainId>.json 同步到 app/public/deployments/
 * 用法：
 *   npm run sync:deployments -- 11155111
 * 若未传 chainId，默认 11155111（Sepolia）。
 */
const chainIdArg = process.argv[2];
const chainId = Number(chainIdArg || 11155111);
if (!Number.isFinite(chainId)) {
  console.error("无效的 chainId 参数：", chainIdArg);
  process.exit(1);
}

const root = process.cwd();
const src = path.join(root, "contracts", "deployments", `latest-${chainId}.json`);
const destDir = path.join(root, "app", "public", "deployments");
const dest = path.join(destDir, `latest-${chainId}.json`);

if (!fs.existsSync(src)) {
  console.error("未找到源文件：", src);
  process.exit(1);
}

fs.mkdirSync(destDir, { recursive: true });
fs.copyFileSync(src, dest);
console.log("✅ 已同步部署文件到：", dest);