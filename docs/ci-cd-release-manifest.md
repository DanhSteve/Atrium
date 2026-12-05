# CI/CD — Build-once + Release Manifest

Một pipeline CI (`ci.yml`). Không `release.yml`. CD không rebuild.

## Luồng

```text
PR  → Lint | Test | Scan(fs) | Build push=false → gate
main→ Lint | Test | Scan(fs) | Build+Push (1 lần) | Scan(image) | Manifest → gate
CD  → Resolve manifest → DEV → STG → PROD   (promote only)
```

## Identity

| Khái niệm | Giá trị |
|-----------|---------|
| Commit | full git SHA |
| Release | `R{YYYYMMDD}-{run_number}` (tag GitHub `atrium-R…`) |
| Image SoT (STG/PROD) | `repository@sha256:…` trong `release-manifest.json` |
| `:latest` | Convenience DEV/local — **không** SoT promote |

## Files

| Path | Vai trò |
|------|---------|
| `.github/scripts/resolve-docker-matrix.sh` | Matrix path / force-all (PR + main) |
| `.github/scripts/generate-release-manifest.mjs` | Manifest 17 services + merge digest cũ |
| `.github/schemas/release-manifest.schema.json` | Schema |
| `devops/swarm/deploy-release.sh` | Deploy/rollback theo manifest |
| `ATRIUM_RELEASE_MANIFEST` | Env pin digest trong `resolve-swarm-images.sh` |

## Manual promote / rollback

```bash
bash devops/swarm/deploy-release.sh --release-id R20261007-001 --env staging
bash devops/swarm/deploy-release.sh --release-id R20261007-000 --env staging   # rollback
```

## Invariants

1. Mỗi commit main: tối đa một lần Docker build+push per image trong matrix.
2. CD không gọi `docker/build-push-action`.
3. Manifest luôn đủ 17 keys (catalog `.github/swarm-app-images.json`).
4. PR không publish GHCR / không tạo GitHub Release.
