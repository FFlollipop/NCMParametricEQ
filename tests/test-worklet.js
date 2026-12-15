/**
 * test-worklet.js — AudioWorklet 引擎真实处理音频块
 *
 * 这是整个 PEQ 里最容易「看起来对但其实是错的」的地方，所以不能只检查源码字符串，
 * 而是把 buildSource() 生成的源码放进一个模拟的 AudioWorkletGlobalScope 里
 * 真的 registerProcessor + new + process()，再喂正弦波测实际增益。
 *
 * 覆盖：
 *   1. 生成的源码可注册为 processor（语法与作用域正确）；
 *   2. 旁路为**逐样本直通**（不是「把滤波器系数设为 0」）；
 *   3. peaking +12dB 在 1kHz 的实测增益 ≈ +12dB；
 *   4. 48dB/oct lowpass 级联真的连乘（4 段而非只生效 1 段）；
 *   5. highpass 24dB/oct 的低频衰减量级正确；
 *   6. 立体声两声道都处理（且状态独立，不会互相污染）；
 *   7. outputGain 生效；
 *   8. meter 上报（inPeak/outPeak/GR）周期性发出；
 *   9. 静态 EQ 只影响配置频段的静态增益（无动态行为）。
 *
 * License: GPL-3.0-or-later
 */
"use strict";

var path = require("path");
var vm = require("vm");
var assert = require("assert");
var fake = require("./fake-host");

var PKG = path.join(__dirname, "..");
var SR = 48000;
var BLOCK = 128;

function buildProcessorScope(source) {
    var messages = [];
    var scope = {
        __messages: messages,
        __cls: null,
        __name: null,
        sampleRate: SR,
        console: { log: function () { }, warn: function () { }, error: function () { } },
        Math: Math, JSON: JSON, Number: Number, String: String, Object: Object, Array: Array,
        Float32Array: Float32Array, Float64Array: Float64Array, Uint8Array: Uint8Array,
        Error: Error, isFinite: isFinite, parseInt: parseInt, parseFloat: parseFloat,
        AudioWorkletProcessor: class AudioWorkletProcessor {
            constructor() {
                var self = this;
                this.port = {
                    postMessage: function (m) { messages.push(m); },
                    onmessage: null
                };
                void self;
            }
        },
        registerProcessor: function (name, cls) {
            scope.__name = name;
            scope.__cls = cls;
        }
    };
    vm.createContext(scope);
    vm.runInContext(source, scope, { filename: "peq-worklet.js" });
    return scope;
}

function dB(a, b) {
    return 20 * Math.log10(Math.max(a, 1e-12) / Math.max(b, 1e-12));
}

function rms(arr) {
    var s = 0;
    for (var i = 0; i < arr.length; i++) s += arr[i] * arr[i];
    return Math.sqrt(s / arr.length);
}

/**
 * 用给定频率持续激励 proc，返回最后 stableBlocks 个 block 的输出/输入 RMS。
 */
function drive(proc, opts) {
    opts = opts || {};
    var freq = opts.freq || 1000;
    var amp = opts.amp != null ? opts.amp : 0.5;
    var blocks = opts.blocks || 260;
    var stable = opts.stableBlocks || 24;
    var secondFreq = opts.secondFreq || 0;

    var ph1 = 0;
    var ph2 = 0;
    var inRmsAcc = 0, outRmsAcc = 0, inRmsAccR = 0, outRmsAccR = 0, cnt = 0;

    for (var b = 0; b < blocks; b++) {
        var inL = new Float32Array(BLOCK);
        var inR = new Float32Array(BLOCK);
        for (var i = 0; i < BLOCK; i++) {
            var v = amp * Math.sin(ph1);
            ph1 += 2 * Math.PI * freq / SR;
            inL[i] = v;
            if (secondFreq) {
                inR[i] = amp * 0.5 * Math.sin(ph2);
                ph2 += 2 * Math.PI * secondFreq / SR;
            } else {
                inR[i] = v;
            }
        }
        var outL = new Float32Array(BLOCK);
        var outR = new Float32Array(BLOCK);
        proc.process([[inL, inR]], [[outL, outR]]);
        if (b >= blocks - stable) {
            inRmsAcc += rms(inL); outRmsAcc += rms(outL);
            inRmsAccR += rms(inR); outRmsAccR += rms(outR);
            cnt++;
        }
    }

    return {
        gainDb: dB(outRmsAcc / cnt, inRmsAcc / cnt),
        gainDbR: dB(outRmsAccR / cnt, inRmsAccR / cnt),
        lastOut: null
    };
}

