'use client';
import { useMemo } from 'react';
import { useReadContract } from 'wagmi';
import { useQuery } from '@tanstack/react-query';
import { erc721Abi } from '../lib/abi/erc721';
import { erc1155Abi } from '../lib/abi/erc1155';

type NftMetadata = {
  name?: string;
  description?: string;
  image?: string;
  attributes?: Array<{ trait_type?: string; value?: string }>;
};

function tokenIdHex64(tokenId: bigint) {
  const hex = tokenId.toString(16);
  return hex.padStart(64, '0');
}

function normalizeIpfsPath(path: string) {
  // 兼容形如 ipfs://ipfs/<cid>/... 的写法
  return path.startsWith('ipfs/') ? path.slice(5) : path;
}

function resolveIpfs(uri?: string, preferredGatewayBase?: string) {
  if (!uri) return undefined;
  if (uri.startsWith('ipfs://')) {
    let path = uri.replace('ipfs://', '');
    path = normalizeIpfsPath(path);
    const base = preferredGatewayBase ?? 'https://cloudflare-ipfs.com/ipfs/';
    return `${base}${path}`;
  }
  return uri;
}

function extractGatewayBase(resolvedHttpUri?: string) {
  try {
    if (!resolvedHttpUri) return undefined;
    const u = new URL(resolvedHttpUri);
    // 如果 URL 中包含 /ipfs/，保留该主机作为优先网关
    if (resolvedHttpUri.includes('/ipfs/')) {
      return `${u.origin}/ipfs/`;
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export function useNftMetadata(params: {
  contract: `0x${string}`;
  tokenId: bigint;
  isERC1155?: boolean;
}) {
  const { contract, tokenId, isERC1155 } = params;

  // 读取 tokenURI / uri
  const { data: rawUri } = useReadContract({
    address: contract,
    abi: isERC1155 ? erc1155Abi : erc721Abi,
    functionName: isERC1155 ? 'uri' : 'tokenURI',
    args: [tokenId],
  });
  console.log(rawUri, 'rawUri');
  // 处理 ERC1155 的 {id} 替换规则
  const tokenUri = useMemo(() => {
    const u = (rawUri as string | undefined) ?? undefined;
    if (!u) return undefined;
    if (isERC1155 && u.includes('{id}')) {
      return u.replace('{id}', tokenIdHex64(tokenId));
    }
    return u;
  }, [rawUri, isERC1155, tokenId]);

  const resolvedUri = useMemo(() => resolveIpfs(tokenUri), [tokenUri]);
  const preferredGatewayBase = useMemo(() => extractGatewayBase(resolvedUri), [resolvedUri]);

  const {
    data: metadata,
    isLoading,
    error,
  } = useQuery<NftMetadata | undefined, Error>({
    queryKey: ['nftMetadata', contract, String(tokenId)],
    queryFn: async () => {
      if (!resolvedUri) return undefined;
      // 如果是 data:application/json;base64 也可在此解析，先处理最常见 http(s)/ipfs 情况
      const res = await fetch(resolvedUri, { cache: 'force-cache' });

      if (!res.ok) throw new Error(`Metadata fetch failed: ${res.status}`);
      return (await res.json()) as NftMetadata;
    },
    enabled: !!resolvedUri,
    staleTime: 60_000,
  });

  const imageUrl = useMemo(
    () => resolveIpfs(metadata?.image, preferredGatewayBase),
    [metadata?.image, preferredGatewayBase],
  );

  return { tokenUri: resolvedUri, metadata, imageUrl, isLoading, error } as const;
}
