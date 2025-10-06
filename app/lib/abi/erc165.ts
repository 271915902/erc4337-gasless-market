'use client';
import { Abi } from 'viem';

// ERC165 最小 ABI：supportsInterface(bytes4)
export const erc165Abi = [
  {
    type: 'function',
    name: 'supportsInterface',
    stateMutability: 'view',
    inputs: [{ name: 'interfaceId', type: 'bytes4' }],
    outputs: [{ name: '', type: 'bool' }],
  },
] as const satisfies Abi;
