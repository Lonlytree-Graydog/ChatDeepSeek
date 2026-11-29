# Git 与版本管理方案

本方案针对 ChatDeepSeek 当前仓库状态制定。它同时约束日常开发、自动化检查和桌面版发布，避免代码、Changelog、标签和 EXE 文件名再次分叉。

## 现状审计（2026-11-29）

| 项目      | 现状                                                    | 风险                                                       |
| --------- | ------------------------------------------------------- | ---------------------------------------------------------- |
| Git 历史  | 已有完整提交历史；`main` 领先 `origin/main` 20 个提交   | 公开上游不能直接代表本地产品历史，误推送或强推可能造成分叉 |
| 版本      | `package.json` 为 `0.8.11`；最新远端可见标签为 `v0.7.2` | 标签无法完整还原已发布版本                                 |
| Changelog | 功能记录较完整，但缺少 `Unreleased` 缓冲区              | 日常修改没有统一落点，发布时容易临时整理                   |
| CI        | 仅 Pages 工作流在主分支检查类型和 lint                  | PR 不跑测试，发布版本和 Changelog 没有校验                 |
| 换行      | Windows `core.autocrlf=true`，仓库无 `.gitattributes`   | 全仓 CRLF，格式检查与 Linux CI 不一致                      |
| 产物      | `dist/`、`release*/`、`.data/` 已忽略                   | 本地构建和用户数据未污染 Git，规则应继续保留               |

`0.7.3` 至 `0.8.7` 的部分版本在 Changelog 中连续出现，但 Git 历史没有各自独立且版本一致的提交。因此不能可靠地事后补标签；错误补标会让“发布版本”与“实际源码”继续错位。旧缺口应冻结记录，从当前版本开始执行新规则。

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

`pnpm version:check` 检查前四项在当前工作区的一致性；CI 在标签流水线中额外检查标签名。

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
3. 运行 `pnpm version:bump patch|minor|major`。
4. 运行 `pnpm verify && pnpm build`。
5. 运行 `pnpm desktop:pack`；正式安装器候选再运行 `pnpm desktop:installer`。
6. 检查 EXE 名称、图标、版本、数据目录升级、启动和退出。
7. 审查 diff 后提交 `chore(release): prepare vX.Y.Z`。
8. 合入 `main`，在最终发布提交上创建 annotated tag。
9. 推送 `main` 和标签；将安装包与校验和发布到 GitHub Release。
10. 若发布后发现缺陷，不移动标签；修复后发布新的 patch。

```sh
git tag -a v0.9.0 -m "ChatDeepSeek v0.9.0"
git push <release-remote> main v0.9.0
```

## 分支保护建议

在承载正式开发的远端启用：

- 禁止直接推送和 force push `main`。
- 合并前要求 PR、一次批准、对话解决和 `CI / verify` 成功。
- 要求分支与目标分支同步后才能合并。
- 禁止删除或移动已发布的 `v*` 标签。
- 默认使用 squash 或 merge commit；若使用 squash，PR 标题必须符合 Conventional Commits。

## 一次性治理

1. 完成当前未提交功能，为其单独建立 `feat/*` 分支、补充 Changelog 和测试。
2. 审查现有 20 个未推送提交，确认目标是个人 fork 还是组织远端；未经确认不推送公开上游。
3. 合入本管理分支，使本地钩子、CI 和版本检查生效。
4. 仅在确认 `0.8.11` 已实际发布且源码对应时，补 annotated `v0.8.11`；不要补造无法证明的中间版本标签。
5. 下一次正式发布开始执行完整标签和 GitHub Release 流程。

## 日常命令

```sh
pnpm hooks:install
pnpm verify
pnpm version:check
pnpm version:check --tag v0.8.11
pnpm version:bump patch
```

所有规则以 `package.json` 脚本、CI 和仓库文档为准。修改流程本身时，应在同一个 PR 中同步更新自动化、`CONTRIBUTING.md` 和本文件。
