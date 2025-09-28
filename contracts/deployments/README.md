# 部署记录

此目录包含所有网络的合约部署记录。

## 文件命名规范

- `latest-{chainId}.json` - 最新部署记录
- `{timestamp}-{chainId}.json` - 历史部署记录

## 部署记录格式

```json
{
  "chainId": 11155111,
  "network": "sepolia",
  "timestamp": "2024-01-01T00:00:00.000Z",
  "deployer": "0x...",
  "gasUsed": {
    "total": "1234567",
    "marketplace": "654321",
    "paymaster": "580246"
  },
  "contracts": {
    "Marketplace": {
      "address": "0x...",
      "constructorArgs": ["0x..."],
      "deploymentTx": "0x...",
      "verified": true,
      "verificationTx": "0x..."
    },
    "VerifyingPaymaster": {
      "address": "0x...",
      "constructorArgs": ["0x...", "0x...", "0x..."],
      "deploymentTx": "0x...",
      "verified": true,
      "verificationTx": "0x...",
      "funded": true,
      "balance": "0.1",
      "fundingTx": "0x..."
    }
  },
  "config": {
    "entryPoint": "0x5FF137D4b0FDCD49DcA30c7CF57E578a026d2789",
    "platformFeeRecipient": "0x...",
    "paymasterSigner": "0x..."
  }
}
```

## 网络信息

### Sepolia (Chain ID: 11155111)

- 区块浏览器: https://sepolia.etherscan.io/
- EntryPoint: 0x5FF137D4b0FDCD49DcA30c7CF57E578a026d2789

### 主网 (Chain ID: 1)

- 区块浏览器: https://etherscan.io/
- EntryPoint: 0x5FF137D4b0FDCD49DcA30c7CF57E578a026d2789
