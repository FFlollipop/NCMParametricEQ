/**
 * test-preset.js — 预设文件标准（AutoEQ / EqualizerAPO 兼容）与旧预设迁移
 *
 * 覆盖的用户问题：
 *   #2 预设文件要有标准、要能吃 AutoEQ 下载的文件；
 *   #3 「自己存的预设载不进去」——0.1.2 存的是裸数组，3.0.0 只认 {bands}。
 *
 * License: GPL-3.0-or-later
 */
"use strict";

var path = require("path");
var assert = require("assert");
var fake = require("./fake-host");

var PEQ = path.join(__dirname, "..");

function files(withDsp) {
    var out = [path.join(PEQ, "peq-dsp-core.js")];
    out.push(path.join(PEQ, "peq-preset.js"));
    if (withDsp !== false) out.push(path.join(PEQ, "peq-core.js"));
    return out;
}

// 一个真实的 AutoEQ 风格文件（Sennheiser HD600 之类）
var AUTOEQ_TEXT = [
    "# Sennheiser HD 600",
    "Preamp: -6.0 dB",
    "Filter 1: ON PK Fc 20 Hz Gain 3.0 dB Q 0.70",
    "Filter 2: ON LSC Fc 105 Hz Gain 5.5 dB Q 0.70",
    "Filter 3: ON PK Fc 1200 Hz Gain -2.4 dB Q 1.10",
    "Filter 4: OFF PK Fc 3000 Hz Gain 2.0 dB Q 1.40",
    "Filter 5: ON HSC Fc 10000 Hz Gain -4.0 dB Q 0.70"
].join("\n");

