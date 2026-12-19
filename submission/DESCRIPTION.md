# NCMParametricEQ

> **本项目是一个 vibecoding 项目**（由用户与 AI 编程助手协作完成）。

## 简介

NCMParametricEQ 是一个面向网易云音乐 3.x / BetterNCM 的现代参数均衡器插件。它通过 `FPAudioBus` 插入 FrontendPlay3 的 Web Audio 图，提供 AudioWorklet DSP 引擎、频谱与频响曲线、双声道电平表、A/B 对比和 AutoEQ / EqualizerAPO 兼容预设。

**依赖**：需要同时安装并启用 [FrontendPlay3](https://github.com/FFlollipop/FrontendPlay3) 1.01。

## 主要特性

- **参数均衡**：多频段 bell / shelf / high-pass / low-pass / notch 等类型；节点可直接在曲线上拖动调整。
- **DSP 引擎**：AudioWorklet 优先，失败时自动降级到原生 Biquad，状态里可见降级信息。
- **限幅输出**：可选输出限幅器，天花板与释放时间可调，参数会被范围钳制。
- **预设系统**：内置 3 个较温和的预设——平直、低频增强、人声清晰；内置与用户预设均可删除（内置可通过 `restoreFactoryPresets` 恢复）；支持导入/导出 AutoEQ 与 EqualizerAPO 文本，保留既有用户预设。
- **界面**：浅色与深色主题（默认深色，可切换并持久化）；曲线、频谱与节点绘制跟随主题；频段编辑浮窗可拖动，靠近节点时以 74% 不透明度出现、拖动时降至 24%，鼠标移入或输入参数时恢复清晰，移开 240ms 后淡出。
- **电平表**：单框双声道 L/R 长条，刻度显示在长条前方（+3 到 −39 dB），带峰值保持线。
- **A/B**：独立保存/切换两组频段快照。
- **兼容性**：BetterNCM `>= 1.0.0`，`ncm3-compatible: true`，需要 FrontendPlay3 提供的音频图。

## 安装

1. 先安装 FrontendPlay3（独立仓库）。
2. 下载本仓库 `dist/NCMParametricEQ-1.01.plugin`，放入 `C:\betterncm\plugins\`，重启网易云音乐。

## 仓库与反馈

- 插件仓库：<https://github.com/FFlollipop/NCMParametricEQ>
- 问题反馈：<https://github.com/FFlollipop/NCMParametricEQ/issues>
- 依赖插件 FrontendPlay3：<https://github.com/FFlollipop/FrontendPlay3>

## 构建与测试

```powershell
node tests\run.js
powershell -NoProfile -ExecutionPolicy Bypass -File tools\package-plugins.ps1 -OutDir dist -Force
powershell -NoProfile -ExecutionPolicy Bypass -File tools\verify-bundle.ps1 -Path dist
```

## 许可

GPL-3.0-or-later。完整文本见仓库根目录 `LICENSE`。
