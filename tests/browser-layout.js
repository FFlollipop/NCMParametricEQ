// Use an isolated iframe. Its parent supplies a clean scope and the runtime scripts.
async function verifyPeqLayout(scope, frame) {
    var doc = frame.contentDocument, win = frame.contentWindow, core = scope.FP3PeqCore;
    var host = doc.createElement("div"), ui = scope.FP3PeqUI, stats = { cases: 0, errors: [], sizes: [] };
    doc.body.style.margin = "0";
    doc.body.appendChild(host);
    var st = core.getState();
    st.bands = Array.from({ length: 24 }, function (_, i) {
        return core.makeBand(30 * Math.pow(1.32, i), (i % 5) - 2, 1, "peaking");
    });
    var root = ui.mount(host), canvas = root.querySelector("canvas"), card = root.querySelector(".peq-float");
    var resize = function () {
        win.dispatchEvent(new win.Event("resize"));
        ui.plot().ensureSize(true);
    };
    function check(test, msg) {
        if (!test && stats.errors.length < 30) stats.errors.push([stats.cases, msg]);
    }
    var ctrl = function (name) { return root.querySelector('[data-act="' + name + '"]'); };
    var bounds = function (el) { return el.getBoundingClientRect(); };
    function verify(width, full, zoom) {
        stats.cases++;
        var plot = ui.plot(), graph = bounds(canvas), panel = bounds(root);
        check(root.scrollWidth <= root.clientWidth + 1, "overflow x");
        check(root.scrollHeight <= root.clientHeight + 1, "overflow y");
        check(plot.w === canvas.clientWidth && plot.h === canvas.clientHeight, "layout size");
        check(Math.abs(canvas.width - graph.width * plot.dpr) <= 2, "resolution");
        check(bounds(ctrl("scale-24")).right < bounds(ctrl("spec")).left, "tools collide");
        check(bounds(ctrl("freeze")).right <= panel.right + 1, "freeze clipped");
        check(bounds(ctrl("zoom")).right <= panel.right + 1, "fullscreen clipped");
        if (!full && width >= 490) {
            var edge = bounds(root.querySelector(".peq-advanced")).right;
            check(panel.right - edge >= 54 * zoom, "host corner");
        }
        var b = st.bands[11], x = plot.freqToX(b.freq), y = plot.dbToY(b.gain);
        var pointer = { clientX: graph.left + x * graph.width / plot.w,
            clientY: graph.top + y * graph.height / plot.h, button: 0, pointerId: 8, bubbles: true };
        canvas.dispatchEvent(new win.PointerEvent("pointerdown", pointer));
        canvas.dispatchEvent(new win.PointerEvent("pointerup", pointer));
        check(st.selected === b.id && !card.hidden, "hit");
        var rect = bounds(card);
        check(rect.left >= graph.left - 2 && rect.right <= graph.right + 2 &&
              rect.top >= graph.top && rect.bottom <= graph.bottom + 2, "card outside");
        check(card.scrollWidth <= card.clientWidth + 1, "card overflow");
        check(!(pointer.clientX >= rect.left && pointer.clientX <= rect.right &&
              pointer.clientY >= rect.top && pointer.clientY <= rect.bottom), "selected node covered " + [root.className, rect.top, rect.height, pointer.clientY, card.offsetHeight]);
        check(bounds(ctrl("close-editor")).right <= rect.right + 1, "close clipped");
        if (zoom === 1) stats.sizes.push([width, full, plot.w, plot.h, root.scrollHeight]);
        ctrl("close-editor").click();
    }
    try {
        for (var zoom of [1, .8, 1.25, 1.5]) {
            for (var width of [320, 385, 480, 575, 799, 820, 980, 1300]) {
                frame.style.width = Math.max(840, width + 40) + "px";
                frame.style.height = (width < 600 ? 620 : 820) + "px";
                host.style.width = width + "px";
                host.style.transformOrigin = "0 0";
                host.style.transform = "scale(" + zoom + ")";
                resize();
                verify(width, false, zoom);
                ctrl("zoom").click();
                resize();
                verify(width, true, zoom);
                ctrl("zoom").click();
            }
        }
    } finally { ui.destroy(); }
    return stats;
}
