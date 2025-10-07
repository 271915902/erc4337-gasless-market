# erc4337-gasless-market

Language: English | [中文](./README.md)

An ERC‑4337 (Account Abstraction) gasless NFT marketplace example. It includes Solidity contracts (Marketplace, VerifyingPaymaster), a frontend (Next.js + wagmi + viem), and engineering/deployment guidance.

## Technical Highlights

- AA/EOA dual paths: the same frontend supports both regular wallets (EOA) and smart accounts (AA) for write flows
- Gasless sponsorship: demonstrate sponsored interactions via Paymaster and Bundler (local/server signing route)
- Unified UX: global loading overlay with clear messages (e.g., approving/submitting), preventing duplicate submissions
- Royalties: EIP‑2981 royalty query and settlement (contracts and tests)
- Engineering: npm workspaces, Commitlint + Husky, `.env.example`, scripts, and docs

## Directory Structure

```
./
├─ app/                # Frontend (Next.js 15 + wagmi + viem)
│  ├─ app/             # App Router pages (/ , /list, /item/[id], /profile)
│  ├─ components/      # UI components and Providers (includes global loading overlay)
│  ├─ hooks/           # On-chain interactions and data queries (approve/list/buy/event aggregation)
│  └─ lib/             # wagmi/viem config, gasless helpers, ABI/deployment info
├─ contracts/          # Solidity contracts and Hardhat scripts/tests
│  ├─ contracts/       # Marketplace, VerifyingPaymaster, test tokens
│  ├─ scripts/         # Deploy/verify/fund/test-token scripts
│  └─ test/            # Contract tests (incl. EIP‑2981)
├─ docs/               # Paymaster design, security assessment, highlights, demo script
└─ scripts/            # Root-level helper scripts (e.g., deployment sync)
```

## Quick Start

Prerequisites: Node.js ≥ 18. Commands below use Windows/PowerShell.

1. Install dependencies (root)

```powershell
npm install
```

2. Run the frontend (dev)

```powershell
cd app
copy .env.example .env
# Edit .env with public RPC/Bundler etc. (never expose private keys in frontend)
npm run dev
```

Open `http://localhost:3000` and visit:

- `/` Home: browse listings
- `/list` List: approve first, then submit
- `/item/[id]` Item: buy, cancel, change price; show AA/EOA flows and global overlay
- `/profile` My page: my listings and trades (segmented event aggregation)

3. Contracts tests and scripts (Sepolia example)

```powershell
cd contracts
copy .env.example .env
# Fill SEPOLIA_RPC_URL, SEPOLIA_PRIVATE_KEY, ETHERSCAN_API_KEY, etc.
npm run test
npm run deploy:marketplace
npm run deploy:paymaster
npm run fund:paymaster
npm run verify
```

After deployment, write addresses into `contracts/.env` (`MARKETPLACE_ADDRESS` / `PAYMASTER_ADDRESS`), and align in the frontend under `app/public/deployments/` or run the root script `npm run sync:deployments` to sync.

## Configuration (.env)

Frontend (`app/.env`, only `NEXT_PUBLIC_*` are visible in browser):

```
NEXT_PUBLIC_RPC_URL=https://rpc.sepolia.org
NEXT_PUBLIC_BUNDLER_RPC=https://bundler.example.org
NEXT_PUBLIC_SITE_URL=http://localhost:3000
# Local server-side demo only (do not expose in production frontend):
PAYMASTER_SIGNER_PRIVATE_KEY=0xYOUR_LOCAL_DEMO_PRIVATE_KEY
# Server-side direct RPC (Node env, not browser)
RPC_URL=https://rpc.sepolia.org
```

Contracts (`contracts/.env`):

```
SEPOLIA_RPC_URL=https://rpc.sepolia.org
SEPOLIA_PRIVATE_KEY=0xYOUR_DEPLOYER_PRIVATE_KEY
ETHERSCAN_API_KEY=your_etherscan_key
PLATFORM_FEE_RECIPIENT=0xYourPlatformFeeRecipient
PAYMASTER_SIGNER=0xYourSignerAddress
FUND_AMOUNT=0.1
MARKETPLACE_ADDRESS=0xDeployedMarketplaceAddress
PAYMASTER_ADDRESS=0xDeployedPaymasterAddress
```

## Deployment (Vercel)

- Connect GitHub repo and auto-build `app`
- Configure environment variables (only public ones):

```
NEXT_PUBLIC_RPC_URL
NEXT_PUBLIC_BUNDLER_RPC
NEXT_PUBLIC_SITE_URL
```

- Note: Never expose any private keys in the frontend; sponsorship signing is for server-side/local demo only.

## Common Scripts

- Root: `npm run sync:deployments` (sync contract deployment info to frontend)
- Frontend: `npm run dev` / `npm run build` / `npm run start`
- Contracts (under `contracts`):
  - `npm run test` (Hardhat tests)
  - `npm run deploy:marketplace` / `npm run deploy:paymaster` / `npm run deploy:all`
  - `npm run fund:paymaster` (fund Paymaster)
  - `npm run verify` (Etherscan verification)
  - `npm run deploy:test721` (deploy test ERC721)

## Architecture & Interaction

- Contracts: Marketplace (list/buy/cancel/change price), VerifyingPaymaster (sponsorship checks)
- Frontend: Next.js (App Router), wagmi/viem, shadcn/ui
- Flows:
  - EOA: regular `writeContract` with simulate to catch potential reverts
  - AA: sponsorship signature → Bundler `UserOperation` submission → purchase events aggregation
  - Events: segmented queries (<=10 blocks) for aggregation and ordering, compatible with free RPC limits

## Docs Index

- Contract deployment guide: `contracts/DEPLOYMENT.md`
