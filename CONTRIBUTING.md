# 参与开发

本项目使用 Git 短分支、Conventional Commits、Pull Request 和语义化版本发布。目标是让每次修改都可审查、可回退、可追溯。

## 环境

- Node.js 22.12 或更高版本
- pnpm 12.6.0（`package.json` 中的 `packageManager` 为唯一基准）
- Git 2.40 或更高版本

```sh
git clone <your-remote> ChatDeepSeek
cd ChatDeepSeek
pnpm install
pnpm hooks:install
pnpm verify
```

`pnpm install` 会通过 `prepare` 自动尝试启用仓库内的提交钩子和提交模板；`pnpm hooks:install` 可手动重复执行。

## 远端与分支模型

`main` 必须保持可构建、类型检查、lint 和测试通过。不要在 `main` 上直接开发功能。

```text
main
  ├─ feat/...      新功能
  ├─ fix/...       缺陷修复
  ├─ refactor/...  不改变外部行为的重构
  ├─ test/...      测试补充
  ├─ docs/...      文档
  ├─ build/...     构建与依赖
  ├─ ci/...        CI/CD
  ├─ chore/...     维护
  └─ release/...   仅用于发布收尾
```

当前仓库的 `origin` 指向公开上游。本地自定义提交可能领先 upstream 很多；推送前先执行 `git fetch --all --prune`，确认远端归属和权限。若没有上游写权限，应添加自己的 fork 作为独立 remote，再通过 PR 合入，不要强制推送 `main`。

标准流程：

```sh
git fetch origin --prune
git switch main
git pull --ff-only
git switch -c feat/short-description
# edit and verify
git add <specific-files>
git commit
git push -u <your-remote> feat/short-description
```

合并前确保分支已吸收目标分支的新提交。共享分支只使用 merge 或 rebase 更新，不 force push。

## 提交规范

格式：

```text
<type>(<scope>): <summary>

Optional body explaining why, risks, and migration notes.
```

- `type`：`feat`、`fix`、`docs`、`style`、`refactor`、`perf`、`test`、`build`、`ci`、`chore`、`revert`。
- `scope`：可选，推荐 `chat`、`ui`、`api`、`media`、`markdown`、`electron`、`release`。
- `summary`：祈使语气、简洁、不加句号，建议不超过 72 个字符。
- 一个提交只表达一个逻辑变化；格式化、重命名和功能修改尽量拆分。

示例：

```text
feat(chat): add markdown download action
fix(media): preserve partial image results
ci: verify changelog and package versions
```

本地 `commit-msg` 钩子会校验格式。`git commit --no-verify` 仅用于排除钩子自身故障，不能绕过 PR 检查。

## 代码修改要求

1. 先定位调用链和现有测试，不只修改表面组件。
2. 用户可见变化在 `CHANGELOG.md` 的 `## Unreleased` 下增加一条结果导向说明。
3. 中英文文案必须同步更新。
4. 涉及 IndexedDB、导入导出 ZIP 或 Electron 数据目录时，覆盖升级/迁移场景，并说明是否需要回退方案。
5. API 或媒体厂商协议变化必须有隔离层和回归测试，不能把测试密钥或真实用户数据写入仓库。
6. 不提交 `.data/`、`dist/`、`release*/`、日志、缓存或本机 IDE 配置。

## 验证

提交前至少运行：

```sh
pnpm verify
pnpm build
```

`pnpm verify` 会依次检查版本一致性、格式、类型、lint 和测试。

根据改动范围追加：

- UI：检查中英文、浅/深色、桌面/窄屏、键盘焦点和空状态。
- Electron：运行 `pnpm desktop`，检查启动、退出、数据目录和本地 API。
- 桌面发布候选：运行 `pnpm desktop:pack`，必要时运行 `pnpm desktop:installer`。
- 数据格式：用旧版本数据或现有导出归档做导入/升级验证。

执行 `pnpm desktop*`、`electron-builder` 或生成安装包前，必须询问用户是否更新版本号及采用 `patch`、`minor` 还是 `major`。用户已在当前请求中给出明确版本决定时可以直接执行；不得默认沿用旧版本覆盖有代码变化的安装包。Windows 打包、证书错误处理和本机覆盖安装流程见项目技能 `.agents/skills/windows-desktop-packaging/SKILL.md`。

Pull Request 必须填写变更摘要、验证证据、风险和数据迁移影响。PR 标题也使用 Conventional Commits 格式，便于生成清晰历史。

## 版本与发布

- 版本使用 SemVer：`MAJOR.MINOR.PATCH`，Git 标签使用 `vX.Y.Z`。
- `package.json` 是应用版本源；`CHANGELOG.md` 最新正式版本必须与它一致；README 中的当前桌面产物名也必须一致。
- 日常 PR 只更新 `## Unreleased`，不修改应用版本。
- 发布时由发布负责人更新 Changelog、版本、README 产物名，并运行完整验证。
- 已发布版本不得覆盖、移动或复用标签；修复必须发布新的 patch 版本。
- 二进制文件上传到 GitHub Release，不提交到 Git 历史。

发布收尾示例：

```sh
pnpm version:bump patch
pnpm verify
pnpm build
git add package.json CHANGELOG.md README.md README.zh-CN.md
git commit -m "chore(release): prepare vX.Y.Z"
git tag -a vX.Y.Z -m "ChatDeepSeek vX.Y.Z"
git push <your-remote> main
git push <your-remote> vX.Y.Z
```

完整规则、当前历史缺口和一次性治理步骤见[版本管理方案](docs/version-management.md)。
