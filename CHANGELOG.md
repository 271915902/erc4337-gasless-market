# Changelog

All notable changes to this project will be documented in this file.

## [0.1.0] - 2025-10-07

### Added

- Frontend AA/EOA dual-path flows with global loading overlay (Spinner Provider)
- Gasless sponsorship route (server) with `PAYMASTER_SIGNER_PRIVATE_KEY` for local demo
- Event query segmentation to handle free RPC window limits
- Marketplace contract and tests, EIP-2981 royalties support
- Monorepo setup with npm workspaces, Commitlint + Husky
- `.env.example` for `app` and `contracts`
- Deployment guide (Vercel) and highlights/demo docs

### Changed

- README enhanced with technical highlights, runbook, deployment, and release guide

### Notes

- Do not expose private keys in frontend; keep sponsorship signer only in server-side or local dev
- CI and more contract coverage can be added in future releases
