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

/**
 * 获取指定链的最新部署信息（从 public/deployments 读取静态 JSON）。
 * 方案B：通过静态资源共享部署产物，避免私密变量进入前端环境。
 */
export async function fetchDeployment(chainId: number): Promise<DeploymentJson> {
  const url = `/deployments/latest-${chainId}.json`;
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`无法读取部署信息: ${url}`);
  }
  const json = (await res.json()) as DeploymentJson;
  if (!json?.contracts) throw new Error('部署信息缺少 contracts 字段');
  return json;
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
