# NCMParametricEQ 1.01

> **本项目是一个 vibecoding 项目**

## 简介

NCMParametricEQ 是配合 **FrontendPlay3** 使用的 Pro-Q 风格参数均衡器。它连接到 FrontendPlay3 的 Web Audio 图（`fp-audio-bus.js`），提供专业可视化均衡、频谱分析、预设与输出级处理。

**依赖**：需要同时安装并启用 **FrontendPlay3 1.01**；本插件不直接接管 `channel.call`。

## 相关仓库

FrontendPlay3 独立发布于：<https://github.com/FFlollipop/FrontendPlay3>（本插件需其提供 Web Audio 图）。

## 功能

- **滤波器**：峰值、低架、高架、低通、高通、陷波、带通、倾斜；节点可拖拽，频段列表可展开精调。
- **DSP**：优先 AudioWorklet 引擎，失败自动回退原生 BiquadFilter；可切换 auto / worklet / native。
- **频响可视化**：16k 点实时频谱、静态频响曲线、频段彩色节点。
- **频段浮窗**：可按住标题栏拖动并约束在绘图区内；靠近时 74% 不透明度，拖动节点时 24%，悬停/输入/拖动弹窗时 100%，离开 240ms 后淡出，Esc 或点击空白立即收起。
- **预设**：内置 3 个温和预设（平直 / 低频增强 / 人声清晰）；内置与用户预设均可删除（墓碑记录，可恢复）；支持 AutoEQ / EqualizerAPO / JSON 导入导出、搜索、另存、重命名、复制。
- **输出级**：输出增益、真峰值限幅器、A/B 对比。
- **VU 表**：单框双声道 L/R 柱，刻度 +3…-39 dB 叠加在柱体前方（不遮挡、不位于频谱后方），峰值保持读数。
- **主题**：默认深色，可切换浅色并持久化（localStorage `peq.theme`）。
- **1.01 变更**：轻量界面与显示优化：分区标题强调条、画布高度与 VU 表刻度可读性、彩色图例、状态胶囊、主题/引擎文案和头部操作区布局；不改变音频处理逻辑。
- **1.0 变更**：移除动态 EQ（DSP、worklet、图形与编辑器全链路）；旧预设中的 `dyn` 字段读取时静默忽略。
- **兼容**：`ncm3-compatible: true`，BetterNCM `>= 1.0.0`，网易云音乐 3.x。

## 安装

将 `dist/NCMParametricEQ-1.01.plugin` 放入 `C:\betterncm\plugins\`，同时确保 `FrontendPlay3-1.01.plugin` 已安装并启用。

## 文件

- `manifest.json`：插件元数据
- `peq-core.js`：状态与预设/频段数据核心
- `peq-dsp-core.js`：频段标准化与滤波器系数
- `peq-dsp.js`：音频图挂接、engine 管理、限幅器
- `peq-worklet-engine.js`：AudioWorklet DSP 引擎源码
- `peq-plot.js`：频响/频谱/节点/VU 绘制
- `peq-preset.js`：AutoEQ / EqualizerAPO 解析与序列化
- `peq-ui.js`：设置面板 UI
- `peq-boot.js`：启动入口
- `fp-audio-bus.js`：音频宿主/插槽总线（与 FrontendPlay3 内副本必须字节一致）
- `preview.jpg`：商店预览图（1200px 宽）

## 构建与测试

在仓库根目录执行：

```powershell
$env:Path = 'C:\Program Files\nodejs;' + $env:Path
node tests\run.js
powershell -NoProfile -ExecutionPolicy Bypass -File tools\package-plugins.ps1 -OutDir dist -Force
powershell -NoProfile -ExecutionPolicy Bypass -File tools\verify-bundle.ps1 -Path dist
```

## 仓库链接

本仓库地址为 <https://github.com/FFlollipop/NCMParametricEQ>。设置页页脚的「源码仓库」「问题反馈」分别指向该仓库与 `/issues`；若之后更改仓库名，请同步修改 `peq-ui.js` 顶部 `REPO_URL` 并重新打包。

## 许可

GPL-3.0-or-later。见仓库根目录 `LICENSE`。
