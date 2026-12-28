// Isolated, muted 1 kHz probe. Use only with a disposable UI scope and document.
async function verifyPeqSpectrum(w, frame, ctx) {
    var C = w.FP3PeqCore, X = w.FP3PeqDsp, U = w.FP3PeqUI;
    var st = C.getState(), host = frame.contentDocument.createElement("div");
    var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
    var source = ctx.createGain(), silent = ctx.createGain(), osc = ctx.createOscillator();
    source.gain.value = .09;
    silent.gain.value = 0;
    silent.connect(ctx.destination);
    osc.frequency.value = 1000;
    osc.connect(source);
    st.engine = "native";
    st.autoGain = st.bypass = st.limiter.enabled = false;
    st.spectrumEnabled = true;
    st.outputGain = 0;
    st.bands = [C.makeBand(1000, 0, 1.2, "peaking")];
    frame.contentDocument.body.appendChild(host);
    w.FP3Audio = {state: {ctx: ctx, destination: silent}};
    var report = {levels: [], pass: true};
    try {
        X.attach({audioContext: ctx, source: source, destination: silent});
        var root = U.mount(host), plot = U.plot();
        osc.start();
        await wait(490);
        if (ctx.state !== "running") throw Error(ctx.state);
        for (var db of [0, 6, -6]) {
            st.bands[0].gain = db;
            X.applyNow();
            await wait(760);
            var pre = Math.max.apply(null, plot.preView), post = Math.max.apply(null, plot.postView);
            report.levels.push([db, pre, post, post - pre]);
            if (!(pre > -40 && pre < -10 && Math.abs(post - pre - db) < .5)) report.pass = false;
        }
        var freeze = root.querySelector('[data-act="freeze"]');
        freeze.click();
        var frozen = plot.postView.slice();
        source.gain.value = 0;
        await wait(230);
        report.frozen = frozen.every(function (x, i) { return plot.postView[i] === x; });
        freeze.click();
        await wait(480);
        report.release = Math.max.apply(null, plot.postView);
        report.pass = report.pass && report.frozen && report.release < report.levels[2][2] - 9;
        // Exercise a broad band of simultaneous FFT bins, then resize the live graph.
        osc.disconnect();
        var noise = ctx.createBufferSource(), buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        var samples = buf.getChannelData(0), seed = 42, smoothed = 0;
        for (var i = 0; i < samples.length; i++) {
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            var white = seed / 2147483648 - 1;
            smoothed = .985 * smoothed + .015 * white;
            samples[i] = (.06 * white + smoothed * 1.5) * (.7 + .3 * Math.sin(i * 4 * Math.PI / ctx.sampleRate));
        }
        noise.buffer = buf;
        noise.loop = true;
        noise.connect(source);
        source.gain.value = .75;
        st.bands = [C.makeBand(105, 6, 1, "peaking"), C.makeBand(1200, -9, 1.5, "peaking"), C.makeBand(5700, 7, 1, "peaking")];
        X.applyNow();
        noise.start();
        report.widths = [];
        frame.style.height = "752px";
        for (var width of [575, 975, 1400, 575]) {
            frame.style.width = width + "px";
            await wait(470);
            var live = root.querySelector("canvas");
            var stats = [plot.w, live.clientWidth, plot.h, live.clientHeight];
            report.widths.push(stats);
            if (stats[0] !== stats[1] || stats[2] !== stats[3]) report.pass = false;
            if (width === 975 && w.onSpectrumTestFrame) w.onSpectrumTestFrame(live);
        }
        noise.stop();
        return report;
    } finally {
        U.destroy();
        X.detach();
        osc.stop();
        await ctx.close();
    }
}
