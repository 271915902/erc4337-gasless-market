# 合约部署指南

## 前置准备

### 1. 环境变量配置（.env）

本项目使用 dotenv 从 contracts/.env 加载配置到 process.env。请在 contracts 目录创建 `.env` 并填写以下变量：

```ini
# 网络与私钥
SEPOLIA_RPC_URL=https://sepolia.infura.io/v3/YOUR_INFURA_PROJECT_ID
SEPOLIA_PRIVATE_KEY=your_private_key_here

# 验证与服务
ETHERSCAN_API_KEY=your_etherscan_api_key_here

# 合约相关
ENTRYPOINT_ADDRESS=0x5FF137D4b0FDCD49DcA30c7CF57E578a026d2789
PLATFORM_FEE_RECIPIENT=your_platform_fee_recipient_address
PAYMASTER_SIGNER=your_paymaster_signer_address

# 充值金额（可选，默认 0.1）
FUND_AMOUNT=0.1

# 可选：手动指定地址（通常不需要，脚本会从 deployments/latest-<chainId>.json 读取）
MARKETPLACE_ADDRESS=
PAYMASTER_ADDRESS=
```

部署脚本通过 dotenv 读取以上值（process.env），必要变量缺失会抛出友好错误；可选变量未设置时脚本会自动回退到部署产物 JSON。

### 2. 获取测试网ETH

- 访问 [Sepolia Faucet](https://sepoliafaucet.com/) 获取测试网ETH
- 确保部署账户有足够的ETH用于部署和充值Paymaster

### 3. 获取API密钥

- **Infura/Alchemy**: 用于RPC连接
- **Etherscan**: 用于合约验证

## 部署步骤

### 方式一：一键部署（推荐）

```bash
npm run deploy:all
```

这个命令会：

1. 部署 Marketplace 合约
2. 部署 VerifyingPaymaster 合约
3. 保存部署信息到 `deployments/latest-{chainId}.json`

### 方式二：分步部署

1. **部署 Marketplace 合约**

```bash
npm run deploy:marketplace
```

2. **部署 VerifyingPaymaster 合约**

```bash
npm run deploy:paymaster
```

### 3. 验证合约

```bash
npm run verify
```

### 4. 充值 Paymaster

```bash
npm run fund:paymaster
```

## 部署后配置

### 1. 检查部署结果

部署完成后，检查 `deployments/latest-{chainId}.json` 文件：

```json
{
  "chainId": 11155111,
  "timestamp": "2024-01-01T00:00:00.000Z",
  "contracts": {
    "Marketplace": {
      "address": "0x...",
      "constructorArgs": ["0x..."],
      "verified": true
    },
    "VerifyingPaymaster": {
      "address": "0x...",
      "constructorArgs": ["0x...", "0x...", "0x..."],
      "verified": true,
      "funded": true,
      "balance": "0.1"
    }
  }
}
```

### 2. 更新前端配置

将部署地址更新到前端配置文件中：

```typescript
// frontend/src/config/contracts.ts
export const CONTRACTS = {
  MARKETPLACE: '0x...', // 从部署文件中复制
  PAYMASTER: '0x...', // 从部署文件中复制
  ENTRYPOINT: '0x5FF137D4b0FDCD49DcA30c7CF57E578a026d2789',
};
```

## 故障排除

### 常见错误

1. **Gas 估算失败**
   - 检查账户余额
   - 确认网络配置正确

2. **验证失败**
   - 确认 Etherscan API Key 正确
   - 等待几分钟后重试

3. **Paymaster 充值失败**
   - 检查部署账户余额
   - 确认 Paymaster 地址正确

### 重新部署

如果需要重新部署：

1. 删除 `deployments` 目录
2. 重新运行部署命令
3. 更新前端配置

## 网络信息

### Sepolia 测试网

- Chain ID: 11155111
- RPC URL: https://sepolia.infura.io/v3/YOUR_PROJECT_ID
- 区块浏览器: https://sepolia.etherscan.io/
- EntryPoint: 0x5FF137D4b0FDCD49DcA30c7CF57E578a026d2789

## 安全注意事项

1. **私钥安全**
   - 永远不要提交 `.env` 文件到版本控制
   - 使用专门的测试账户
   - 定期轮换私钥

2. **权限管理**
   - Paymaster Signer 应该是独立的账户
   - Platform Fee Recipient 应该是多签钱包

3. **资金管理**
   - 定期监控 Paymaster 余额
   - 设置合理的平台费率
   - 实施资金提取限制
