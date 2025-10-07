import { Abi } from 'viem';

/**
 * VerifyingPaymaster 合约 ABI（只读子集）：
 * - entryPoint() / marketplace() / signer()
 * - getNextNonce(address,bytes4)
 * - getUserQuota(address)
 * - checkQuota(address,uint256)
 * - verifySignature((address,address,bytes4,uint256,uint256,uint256),bytes)
 * - calcDigest((address,address,bytes4,uint256,uint256,uint256))
 */
export const paymasterAbi = [
  {
    type: 'function',
    name: 'entryPoint',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'address' }],
  },
  {
    type: 'function',
    name: 'marketplace',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'address' }],
  },
  {
    type: 'function',
    name: 'signer',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'address' }],
  },
  {
    type: 'function',
    name: 'getNextNonce',
    stateMutability: 'view',
    inputs: [
      { name: 'user', type: 'address' },
      { name: 'selector', type: 'bytes4' },
    ],
    outputs: [{ name: 'nextNonce', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'getUserQuota',
    stateMutability: 'view',
    inputs: [{ name: 'user', type: 'address' }],
    outputs: [
      {
        name: 'quota',
        type: 'tuple',
        components: [
          { name: 'dailyLimit', type: 'uint256' },
          { name: 'dailyUsed', type: 'uint256' },
          { name: 'lastResetDay', type: 'uint256' },
          { name: 'isActive', type: 'bool' },
          { name: 'isWhitelisted', type: 'bool' },
        ],
      },
    ],
  },
  {
    type: 'function',
    name: 'checkQuota',
    stateMutability: 'view',
    inputs: [
      { name: 'user', type: 'address' },
      { name: 'amount', type: 'uint256' },
    ],
    outputs: [
      { name: 'hasQuota', type: 'bool' },
      { name: 'quotaType', type: 'string' },
    ],
  },
  {
    type: 'function',
    name: 'verifySignature',
    stateMutability: 'view',
    inputs: [
      {
        name: 'request',
        type: 'tuple',
        components: [
          { name: 'user', type: 'address' },
          { name: 'target', type: 'address' },
          { name: 'selector', type: 'bytes4' },
          { name: 'maxGasLimit', type: 'uint256' },
          { name: 'validUntil', type: 'uint256' },
          { name: 'nonce', type: 'uint256' },
        ],
      },
      { name: 'signature', type: 'bytes' },
    ],
    outputs: [
      { name: 'isValid', type: 'bool' },
      { name: 'reason', type: 'string' },
    ],
  },
  {
    type: 'function',
    name: 'calcDigest',
    stateMutability: 'pure',
    inputs: [
      {
        name: 'request',
        type: 'tuple',
        components: [
          { name: 'user', type: 'address' },
          { name: 'target', type: 'address' },
          { name: 'selector', type: 'bytes4' },
          { name: 'maxGasLimit', type: 'uint256' },
          { name: 'validUntil', type: 'uint256' },
          { name: 'nonce', type: 'uint256' },
        ],
      },
    ],
    outputs: [{ name: 'digest', type: 'bytes32' }],
  },
] as const satisfies Abi;

export type SponsorshipRequest = {
  user: `0x${string}`;
  target: `0x${string}`;
  selector: `0x${string}`; // bytes4
  maxGasLimit: bigint;
  validUntil: bigint;
  nonce: bigint;
};
