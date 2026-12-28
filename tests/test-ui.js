/**
 * test-ui.js — NCMParametricEQ 面板（Pro-Q 风格重写后）的冒烟与行为测试
 *
 * 覆盖用户第二轮报告的三件事：
 *   #1 首帧拉伸：矩形不可用时**绝不**建立 320×200 的错尺寸位图；
 *   #4 界面结构：品牌头 / 画布 / inspector / 页脚都在，按钮委托可点；
 *   #6 预设管理：保存 / 同名二次确认 / 删除二次确认 / 重命名 / 列表刷新；
 * 另外覆盖画布拖拽改频段、旁路按钮、输出增益滑块、destroy 清理。
 *
 * 只使用 fake-host 提供的保守 DOM 面（无 firstChild / 无冒泡），
 * 因此所有委托点击都以「root.dispatchEvent({type:'click', target: 子元素})」形式驱动。
 *
 * License: GPL-3.0-or-later
 */
"use strict";

var path = require("path");
var assert = require("assert");
var fake = require("./fake-host");

var PEQ = path.join(__dirname, "..");

function peqFiles() {
    return ["fp-audio-bus.js", "peq-dsp-core.js", "peq-preset.js", "peq-worklet-engine.js",
        "peq-core.js", "peq-dsp.js", "peq-plot.js", "peq-ui.js"]
        .map(function (f) { return path.join(PEQ, f); });
}

/** 在子树里找第一个 data-act 匹配的元素 */
function findByAct(node, act) {
    if (!node || !node.getAttribute) return null;
    if (node.getAttribute("data-act") === act) return node;
    var kids = node.children || [];
    for (var i = 0; i < kids.length; i++) {
        var r = findByAct(kids[i], act);
        if (r) return r;
    }
    return null;
}

function findByText(node, text) {
    if (!node) return null;
    if (node.textContent === text && node.tagName === "BUTTON") return node;
    var kids = node.children || [];
    for (var i = 0; i < kids.length; i++) {
        var r = findByText(kids[i], text);
        if (r) return r;
    }
    return null;
}

function findByClass(node, cls) {
    if (!node) return null;
    if (String(node.className || "").split(/\s+/).indexOf(cls) >= 0) return node;
    var kids = node.children || [];
    for (var i = 0; i < kids.length; i++) {
        var r = findByClass(kids[i], cls);
        if (r) return r;
    }
    return null;
}

function findAllByClass(node, cls, out) {
    out = out || [];
    if (!node) return out;
    if (String(node.className || "").split(/\s+/).indexOf(cls) >= 0) out.push(node);
    var kids = node.children || [];
    for (var i = 0; i < kids.length; i++) findAllByClass(kids[i], cls, out);
    return out;
}

function countClass(node, cls) {    if (!node) return 0;
    var n = String(node.className || "").split(/\s+/).indexOf(cls) >= 0 ? 1 : 0;
    var kids = node.children || [];
    for (var i = 0; i < kids.length; i++) n += countClass(kids[i], cls);
    return n;
}

/** 递归收集所有 class 命中的元素（管理器里的行可能被分组容器包着） */
function collectByClass(node, cls, out) {
    out = out || [];
    if (!node) return out;
    if (String(node.className || "").split(/\s+/).indexOf(cls) >= 0) out.push(node);
    var kids = node.children || [];
    for (var i = 0; i < kids.length; i++) collectByClass(kids[i], cls, out);
    return out;
}

/** 取最上层对话框（fake 里 modal layer 挂在 document.body 上） */
function topDialog(h) {
    var body = h.window.document.body;
    var layer = null;
    for (var i = body.__children.length - 1; i >= 0; i--) {
        var c = body.__children[i];
        if (String(c.className || "").indexOf("peq-modal-layer") >= 0) { layer = c; break; }
    }
    if (!layer || !layer.children.length) return null;
    var wrap = layer.children[layer.children.length - 1];
    var card = wrap.children[0];
    var head = card.children[0];
    var bodyEl = card.children[1];
    var foot = card.children[2];
    return {
        layer: layer,
        wrap: wrap,
        card: card,
        title: head.children[0] ? head.children[0].textContent : "",
        body: bodyEl,
        foot: foot,
        close: function () {
            var x = findByClass(head, "peq-x");
            if (x) x.dispatchEvent({ type: "click", target: x });
        },
        /** 点页脚上文字匹配的按钮 */
        click: function (label) {
            var b = findByText(foot, label);
            assert.ok(b, "对话框里应有「" + label + "」按钮");
            b.dispatchEvent({ type: "click", target: b });
            return b;
        }
    };
}

function bodyText(node) {
    if (!node) return "";
    var s = String(node.textContent || "");
    var kids = node.children || [];
    for (var i = 0; i < kids.length; i++) s += " " + bodyText(kids[i]);
    return s;
}

