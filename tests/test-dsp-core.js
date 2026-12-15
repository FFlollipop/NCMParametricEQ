/**
 * test-dsp-core.js — DSP 核心数学正确性
 *
 * 这一层的意义：UI 曲线和 AudioWorklet 的真实滤波都来自同一份 core，
 * 所以只要 core 的幅频响应是**解析正确**的，界面画出来的和耳朵听到的就是同一件事。
 *
 * 覆盖：
 *   1. peaking 在中心频率处的增益等于设定值；
 *   2. 远离中心频率基本不改变幅度；
 *   3. lowshelf/highshelf 的搁架增益正确、且 Q 参与陡度计算（AutoEQ 兼容）；
 *   4. LP/HP 斜率级联：12/24/48dB/oct 的 stageCount 与衰减斜率、fc 处 -3dB；
 *   5. tilt：低频 -g/2 / 高频 +g/2；
 *   6. 参数越界被 clamp；
 *   7. 缓冲复用；
 *   8. 曲线复用输出缓冲（热路径不留 GC 垃圾）。
 *
 * License: GPL-3.0-or-later
 */
"use strict";

var path = require("path");
var assert = require("assert");
var fake = require("./fake-host");

var PKG = path.join(__dirname, "..");

module.exports = async function run(t) {
    var host = fake.createSandbox([path.join(PKG, "peq-dsp-core.js")], { quiet: true });
    var core = host.window.FP3PeqDspCore;
    var FS = 48000;

    function mag(bands, freqs) {
        return core.magnitudeDb(bands, FS, Float32Array.from(freqs));
    }
    function one(band) { return [core.normalizeBand(band, 0)]; }

    try {
        // ---- 1. peaking 中心增益 ----
        var pk = one({ type: "peaking", freq: 1000, gain: 12, q: 1 });
        var m = mag(pk, [1000]);
        t.near("peaking 1000Hz +12dB 在中心频率处", m[0], 12, 0.05);

        // ---- 2. 远端几乎平坦 ----
        var far = mag(pk, [40, 60, 16000, 19000]);
        for (var i = 0; i < far.length; i++) {
            assert.ok(Math.abs(far[i]) < 0.6, "远端应接近 0dB，实际 " + far[i].toFixed(3) + " @" + [40, 60, 16000, 19000][i] + "Hz");
        }
        t.ok("peaking 远端（40/60/16k/19kHz）幅度偏差 < 0.6dB");

        // ---- 3. shelf：AutoEQ 语义（Q 参与形状计算） ----
        // 说明：Browser WebAudio 的 BiquadFilter lowshelf 忽略 Q，但 AutoEQ/EqualizerAPO
        // 导出的 LSC/HSC 用 Q 描述搁架陡度。为了能吃下 AutoEQ 预设（用户需求 #2），
        // 本实现采用 RBJ 的 Q 形式，所以「Q 无关」这条旧断言不再成立。
        var shelfQ = mag(one({ type: "lowshelf", freq: 200, gain: 6, q: 0.707 }), [20, 200]);
        t.near("lowshelf 200Hz +6dB 在 20Hz 处（Q=0.707）", shelfQ[0], 6, 0.3);
        t.near("lowshelf 拐点处约为增益一半", shelfQ[1], 3, 0.8);
        // 数学性质：搁架在拐点处恒为增益的一半（与 Q 无关）
        t.near("lowshelf 拐点处恒为增益一半（Q 无关的数学性质）", shelfQ[1], 3, 0.05);
        // 但过渡带宽度受 Q 控制（这才是吃下 AutoEQ 的 LSC/HSC 陡度所需）
        var shelfQ1 = mag(one({ type: "lowshelf", freq: 200, gain: 6, q: 0.5 }), [60, 700]);
        var shelfQ8 = mag(one({ type: "lowshelf", freq: 200, gain: 6, q: 8 }), [60, 700]);
        assert.ok(Math.abs(shelfQ8[0] - shelfQ1[0]) > 0.3,
            "Q 应影响搁架过渡带（AutoEQ 语义），60Hz 处 Q0.5=" + shelfQ1[0].toFixed(2) + "dB Q8=" + shelfQ8[0].toFixed(2) + "dB");
        assert.ok(Math.abs(shelfQ8[1] - shelfQ1[1]) > 0.3,
            "700Hz 处同理，实际 Q0.5=" + shelfQ1[1].toFixed(2) + "dB Q8=" + shelfQ8[1].toFixed(2) + "dB");
        t.ok("lowshelf 采用 Q 形式（可表达 AutoEQ 的 LSC/HSC 陡度）");
        // 极端 Q 不应产生 NaN / 无穷
        var extreme = mag(one({ type: "lowshelf", freq: 200, gain: 6, q: 24 }), [20, 200, 2000]);
        for (var ei = 0; ei < extreme.length; ei++) {
            assert.ok(isFinite(extreme[ei]), "极端 Q 下幅度必须有限，实际 " + extreme[ei]);
        }
        var hs = mag(one({ type: "highshelf", freq: 4000, gain: -8, q: 0.707 }), [20000]);
        t.near("highshelf 4kHz -8dB 在 20kHz 处", hs[0], -8, 0.4);

        // ---- 4. 斜率级联 ----
        t.eq("slope 12 → 1 级", core.stageCount({ type: "lowpass", slope: 12 }), 1);
        t.eq("slope 24 → 2 级", core.stageCount({ type: "lowpass", slope: 24 }), 2);
        t.eq("slope 48 → 4 级", core.stageCount({ type: "lowpass", slope: 48 }), 4);

        var lp = function (slope) {
            return one({ type: "lowpass", freq: 1000, slope: slope });
        };
        // Butterworth 级联在 fc 处各阶都应 ~-3dB
        t.near("lowpass 12dB/oct 在 fc 处 -3dB", mag(lp(12), [1000])[0], -3.01, 0.15);
        t.near("lowpass 48dB/oct 在 fc 处 -3dB", mag(lp(48), [1000])[0], -3.01, 0.3);
        // 4 倍频处：12dB/oct ≈ -24dB，48dB/oct ≈ -96dB
        var a1 = mag(lp(12), [4000])[0];
        var a4 = mag(lp(48), [4000])[0];
        t.near("lowpass 12dB/oct 在 4fc 处 ≈ -24dB", a1, -24, 2.5);
        t.near("lowpass 48dB/oct 在 4fc 处 ≈ -96dB", a4, -96, 6);
        assert.ok(a4 < a1 - 60, "48dB/oct 应比 12dB/oct 陡峭得多（" + a4.toFixed(1) + " vs " + a1.toFixed(1) + "）");
        t.ok("48dB/oct 在 4fc 的衰减远强于 12dB/oct");

        // ---- 5. tilt ----
        var tilt = one({ type: "tilt", freq: 1000, gain: 6, slope: 12 });
        var tm = mag(tilt, [20, 19000]);
        t.near("tilt +6dB 在 20Hz 处 ≈ -3dB", tm[0], -3, 1.0);
        t.near("tilt +6dB 在 19kHz 处 ≈ +3dB", tm[1], 3, 1.0);
        assert.ok(tm[1] - tm[0] > 3, "tilt 应形成高频上扬、低频下压（差 " + (tm[1] - tm[0]).toFixed(2) + "dB）");
        t.ok("tilt 斜率方向正确（高-低 = " + (tm[1] - tm[0]).toFixed(2) + "dB）");

        // ---- 6. clamp ----
        var wild = core.normalizeBand({ type: "nonsense", freq: 50000, gain: 99, q: 999, slope: 7 }, 3);
        t.eq("未知类型回退 peaking", wild.type, "peaking");
        t.eq("freq 上限 clamp 到 20000", wild.freq, 20000);
        t.eq("gain 上限 clamp 到 +18", wild.gain, 18);
        t.eq("Q 上限 clamp 到 18", wild.q, 18);
        t.eq("非法 slope 回退 12", wild.slope, 12);
        t.eq("缺省 id 用 fallback", wild.id, 3);

        // ---- 8. 缓冲复用 ----
        var freqs = new Float32Array(64);
        for (var f = 0; f < 64; f++) freqs[f] = 20 * Math.pow(1000, f / 63);
        var buf = new Float32Array(64);
        var out1 = core.magnitudeDb(pk, FS, freqs, buf);
        var out2 = core.magnitudeDb(pk, FS, freqs, buf);
        assert.strictEqual(out1, buf, "传入 out 应原地复用，不新建缓冲");
        assert.strictEqual(out2, buf);
        var maxD = 0;
        for (var d = 0; d < 64; d++) maxD = Math.max(maxD, Math.abs(out1[d] - out2[d]));
        t.eq("复用缓冲两次求值结果一致", maxD, 0);

        // ---- 9. 空频段 == 平坦 ----
        var flat = core.magnitudeDb([], FS, Float32Array.from([100, 1000, 10000]));
        t.eq("无频段时完全平坦", flat[0] + flat[1] + flat[2], 0);

        // ---- 10. 限幅器数学（4.0.0 输出级）----
        var lim = core.normalizeLimiter({ ceilingDb: -3, releaseMs: 5000, kneeDb: 99, enabled: true });
        t.eq("normalizeLimiter 夹紧 ceilingDb 到 -3", lim.ceilingDb, -3);
        t.eq("normalizeLimiter 夹紧 releaseMs 到 1000", lim.releaseMs, 1000);
        t.eq("normalizeLimiter 夹紧 kneeDb 到 12", lim.kneeDb, 12);
        t.eq("normalizeLimiter 只在 enabled===true 时开启", core.normalizeLimiter({ enabled: 1 }).enabled, false);

        // 透明性用**默认 2dB 膝盖**验证：kneeDb=12 时 -6dB 处本来就落在膝盖里，会轻微软化（这是设计）
        var tight = core.normalizeLimiter({ enabled: true, ceilingDb: -3, kneeDb: 2, releaseMs: 80 });
        var ceilLin = Math.pow(10, tight.ceilingDb / 20);
        t.eq("低于膝盖时增益为 1（完全透明）",
            core.limiterGain(ceilLin * 0.5, tight, FS), 1);
        var gOver = core.limiterGain(ceilLin * 4, tight, FS);
        assert.ok(gOver < 0.3, "4 倍超限应大幅压回（实际 " + gOver.toFixed(4) + "）");
        assert.ok(gOver > 0.02, "增益不应跌到 0（下限 0.02）");
        t.ok("超限时按比例压回（gain " + gOver.toFixed(4) + "）");
        // knee 区软化：刚好在 ceiling 上方一点，增益应略小于 1 但大于严格比值
        var kneeG = core.limiterGain(ceilLin * 1.01, tight, FS);
        assert.ok(kneeG <= 1 && kneeG > 0.9, "knee 区应只软化一点（实际 " + kneeG.toFixed(4) + "）");
        t.ok("knee 区只做少量软化（gain " + kneeG.toFixed(4) + "）");

        // softClip：低于 85% 天花板原样通过；超出被 tanh 压住但不超过天花板
        var c = 0.5;
        t.eq("softClip 低于阈值原样通过", core.softClip(0.1, c), 0.1);
        var sc = core.softClip(10, c);
        assert.ok(isFinite(sc) && sc <= c * 1.001 && sc > c * 0.9,
            "softClip 大力过载应收敛到天花板附近（实际 " + sc.toFixed(4) + "）");
        t.ok("softClip 把极端过载收敛到天花板（" + sc.toFixed(4) + " <= " + c + "）");

        // autoHeadroomDb：+12dB 的峰应至少让出 13dB（target -1）
        var hot = [{ id: "h", type: "peaking", freq: 1000, gain: 12, q: 1, enabled: true }];
        var hr = core.autoHeadroomDb(hot, FS, {});
        // 扫频是 96 点对数栅格，未必正好落在 1kHz 峰顶（实测 peaking 最大 11.99dB），
        // 所以要求「让出的余量 ≈ 13dB」而不是严格 >= 13
        assert.ok(hr <= -12.9, "12dB 峰应让出约 13dB 余量（实际 " + hr.toFixed(2) + "）");
        t.ok("autoHeadroomDb 对 +12dB 峰返回 " + hr.toFixed(2) + " dB");
        var flatHr = core.autoHeadroomDb([], FS, {});
        t.eq("平坦曲线不需要让余量", flatHr, 0);

        // 峰值表：250ms 回落
        // 回落系数是「每采样」的，单次调用几乎不动；要按真实时长推
        var m = core.makeMeter(FS);
        core.meterPush(m, 0.8, 0.5);
        var peakAfter = m.peak;
        for (var k = 0; k < Math.round(FS * 0.25); k++) core.meterPush(m, 0.0, 0.0);
        assert.ok(m.peak > 0 && m.peak < peakAfter * 0.5,
            "250ms 无信号后峰值应明显回落（" + peakAfter.toFixed(3) + " → " + m.peak.toFixed(3) + "）");
        t.ok("峰值表按 250ms 回落（" + peakAfter.toFixed(3) + " → " + m.peak.toFixed(3) + "）");
    } finally {
        host.dispose();
    }
};
