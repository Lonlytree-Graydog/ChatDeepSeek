# 项目协作与修改规范

本文件适用于整个仓库。开始任何修改前先阅读本文件、[CONTRIBUTING.md](CONTRIBUTING.md) 和[版本管理方案](docs/version-management.md)。

## 基本原则

- 先执行 `git status --short --branch`，确认当前分支、未提交改动和远端状态。不得覆盖或回退与当前任务无关的用户改动。
- `main` 只作为可验证的稳定分支。新任务使用短生命周期分支，完成验证后通过 PR 合入。
- 不提交密钥、用户数据或本机构建产物，包括 `.data/`、`dist/`、`release*/`、`node_modules/`。
- 不回写已发布标签，不强制推送共享分支。历史标签缺失或远端分叉时，先记录事实并征得确认，不做隐式重写。
- 用户可见变化应写入 `CHANGELOG.md` 的 `## Unreleased`；功能分支不自行递增版本号。

## 技术基线

- Node.js 22.12+，pnpm 12.6.0（由 `packageManager` 固定），ES Modules，TypeScript strict。
- 前端入口在 `src/`，Electron 主进程与预加载脚本在 `electron/`，本地 API/静态服务在 `server.js`，测试在 `tests/`。
- 前端使用 CSS Modules；面向用户的文案必须同时更新 `src/i18n/zh.ts` 和 `src/i18n/en.ts`。
- 聊天数据位于 IndexedDB，桌面数据目录迁移逻辑在 `electron/data-directory.js`。修改持久化格式时必须考虑旧数据兼容、迁移和回退。
- 媒体厂商适配应保持厂商分支隔离，不得把某一厂商的协议字段泄漏到通用请求流程。

## 修改流程

1. 阅读相关实现和测试，记录当前行为与验证方式。
2. 从最新 `main` 创建描述性分支：`feat/`、`fix/`、`refactor/`、`docs/`、`test/`、`build/`、`ci/` 或 `chore/`。
3. 保持改动聚焦；用户已有未提交文件若与任务重叠，先理解并在其基础上增量修改。
4. 为用户可见变化补充 Changelog；只在版本发布任务中修改 `package.json` 版本。
5. 每次执行桌面打包或生成安装包前，必须询问用户是否更新版本号以及采用 `patch`、`minor` 还是 `major`。用户已在当前请求中明确版本决定时无需重复询问；不得默认沿用旧版本静默覆盖安装包。
6. 运行 `pnpm verify`。涉及构建、Electron、持久化或 UI 时，再运行对应验证：

```sh
pnpm build
pnpm desktop
pnpm desktop:pack
```

7. 审查 `git diff`，只暂存本次相关文件，并使用 Conventional Commits 提交。

## 完成标准

- 行为符合需求，异常路径和兼容性已考虑。
- 有可复现的自动化测试，或明确说明无法自动化的手工验证步骤。
- `pnpm verify` 通过；必要时构建和桌面启动验证通过。
- 中英文界面、主题、窄屏和键盘可访问性没有被意外破坏。
- 文档、Changelog、版本号和实际产物名称保持一致。