module.exports = async function run(t) {
    var host = fake.createSandbox([
        path.join(PKG, "peq-dsp-core.js"),
        path.join(PKG, "peq-worklet-engine.js")
    ], { quiet: true });
    var win = host.window;

    try {
        // ---- 1. 源码可注册 ----
        var src = win.FP3PeqWorklet.buildSource();
        assert.ok(src.length > 4000, "生成的 worklet 源码不应过短（实际 " + src.length + " 字符）");
        assert.ok(/registerProcessor\(\s*['"]fp-peq-engine['"]/.test(src), "必须注册 fp-peq-engine");
        var scope = buildProcessorScope(src);
        assert.strictEqual(scope.__name, "fp-peq-engine");
        assert.ok(scope.__cls, "应捕获到 processor 类");
        t.ok("worklet 源码可在 AudioWorkletGlobalScope 中注册（" + src.length + " 字符）");

        var proc = new scope.__cls();
        assert.strictEqual(typeof proc.process, "function");
        t.ok("processor 可实例化，process 可调用");

        // ---- 2. 旁路逐样本直通 ----
        proc.port.onmessage({ data: { type: "state", bands: [{ id: "b1", type: "peaking", freq: 1000, gain: 18, q: 1, enabled: true }], outputGain: 0, smoothMs: 5, bypass: true } });
        var inL = new Float32Array(BLOCK), inR = new Float32Array(BLOCK);
        for (var i = 0; i < BLOCK; i++) { inL[i] = 0.3 * Math.sin(i); inR[i] = -0.2 * Math.cos(i); }
        var outL = new Float32Array(BLOCK), outR = new Float32Array(BLOCK);
        proc.process([[inL, inR]], [[outL, outR]]);
        var maxDiff = 0;
        for (var j = 0; j < BLOCK; j++) {
            maxDiff = Math.max(maxDiff, Math.abs(outL[j] - inL[j]), Math.abs(outR[j] - inR[j]));
        }
        assert.strictEqual(maxDiff, 0, "旁路必须逐样本直通（最大偏差 " + maxDiff + "）");
        t.ok("旁路 = 真正直通（18dB 频段完全被绕开，逐样本零偏差）");

        // ---- 3. peaking 实测增益 ----
        proc.port.onmessage({ data: { type: "state", bands: [{ id: "b1", type: "peaking", freq: 1000, gain: 12, q: 2, enabled: true }], outputGain: 0, smoothMs: 5, bypass: false } });
        var r3 = drive(proc, { freq: 1000, blocks: 300 });
        t.near("peaking 1kHz +12dB 实测增益（1kHz 正弦）", r3.gainDb, 12, 1.2);

        // ---- 4. 48dB/oct lowpass 级联 ----
        proc.port.onmessage({ data: { type: "state", bands: [{ id: "lp", type: "lowpass", freq: 1000, slope: 48, enabled: true }], outputGain: 0, smoothMs: 5, bypass: false } });
        var r4 = drive(proc, { freq: 4000, blocks: 400 });
        assert.ok(r4.gainDb < -70, "48dB/oct 在 4fc 应衰减 > 70dB，实际 " + r4.gainDb.toFixed(1) + "dB");
        assert.ok(r4.gainDb > -125, "衰减不应低到非物理（> -125dB），实际 " + r4.gainDb.toFixed(1) + "dB");
        t.ok("48dB/oct lowpass 在 4fc 实测 " + r4.gainDb.toFixed(1) + "dB（≈ -96dB 理论值）");

        // 对照：12dB/oct 同样条件只应衰减 ~24dB → 说明级联真的在连乘
        proc.port.onmessage({ data: { type: "state", bands: [{ id: "lp", type: "lowpass", freq: 1000, slope: 12, enabled: true }], outputGain: 0, smoothMs: 5, bypass: false } });
        var r4b = drive(proc, { freq: 4000, blocks: 300 });
        t.near("同条件 12dB/oct 只衰减约 -24dB（对照）", r4b.gainDb, -24, 3);
        assert.ok(r4.gainDb < r4b.gainDb - 40, "48dB/oct 必须比 12dB/oct 陡得多（" + r4.gainDb.toFixed(1) + " vs " + r4b.gainDb.toFixed(1) + "）");
        t.ok("斜率级联确实逐级连乘，不是只生效最后一级");

        // ---- 5. highpass 24dB/oct ----
        proc.port.onmessage({ data: { type: "state", bands: [{ id: "hp", type: "highpass", freq: 1000, slope: 24, enabled: true }], outputGain: 0, smoothMs: 5, bypass: false } });
        var r5 = drive(proc, { freq: 250, blocks: 400 });
        t.near("24dB/oct highpass 在 1/4 fc 衰减", r5.gainDb, -48, 6);

        // ---- 6. 立体声独立状态 ----
        proc.port.onmessage({ data: { type: "state", bands: [{ id: "b1", type: "peaking", freq: 1000, gain: 12, q: 2, enabled: true }], outputGain: 0, smoothMs: 5, bypass: false } });
        var r6 = drive(proc, { freq: 1000, secondFreq: 4000, blocks: 300 });
        assert.ok(Math.abs(r6.gainDb - 12) < 1.5, "左声道（1kHz）应被 +12dB 提升，实际 " + r6.gainDb.toFixed(2));
        assert.ok(Math.abs(r6.gainDbR) < 2.5, "右声道（4kHz）应基本不受影响，实际 " + r6.gainDbR.toFixed(2));
        t.ok("立体声双声道各自处理（L " + r6.gainDb.toFixed(2) + "dB / R " + r6.gainDbR.toFixed(2) + "dB）");

        // ---- 7. outputGain ----
        proc.port.onmessage({ data: { type: "state", bands: [], outputGain: -6, smoothMs: 5, bypass: false } });
        var r7 = drive(proc, { freq: 1000, blocks: 200 });
        t.near("outputGain -6dB 生效（空频段仅过输出增益）", r7.gainDb, -6, 0.15);

        // ---- 8. meter 上报 ----
        var before = scope.__messages.length;
        drive(proc, { freq: 1000, blocks: 40 });
        var meters = [];
        for (var k = before; k < scope.__messages.length; k++) {
            if (scope.__messages[k].type === "meter") meters.push(scope.__messages[k]);
        }
        assert.ok(meters.length >= 3, "meter 应按每 8 block 上报，实际 " + meters.length + " 条");
        var lastMeter = meters[meters.length - 1];
        assert.ok(lastMeter.inPeak > 0.1, "meter 应报告输入峰值 > 0.1，实际 " + lastMeter.inPeak);
        assert.strictEqual(lastMeter.bypass, false);
        t.ok("meter 周期上报（" + meters.length + " 条/40 block，inPeak=" + lastMeter.inPeak.toFixed(3) + "）");

        // ---- 9. 去掉动态后：旧 dyn 字段被忽略 ----
        proc.port.onmessage({
            data: {
                type: "state",
                bands: [{
                    id: "old1", type: "peaking", freq: 1000, gain: 0, q: 1, enabled: true,
                    dyn: { enabled: true, thresholdDb: -30, rangeDb: 12, attackMs: 5, releaseMs: 100 }
                }],
                outputGain: 0, smoothMs: 5, bypass: false
            }
        });
        drive(proc, { freq: 1000, amp: 0.5, blocks: 80 });
        var lastMeterDyn = scope.__messages[scope.__messages.length - 1];
        assert.ok(!lastMeterDyn.bands || lastMeterDyn.bands.length === 0, "不应再上报动态 band GR");
        t.ok("旧预设里的 dyn 字段被忽略，静态 0dB 频段不做动态压缩");
        // ---- 10. 限幅器：超过天花板真的被压住 ----
        // 0 dBFS（amp=1.0）正弦、天花板 -1 dBFS → 输出峰值必须 <= ceiling（留 0.5dB 量测余量）
        var proc2 = new scope.__cls();
        proc2.port.onmessage({
            data: {
                type: "state", bands: [], outputGain: 0, smoothMs: 5, bypass: false,
                limiter: { enabled: true, ceilingDb: -1, releaseMs: 80, kneeDb: 2 }
            }
        });
        var peakMax = 0;
        for (var lb = 0; lb < 120; lb++) {
            var liL = new Float32Array(BLOCK), liR = new Float32Array(BLOCK);
            for (var lj = 0; lj < BLOCK; lj++) {
                var lv = 1.0 * Math.sin(2 * Math.PI * 440 * (lb * BLOCK + lj) / SR);
                liL[lj] = lv; liR[lj] = lv;
            }
            var loL = new Float32Array(BLOCK), loR = new Float32Array(BLOCK);
            proc2.process([[liL, liR]], [[loL, loR]]);
            for (var lk = 0; lk < BLOCK; lk++) {
                var av = Math.abs(loL[lk]);
                if (av > peakMax) peakMax = av;
            }
        }
        var ceilLin = Math.pow(10, -1 / 20);
        assert.ok(peakMax <= ceilLin * 1.02,
            "限幅后峰值必须不超过天花板（ceiling=" + ceilLin.toFixed(4) + "，实测 " + peakMax.toFixed(4) + "）");
        t.ok("限幅器把 0 dBFS 压到天花板内（峰值 " + (20 * Math.log(peakMax) / Math.LN10).toFixed(2) + " dBFS）");

        // ---- 11. 限幅器：安静信号逐样本透明 ----
        var proc3 = new scope.__cls();
        proc3.port.onmessage({
            data: {
                type: "state", bands: [], outputGain: 0, smoothMs: 5, bypass: false,
                limiter: { enabled: true, ceilingDb: -1, releaseMs: 80, kneeDb: 2 }
            }
        });
        var quietMaxDiff = 0;
        for (var qb = 0; qb < 60; qb++) {
            var qiL = new Float32Array(BLOCK), qiR = new Float32Array(BLOCK);
            for (var qj = 0; qj < BLOCK; qj++) {
                var qv = 0.05 * Math.sin(2 * Math.PI * 440 * (qb * BLOCK + qj) / SR);
                qiL[qj] = qv; qiR[qj] = qv;
            }
            var qoN = new Float32Array(BLOCK), qoR2 = new Float32Array(BLOCK);
            proc3.process([[qiL, qiR]], [[qoN, qoR2]]);
            for (var qk = 0; qk < BLOCK; qk++) {
                quietMaxDiff = Math.max(quietMaxDiff, Math.abs(qoN[qk] - qiL[qk]));
            }
        }
        assert.ok(quietMaxDiff < 1e-6, "低于天花板时限幅器必须逐样本透明（最大偏差 " + quietMaxDiff + "）");
        t.ok("限幅器对 -26 dBFS 信号逐样本透明（偏差 < 1e-6）");

        // ---- 12. 限幅器上报 GR ----
        var grReported = null;
        for (var mb = 0; mb < scope.__messages.length; mb++) {
            var msg = scope.__messages[mb];
            if (msg.type === "meter" && isFinite(msg.limiterGrDb) && msg.limiterGrDb > 0.5) {
                grReported = msg.limiterGrDb;
            }
        }
        assert.ok(grReported !== null, "限幅器应在压限时上报 limiterGrDb");
        t.ok("meter 上报限幅 GR（" + grReported.toFixed(2) + " dB）");

    } finally {
        host.dispose();
    }
};
