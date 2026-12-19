# BetterNCM-Plugins 提交文案 — NCMParametricEQ

> 提交目标仓库：<https://github.com/BetterNCM/BetterNCM-Plugins>
> 提交内容：在 `plugins-list/` 新增 `NCMParametricEQ.json`。本插件与 FrontendPlay3 是两个独立发布的仓库，请分别提交。

## 建议 PR 标题

`Add NCMParametricEQ plugin`

## 建议 PR 正文（可直接粘贴）

### 插件信息

- 名称：NCMParametricEQ
- 插件仓库：<https://github.com/FFlollipop/NCMParametricEQ>
- 默认分支：`main`
- subpath：`/`
- 版本：1.01
- 作者：FFlollipop
- BetterNCM 要求：`>= 1.0.0`
- 网易云音乐要求：3.x（`ncm3-compatible: true`）
- 许可证：GPL-3.0-or-later
- 依赖：需要同时安装并启用 FrontendPlay3 1.01（独立仓库：<https://github.com/FFlollipop/FrontendPlay3>）

### plugins-list 条目

新增文件 `plugins-list/NCMParametricEQ.json`：

```json
{
  "name": "NCMParametricEQ",
  "repo": "FFlollipop/NCMParametricEQ",
  "branch": "main",
  "subpath": "/",
  "author": "FFlollipop"
}
```

### 插件简介

> 本项目是一个 vibecoding 项目（由用户与 AI 编程助手协作完成）。

NCMParametricEQ 是面向网易云音乐 3.x / BetterNCM 的参数均衡器插件。它通过 `FPAudioBus` 插入 FrontendPlay3 的 Web Audio 图，提供 AudioWorklet DSP 引擎（失败自动降级原生 Biquad）、频谱与频响曲线、A/B 快照、限幅输出和 AutoEQ / EqualizerAPO 兼容预设。界面支持深色（默认）/浅色主题、可拖动浮窗、单框双声道 VU 表；内置 3 个温和预设且均可删除与恢复。

### 检查

- [x] 插件源码位于公开仓库根目录，运行所需 JS、`manifest.json`、`preview.jpg` 均直接可见
- [x] 提供 `LICENSE`（GPL-3.0-or-later）
- [x] `manifest.json` 字段完整，`injects.Main` 顺序正确，版本号 1.01
- [x] `preview.jpg` 已提供并在 manifest 中声明
- [x] 本地测试通过：128 项通过 / 0 失败（独立仓库，集成测试内置最小 FP3 兼容 host）
- [x] 打包与 `verify-bundle.ps1` 校验通过
- [x] `.betterncm-ignore` 已排除 `tests/`、`tools/`、`submission/`、`dist/` 等非运行时文件
- [x] 仓库地址与作者已配置为 `FFlollipop`
- [ ] 已推送仓库 `main` 分支，并确认 Raw 文件 / `dist` 可访问
- [ ] 已先提交/发布 FrontendPlay3 仓库
- [ ] PR 已提交到 BetterNCM-Plugins

### 备注

- 本插件与 FrontendPlay3 分开发布：FrontendPlay3 单独提交一份 `plugins-list` 条目，PEQ 的条目只指向自己仓库。
- 当前预构建产物：`dist/NCMParametricEQ-1.01.plugin`，159,307 字节，SHA-256 `1B525048491F4CFDF43FEBD54D2C5EB4E28F29EA9F0E57BBBB1F37C1C24D9A74`（GitHub 链接版）。
