/**
 * test-peq.js — NCMParametricEQ v3 状态迁移 / 预设 / 插入链 / 引擎降级
 *
 * 重点验证三件容易「看起来对但实际错」的事：
 *   1. 0.1.x 的 peq.state 能被迁移到 peq.v3.state，且旧键不被破坏；
 *   2. EQ 真的插在宿主 eqBus 与 analyser 之间（总线插槽），旁路时真的绕过所有滤波器；
 *   3. AudioWorklet 不可用 / 加载失败时自动降级到 BiquadFilter 且状态可见，绝不无声。
 *
 * License: GPL-3.0-or-later
 */
"use strict";

var path = require("path");
var assert = require("assert");
var fake = require("./fake-host");

var PEQ = path.join(__dirname, "..");

function peqFiles() {
    return ["fp-audio-bus.js", "peq-dsp-core.js", "peq-preset.js", "peq-worklet-engine.js", "peq-core.js", "peq-dsp.js", "peq-plot.js", "peq-ui.js"]
        .map(function (f) { return path.join(PEQ, f); });
}

// peq-core.js 依赖 peq-dsp-core.js（标准预设层还依赖 peq-preset.js），单测也按依赖顺序加载
function peqCoreOnly() {
    return [path.join(PEQ, "peq-dsp-core.js"), path.join(PEQ, "peq-preset.js"), path.join(PEQ, "peq-core.js")];
}

