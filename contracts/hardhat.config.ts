import type { HardhatUserConfig } from 'hardhat/config';

import hardhatToolboxViemPlugin from '@nomicfoundation/hardhat-toolbox-viem';
import hardhatKeystore from '@nomicfoundation/hardhat-keystore';
// import { configVariable } from 'hardhat/config';
import * as dotenv from 'dotenv';
import path from 'path';

// 加载环境变量（默认读取当前工作目录下的 .env）
dotenv.config();

/**
 * @function requireEnv
 * @description 从进程环境变量中读取必填配置项，如果未设置则抛出错误。
 * @param {string} name 变量名
 * @returns {string} 变量值
 */
function requireEnv(name: string): string {
  const v = process.env[name];
  if (typeof v !== 'string' || v.trim() === '') {
    throw new Error(`Missing required env variable: ${name}`);
  }
  return v;
}

const config: HardhatUserConfig = {
  plugins: [hardhatToolboxViemPlugin, hardhatKeystore],
  solidity: {
    profiles: {
      default: {
        version: '0.8.28',
      },
      production: {
        version: '0.8.28',
        settings: {
          optimizer: {
            enabled: true,
            runs: 200,
          },
        },
      },
    },
  },
  networks: {
    hardhatMainnet: {
      type: 'edr-simulated',
      chainType: 'l1',
    },
    hardhatOp: {
      type: 'edr-simulated',
      chainType: 'op',
    },
    sepolia: {
      type: 'http',
      chainType: 'l1',
      url: requireEnv('SEPOLIA_RPC_URL'),
      accounts: [requireEnv('SEPOLIA_PRIVATE_KEY')],
      gasPrice: 'auto',
      gas: 'auto',
    },
  },
  etherscan: {
    apiKey: requireEnv('ETHERSCAN_API_KEY'),
  },

  sourcify: {
    enabled: true,
  },
};

export default config;
