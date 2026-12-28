/**
 * run.js — 零依赖测试运行器（NCMParametricEQ）
 *
 * 用法：
 *   node tests/run.js            # 跑全部
 *   node tests/run.js peq ui     # 只跑名字包含 peq / ui 的用例
 *
 * License: GPL-3.0-or-later
 */
"use strict";

var SUITES = [
    { id: "native", name: "1.1.0 native", file: "./test-native" },
    { id: "dsp", name: "DSP 核心（系数 / 曲线 / 斜率 / 静态 EQ）", file: "./test-dsp-core" },
    { id: "worklet", name: "AudioWorklet 引擎（真实处理音频块）", file: "./test-worklet" },
    { id: "preset", name: "预设标准（AutoEQ 解析 / 导出往返 / 旧预设迁移）", file: "./test-preset" },
    { id: "peq", name: "PEQ 集成（迁移 / 预设 / 插入链 / 引擎降级 / 画布）", file: "./test-peq" },
    { id: "ui", name: "PEQ 面板（首帧拉伸 / 控件委托 / 预设管理器 / 主题与 VU）", file: "./test-ui" }
];
/**
 * run.js — 零依赖测试运行器
 *
 * 用法：
 *   node tests/run.js            # 跑全部
 *   node tests/run.js ncm dsp    # 只跑名字包含 ncm / dsp 的用例
 *
 * License: GPL-3.0-or-later
 */
"use strict";


var filters = process.argv.slice(2).filter(function (a) { return a.indexOf("-") !== 0; });

var pass = 0, fail = 0, skipped = 0;
var failures = [];

function makeT(suite) {
    return {
        ok: function (msg) {
            pass++;
            console.log("  \u2713 " + msg);
        },
        eq: function (msg, actual, expected) {
            if (actual === expected) {
                pass++;
                console.log("  \u2713 " + msg);
            } else {
                fail++;
                var line = msg + " — 期望 " + JSON.stringify(expected) + "，实际 " + JSON.stringify(actual);
                console.log("  \u2717 " + line);
                failures.push(suite.name + " :: " + line);
            }
        },
        near: function (msg, actual, expected, tol) {
            var d = Math.abs(actual - expected);
            if (d <= tol) {
                pass++;
                console.log("  \u2713 " + msg + "  (" + fmt(actual) + " \u2248 " + fmt(expected) + ")");
            } else {
                fail++;
                var line = msg + " — 期望 " + fmt(expected) + " \u00b1 " + tol + "，实际 " + fmt(actual) + "（偏差 " + fmt(d) + "）";
                console.log("  \u2717 " + line);
                failures.push(suite.name + " :: " + line);
            }
        },
        fail: function (msg) {
            fail++;
            console.log("  \u2717 " + msg);
            failures.push(suite.name + " :: " + msg);
        }
    };
}

function fmt(v) {
    if (typeof v !== "number") return String(v);
    var a = Math.abs(v);
    if (a !== 0 && (a < 0.01 || a >= 1e6)) return v.toExponential(3);
    return (Math.round(v * 10000) / 10000).toString();
}

(async function main() {
    var t0 = Date.now();
    console.log("");
    for (var i = 0; i < SUITES.length; i++) {
        var suite = SUITES[i];
        if (filters.length && !filters.some(function (f) { return suite.id.indexOf(f) >= 0 || suite.name.indexOf(f) >= 0; })) {
            skipped++;
            continue;
        }
        console.log("[" + suite.id + "] " + suite.name);
        var t = makeT(suite);
        var before = fail;
        try {
            var mod = require(suite.file);
            await mod(t);
        } catch (e) {
            fail++;
            var detail = (e && e.stack) || String(e);
            console.log("  \u2717 未捕获异常：" + detail);
            failures.push(suite.name + " :: 未捕获异常 " + ((e && e.message) || e));
        }
        if (fail === before) console.log("  → 通过\n");
        else console.log("  → 有失败\n");
    }

    console.log("==================================================");
    console.log("通过 " + pass + "  失败 " + fail + (skipped ? ("  跳过套件 " + skipped) : "") + "  用时 " + (Date.now() - t0) + "ms");
    if (failures.length) {
        console.log("\n失败明细：");
        failures.forEach(function (f, i) { console.log("  " + (i + 1) + ". " + f); });
    }
    console.log("==================================================");
    process.exitCode = fail > 0 ? 1 : 0;
    // 有些用例会留下宿主定时器，强制退出避免挂住
    setTimeout(function () { process.exit(process.exitCode || 0); }, 50).unref();
})();