module.exports = async function run(t) {
    var hosts = [];
    function sandbox(files, opts) {
        var h = fake.createSandbox(files, opts || {});
        hosts.push(h);
        return h;
    }

    try {
        // ======================================================= 1. 状态迁移
        var legacy = {
            bands: [
                { id: "b1", freq: 120, gain: 4.5, q: 1.2, type: "peaking", enabled: true, color: "#ff0000" },
                { id: "b2", freq: 8000, gain: -3, q: 0.7, type: "highshelf", enabled: true }
            ],
            outputGain: 2.5,
            bypass: false,
            ab: { A: null, B: null },
            spectrumSmoothing: 0.5
        };
        var h1 = sandbox(peqCoreOnly(), {
            storage: { "peq.state": JSON.stringify(legacy) }
        });
        var core = h1.window.FP3PeqCore;
        var loaded = core.load();
        assert.strictEqual(loaded.source, "legacy", "应识别到 0.1.x 的 peq.state 并迁移");
        assert.strictEqual(loaded.migrated, true, "应标记 migrated");
        var st = core.getState();
        assert.strictEqual(st.bands.length, 2, "旧频段应被迁移");
        assert.strictEqual(st.bands[0].freq, 120, "频段参数应保留");
        assert.strictEqual(st.outputGain, 2.5, "输出增益应保留");
        assert.ok(st.spectrumSmoothing === 0.5 || st.spectrumSmoothing > 0, "旧平滑参数应保留");
        assert.ok(h1.storage["peq.state"], "旧键必须原样保留（不破坏回滚）");
        core.save(true);
        assert.ok(h1.storage["peq.v3.state"], "保存应写入新键 peq.v3.state");
        var re = JSON.parse(h1.storage["peq.v3.state"]);
        assert.strictEqual(re.bands.length, 2, "新键内容应与状态一致");
        t.ok("0.1.x peq.state → peq.v3.state 迁移（旧键保留）");

        // 重载走 v3 分支
        var h1b = sandbox(peqCoreOnly(), {
            storage: { "peq.v3.state": h1.storage["peq.v3.state"] }
        });
        assert.strictEqual(h1b.window.FP3PeqCore.load().source, "v3", "有 v3 状态时应直接读 v3");
        assert.strictEqual(h1b.window.FP3PeqCore.getState().bands.length, 2, "v3 状态应被正确读回");
        t.ok("v3 状态可重载（source=v3）");

        // 参数越界应被夹紧、频段数应有上限
        var many = [];
        for (var i = 0; i < 20; i++) many.push({ freq: 100000, gain: 999, q: 999, type: "banana" });
        var h1c = sandbox(peqCoreOnly(), {
            storage: { "peq.state": JSON.stringify({ bands: many }) }
        });
        var c1c = h1c.window.FP3PeqCore;
        c1c.load();
        var s1c = c1c.getState();
        assert.ok(s1c.bands.length <= 12, "频段数应被限制到 MAX_BANDS=12，实际 " + s1c.bands.length);
        assert.ok(s1c.bands[0].freq <= 20000 && s1c.bands[0].freq >= 20, "频率应夹紧到 20..20000，实际 " + s1c.bands[0].freq);
        assert.ok(Math.abs(s1c.bands[0].gain) <= 18, "增益应夹紧到 ±18dB，实际 " + s1c.bands[0].gain);
        assert.strictEqual(s1c.bands[0].type, "peaking", "未知类型应回退 peaking");
        t.ok("越界参数被夹紧 + 频段上限 12（脏数据不会把图搞坏）");

        // 预设（标准格式：peq.presets.v2，见 peq-preset.js）
        var saved = core.savePreset("我的测试预设", core.snapshotBands());
        assert.strictEqual(saved.ok, true, "首次保存应成功");
        var list = core.listPresets();
        var found = list.filter(function (p) { return p.name === "我的测试预设"; })[0];
        assert.ok(found, "自定义预设应被保存，实际 " + JSON.stringify(list.map(function (p) { return p.name; })));
        assert.ok(h1.storage["peq.presets.v2"], "预设应写入标准键 peq.presets.v2");
        var stored = JSON.parse(h1.storage["peq.presets.v2"])["我的测试预设"];
        assert.strictEqual(stored.schema, "fp3-peq-preset", "存储的预设必须是标准格式");
        assert.ok(Array.isArray(stored.bands), "标准预设要有 bands 数组");
        // 同名再存：默认不覆盖（UI 会弹二次确认）
        var again = core.savePreset("我的测试预设", core.snapshotBands());
        assert.strictEqual(again.ok, false, "同名保存默认应被拒绝");
        assert.strictEqual(again.reason, "exists", "拒绝原因应为 exists");
        var forced = core.savePreset("我的测试预设", core.snapshotBands(), { overwrite: true });
        assert.strictEqual(forced.ok, true, "带 overwrite 时允许覆盖");
        // 改坏再加载回来
        core.getState().bands.length = 0;
        core.loadPreset("我的测试预设");
        assert.strictEqual(core.getState().bands.length, 2, "加载预设应恢复频段");
        core.deletePreset("我的测试预设");
        assert.ok(!core.listPresets().some(function (p) { return p.name === "我的测试预设"; }), "删除预设应生效");
        var factory = core.listPresets().filter(function (p) { return p.factory; });
        assert.strictEqual(factory.length, 3, "应内置 3 个温和工厂预设，实际 " + factory.length);
        assert.ok(factory.some(function (p) { return p.name === "低频增强"; }), "应含低频增强");
        assert.ok(factory.some(function (p) { return p.name === "人声清晰"; }), "应含人声清晰");
        var delFactory = core.deletePreset("平直");
        assert.strictEqual(delFactory, true, "内置预设应允许删除");
        assert.ok(!core.listPresets().some(function (p) { return p.name === "平直"; }), "内置删除后应从列表消失");
        core.restoreFactoryPresets();
        assert.ok(core.listPresets().some(function (p) { return p.name === "平直"; }), "restoreFactoryPresets 应恢复内置预设");
        t.ok("预设存/取/删 + 同名覆盖确认 + 3 个内置预设（可删/可恢复）");

        // A/B
        core.loadPreset(factory[0].name);
        var snapA = core.snapshotBands();
        var bandsA = snapA.bands;
        core.saveAB("A");
        core.getState().bands.length = 0;
        core.saveAB("B");
        core.loadAB("A");
        assert.strictEqual(core.getState().bands.length, bandsA.length, "A/B 应能独立存取");
        core.loadAB("B");
        assert.strictEqual(core.getState().bands.length, 0, "B 槽应为空频段");
        t.ok("A/B 快照独立存取（A=" + bandsA.length + " 段，B=0 段）");

        // ======================================================= 2. 插入链
        function bootStack(opts) {
            opts = opts || {};
            // 独立发行仓库不应依赖 FrontendPlay3 的源码路径。这里用最小化的
            // FP3 兼容宿主（FPAudioBus host + 一条 eqBus → analyser → destination
            // 的音频图）验证 PEQ 的真实插槽接入和引擎降级行为。
            var h = sandbox(peqFiles(), opts);
            var w = h.window;
            var ctx = new w.AudioContext();
            var source = ctx.createGain();
            var eqBus = ctx.createGain();
            var analyser = ctx.createAnalyser();
            var destination = ctx.destination;
            source.connect(eqBus);
            var graphState = {
                ctx: ctx,
                source: source,
                eqBus: eqBus,
                analyser: analyser,
                destination: destination,
                attached: true
            };
            function detail() {
                return {
                    audioContext: ctx,
                    source: source,
                    eqBus: eqBus,
                    analyser: analyser,
                    destination: destination,
                    element: null,
                    isDolbyAtm: false
                };
            }
            w.FP3Audio = {
                version: "1.0-test",
                state: graphState,
                detail: detail
            };
            function rewire() {
                eqBus.disconnect();
                var tail = eqBus;
                var slots = w.FPAudioBus.getSlots();
                for (var i = 0; i < slots.length; i++) {
                    var out = slots[i].wire(tail, ctx);
                    if (out && typeof out.connect === "function") tail = out;
                }
                tail.connect(analyser);
                analyser.connect(destination);
            }
            w.FPAudioBus.setHost({
                id: "frontendplay3",
                version: "1.0-test",
                getContext: function () { return ctx; },
                getElement: function () { return null; },
                getHead: function () { return eqBus; },
                getAnalyser: function () { return analyser; },
                getDestination: function () { return destination; },
                rewire: rewire,
                isEnabled: function () { return true; }
            });
            w.FPAudioBus.emit(w.FPAudioBus.EVENTS.GRAPH_ATTACHED, detail());
            h.window.FP3PeqCore.load();
            h.window.FP3PeqDsp.autoHook();
            return h;
        }

        var h2 = bootStack({ audioContextOpts: { failWorklet: true } });
        await h2.settle(12);
        var dsp = h2.window.FP3PeqDsp;
        var core2 = h2.window.FP3PeqCore;
        var bus = h2.window.FPAudioBus;
        assert.ok(bus.getHost(), "FP3 应注册为 FPAudioBus 宿主");
        assert.strictEqual(bus.getHost().id, "frontendplay3", "宿主 id 应为 frontendplay3");
        // autoHook 会在 graphAttached 时自动接入
        assert.strictEqual(dsp.state.attached, true, "PEQ 应自动接入音频图");
        assert.ok(bus.hasSlot("parametriceq"), "PEQ 应以总线插槽方式插入（而非只靠 DOM 事件）");
        t.ok("PEQ 通过 FPAudioBus 插槽插入（slot=parametriceq）");

        // 加两个频段并应用
        core2.getState().bands = [
            core2.makeBand(100, 6, 0.9, "lowshelf"),
            core2.makeBand(3000, -5, 1.4, "peaking")
        ];
        core2.getState().bypass = false;
        dsp.applyNow();
        var d = dsp.state;
        assert.strictEqual(d.mode, "native", "AudioWorklet 不可用时应降级到 native 引擎");
        assert.strictEqual(d.degraded, true, "降级应可见（degraded=true）");
        assert.ok(d.filters.length >= 2, "应有 ≥2 个 BiquadFilterNode，实际 " + d.filters.length);
        var eqBus = h2.window.FP3Audio.state.eqBus;
        assert.ok(eqBus.__connections.indexOf(d.inBus) >= 0, "eqBus 应连到 PEQ 的 inBus");
        assert.ok(d.outBus.__connections.indexOf(h2.window.FP3Audio.state.analyser) >= 0, "PEQ 的 outBus 应连到 analyser");
        t.ok("EQ 真实插在 eqBus → inBus → filters → outBus → analyser（" + d.filters.length + " 个滤波器）");

        // ---- 4.0.0 输出级：native 引擎用 DynamicsCompressorNode 兜底 ----
        core2.getState().limiter = { enabled: true, ceilingDb: -2, releaseMs: 120, kneeDb: 2 };
        dsp.applyNow();
        var limNode = dsp.state.limiterNode;
        assert.ok(limNode, "打开限幅后 native 引擎应插入限幅节点");
        assert.strictEqual(limNode.__kind, "compressor", "native 限幅用 DynamicsCompressor，实际 " + (limNode && limNode.__kind));
        assert.strictEqual(limNode.threshold.value, -2, "threshold 应等于天花板");
        assert.strictEqual(limNode.ratio.value, 20, "ratio 应为 20（近似砖墙）");
        assert.ok(dsp.state.filters.indexOf(limNode) >= 0, "限幅节点应进入 filters 链（rebuild 时被回收）");
        t.ok("native 引擎限幅：DynamicsCompressor(threshold -2dB, ratio 20) 接在链尾");

        // 改天花板必须触发重建（signature 里带 limiter 字段）
        core2.getState().limiter.ceilingDb = -6;
        dsp.applyNow();
        var limNode2 = dsp.state.limiterNode;
        assert.ok(limNode2 && limNode2.threshold.value === -6, "改 ceiling 后应重建并更新 threshold（实际 " +
            (limNode2 ? limNode2.threshold.value : "null") + "）");
        t.ok("限幅器参数变化会触发链路重建（threshold 已更新为 -6dB）");

        core2.getState().limiter.ceilingDb = 0;
        dsp.applyNow();
        t.eq("0 dBFS 直接写入压缩器节点", dsp.state.limiterNode.threshold.value, 0);

        // 关掉限幅器应移除节点
        core2.getState().limiter.enabled = false;
        dsp.applyNow();
        assert.strictEqual(dsp.state.limiterNode, null, "关掉限幅后不应残留限幅节点");
        t.ok("关闭限幅后节点被移除（limiterNode = null）");

        // 脚本入口：setLimiter 只改传入字段，其余保持，并做范围夹紧
        var setRes = core2.setLimiter({ enabled: true, ceilingDb: -3 });
        assert.strictEqual(setRes.enabled, true, "setLimiter 应能打开限幅");
        assert.strictEqual(setRes.ceilingDb, -3, "setLimiter 应写入 ceilingDb");
        assert.strictEqual(setRes.releaseMs, 120, "未传入的字段应保持原值（120ms，来自前面的设置）");
        var clamped = core2.setLimiter({ ceilingDb: -99, releaseMs: 99999 });
        assert.strictEqual(clamped.ceilingDb, -12, "setLimiter 也要夹紧 ceilingDb");
        assert.strictEqual(clamped.releaseMs, 1000, "setLimiter 也要夹紧 releaseMs");
        t.ok("setLimiter 脚本入口：增量更新 + 范围夹紧（" + clamped.ceilingDb + "dB / " + clamped.releaseMs + "ms）");

        // 频谱专用分析仪（3.3.0）：宿主 analyser 只有 1024 bin，低频必然台阶。
        // 面板挂载后应从 outBus 分出一路 16384 点分析仪，并把 0 增益出口接进渲染图。
        var baseOutputs = d.outBus.__connections.slice();
        var uiHost = h2.window.document.createElement("div");
        h2.window.FP3PeqUI.mount(uiHost);
        h2.window.__flushRaf(3);
        var tapNode = null;
        var outConns = d.outBus.__connections || [];
        for (var ci = 0; ci < outConns.length; ci++) {
            if (outConns[ci].__kind === "analyser" && outConns[ci].fftSize === 16384) tapNode = outConns[ci];
        }
        assert.ok(tapNode, "频谱应从 outBus 分出专用的 16384 点分析仪");
        assert.strictEqual(tapNode.smoothingTimeConstant, 0, "分析仪自身不做平滑（平滑在 peq-plot 里做）");
        assert.strictEqual(tapNode.minDecibels, -120, "分析仪下限应是 -120dB");
        assert.strictEqual(tapNode.maxDecibels, 0, "分析仪上限应是 0dBFS");
        assert.strictEqual(tapNode.frequencyBinCount, 1024,
            "（假节点固定 1024，这里确认用的是 createAnalyser 出来的节点而不是宿主那个）");
        var sink = tapNode.__connections[0];
        assert.ok(sink && sink.__kind === "gain", "分析仪后面应串一个增益出口");
        assert.strictEqual(sink.gain.value, 0, "出口增益必须为 0（只为进入渲染图，不叠加音量）");
        assert.ok(sink.__connections.length > 0, "0 增益出口应接到 destination");
        h2.window.FP3PeqUI.destroy();
        t.eq("面板关闭后释放频谱输入边", d.outBus.__connections.indexOf(tapNode), -1);
        core2.getState().spectrumEnabled = false;
        h2.window.FP3PeqUI.mount(uiHost);
        h2.window.__flushRaf(3);
        var splitter = d.outBus.__connections.find(function (n) { return n.__kind === "splitter"; });
        assert.ok(splitter);
        var meterSink = splitter.__connections[0].__connections[0];
        t.eq("频谱关闭时电平表仍通过静音出口采样", meterSink.gain.value, 0);
        h2.window.FP3PeqUI.destroy();
        assert.deepStrictEqual(d.outBus.__connections, baseOutputs);
        t.ok("关闭面板后主输出恢复为打开前的全部连接");
        t.ok("频谱指标：专用 16384 点分析仪 + 0 增益出口（不叠加音量、不抢宿主 analyser）");

        // 旁路：必须真的绕过所有滤波器
        core2.getState().bypass = true;
        dsp.applyNow();
        assert.strictEqual(dsp.state.filters.length, 0, "旁路时不应保留滤波器节点");
        assert.ok(dsp.state.inBus.__connections.indexOf(dsp.state.outBus) >= 0, "旁路时 inBus 直连 outBus");
        assert.ok(h2.window.FP3Audio.state.analyser.__connections.indexOf(h2.window.FP3Audio.state.destination) >= 0, "analyser 始终接 destination");
        t.ok("旁路 = 真正绕过滤波器（inBus→outBus 直连）");

        // ======================================================= 3. worklet 可用时
        var h3 = bootStack({});
        await h3.settle(20);
        var dsp3 = h3.window.FP3PeqDsp;
        await h3.settle(20);
        assert.strictEqual(dsp3.state.mode, "worklet", "AudioWorklet 可用时应启用 worklet 引擎，实际 " + dsp3.state.mode);
        assert.ok(dsp3.state.workletReady, "workletReady 应为 true");
        assert.ok(dsp3.state.workletNode, "应创建 AudioWorkletNode");
        assert.strictEqual(dsp3.state.degraded, false, "worklet 正常时不应标降级");
        var downstream = dsp3.state.outBus.__connections.slice();
        var meterTap = dsp3.state.ctx.createAnalyser();
        dsp3.state.outBus.connect(meterTap);
        var config = h3.window.FP3PeqCore.getState();
        [false, true, false].forEach(function (bypass) {
            config.bypass = bypass;
            dsp3.applyNow();
            downstream.concat(meterTap).forEach(function (node) {
                assert.ok(dsp3.state.outBus.__connections.includes(node));
            });
        });
        t.ok("Worklet 参数刷新与旁路往返均保留宿主输出和表头连接");
        var wnode = dsp3.state.workletNode;
        assert.ok(wnode.__connections.indexOf(dsp3.state.outBus) >= 0, "worklet 节点应连到 outBus");
        // processor 收到过 state 消息
        assert.ok(wnode.__messages.some(function (m) { return m && m.type === "state"; }), "应向 processor 下发 state");
        t.ok("AudioWorklet 引擎启用（" + wnode.__name + "，已下发 " + wnode.__messages.length + " 条消息）");

        // 换引擎：native ↔ worklet
        dsp3.setEngine("native");
        await h3.settle(6);
        assert.strictEqual(dsp3.state.mode, "native", "setEngine('native') 应切换");
        dsp3.setEngine("worklet");
        await h3.settle(20);
        assert.strictEqual(dsp3.state.mode, "worklet", "setEngine('worklet') 应切回");
        t.ok("引擎可运行时切换（native ↔ worklet）");

        // ======================================================= 4. 画布映射
        var h4 = sandbox([path.join(PEQ, "peq-dsp-core.js"), path.join(PEQ, "peq-plot.js")]);
        var plot = h4.window.FP3PeqPlot;
        assert.ok(plot && typeof plot.create === "function", "应导出 plot.create");
        var canvas = h4.window.document.createElement("canvas");
        var p = plot.create(canvas);
        assert.ok(p, "plot.create 应返回绘图实例");
        // 新契约：矩形不可用时不建位图，映射测试前必须先让画布就绪
        assert.strictEqual(p.ready, false, "未调用 ensureSize 前不应就绪");
        assert.strictEqual(p.ensureSize(), true, "fake 容器 480×260 应可用");
        assert.strictEqual(canvas.width, 960, "位图应为 CSS 尺寸 × dpr(2)");
        // 对数频率轴往返
        var xs = [20, 100, 1000, 10000, 20000];
        for (var k = 0; k < xs.length; k++) {
            var back = p.xToFreq(p.freqToX(xs[k]));
            assert.ok(Math.abs(back - xs[k]) / xs[k] < 0.05, "频率轴往返误差应 <5%（" + xs[k] + " → " + back.toFixed(1) + "）");
        }
        t.ok("频率轴 log 映射往返稳定（20Hz..20kHz）");

        var bands = [core2.makeBand(1000, 0, 1, "peaking")];
        var px = p.freqToX(1000), py = p.dbToY(0);
        var hit = p.hitBand(bands, px, py, 20);
        assert.ok(hit && hit.index === 0, "命中测试应选中 1kHz 频段，实际 " + JSON.stringify(hit && hit.index));
        assert.strictEqual(p.hitBand(bands, px + 200, py, 20), null, "远处应未命中");
        t.ok("节点命中测试（画布点击选中频段）");
    } finally {
        hosts.forEach(function (h) { h.dispose(); });
    }
};
