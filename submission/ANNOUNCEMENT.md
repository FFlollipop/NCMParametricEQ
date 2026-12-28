# NCMParametricEQ 发布文案（草稿）

## 短版（论坛 / QQ群 / 评论区）

【BetterNCM 插件发布】NCMParametricEQ 1.1.0
网易云音乐 3.x 的现代参数均衡器：AudioWorklet DSP、频谱与频响曲线、A/B 对比、AutoEQ/EqualizerAPO 预设、深色/浅色主题、单框双声道 VU 表。
本项目是一个 vibecoding 项目（用户 + AI 编程助手协作）。需要同时安装 FrontendPlay3。
插件仓库：https://github.com/FFlollipop/NCMParametricEQ
依赖：https://github.com/FFlollipop/FrontendPlay3

## 长版（发布说明 / Release Notes）

### NCMParametricEQ 1.1.0

> 本项目是一个 vibecoding 项目（由用户与 AI 编程助手协作完成）。

NCMParametricEQ 是面向网易云音乐 3.x / BetterNCM 的参数均衡器插件，通过 `FPAudioBus` 插入 FrontendPlay3 的 Web Audio 图。

修复网易云最大化和非整数缩放时曲线消失、面板上下颤动的问题。画布像素尺寸在绘图前统一更新，缩放或切换全屏时保留原有频段与音频处理设置。

最多 24 段。用「输入对照」比较处理前后的频谱，「冻结」只暂停频谱绘制。可放大编辑，用 Esc 收起，支持撤销与重做。

自动余量按静态频响峰值估算所需衰减，保留已有的更低增益。原生引擎用压缩器近似限幅，Worklet 使用采样峰值限幅，两者都不保证真峰值上限。

#### 功能亮点

- **参数均衡**：多频段 bell / shelf / high-pass / low-pass 等类型；曲线上节点可直接拖动。
- **DSP 引擎**：AudioWorklet 优先，不可用时自动降级原生 Biquad / IIR 并可见提示。
- **限幅输出**：可选输出限幅，天花板与释放时间可调。
- **预设**：内置 3 个较温和的预设——平直、低频增强、人声清晰；内置与用户预设均可删除（内置可恢复），保留既有用户预设；支持 AutoEQ / EqualizerAPO 导入导出。
- **界面**支持深浅主题。悬停预览频段，单击固定浮窗，拖动时读数自动避开相邻节点。全屏可直接打开预设库。
- **频谱**默认叠加输入与输出，快速起音、平滑回落，支持冻结对照。图表左上角可直接选择 ±6、±12 和 ±24 dB。
- **VU 表**：单框双声道 L/R 长条，前方刻度（+3 到 −60 dB）与峰值保持线。
- **A/B 对比**：独立快照切换。

#### 安装

1. 先安装并启用 FrontendPlay3 1.1.0。
2. 下载 `dist/NCMParametricEQ-1.1.0.plugin`（或从 Release 下载），放入 `C:\betterncm\plugins\`。
3. 重启网易云音乐。

#### 兼容性

- BetterNCM `>= 1.0.0`
- 网易云音乐 3.x（`ncm3-compatible: true`）
- 需要 FrontendPlay3 提供 Web Audio 图
- 许可证：GPL-3.0-or-later

#### 链接

- 插件仓库：<https://github.com/FFlollipop/NCMParametricEQ>
- 问题反馈：<https://github.com/FFlollipop/NCMParametricEQ/issues>
- 依赖 FrontendPlay3：<https://github.com/FFlollipop/FrontendPlay3>