module.exports = async function run(t) {
    var hosts = [];

    /** 按 id 找频段（状态里） */
    function bandById(core, id) {
        var bs = core.getState().bands;
        for (var i = 0; i < bs.length; i++) if (String(bs[i].id) === String(id)) return bs[i];
        return null;
    }

    function sandbox(opts) {
        var h = fake.createSandbox(peqFiles(), opts || {});
        hosts.push(h);
        return h;
    }

    try {
        var h = sandbox();
        var w = h.window;
        var core = w.FP3PeqCore;
        var dsp = w.FP3PeqDsp;
        var UI = w.FP3PeqUI;

        core.load();
        dsp.autoHook();

        // ================================================== 1. 挂载与结构
        var host = w.document.createElement("div");
        var root = UI.mount(host);
        assert.ok(root, "mount 应返回根节点");
        assert.strictEqual(UI.version, "1.1.0", "PEQ UI 版本应为 1.1.0，实际 " + UI.version);
        assert.strictEqual(host.children.length, 1, "宿主里应只有一个根节点");
        assert.ok(findByClass(root, "peq-canvas"), "应有画布");
        assert.ok(findByClass(root, "peq-head"), "应有头部");
        assert.ok(findByClass(root, "peq-ins"), "应有 inspector");
        assert.ok(findByClass(root, "peq-foot"), "应有状态栏");
        assert.ok(findByAct(root, "save") != null, "应有保存按钮");
        assert.ok(findByAct(root, "lib") != null, "应有预设库按钮");
        assert.ok(findByAct(root, "bypass") != null, "应有 旁路开关");
        assert.ok(findByAct(root, "outgain") != null, "应有输出增益滑块");
        assert.ok(findByAct(root, "engine") != null, "应有引擎选择器");
        t.ok("面板挂载：头部 / 画布 / inspector / 页脚 / 关键控件齐全");

        ["input-spectrum", "freeze", "auto-gain", "zoom"].forEach(function (act) {
            var button = findByAct(root, act);
            assert.ok(button, act);
            var initial = act === "input-spectrum";
            root.dispatchEvent({ type: "click", target: button });
            assert.strictEqual(button.getAttribute("aria-pressed"), String(!initial));
            root.dispatchEvent({ type: "click", target: button });
            assert.strictEqual(button.getAttribute("aria-pressed"), String(initial));
            t.ok(act + " 可切换并还原");
        });

        root.dispatchEvent({ type: "click", target: findByAct(root, "undo") });
        t.eq("撤销最近一次自动余量编辑", core.getState().autoGain, true);
        root.dispatchEvent({ type: "click", target: findByAct(root, "redo") });
        t.eq("重做最近一次自动余量编辑", core.getState().autoGain, false);

        var handlers = {};
        w.addEventListener = function (type, fn) { handlers[type] = fn; };
        w.removeEventListener = function (type, fn) { if (handlers[type] === fn) delete handlers[type]; };
        root.dispatchEvent({type:"click",target:findByAct(root,"zoom")});
        var panel = UI.openPresetManager();
        var baseDialog = topDialog(h);
        t.eq("全屏时预设库仍可打开",baseDialog.title,"预设库");
        t.eq("打开弹窗时屏蔽编辑面板",root.getAttribute("aria-hidden"),"true");
        t.eq("预设库防止重复弹出",UI.openPresetManager() === panel,true);
        var hotSearch = findByClass(panel.body,"peq-input");
        hotSearch.value = "不存在的名称";
        hotSearch.dispatchEvent({type:"input"});
        t.eq("搜索空列表不保留可执行操作", !!findByAct(panel.body,"apply-preset"), false);
        hotSearch.value = "";
        hotSearch.dispatchEvent({type:"input"});
        var onlyMine = findByAct(panel.body,"filter-1");
        onlyMine.dispatchEvent({type:"click"});
        t.eq("我的预设不包含内置",countClass(panel.body,"peq-row"),0);
        baseDialog.click("粘贴导入…");
        t.eq("子窗口打开时屏蔽预设库",baseDialog.wrap.getAttribute("aria-hidden"),"true");
        function escapeDialog() {
            handlers.keydown({key:"Escape",preventDefault:function(){},stopPropagation:function(){}});
        }
        escapeDialog();
        t.eq("第一次 Esc 恢复预设库",topDialog(h).title,"预设库");
        t.eq("恢复父级可操作状态",baseDialog.wrap.getAttribute("aria-hidden"),"false");
        escapeDialog();
        t.eq("第二次 Esc 恢复全屏编辑器",root.getAttribute("aria-hidden"),"false");
        t.eq("Esc 关闭预设库时保留全屏",findByAct(root,"zoom").getAttribute("aria-pressed"),"true");
        t.eq("关闭最后弹窗后释放监听",typeof handlers.keydown,"undefined");
        root.dispatchEvent({type:"click",target:findByAct(root,"zoom")});

        // 主题：默认深色，可切换且写入 localStorage
        assert.strictEqual(root.getAttribute("data-theme"), "dark", "默认应为深色主题");
        var themeBtn = findByAct(root, "theme");
        assert.ok(themeBtn != null, "应有主题切换按钮");
        root.dispatchEvent({ type: "click", target: themeBtn });
        assert.strictEqual(root.getAttribute("data-theme"), "light", "点击后应切换到浅色主题");
        assert.strictEqual(h.storage["peq.theme"], "light", "主题选择应持久化到 localStorage");
        root.dispatchEvent({ type: "click", target: themeBtn });
        assert.strictEqual(root.getAttribute("data-theme"), "dark", "再次点击应切回深色主题");
        assert.strictEqual(h.storage["peq.theme"], "dark", "深色选择也应持久化");
        t.ok("主题切换：默认深色 / 浅色往返 / 持久化");

        // ================================================== 2. #1 首帧拉伸
        var plot = UI.plot();
        h.flushRaf(4);
        assert.strictEqual(plot.ready, true, "布局可用后应就绪");
        assert.strictEqual(plot.w, 480, "绘图宽度应等于容器 CSS 宽度");
        var cvs = findByClass(root, "peq-canvas");
        assert.strictEqual(cvs.width, 960, "位图宽度应为 CSS 宽度 × dpr(2)");
        assert.strictEqual(cvs.height, 520, "位图高度应为 CSS 高度 × dpr(2)");

        var drawCount = 0;
        var originalDraw = plot.draw;
        plot.draw = function () { drawCount++; return originalDraw.apply(this, arguments); };
        root.isConnected = false;
        h.flushRaf(60);
        t.eq("面板脱离 DOM 后 60 帧绘制数", drawCount, 0);
        root.isConnected = true;
        h.flushRaf(1);
        t.eq("面板重新挂载后第一帧恢复绘制", drawCount, 1);
        plot.draw = originalDraw;

        // 容器未布局（rect 全 0）时：不建位图、这一帧不画
        cvs.getBoundingClientRect = function () { return { width: 0, height: 0, left: 0, top: 0 }; };
        plot.invalidateSize();
        var okSize = plot.ensureSize();
        assert.strictEqual(okSize, false, "矩形不可用时应返回 false");
        assert.strictEqual(plot.ready, false, "矩形不可用时应标记未就绪");
        assert.strictEqual(cvs.width, 960, "矩形不可用时位图必须保持不变（不能被改成 320×200 假的尺寸）");
        assert.strictEqual(plot.draw({ bands: [] }), false, "未就绪时 draw 应拒绝绘制");

        // 真实尺寸回来（例如 900×260）时按实际尺寸重建，且不做 320×200 夹紧
        cvs.getBoundingClientRect = function () { return { width: 900, height: 260, left: 0, top: 0 }; };
        plot.invalidateSize();
        assert.strictEqual(plot.ensureSize(), true, "矩形可用后应重新就绪");
        assert.strictEqual(plot.w, 900, "宽度应跟随容器真实尺寸");
        assert.strictEqual(cvs.width, 1800, "位图宽度应为 900×2");
        assert.strictEqual(plot.draw({ bands: core.getState().bands, selected: null }), true, "就绪后可正常绘制");
        t.ok("#1 首帧拉伸：矩形容器不可用时不建位图，布局就绪后按真实尺寸重建");

        // ================================================== 3. chips 不重复堆积
        var chips = findByClass(root, "peq-chips");
        var bandsNow = core.getState().bands.length;
        UI.refresh();
        UI.refresh();
        assert.strictEqual(chips.children.length, bandsNow + 1,
            "多次刷新后 chips 应为「频段数 + 1 个加号」，不能重复堆积");
        t.ok("chips 刷新幂等（清空后重建，不堆积）");

        // ================================================== 4. 输出增益 / 旁路
        var gain = findByAct(root, "outgain");
        gain.value = "-6";
        root.dispatchEvent({ type: "input", target: gain });
        assert.strictEqual(core.getState().outputGain, -6, "滑块应写入 outputGain");

        var byp = findByAct(root, "bypass");
        root.dispatchEvent({ type: "click", target: byp });
        assert.strictEqual(core.getState().bypass, true, "旁路开关应打开全局旁路");
        assert.strictEqual(dsp.status().bypass, true, "DSP 状态应同步旁路");
        root.dispatchEvent({ type: "click", target: byp });
        assert.strictEqual(core.getState().bypass, false, "再点一次应关闭旁路");
        t.ok("输出增益滑块与 旁路开关真实写入状态并同步 DSP");

        var key = {type: "keydown", key: "b", target: root, preventDefault: function () {}};
        key.ctrlKey = true;
        root.dispatchEvent(key);
        t.eq("组合键不会误切旁路", core.getState().bypass, false);
        key.ctrlKey = false;
        root.dispatchEvent(key);
        t.eq("面板内 B 键可切换旁路", core.getState().bypass, true);
        root.dispatchEvent(key);

        var ab = findByAct(root, "ab");
        var aGain = core.getState().outputGain;
        root.dispatchEvent({type: "click", target: ab});
        gain.value = "4";
        root.dispatchEvent({type: "input", target: gain});
        root.dispatchEvent({type: "click", target: ab});
        t.eq("切回 A 恢复原来的输出增益", core.getState().outputGain, aGain);
        root.dispatchEvent({type: "click", target: ab});
        t.eq("再次进入 B 保留 B 的修改", core.getState().outputGain, 4);
        root.dispatchEvent({type: "click", target: ab});
        assert.ok(findByAct(root, "ab-settings"));
        assert.strictEqual(byp.checked, false);

        // ================================================== 5. 画布拖拽改频段
        cvs.getBoundingClientRect = function () { return { width: 480, height: 260, left: 0, top: 0 }; };
        plot.invalidateSize();
        plot.ensureSize(true);
        var st = core.getState();
        st.bands = [core.makeBand(1000, 0, 1, "peaking")];
        st.selected = st.bands[0].id;
        UI.refresh();
        var card = findByClass(root, "peq-float");
        assert.strictEqual(card.hidden, true);
        var bx = plot.freqToX(1000);
        var by = plot.dbToY(0);
        cvs.dispatchEvent({ type: "pointermove", target: cvs, clientX: bx, clientY: by });
        t.eq("快速经过仅显示读数", card.hidden, true);
        var prevSelected = st.selected;
        await h.settle(9);
        t.eq("悬停预览半透明卡片", card.getAttribute("data-phase"), "preview");
        t.eq("预览不修改选中频段", st.selected, prevSelected);
        cvs.dispatchEvent({ type: "pointerleave" });
        await h.settle(9);
        t.eq("离开后自动收起预览", card.hidden, true);
        cvs.dispatchEvent({ type: "pointerdown", target: cvs, clientX: bx, clientY: by });
        cvs.dispatchEvent({ type: "pointerup", target: cvs });
        cvs.dispatchEvent({ type: "pointerleave" });
        t.eq("单击后编辑器固定显示", card.hidden, false);
        var oldLabel = plot.paintNodeLabel, labels = 0;
        plot.paintNodeLabel = function () { labels++; };
        plot.draw({ bands: st.bands, selected: st.selected, hideLabel: true });
        t.eq("有编辑卡片时不重复显示气泡", labels, 0);
        plot.draw({ bands: st.bands, selected: st.selected, hideLabel: false });
        t.eq("拖动时可显示即时读数", labels, 1);
        plot.paintNodeLabel = oldLabel;
        var knobs = collectByClass(card, "peq-dial");
        t.eq("频率增益 Q 和斜率旋钮", knobs.length, 4);
        var gainDial = knobs[1];
        gainDial.dispatchEvent({type:"pointerdown",clientY:150,button:0,pointerId:3,preventDefault:function(){}});
        gainDial.dispatchEvent({type:"pointermove",clientY:135});
        gainDial.dispatchEvent({type:"pointermove",clientY:120});
        gainDial.dispatchEvent({type:"pointerup"});
        t.eq("旋钮上拖提升增益", st.bands[0].gain, 8);
        gainDial.dispatchEvent({type:"dblclick"});
        t.eq("双击旋钮复位", st.bands[0].gain, 0);
        assert.ok(findByAct(card, "freq"));
        // 弹窗可拖动：按住标题栏移动到新位置，并保持在容器内
        var cardHead = null;
        (function findHead(node) {
            if (!node || cardHead) return;
            if (node.getAttribute && node.getAttribute("data-drag-handle")) { cardHead = node; return; }
            var kids = node.children || [];
            for (var hc = 0; hc < kids.length; hc++) findHead(kids[hc]);
        })(card);
        assert.ok(cardHead, "浮动编辑器应有可拖动的标题栏");
        var leftBefore = parseFloat(card.style.left) || 0;
        var topBefore = parseFloat(card.style.top) || 0;
        cardHead.dispatchEvent({ type: "pointerdown", target: cardHead, clientX: 100, clientY: 100, button: 0, pointerId: 7 });
        assert.strictEqual(card.getAttribute("data-dragging"), "1", "拖动时应有 dragging 状态");
        cardHead.dispatchEvent({ type: "pointermove", target: cardHead, clientX: 130, clientY: 118, pointerId: 7 });
        cardHead.dispatchEvent({ type: "pointerup", target: cardHead, clientX: 130, clientY: 118, pointerId: 7 });
        assert.ok(parseFloat(card.style.left) > leftBefore + 20, "拖动应移动弹窗水平位置，实际 " + leftBefore + " → " + card.style.left);
        assert.ok(parseFloat(card.style.top) >= topBefore, "拖动应保持或增加垂直位置");
        assert.notStrictEqual(card.getAttribute("data-dragging"), "1", "结束拖动后应清除 dragging 状态");
        t.ok("浮动编辑器可拖动且位置被约束在面板内");
        root.dispatchEvent({ type: "click", target: findByAct(card, "close-editor") });
        assert.strictEqual(card.hidden, true);
        [12, 6, 24].forEach(function (range) {
            root.dispatchEvent({type:"click",target:findByAct(root,"scale-"+range)});
            t.eq("缩放到 ±" + range + " dB", plot.range, range);
            t.near("显示范围往返", plot.yToDb(plot.dbToY(range / 2)), range / 2, 1e-6);
        });
        cvs.dispatchEvent({ type: "pointerdown", target: cvs, clientX: bx, clientY: by, pointerId: 1 });
        cvs.dispatchEvent({ type: "pointermove", target: cvs, clientX: bx + 60, clientY: by - 20, pointerId: 1 });
        cvs.dispatchEvent({ type: "pointerup", target: cvs, clientX: bx + 60, clientY: by - 20, pointerId: 1 });
        var moved = core.getState().bands[0];
        assert.ok(moved.freq > 1000, "向右拖动应提高频率，实际 " + moved.freq);
        assert.ok(moved.gain > 0, "向上拖动应提高增益，实际 " + moved.gain);
        assert.ok(moved.id === st.selected, "拖动不应改变选中项");
        t.ok("画布拖拽真实修改频段（频率↑ / 增益↑）");

        // ================================================== 6. 保存预设（含二次确认）
        core.getState().bands = [core.makeBand(120, 4.5, 0.7, "peaking"), core.makeBand(4000, -3, 1, "peaking")];
        UI.refresh();

        var saveBtn = findByAct(root, "save");
        root.dispatchEvent({ type: "click", target: saveBtn });
        var d1 = topDialog(h);
        assert.ok(d1, "点保存应弹出命名对话框");
        assert.ok(d1.title.indexOf("保存") >= 0, "对话框标题应为保存，实际 " + d1.title);
        var nameInput = d1.body.children[d1.body.children.length - 1];
        nameInput.value = "我的测试预设";
        d1.click("确定");

        var list = core.listPresets();
        var found = null;
        for (var i = 0; i < list.length; i++) if (list[i].name === "我的测试预设") found = list[i];
        assert.ok(found, "预设应出现在列表里");
        var canon = core.getPreset("我的测试预设");
        assert.strictEqual(canon.schema, "fp3-peq-preset", "落盘必须是标准格式");
        assert.strictEqual(canon.bands.length, 2, "频段数应一致");
        t.ok("保存预设：命名对话框 → 写入标准格式（fp3-peq-preset）");

        // 同名再保存 → 必须二次确认
        root.dispatchEvent({ type: "click", target: saveBtn });
        var d2 = topDialog(h);
        var input2 = d2.body.children[d2.body.children.length - 1];
        input2.value = "我的测试预设";
        d2.click("确定");
        var d3 = topDialog(h);
        assert.ok(d3 && d3.title.indexOf("保存") >= 0, "同名保存必须弹出「保存」确认，实际 " + (d3 && d3.title));
        d3.click("取消");
        assert.strictEqual(core.listPresets().filter(function (p) { return p.name === "我的测试预设"; }).length, 1,
            "取消保存后预设数量不变");
        t.ok("#6 同名保存必须二次确认（取消后不写入）");

        // ================================================== 7. 预设管理器
        var mgr = UI.openPresetManager();
        assert.ok(mgr, "openPresetManager 应返回对话框句柄");
        assert.ok(mgr.refresh, "对话框应暴露 refresh");
        var rows = countClass(mgr.body, "peq-row");
        assert.strictEqual(rows, 4, "内置 3 个 + 自定义 1 个应在列表里，实际 " + rows);
        t.ok("预设管理器列出内置与自定义预设（" + rows + " 行）");

        // 删除 → 二次确认
        var rowsAll = collectByClass(mgr.body, "peq-row");
        var myRow = null;
        for (var r = 0; r < rowsAll.length; r++) {
            if (bodyText(rowsAll[r]).indexOf("我的测试预设") >= 0) { myRow = rowsAll[r]; break; }
        }
        assert.ok(myRow, "管理器里应有「我的测试预设」这一行");
        var originalState = JSON.stringify(core.getState());
        myRow.dispatchEvent({type:"click",target:myRow});
        t.eq("预览不改变 DSP 状态", JSON.stringify(core.getState()), originalState);
        t.ok("预设库曲线预览", !!findByClass(mgr.body, "peq-mini"));
        var delBtn = findByText(mgr.body, "删除");
        assert.ok(delBtn, "自定义预设行应有删除按钮");
        delBtn.dispatchEvent({ type: "click", target: delBtn });
        var d4 = topDialog(h);
        assert.ok(d4 && d4.title.indexOf("删除") >= 0, "删除必须二次确认，实际 " + (d4 && d4.title));
        d4.click("删除");
        var after = core.listPresets().filter(function (p) { return p.name === "我的测试预设"; });
        assert.strictEqual(after.length, 0, "确认后预设应被删除");
        t.ok("#6 删除预设必须二次确认，确认后真实删除");

        // 内置预设同样提供删除按钮，确认后真实删除
        var factoryRow = null;
        var rows2 = collectByClass(mgr.body, "peq-row");
        for (var r2 = 0; r2 < rows2.length; r2++) {
            if (bodyText(rows2[r2]).indexOf("人声清晰") >= 0) { factoryRow = rows2[r2]; break; }
        }
        assert.ok(factoryRow, "应能找到一个内置预设行");
        factoryRow.dispatchEvent({type:"click",target:factoryRow});
        var fDelBtn = findByText(mgr.body, "删除");
        assert.ok(fDelBtn, "内置预设行也应提供删除按钮");
        fDelBtn.dispatchEvent({ type: "click", target: fDelBtn });
        var dFactory = topDialog(h);
        assert.ok(dFactory && dFactory.title.indexOf("删除") >= 0, "删除内置预设也必须二次确认");
        dFactory.click("删除");
        assert.ok(!core.listPresets().some(function (p) { return p.name === "人声清晰"; }), "确认后内置预设应被删除");
        t.ok("内置预设可删除（删除按钮 + 二次确认 + 列表消失）");
        mgr.close();

        // ================================================== 8. 重命名与粘贴导入
        core.savePreset("旧名字", core.snapshotBands(), { overwrite: true });
        var mgr2 = UI.openPresetManager();
        var oldRow = null;
        var rows3 = collectByClass(mgr2.body, "peq-row");
        for (var r3 = 0; r3 < rows3.length; r3++) {
            if (bodyText(rows3[r3]).indexOf("旧名字") >= 0) { oldRow = rows3[r3]; break; }
        }
        assert.ok(oldRow, "应能找到刚存的「旧名字」");
        oldRow.dispatchEvent({type:"click",target:oldRow});
        var renBtn = findByText(mgr2.body, "重命名");
        renBtn.dispatchEvent({ type: "click", target: renBtn });
        var d5 = topDialog(h);
        assert.ok(d5 && d5.title.indexOf("重命名") >= 0, "应弹出重命名对话框");
        var renInput = d5.body.children[d5.body.children.length - 1];
        renInput.value = "新名字";
        d5.click("确定");
        var names = core.listPresets().map(function (p) { return p.name; });
        assert.ok(names.indexOf("新名字") >= 0, "重命名后应存在新名字");
        assert.strictEqual(names.indexOf("旧名字"), -1, "旧名字应消失");
        t.ok("预设重命名生效（旧名移除 / 新名出现）");
        mgr2.close();

        // 管理器里的「粘贴导入」入口可用：AutoEQ 文本 → 新预设
        var mgr3 = UI.openPresetManager();
        var pasteBtn = findByText(mgr3.foot, "粘贴导入…");
        assert.ok(pasteBtn, "管理器应有粘贴导入按钮");
        pasteBtn.dispatchEvent({ type: "click", target: pasteBtn });
        var d6 = topDialog(h);
        assert.ok(d6 && d6.title.indexOf("粘贴") >= 0, "应打开粘贴导入对话框");
        var ta = findByClass(d6.body, "peq-textarea");
        assert.strictEqual(ta.tagName, "TEXTAREA", "粘贴窗口应直接提供输入框");
        ta.value = "Preamp: -6.0 dB\nFilter 1: ON PK Fc 105 Hz Gain 5.5 dB Q 0.70\nFilter 2: OFF LSC Fc 105 Hz Gain 3.0 dB Q 0.70\n";
        d6.click("导入");
        var imported = core.getPreset("粘贴的预设");
        assert.ok(imported, "AutoEQ 文本应被导入为预设");
        assert.strictEqual(imported.preamp, -6, "Preamp 应写入 preamp");
        assert.strictEqual(imported.bands.length, 2, "两条 Filter 应变成两个频段");
        assert.strictEqual(imported.bands[1].enabled, false, "OFF 行应导入为禁用频段");
        t.ok("管理器粘贴导入 AutoEQ 文本（Preamp / OFF 行均正确）");
        mgr3.close();

        // ================================================== 9. 载入预设 → 频段替换
        core.applyPreset("粘贴的预设");
        var stAfter = core.getState();
        assert.strictEqual(stAfter.presetName, "粘贴的预设", "载入后应记住预设名");
        assert.strictEqual(stAfter.bands.length, 2, "载入后频段应被替换");
        assert.strictEqual(stAfter.outputGain, -6, "Preamp 应落到输出增益");
        UI.refresh();
        t.ok("载入预设：频段与 Preamp 真实生效");

        // ================================================== 10. #2 频段列表（收起=色块 / 展开=一行一行）
        core.applySnapshot({
            bands: [
                { id: "t1", type: "peaking", freq: 1000, gain: 4, q: 1, enabled: true },
                {
                    id: "t2", type: "lowshelf", freq: 120, gain: 3, q: 0.7, enabled: true,
                },
                { id: "t3", type: "lowpass", freq: 18000, gain: 0, q: 0.7, slope: 24, enabled: true }
            ],
            outputGain: 0
        });
        UI.refresh();
        var stripEl = findByClass(root, "peq-bandstrip");
        var listEl = findByClass(root, "peq-bandlist");
        var chipsEl = findByClass(root, "peq-chips");
        assert.ok(stripEl && listEl, "应有频段区与频段列表容器");
        assert.strictEqual(chipsEl.children.length, 4, "收起时显示色块（3 段 + ＋），实际 " + chipsEl.children.length);
        assert.strictEqual(collectByClass(listEl, "peq-bandrow").length, 0, "收起时不构造隐藏频段行");
        assert.ok(String(stripEl.className).indexOf("open") < 0, "默认应收起");
        assert.strictEqual(listEl.style.display, "none", "收起时列表必须真的不占高度（display:none）");

        var toggleBtn = findByClass(root, "peq-chevbtn");
        assert.strictEqual(toggleBtn.title, "展开频段表");
        root.dispatchEvent({ type: "click", target: toggleBtn });
        assert.strictEqual(toggleBtn.getAttribute("aria-expanded"), "true");
        assert.strictEqual(toggleBtn.title, "收起频段表");
        assert.strictEqual(listEl.style.display, "flex");
        assert.strictEqual(collectByClass(listEl, "peq-bandrow").length, 3);
        t.ok("折叠时不建立行内编辑器，展开后按当前三个频段建表");

        var rowsL = collectByClass(listEl, "peq-bandrow");
        assert.ok(rowsL.every(function (row) { return !row.open; }));
        var typeSel0 = findByAct(rowsL[0], "brow-type");
        var freqIn0 = findByAct(rowsL[0], "brow-freq");
        var gainIn0 = findByAct(rowsL[0], "brow-gain");
        var qIn0 = findByAct(rowsL[0], "brow-q");
        assert.ok(typeSel0, "行内应有类型下拉");
        assert.ok(freqIn0 && gainIn0 && qIn0, "行内应有频率 / 增益 / Q 输入框");
        assert.strictEqual(typeSel0.value, "peaking", "类型下拉应回填 peaking，实际 " + typeSel0.value);
        assert.strictEqual(freqIn0.value, "1000", "频率框应回填 1000，实际 " + freqIn0.value);
        assert.strictEqual(gainIn0.value, "4", "增益框应回填 4，实际 " + gainIn0.value);
        assert.strictEqual(qIn0.value, "1", "Q 框应回填 1，实际 " + qIn0.value);
        assert.strictEqual(findByAct(rowsL[2], "brow-slope").value, "24", "低通行应显示斜率 24dB");
        assert.strictEqual(findByAct(rowsL[2], "brow-gain"), null, "低通行不该有增益框");
        assert.strictEqual(findByClass(rowsL[1], "peq-brow-gr"), null, "动态 EQ 已删除，频段行不应再有 GR 数字位");
        assert.strictEqual(findByAct(rowsL[1], "brow-slope"), null, "非 cut 行不该有斜率下拉");
        t.ok("#4 每行都是内联控件（类型 / 频率 / 增益或斜率 / Q），不用再去底部改");

        // 行内直接调参：input 事件真的写进状态
        var rowsEdit = collectByClass(listEl, "peq-bandrow");
        var gEdit = findByAct(rowsEdit[0], "brow-gain");
        gEdit.value = "-6";
        root.dispatchEvent({ type: "input", target: gEdit });
        assert.strictEqual(bandById(core, "t1").gain, -6, "行内改增益应写入频段");
        var fEdit = findByAct(rowsEdit[0], "brow-freq");
        fEdit.value = "640";
        root.dispatchEvent({ type: "input", target: fEdit });
        assert.strictEqual(bandById(core, "t1").freq, 640, "行内改频率应写入频段");
        var qEdit = findByAct(rowsEdit[0], "brow-q");
        qEdit.value = "2.5";
        root.dispatchEvent({ type: "input", target: qEdit });
        assert.strictEqual(bandById(core, "t1").q, 2.5, "行内改 Q 应写入频段");
        // change 事件改类型：切到低通后该行应换成斜率控件
        var tEdit = findByAct(rowsEdit[0], "brow-type");
        tEdit.value = "lowpass";
        root.dispatchEvent({ type: "change", target: tEdit });
        assert.strictEqual(bandById(core, "t1").type, "lowpass", "行内改类型应写入频段");
        var rowsAfterType = collectByClass(listEl, "peq-bandrow");
        assert.ok(findByAct(rowsAfterType[0], "brow-slope"), "切成低通后该行应显示斜率");
        assert.strictEqual(findByAct(rowsAfterType[0], "brow-gain"), null, "切成低通后不该再有增益框");
        t.ok("#4 行内联编辑真实生效（增益 / 频率 / Q / 类型，改类型还会换控件组）");

        // 行内启用开关（root 委托）
        var rowsNow = collectByClass(listEl, "peq-bandrow");
        var enBtn = findByAct(rowsNow[0], "brow-enable");
        assert.ok(enBtn, "行内应有启用开关");
        root.dispatchEvent({ type: "click", target: enBtn });
        assert.strictEqual(bandById(core, "t1").enabled, false, "点行内开关应真的禁用该频段");
        var rowsOff = collectByClass(listEl, "peq-bandrow");
        assert.ok(String(rowsOff[0].className).indexOf("off") >= 0, "禁用后该行应标记 off");

        // 行内删除（root 委托）
        var rowsDel = collectByClass(listEl, "peq-bandrow");
        var delBtn2 = findByAct(rowsDel[1], "brow-del");
        assert.ok(delBtn2, "行内应有删除按钮");
        root.dispatchEvent({ type: "click", target: delBtn2 });
        assert.strictEqual(bandById(core, "t2"), null, "点行内删除应真的移除该频段");
        assert.strictEqual(core.getState().bands.length, 2, "删除后应剩 2 段");

        // 再点一次收起
        root.dispatchEvent({ type: "click", target: findByClass(root, "peq-chevbtn") });
        assert.ok(String(findByClass(root, "peq-bandstrip").className).indexOf("open") < 0, "再点应收起");
        assert.strictEqual(listEl.style.display, "none", "收起后列表应回到 display:none");
        t.ok("#2 列表行内的启用 / 删除真实生效，三角可再次收起");

        // ================================================== 11. #1 频谱：像普通分析仪
        var PLB = w.FP3PeqPlot;
        assert.ok(PLB && PLB.version === "1.3.0", "peq-plot 应升到 1.3.0，实际 " + (PLB && PLB.version));
        assert.strictEqual(PLB.SPEC_DB_MIN, -90, "频谱下限应是 -90 dBFS");
        assert.strictEqual(PLB.SPEC_DB_MAX, 0, "频谱上限应是 0 dBFS（满刻度，不再 -6 削顶）");
        assert.ok(Math.abs(plot.specNorm(-100)) < 1e-6, "-100 dBFS 应映射到 0");
        assert.ok(plot.specNorm(0) >= 0.999, "0 dBFS 应映射到 1");
        assert.ok(plot.specNorm(-6) > 0.9 && plot.specNorm(-6) < 0.97,
            "-6 dBFS 应接近顶部但不再顶格，实际 " + plot.specNorm(-6).toFixed(3));
        assert.ok(plot.specNorm(-18) < 0.85,
            "-18 dBFS 应落在中间偏上，实际 " + plot.specNorm(-18).toFixed(3));

        plot.resetSpectrum();
        var NB = 1024, SR = 48000;
        var arr = new Float32Array(NB);
        for (var z = 0; z < NB; z++) arr[z] = -110;
        var kPeak = Math.round(1000 / (SR / 2) * NB);
        arr[kPeak] = -12;
        arr[kPeak - 1] = -40;
        arr[kPeak + 1] = -40;
        for (var it = 0; it < 14; it++) plot.pushSpectrumDb(arr, NB, SR, 0.75);
        var norms = [];
        for (var b2 = 0; b2 < plot.specDb.length; b2++) norms.push(plot.specNorm(plot.specDb[b2]));
        var maxN = Math.max.apply(null, norms);
        assert.ok(maxN > 0.55 && maxN < 0.97, "-12 dBFS 的峰应在 0.55~0.97 之间，实际 " + maxN.toFixed(3));
        t.eq("低频分数列保留峰值", Math.max.apply(null, plot.specDb), -12);
        var plateau = 0;
        for (var b3 = 0; b3 < norms.length; b3++) if (norms[b3] > maxN - 0.002) plateau++;
        assert.ok(plateau <= 4, "峰值区只应有很少几列登顶（不是一整块方块），实际 " + plateau);

        var transient = new Float32Array(NB);
        transient.fill(-90);
        transient[600] = -12;
        plot.pushSpectrumDb(transient, NB, SR);
        t.eq("单帧瞬态保持窄峰原始高度", Math.max.apply(null, plot.specDb), -12);
        plot.paintInput(transient, SR);
        t.eq("输入频谱不延迟起音", Math.max.apply(null, plot.preDb), -12);
        transient[600] = -90;
        plot.pushSpectrumDb(transient, NB, SR);
        plot.paintInput(transient, SR);
        t.eq("输出频谱下一帧没有残留", Math.max.apply(null, plot.specDb), -90);
        t.eq("输入频谱下一帧没有残留", Math.max.apply(null, plot.preDb), -90);

        var db = new Float32Array(plot.specDb.length).fill(-50);
        plot.resetSpectrum();
        plot.updateEnvelope(db, plot.postView, 16);
        var peakFrame = plot.postView[290];
        t.eq("显示平滑保留快速起音", peakFrame > -68 && peakFrame < -42, true);
        plot.updateEnvelope(db, plot.postView, 100);
        var steady = plot.postView[290];
        t.near("1 kHz 两侧的视觉倾斜为每倍频程 4.5 dB", plot.postView[341] - steady, 4.5, .06);
        db.fill(-120);
        plot.updateEnvelope(db, plot.postView, 32);
        t.near("快速回落有明确的速度上限", steady - plot.postView[290], 1.888, .01);
        for (var i = 0; i < 16; i++) plot.updateEnvelope(db, plot.postView, 100);
        t.near("信号消失后频谱回到底线", plot.postView[290], -90, .05);
        plot.resetSpectrum();
        db.fill(-45);
        for (var step = 0; step < 6; step++) plot.updateEnvelope(db, plot.preView, 16);
        plot.updateEnvelope(db, plot.postView, 96);
        t.near("不同帧率下两路包络重合", plot.preView[280], plot.postView[280], .001);
        // 低频同样有比例：60Hz -20dB 的峰不该跳满
        plot.resetSpectrum();
        var arr2 = new Float32Array(NB);
        for (var z2 = 0; z2 < NB; z2++) arr2[z2] = -110;
        var kLow = Math.round(60 / (SR / 2) * NB);
        arr2[kLow] = -20;
        for (var it2 = 0; it2 < 14; it2++) plot.pushSpectrumDb(arr2, NB, SR, 0.75);
        var lowMax = 0;
        for (var b4 = 0; b4 < plot.specDb.length; b4++) lowMax = Math.max(lowMax, plot.specNorm(plot.specDb[b4]));
        assert.ok(lowMax > 0.3 && lowMax < 0.95,
            "低频 -20dBFS 的峰应有比例地出现（不跳满、也不能看不见），实际 " + lowMax.toFixed(3));

        // 采样器的单调性：bin 值随频率单调上升 → 各列也必须单调不减
        //（旧实现低频多列取同一个 bin，会出现「台阶 + 回落」的锯齿）
        plot.resetSpectrum();
        var ramp = new Float32Array(NB);
        for (var z4 = 0; z4 < NB; z4++) ramp[z4] = -100 + z4 * (100 / NB);
        for (var it4 = 0; it4 < 20; it4++) plot.pushSpectrumDb(ramp, NB, SR, 0.95);
        var broke = 0;
        for (var b6 = 1; b6 < plot.specDb.length; b6++) {
            if (plot.specDb[b6] < plot.specDb[b6 - 1] - 1e-4) broke++;
        }
        assert.strictEqual(broke, 0, "单调输入不该产生回落列（台阶锯齿），回落列数 " + broke);
        t.ok("#1 频谱：-90…0 dBFS 常规刻度，峰有比例、低频可见、单调无台阶");

        // 频谱区不再写字（旧实现的 "SPECTRUM -96 … -6 dBFS" 是干扰源）
        var texts = [];
        var oldFillText = plot.ctx.fillText;
        plot.ctx.fillText = function (s) { texts.push(String(s)); };
        plot.paintSpectrum(1);
        plot.ctx.fillText = oldFillText;
        assert.strictEqual(texts.length, 0, "频谱绘制不该再输出文字标签，实际 " + JSON.stringify(texts));
        t.ok("#1 频谱绘制不再画说明文字（刻度只在左侧坐标轴上）");

        // 4.1.0 bugfix：填充路径里不能再出现第二个 moveTo
        // 旧实现先 moveTo(baseY) 再让 traceSmooth 内部又 moveTo(峰)，一条 fill 变成两个子路径，
        // 结果填充成了「曲线 + 右下角斜线」的楔形 —— 用户看到的斜向蓝色渐变。
        function maxMovePerPath(calls) {
            var worst = 0, cur = 0, inPath = false;
            for (var i = 0; i < calls.length; i++) {
                var c = calls[i];
                if (c === "beginPath") { inPath = true; cur = 0; }
                else if (c === "closePath" || c === "fill" || c === "stroke") { if (inPath) worst = Math.max(worst, cur); inPath = false; cur = 0; }
                else if (inPath && c && c.op === "moveTo") cur++;
            }
            return { worst: worst, total: cur };
        }
        plot.ctx.__calls.length = 0;
        plot.paintSpectrum(1);
        var mv = maxMovePerPath(plot.ctx.__calls);
        assert.ok(mv.worst <= 1,
            "频谱填充路径每个子路径只应有 1 个 moveTo（实际最多 " + mv.worst + " 个）");
        t.ok("#1 频谱填充是单个子路径（不再出现斜向楔形填充）");

        // byte 回退路径也按 minDecibels/maxDecibels 还原成 dB，而不是「填满整屏」
        plot.resetSpectrum();
        var bytes = new Uint8Array(NB);
        for (var z3 = 0; z3 < NB; z3++) bytes[z3] = 0;
        bytes[kPeak - 1] = 255;
        bytes[kPeak] = 255;
        bytes[kPeak + 1] = 255;
        for (var it3 = 0; it3 < 14; it3++) plot.pushSpectrum(bytes, NB, SR, 0.75, -100, -30);
        var byteMax = 0;
        for (var b5 = 0; b5 < plot.specDb.length; b5++) byteMax = Math.max(byteMax, plot.specNorm(plot.specDb[b5]));
        assert.ok(byteMax > 0.5 && byteMax < 0.85,
            "byte 255（= -30 dBFS）应落在 0.5~0.85，实际 " + byteMax.toFixed(3));
        t.ok("#1 byte 回退路径先还原 dB 再映射（不再是一屏满格）");

        // ================================================== 12. 动态 EQ 已移除
        plot.resetSpectrum();
        var staticBands = [{
            id: "s1", type: "peaking", freq: 1000, gain: 5, q: 1, enabled: true,
            dyn: { enabled: true, rangeDb: 6, thresholdDb: -30, ratio: 2, attackMs: 10, releaseMs: 120, upward: false }
        }];
        assert.strictEqual(PLB.effectiveBands, undefined, "不应再导出动态 effectiveBands");
        plot.draw({ bands: staticBands, selected: null, sampleRate: SR, bypass: false });
        assert.strictEqual(plot.liveActive, undefined, "不应再有动态实时曲线状态");
        t.ok("动态 EQ 已移除：旧 dyn 字段不生效，也无有效增益/实时曲线");

        // ================================================== 13. #4 预设库：双击载入 + 「保存」按钮
        core.savePreset("双击源", core.snapshotBands(), { overwrite: true });
        core.applyPreset("双击源");
        core.savePreset("双击目标", {
            bands: [{ id: "dz", type: "peaking", freq: 250, gain: -7, q: 0.9, enabled: true }],
            outputGain: -3
        }, { overwrite: true });
        var mgrD = UI.openPresetManager();
        var rowD = null, rowCustom = null;
        var rowsD = collectByClass(mgrD.body, "peq-row");
        for (var rd = 0; rd < rowsD.length; rd++) {
            var tD = bodyText(rowsD[rd]);
            if (tD.indexOf("双击目标") >= 0) rowD = rowsD[rd];
            if (tD.indexOf("双击源") >= 0) rowCustom = rowsD[rd];
        }
        assert.ok(rowD && rowCustom, "管理器里应能找到刚存的两个预设");
        assert.strictEqual(rowD.getAttribute("title").indexOf("双击载入"), 0,
            "行 title 应提示双击载入，实际 " + rowD.getAttribute("title"));
        rowCustom.dispatchEvent({type:"click",target:rowCustom});
        assert.ok(findByText(mgrD.body, "保存到此预设"), "选中自定义项时可保存");
        core.applyPreset("双击源");     // 干净状态：双击直接载入
        rowD.dispatchEvent({ type: "dblclick", target: rowD });
        assert.strictEqual(core.getState().presetName, "双击目标", "双击一行应直接载入该预设");
        assert.strictEqual(core.getState().outputGain, -3, "双击载入应真的换掉频段与 Preamp");
        t.ok("#4 预设库：双击载入预设并同步增益");

        // ================================================== 15. 输出级限幅器（4.0.0）
        var limBtn = findByAct(root, "limit-toggle");
        assert.ok(limBtn, "输出级应有「限幅」开关按钮");
        var limCeil = findByAct(root, "limit-ceil");
        var limRel = findByAct(root, "limit-rel");
        assert.ok(limCeil && limRel, "输出级应有天花板 / 释放时间输入");
        var PEQCore = h.window.FP3PeqCore;
        assert.strictEqual(PEQCore.getState().limiter.enabled, false, "限幅默认关闭（先让用户确认听感）");

        // 注意：fake DOM 不冒泡，事件必须发到绑定了委托的 root 上，target 指向真正的按钮
        root.dispatchEvent({ type: "click", target: limBtn });
        assert.strictEqual(PEQCore.getState().limiter.enabled, true, "点一下应真的打开限幅");
        assert.ok(String(limBtn.textContent).indexOf("开") >= 0, "按钮应显示已开启状态（实际 " + limBtn.textContent + "）");
        t.ok("输出级限幅：按钮点击真实改写 state.limiter.enabled");

        limCeil.value = "-6";
        root.dispatchEvent({ type: "input", target: limCeil });
        assert.strictEqual(PEQCore.getState().limiter.ceilingDb, -6, "天花板输入应写入状态");
        limCeil.value = "";
        root.dispatchEvent({type: "input", target: limCeil});
        t.eq("清空输入过程中保留上一次有效值", PEQCore.getState().limiter.ceilingDb, -6);
        limCeil.value = "0";
        root.dispatchEvent({type: "input", target: limCeil});
        t.eq("限幅阈值支持零 dBFS", PEQCore.getState().limiter.ceilingDb, 0);
        limCeil.value = "-99";
        root.dispatchEvent({ type: "input", target: limCeil });
        assert.strictEqual(PEQCore.getState().limiter.ceilingDb, -12, "天花板应被夹紧到 -12dB");
        limRel.value = "250";
        root.dispatchEvent({ type: "input", target: limRel });
        assert.strictEqual(PEQCore.getState().limiter.releaseMs, 250, "释放时间应写入状态");
        t.ok("输出级限幅：天花板/释放时间可编辑且越界被夹紧");

        // VU 表：一个大表框内分左右声道两块；刻度文字在条前方
        var sideM = findByClass(root, "peq-sidem");
        assert.ok(sideM, "画布右侧应有 .peq-sidem 竖排电平表");
        assert.ok(findByClass(root, "peq-stage") === sideM.parentNode,
            "电平表必须挂在 .peq-stage 里（画布右侧那条 44px 走道）");
        var meters = findByClass(root, "peq-meters");
        assert.ok(meters, "输出级应有 .peq-meters 电平表");
        assert.ok(sideM === meters.parentNode || sideM.children.length >= 1,
            "电平表应位于右侧走道容器内");
        var tags = [];
        assert.strictEqual(findByClass(root, "peq-mbar-gr"), null, "VU 表只保留 L/R 两个声道，不再有 GR 条");
        var allBars = findAllByClass(root, "peq-mbar");
        assert.strictEqual(allBars.length, 2, "一个表框内应只有 L/R 两条声道柱");
        for (var ti = 0; ti < allBars.length; ti++) {
            var tagEl = null;
            for (var ci = 0; ci < allBars[ti].parentNode.children.length; ci++) {
                var c = allBars[ti].parentNode.children[ci];
                if (String(c.className).indexOf("peq-mtag") >= 0) tagEl = c;
            }
            tags.push(tagEl ? String(tagEl.textContent) : "?");
        }
        assert.deepStrictEqual(tags, ["L", "R"], "应有 L / R 两条声道（实际 " + tags.join(",") + "）");
        var scaleEl = findByClass(meters, "peq-vu-scale");
        assert.ok(scaleEl, "表框内应有刻度层 .peq-vu-scale");
        assert.strictEqual(meters.children[0], scaleEl, "刻度层应位于声道柱之前并覆盖在其上方显示");

        // VU 刻度：从表顶 +3 到 -60+ 峰值标记线
        var vuTicks = findAllByClass(root, "peq-vu-tick");
        assert.strictEqual(vuTicks.length, 12, "VU 表应有 12 个刻度（+3…-60），实际 " + vuTicks.length);
        assert.strictEqual(vuTicks[0].children[1].textContent, "+3", "VU 表顶刻度应为 +3");
        assert.strictEqual(vuTicks[11].children[1].textContent, "-60", "VU 表最低刻度应为 -60");
        t.ok("VU 表单框双声道 L/R + 前方刻度（+3…-60）存在");

        // 每条都应有峰值保持线 b
        for (var bi = 0; bi < allBars.length; bi++) {
            var hasHold = false;
            for (var hi = 0; hi < allBars[bi].children.length; hi++) {
                if (allBars[bi].children[hi].tagName === "B") hasHold = true;
            }
            assert.ok(hasHold, "第 " + (bi + 1) + " 条应有峰值保持线 b");
        }

        h.window.FP3PeqDsp.state.mode = "worklet";
        h.window.FP3PeqDsp.state.attached = true;
        h.window.FP3PeqDsp.state.meter.at = Date.now();
        core.getState().bypass = false;
        h.window.__flushRaf(6);

        // 电平读数：静音（假分析仪恒 0）时峰值应显示 -∞
        var mNum = findByClass(root, "peq-mnum");
        assert.ok(mNum, "应有电平读数容器 .peq-mnum");
        var mNumTxt = null;
        for (var ni = 0; ni < mNum.children.length; ni++) {
            if (mNum.children[ni].tagName === "B") mNumTxt = mNum.children[ni];
        }
        assert.ok(mNumTxt, "读数容器里应有数字节点 b");
        h.window.__flushRaf(6);
        assert.strictEqual(mNumTxt.textContent, "-∞", "无声时应显示 -∞（实际 " + mNumTxt.textContent + "）");
        t.ok("输出级电平表：单框双声道 L/R + 峰值保持线 + 前方刻度");

        // ================================================== 14. destroy 清理
        var bodyBefore = h.window.document.body.__children.length;
        UI.destroy();
        assert.strictEqual(UI.isRunning(), false, "destroy 后不应处于运行态");
        assert.strictEqual(host.children.length, 0, "destroy 应把根节点从宿主上摘掉");
        var layerLeft = 0;
        for (var b = 0; b < h.window.document.body.__children.length; b++) {
            if (String(h.window.document.body.__children[b].className || "").indexOf("peq-modal-layer") >= 0) layerLeft++;
        }
        assert.strictEqual(layerLeft, 0, "destroy 应清掉所有对话框层（原 " + bodyBefore + " 项）");
        assert.ok(h.storage["peq.v3.state"], "destroy 时应把状态落盘");
        t.ok("destroy 彻底清理（根节点 / 对话框 / 定时器 / 落盘）");
    } finally {
        for (var i = 0; i < hosts.length; i++) {
            try { hosts[i].dispose(); } catch (e) { /* ignore */ }
        }
    }
};