module.exports = async function run(t) {
    var hosts = [];
    function sandbox(f, opts) {
        var h = fake.createSandbox(f, opts || {});
        hosts.push(h);
        return h;
    }

    try {
        // ================================================ 1. 解析 AutoEQ 文件
        var h1 = sandbox(files());
        var P = h1.window.FP3PeqPreset;
        assert.ok(P, "应导出 FP3PeqPreset");
        assert.strictEqual(P.detect(AUTOEQ_TEXT), "autoEQ", "应识别为 AutoEQ/EqualizerAPO 文本");

        var r = P.parseText(AUTOEQ_TEXT);
        assert.strictEqual(r.ok, true, "AutoEQ 文本应能被解析，错误：" + r.error);
        assert.strictEqual(r.preset.preamp, -6, "Preamp 应被解析为 -6dB");
        assert.strictEqual(r.preset.bands.length, 5, "应解析出 5 个频段，实际 " + r.preset.bands.length);
        assert.strictEqual(r.preset.bands[1].type, "lowshelf", "LSC 应映射为 lowshelf");
        assert.strictEqual(r.preset.bands[4].type, "highshelf", "HSC 应映射为 highshelf");
        assert.strictEqual(r.preset.bands[3].enabled, false, "OFF 行应解析为禁用");
        assert.strictEqual(r.preset.bands[1].q, 0.7, "Q 应保留（AutoEQ 的架式滤波器靠 Q 定形状）");
        assert.strictEqual(r.preset.name, "Sennheiser HD 600", "注释首行应作为预设名");
        t.ok("解析 AutoEQ 文件（Preamp -6dB / 5 段 / LSC·HSC / OFF 行）");

        // BW → Q 换算（EqualizerAPO 常用 BW 而不是 Q）：Q = √(2^BW)/(2^BW−1)
        var rBw = P.parseText("Filter 1: ON PK Fc 1000 Hz Gain 3 dB BW Oct 1.0");
        assert.strictEqual(rBw.ok, true, "BW 写法也应能解析");
        assert.ok(Math.abs(P.bwToQ(1) - Math.SQRT2) < 0.01, "BW 1 oct 应对应 Q≈1.414，实际 " + P.bwToQ(1));
        assert.ok(Math.abs(rBw.preset.bands[0].q - P.bwToQ(1)) < 1e-9, "解析出的 Q 应等于换算值");
        t.ok("BW Oct → Q 换算（BW 1 oct → Q " + P.bwToQ(1).toFixed(3) + "）");

        // 不像 EQ 文件的输入应明确失败，而不是静默产出空预设
        var bad = P.parseText("hello world");
        assert.strictEqual(bad.ok, false, "非 EQ 文本应失败");
        t.ok("非 EQ 文本明确报错（不静默产出空预设）");

        // ================================================ 2. 导出 → 再解析（无损）
        var exported = P.serializeText(r.preset);
        assert.ok(/^Preamp: -6(\.0)? dB/m.test(exported), "导出文本应含 Preamp 行，实际：\n" + exported);
        assert.ok(/^Filter 1: ON /m.test(exported), "导出文本应含 Filter 行");
        assert.ok(/^# fp3: /m.test(exported), "导出文本应含私有附加行（承载 disabled/slope）");

        var back = P.parseText(exported);
        assert.strictEqual(back.ok, true, "自己导出的文件必须能再读回来");
        assert.strictEqual(back.preset.bands.length, 5, "往返后频段数不变");
        assert.strictEqual(back.preset.preamp, r.preset.preamp, "往返后 Preamp 不变");
        var b1 = back.preset.bands[3];
        assert.strictEqual(b1.enabled, false, "往返后 OFF 状态应保留（靠 # fp3 附加行）");
        assert.ok(Math.abs(back.preset.bands[1].gain - 5.5) < 0.06, "往返后增益应保留");
        t.ok("导出 → 再导入往返无损（含禁用状态）");

        // 我们导出的文件也必须能被「外部 AutoEQ 工具」直接吃：Filter 行必须是标准格式
        var filterLines = exported.split(/\r?\n/).filter(function (l) { return /^Filter /.test(l); });
        filterLines.forEach(function (l) {
            assert.ok(/^Filter \d+: (ON|OFF) [A-Z]+ Fc [\d.]+ Hz( Gain -?[\d.]+ dB)? Q [\d.]+$/.test(l), "非标准的 Filter 行：" + l);
        });
        t.ok("导出的 Filter 行符合 EqualizerAPO 语法（外部工具可直接用）");

        // ================================================ 3. 旧预设迁移
        var legacyPresets = {
            // 0.1.2 的真实写法：值就是一个裸数组
            "我的人声": [
                { id: "b1", freq: 250, gain: -3, q: 1.0, type: "peaking", enabled: true },
                { id: "b2", freq: 2600, gain: 3, q: 1.2, type: "peaking", enabled: true }
            ],
            "旧快照": { bands: [{ freq: 60, gain: 4, q: 0.7, type: "lowshelf" }], outputGain: 1.5 }
        };
        var h3 = sandbox(files(), {
            storage: { "peq.presets": JSON.stringify(legacyPresets) }
        });
        var C = h3.window.FP3PeqCore;
        C.load();
        var migrated = C.listPresets().filter(function (p) { return !p.factory; });
        var names = migrated.map(function (p) { return p.name; });
        assert.strictEqual(names.length, 2, "两个旧预设都应出现在列表里，实际 " + JSON.stringify(names));
        assert.ok(names.indexOf("我的人声") >= 0 && names.indexOf("旧快照") >= 0, "预设名应保留，实际 " + JSON.stringify(names));

        var store = JSON.parse(h3.storage["peq.presets.v2"]);
        assert.strictEqual(store["我的人声"].schema, "fp3-peq-preset", "迁移后应是标准格式");
        assert.strictEqual(store["我的人声"].bands.length, 2, "裸数组的 2 段应被搬过来");
        assert.strictEqual(store["旧快照"].preamp, 1.5, "outputGain 应映射成 preamp");
        assert.ok(h3.storage["peq.presets"], "旧键 peq.presets 必须保留（回滚安全）");

        // 关键：#3 的复现与修复 —— 迁移后的预设必须真的能载入
        C.getState().bands.length = 0;
        var okLoad = C.loadPreset("我的人声");
        assert.strictEqual(okLoad, true, "迁移后的旧预设必须可载入");
        assert.strictEqual(C.getState().bands.length, 2, "载入后应有 2 段（旧版这里是 0 段 = 用户说的「载不进去」）");
        assert.strictEqual(C.getState().bands[0].freq, 250, "参数应正确恢复");
        t.ok("0.1.2 裸数组预设 → 标准格式迁移，且真的能载入（修复 #3）");

        // 迁移是幂等的
        C.load();
        assert.strictEqual(JSON.parse(h3.storage["peq.presets.v2"])["我的人声"].bands.length, 2, "重复迁移不应破坏数据");
        t.ok("迁移幂等（重复 load 不重复写坏）");

        // ================================================ 4. 导入 / 覆盖 / 重命名
        var h4 = sandbox(files());
        var C4 = h4.window.FP3PeqCore;
        C4.load();
        var imp = C4.importPreset(AUTOEQ_TEXT, { apply: true });
        assert.strictEqual(imp.ok, true, "导入 AutoEQ 文本应成功，错误：" + imp.error);
        assert.strictEqual(C4.getState().bands.length, 5, "导入后应直接应用 5 段");
        assert.strictEqual(C4.getState().outputGain, -6, "Preamp 应落到 outputGain（-6dB 余量）");
        t.ok("导入 AutoEQ 文本并直接应用（Preamp → outputGain）");

        // 同名导入应自动改名而不是覆盖
        var imp2 = C4.importPreset(AUTOEQ_TEXT, { apply: false });
        assert.strictEqual(imp2.ok, true, "重名导入应成功");
        assert.ok(imp2.renamed && /\(2\)$/.test(imp2.name), "重名导入应自动加序号，实际 " + imp2.name);
        t.ok("重名导入自动改名（" + imp2.name + "）");

        var ren = C4.renamePreset(imp.name, "新名字");
        assert.strictEqual(ren.ok, true, "重命名应成功");
        assert.ok(!C4.hasPreset(imp.name) && C4.hasPreset("新名字"), "重命名后旧名消失新名存在");
        var renDup = C4.renamePreset("新名字", imp2.name, {});
        assert.strictEqual(renDup.ok, false, "重命名到已存在的名字应被拒绝（UI 弹确认）");
        assert.strictEqual(renDup.reason, "exists", "拒绝原因应为 exists");
        t.ok("预设重命名 + 撞名保护");

        // 导出的文本可直接下载/分享
        var txt = C4.exportPresetText("新名字");
        assert.ok(txt && /^Preamp: /m.test(txt), "导出文本应可用");
        var json = C4.exportPresetJson("新名字");
        assert.strictEqual(JSON.parse(json).schema, "fp3-peq-preset", "导出的 JSON 应是标准格式");
        t.ok("导出单个预设（.txt / .json 两种）");

        // 没有 peq-preset.js 时（老加载顺序）也不能崩
        var h5 = sandbox([path.join(PEQ, "peq-dsp-core.js"), path.join(PEQ, "peq-core.js")], {
            storage: { "peq.presets": JSON.stringify({ "裸数组": [{ freq: 500, gain: 2, q: 1, type: "peaking" }] }) }
        });
        var C5 = h5.window.FP3PeqCore;
        C5.load();
        assert.strictEqual(C5.loadPreset("裸数组"), true, "缺少 peq-preset.js 时也要能载入旧预设（降级实现）");
        assert.strictEqual(C5.getState().bands.length, 1, "降级实现也要恢复频段");
        t.ok("缺少 peq-preset.js 时自动降级（不会因为加载顺序崩溃）");

        // ================================================ 5. 预设脏标记
        var h6 = sandbox(files());
        var C6 = h6.window.FP3PeqCore;
        C6.load();
        C6.loadPreset("低频增强");
        assert.strictEqual(C6.presetState().dirty, false, "刚载入时应是干净的");
        C6.getState().bands[0].gain = 7.5;
        assert.strictEqual(C6.presetState().dirty, true, "改动频段后应标记为脏（UI 显示 *）");
        C6.savePreset("低频增强 改", C6.snapshotBands());
        assert.strictEqual(C6.presetState().name, "低频增强 改", "另存后当前预设名应更新");
        t.ok("预设脏标记（载入/改动/另存后的 * 状态正确）");
    } finally {
        hosts.forEach(function (h) { h.dispose(); });
    }
};
