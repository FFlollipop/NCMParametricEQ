# NCMParametricEQ

为网易云音乐 3.x 提供最多 **24 段参数均衡**。在曲线上拖动频段调节音色，实时对照调音前后的频谱。也可以导入 AutoEQ 耳机预设，再按听感微调。

**1.1.0** · Windows · BetterNCM 1.0.0 及以上 · [问题反馈](https://github.com/FFlollipop/NCMParametricEQ/issues)

> **需要先安装并启用 [FrontendPlay3](https://github.com/FFlollipop/FrontendPlay3)。** 均衡器只处理前端播放的音频。
>
> 本项目是一个 vibecoding 项目。

![均衡器编辑界面，彩色节点对应各频段，黄色曲线表示合并后的频响](docs/equalizer.png)

## 安装与升级

在 BetterNCM 插件市场先安装 **FrontendPlay3**，再安装 **NCMParametricEQ**，重启网易云音乐。

手动安装 1.1.0 时，完全退出网易云音乐，将两个同名旧包移到插件目录外备份，再把 `FrontendPlay3-1.1.0.plugin` 和 `NCMParametricEQ-1.1.0.plugin` 放进 `C:\betterncm\plugins\`。每个插件只保留一份。

## 第一次调音

1. 播放一首熟悉的歌，打开均衡器，确认右上角「旁路」已关闭。
2. 双击曲线区域添加频段。左右拖动改变频率，上下拖动改变增益。用滚轮调节 Q 值或滤波器斜率。
3. 打开「输入对照」。橙色是处理前的频谱，银蓝色是处理后的频谱。点击「冻结」可暂停频谱显示，音乐仍会继续播放。
4. 按 **B** 切换原声与调音效果，用 **A/B** 对比两套设置。满意后在预设库中保存。

已有耳机预设时，可直接从预设库导入 AutoEQ、Equalizer APO 或兼容的 JSON 文件。单个预设最多支持 24 段。

## 1.1.0 有什么变化

修复网易云最大化或使用非整数缩放时，面板上下颤动、曲线偶尔消失的问题。全屏编辑时可以直接打开预设库，按 Esc 逐层退出。

## 常见问题

**拖动频段却听不出变化？**

先关闭「旁路」，再确认 FrontendPlay3 显示「前端播放」。杜比、MP4 或播放异常时可能已切换到原生播放器，此时均衡器不会处理该音频。

**调高低音后出现失真怎么办？**

尝试「自动余量」或降低输出增益。自动余量根据静态频响估算衰减，以 −1 dB 为目标，最低可调至 −24 dB。实际瞬态仍可能过载，限幅器也不保证真峰值上限。

**左上角的 ±6、12、24 dB 会改变声音吗？**

只改变纵轴显示范围。放大后可以更细致地调整节点，已有频段的增益保持不变。

**引擎显示 Native 是否正常？**

正常。AudioWorklet 不可用时，插件会自动使用浏览器的原生滤波器。这里的 Native 指均衡器处理引擎，音乐仍由前端播放。

| 面板内快捷键 | 操作 |
| --- | --- |
| B | 切换旁路 |
| Ctrl + Z | 撤销，最多 40 步 |
| Ctrl + Y 或 Ctrl + Shift + Z | 重做 |
| Esc | 关闭当前弹窗、编辑卡片或全屏 |

<details>
<summary>开发者说明与本地测试</summary>

### 源码结构

- `manifest.json`  插件元数据
- `peq-core.js`  状态与预设/频段数据核心
- `peq-dsp-core.js`  频段标准化与滤波器系数
- `peq-dsp.js`  音频图挂接、engine 管理、限幅器
- `peq-worklet-engine.js`  AudioWorklet DSP 引擎源码
- `peq-plot.js`  频响/频谱/节点/VU 绘制
- `peq-preset.js`  AutoEQ / EqualizerAPO 解析与序列化
- `peq-ui.js`  设置面板 UI
- `peq-boot.js`  启动入口
- `fp-audio-bus.js`  音频宿主/插槽总线（与 FrontendPlay3 内副本必须字节一致）
- `preview.jpg`  商店预览图（1200px 宽）

### 构建与测试

在仓库根目录执行以下命令。

```powershell
$env:Path = 'C:\Program Files\nodejs;' + $env:Path
node tests\run.js
powershell -NoProfile -ExecutionPolicy Bypass -File tools\package-plugins.ps1 -OutDir dist -Force
powershell -NoProfile -ExecutionPolicy Bypass -File tools\verify-bundle.ps1 -Path dist
```

在浏览器打开 `tests/browser-analysis.html` 可检查 64 组面板布局。点击「测试频谱」可在独立的静音环境检查 1 kHz 增益、冻结、回落和动态缩放。

预设库与控件测试可打开 `tests/browser-ui.html` 查看结果。音频测试在隔离页面中按顺序加载 `peq-dsp-core.js`、`peq-core.js` 和 `peq-dsp.js`，再加载 `tests/browser-audio.js`。在点击事件中执行 `await testPeqAudio(window, 200)`，使用静音出口检查电平与故障恢复。该测试会修改测试页的 EQ 状态，应使用独立的测试环境。

</details>

## 许可

[GPL-3.0-or-later](LICENSE)
