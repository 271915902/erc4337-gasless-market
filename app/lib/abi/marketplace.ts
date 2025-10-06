'use client';
import { Abi } from 'viem';

/**
 * Marketplace 合约 ABI（扩展子集）：
 * - nextListingId()
 * - listings(uint256) / getListing(uint256)
 * - listERC721(address,uint256,uint256)
 * - listERC1155(address,uint256,uint256,uint256)
 * - buy(uint256,uint256) payable
 * - cancel(uint256)
 * - updatePrice(uint256,uint256)
 * - 事件：Listed、Purchased、PriceUpdated、Cancelled
 */
export const marketplaceAbi = [
  {
    type: 'function',
    name: 'nextListingId',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'listings',
    stateMutability: 'view',
    inputs: [{ name: 'listingId', type: 'uint256' }],
    outputs: [
      { name: 'seller', type: 'address' },
      { name: 'asset', type: 'address' },
      { name: 'tokenId', type: 'uint256' },
      { name: 'amount', type: 'uint256' },
      { name: 'price', type: 'uint256' },
      { name: 'isERC1155', type: 'bool' },
      { name: 'active', type: 'bool' },
    ],
  },
  {
    type: 'function',
    name: 'getListing',
    stateMutability: 'view',
    inputs: [{ name: 'listingId', type: 'uint256' }],
    outputs: [
      {
        name: 'info',
        type: 'tuple',
        components: [
          { name: 'seller', type: 'address' },
          { name: 'asset', type: 'address' },
          { name: 'tokenId', type: 'uint256' },
          { name: 'amount', type: 'uint256' },
          { name: 'price', type: 'uint256' },
          { name: 'isERC1155', type: 'bool' },
          { name: 'active', type: 'bool' },
        ],
      },
    ],
  },
  {
    type: 'function',
    name: 'listERC721',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'nft', type: 'address' },
      { name: 'tokenId', type: 'uint256' },
      { name: 'price', type: 'uint256' },
    ],
    outputs: [{ name: 'listingId', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'listERC1155',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'nft', type: 'address' },
      { name: 'tokenId', type: 'uint256' },
      { name: 'amount', type: 'uint256' },
      { name: 'price', type: 'uint256' },
    ],
    outputs: [{ name: 'listingId', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'buy',
    stateMutability: 'payable',
    inputs: [
      { name: 'listingId', type: 'uint256' },
      { name: 'amount', type: 'uint256' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'updatePrice',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'listingId', type: 'uint256' },
      { name: 'newPrice', type: 'uint256' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'cancel',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'listingId', type: 'uint256' }],
    outputs: [],
  },
  // events
  {
    type: 'event',
    name: 'Listed',
    inputs: [
      { name: 'listingId', type: 'uint256', indexed: true },
      { name: 'seller', type: 'address', indexed: true },
      { name: 'asset', type: 'address', indexed: true },
      { name: 'tokenId', type: 'uint256', indexed: false },
      { name: 'amount', type: 'uint256', indexed: false },
      { name: 'price', type: 'uint256', indexed: false },
      { name: 'isERC1155', type: 'bool', indexed: false },
    ],
  },
  {
    type: 'event',
    name: 'Purchased',
    inputs: [
      { name: 'listingId', type: 'uint256', indexed: true },
      { name: 'buyer', type: 'address', indexed: true },
      { name: 'amount', type: 'uint256', indexed: false },
      { name: 'totalPrice', type: 'uint256', indexed: false },
      { name: 'platformFee', type: 'uint256', indexed: false },
      { name: 'royaltyFee', type: 'uint256', indexed: false },
      { name: 'sellerProceeds', type: 'uint256', indexed: false },
    ],
  },
  {
    type: 'event',
    name: 'PriceUpdated',
    inputs: [
      { name: 'listingId', type: 'uint256', indexed: true },
      { name: 'oldPrice', type: 'uint256', indexed: false },
      { name: 'newPrice', type: 'uint256', indexed: false },
    ],
  },
  {
    type: 'event',
    name: 'Cancelled',
    inputs: [{ name: 'listingId', type: 'uint256', indexed: true }],
  },
] as const satisfies Abi;

export type MarketplaceListing = {
  id: bigint;
  seller: `0x${string}`;
  asset: `0x${string}`;
  tokenId: bigint;
  amount: bigint;
  price: bigint;
  isERC1155: boolean;
  active: boolean;
};

export type MarketplacePurchasedEvent = {
  listingId: bigint;
  buyer: `0x${string}`;
  amount: bigint;
  totalPrice: bigint;
  platformFee: bigint;
  royaltyFee: bigint;
  sellerProceeds: bigint;
};
