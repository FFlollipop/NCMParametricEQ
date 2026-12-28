# NCMParametricEQ

> **本项目是一个 vibecoding 项目**（由用户与 AI 编程助手协作完成）。

## 简介

NCMParametricEQ 是一个面向网易云音乐 3.x / BetterNCM 的现代参数均衡器插件。它通过 `FPAudioBus` 插入 FrontendPlay3 的 Web Audio 图，提供 AudioWorklet DSP 引擎、频谱与频响曲线、双声道电平表、A/B 对比和 AutoEQ / EqualizerAPO 兼容预设。

**依赖**：需要同时安装并启用 [FrontendPlay3](https://github.com/FFlollipop/FrontendPlay3) 1.1.0。

## 主要特性

- **参数均衡**：多频段 bell / shelf / high-pass / low-pass / notch 等类型；节点可直接在曲线上拖动调整。
- **DSP 引擎**：AudioWorklet 优先，失败时自动降级到原生 Biquad / IIR，状态里可见降级信息。
- **限幅输出**：可选输出限幅器，天花板与释放时间可调，参数会被范围钳制。
- **预设系统**：内置 3 个较温和的预设——平直、低频增强、人声清晰；内置与用户预设均可删除（内置可通过 `restoreFactoryPresets` 恢复）；支持导入/导出 AutoEQ 与 EqualizerAPO 文本，保留既有用户预设。
- **界面**支持深浅主题。悬停预览频段，单击固定浮窗，拖动时读数自动避开相邻节点。全屏可直接打开预设库。
- **频谱**默认叠加输入与输出，快速起音、平滑回落，支持冻结对照。图表左上角可直接选择 ±6、±12 和 ±24 dB。
- **电平表**：单框双声道 L/R 长条，刻度显示在长条前方（+3 到 −60 dB），带峰值保持线。
- **A/B**：独立保存/切换两组频段快照。
- **兼容性**：BetterNCM `>= 1.0.0`，`ncm3-compatible: true`，需要 FrontendPlay3 提供的音频图。

## 1.1.0 更新

修复网易云最大化和非整数缩放时曲线消失、面板上下颤动的问题。画布像素尺寸在绘图前统一更新，缩放或切换全屏时保留原有频段与音频处理设置。

最多 24 段。用「输入对照」比较处理前后的频谱，「冻结」只暂停频谱绘制。可放大编辑，用 Esc 收起，支持撤销与重做。

自动余量按静态频响峰值估算所需衰减，保留已有的更低增益。原生引擎用压缩器近似限幅，Worklet 使用采样峰值限幅，两者都不保证真峰值上限。

## 安装

1. 先安装 FrontendPlay3（独立仓库）。
2. 下载本仓库 `dist/NCMParametricEQ-1.1.0.plugin`，放入 `C:\betterncm\plugins\`，重启网易云音乐。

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
