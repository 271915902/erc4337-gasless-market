export type DeploymentJson = {
  chainId: number;
  deployer?: string;
  deploymentTime?: string;
  contracts: {
    marketplace?: {
      address: `0x${string}`;
      deploymentHash?: string;
      constructorArgs?: string[];
    };
    paymaster?: {
      address: `0x${string}`;
      deploymentHash?: string;
      constructorArgs?: string[];
    };
  };
};

// 默认部署链（前端静态部署信息目前提供的是 sepolia = 11155111）
const DEFAULT_DEPLOYMENT_CHAIN_ID = 11155111;
const SUPPORTED_DEPLOYMENT_CHAIN_IDS = new Set<number>([11155111]);

function resolvePublicUrl(path: string): string {
  const isServer = typeof window === 'undefined';
  if (isServer) {
    const base =
      process.env.NEXT_PUBLIC_SITE_URL ||
      (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:3000');
    return `${base}${path}`;
  }
  return path;
}

/**
 * 获取指定链的最新部署信息（从 public/deployments 读取静态 JSON）。
 * 方案B：通过静态资源共享部署产物，避免私密变量进入前端环境。
 */
export async function fetchDeployment(chainId: number): Promise<DeploymentJson> {
  // 仅对支持的链读取静态文件；否则直接回退至默认（sepolia）。
  const tryIds = SUPPORTED_DEPLOYMENT_CHAIN_IDS.has(chainId)
    ? [chainId, DEFAULT_DEPLOYMENT_CHAIN_ID]
    : [DEFAULT_DEPLOYMENT_CHAIN_ID];
  for (const id of tryIds) {
    const path = `/deployments/latest-${id}.json`;
    const url = resolvePublicUrl(path);
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (res.ok) {
        const json = (await res.json()) as DeploymentJson;
        if (!json?.contracts) throw new Error('部署信息缺少 contracts 字段');
        return json;
      }
    } catch {
      // 继续尝试下一个候选链
    }
  }

  const failedUrl = resolvePublicUrl(`/deployments/latest-${chainId}.json`);
  throw new Error(`无法读取部署信息: ${failedUrl}`);
}

/**
 * 从部署信息中获取指定合约地址。
 */
export function getContractAddress(
  deployment: DeploymentJson,
  name: 'marketplace' | 'paymaster',
): `0x${string}` | undefined {
  return deployment.contracts[name]?.address as `0x${string}` | undefined;
}

/**
 * 便捷函数：直接读取指定链的某个合约地址。
 */
export async function fetchContractAddress(
  chainId: number,
  name: 'marketplace' | 'paymaster',
): Promise<`0x${string}` | undefined> {
  const d = await fetchDeployment(chainId);
  return getContractAddress(d, name);
}
