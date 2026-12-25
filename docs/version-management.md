# Git 与版本管理方案

本方案针对 ChatDeepSeek 当前仓库状态制定。它同时约束日常开发、自动化检查和桌面版发布，避免代码、Changelog、标签和 EXE 文件名再次分叉。

## 当前基线（2026-12-18）

| 项目     | 当前状态                                                | 约束                                |
| -------- | ------------------------------------------------------- | ----------------------------------- |
| 版本     | `package.json`、Changelog、README 均为 `0.9.10`         | 日常 PR 只更新 `Unreleased`         |
| Git 标签 | 最新现有标签为 `v0.9.9`；`v0.9.10` 待合入 `main` 后创建 | 不移动已发布标签                    |
| CI       | PR、`main` 推送和 `v*` 标签运行 verify 与 build         | 合并前必须通过 `CI / verify`        |
| Release  | `0.9.10` 安装器已构建并完成本机覆盖安装验证             | tag、推送和 GitHub Release 尚未完成 |
| 换行     | `.gitattributes` 统一 LF，Windows 脚本保留 CRLF         | 避免 Windows 与 Linux 格式结果分叉  |
| 本地产物 | `dist/`、`release*/`、`.data/` 已忽略                   | 不提交构建产物或用户数据            |

`v0.7.3` 至 `v0.8.7` 缺少可证明的独立发布提交的旧版标签仍不补造；从已验证的版本开始执行完整流程。

## 目标模型

### 分支

- `main`：稳定集成分支，必须通过 `CI / verify`。
- `feat/*`、`fix/*`、`refactor/*`、`test/*`、`docs/*`、`build/*`、`ci/*`、`chore/*`：短生命周期工作分支。
- `release/vX.Y.Z`：可选，仅用于发布候选的最终验证和版本收尾。

每个分支只处理一个目标。通过 PR 合入，合并后删除分支。禁止直接向 `main` 强制推送。

### 提交

使用 Conventional Commits。提交应原子化：功能、测试、Changelog 可在一个功能提交中；无关重构和批量格式化另开提交。

### 版本

采用 SemVer：

- `PATCH`：向后兼容的修复、兼容性增强或安全修补。
- `MINOR`：向后兼容的新功能。
- `MAJOR`：不兼容的 API、持久化格式或用户工作流变化。
- 在 `0.x` 阶段，有显著变化的新功能可提升 `MINOR`；补丁版本仍应保持数据和行为兼容。
- 预发布可使用 `X.Y.Z-beta.N`，但默认发布标签必须是正式 SemVer。

版本必须同时满足：

```text
package.json version
CHANGELOG.md 最新正式版本
README current EXE names
Git tag v<version>
```

`pnpm version:check` 检查工作区中的 package、Changelog 和 README；CI 在标签流水线中额外校验标签名。

### Changelog

`CHANGELOG.md` 采用“新版本在上”的记录方式。每个 PR 将用户可见结果写到：

```markdown
## Unreleased

- Added or changed result visible to users.
- Fixed a user-facing failure.
```

`pnpm version:bump patch|minor|major|X.Y.Z` 会：

1. 校验当前版本状态；
2. 要求 `Unreleased` 至少有一条实际记录；
3. 以北京时间生成带日期的正式版本段；
4. 重置空的 `Unreleased`；
5. 同步 `package.json` 和 README 中的桌面产物版本。

## 发布流程

1. 确认 `main` 与目标 remote 已同步，CI 全绿。
2. 检查 `## Unreleased`，删除内部重构细节，保留用户可理解的结果。
3. 在运行任何打包或安装器命令前，明确询问用户是否更新版本号以及采用 `patch`、`minor` 还是 `major`；用户已明确版本决定时直接按决定执行，不得默认沿用旧版本。
4. 运行 `pnpm version:bump patch|minor|major`。
5. 运行 `pnpm verify && pnpm build`。
6. 运行 `pnpm desktop:pack`；正式安装器候选再运行 `pnpm desktop:installer`。
7. 检查 EXE 名称、图标、版本、数据目录升级、启动和退出。
8. 审查 diff 后提交 `chore(release): prepare vX.Y.Z`。
9. 合入 `main`，在最终发布提交上创建 annotated tag。
10. 推送 `main` 和标签；将安装器及校验和发布到 GitHub Release，校验和也可写入发布说明。
11. 若发布后发现缺陷，不移动标签；修复后发布新的 patch。

```sh
git tag -a vX.Y.Z -m "ChatDeepSeek vX.Y.Z"
git push <release-remote> main vX.Y.Z
```

## 分支保护建议

在承载正式开发的远端启用：

- 禁止直接推送和 force push `main`。
- 合并前要求 PR、一次批准、对话解决和 `CI / verify` 成功。
- 要求分支与目标分支同步后才能合并。
- 禁止删除或移动已发布的 `v*` 标签。
- 默认使用 squash 或 merge commit；若使用 squash，PR 标题必须符合 Conventional Commits。

## 日常命令

```sh
pnpm hooks:install
pnpm verify
pnpm version:check
pnpm version:check --tag vX.Y.Z
pnpm version:bump patch
```

所有规则以 `package.json` 脚本、CI 和仓库文档为准。修改流程本身时，应在同一个 PR 中同步更新自动化、`CONTRIBUTING.md` 和本文件。
