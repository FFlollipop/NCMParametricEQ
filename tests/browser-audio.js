// Run with an isolated in-memory scope. The analyser is BEFORE a muted sink.
// No playback source, device volume, user presets or host settings are touched.
async function testPeqAudio(scope, count) {
    var X = scope.FP3PeqDsp, C = scope.FP3PeqCore, st = C.getState();
    var ctx = new AudioContext(), src = ctx.createGain(), osc = ctx.createOscillator();
    var meter = ctx.createAnalyser(), sink = ctx.createGain(), wave = new Float32Array(512);
    var result = { rate: ctx.sampleRate, samples: 0, silent: 0, wrong: 0, min: 1, max: 0, errors: [] };
    var wait = function (ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); };
    function preset(n) {
        var bands = [];
        for (var j = 0; j < n; j++) bands.push({
            type: j === 6 ? "lowshelf" : "peaking", freq: 60 + j * 521, q: 0.9, gain: 0
        });
        C.applySnapshot({ bands: bands, outputGain: 0 });
    }
    function sample(i, expected) {
        meter.getFloatTimeDomainData(wave);
        var peak = 0;
        for (var j = 0; j < wave.length; j++) peak = Math.max(peak, Math.abs(wave[j]));
        result.samples++;
        result.min = Math.min(result.min, peak);
        result.max = Math.max(result.max, peak);
        if (!(peak > 0.001)) result.silent++;
        if (!(Math.abs(peak - expected) < 0.003)) {
            result.wrong++;
            if (result.errors.length < 6) result.errors.push([i, peak, X.state.internalTail.gain.value, X.status().lastError]);
        }
    }
    try {
        src.gain.value = 0.04;
        osc.frequency.value = 997;
        osc.connect(src);
        meter.fftSize = wave.length;
        sink.gain.value = 0;
        sink.connect(ctx.destination);
        st.engine = "native";
        st.bypass = st.autoGain = st.limiter.enabled = false;
        preset(1);
        X.attach({ audioContext: ctx, source: src, analyser: meter, destination: sink });
        osc.start();
        await Promise.race([ctx.resume(), wait(1500)]);
        if (ctx.state !== "running") throw Error("AudioContext " + ctx.state);
        await wait(150);
        sample(-1, 0.04);
        for (var i = 0; i < count; i++) {
            switch (i % 10) {
                case 0: preset(10); break;
                case 1: st.bands.pop(); break;
                case 2: st.bands[1].enabled = false; break;
                case 3: st.bands[1].enabled = true; break;
                case 4: st.bypass = true; break;
                case 5: st.bypass = false; break;
                case 6: preset(0); break;
                case 7: preset(1); st.bands[0].freq = 997; st.bands[0].gain = -6; break;
                case 8: preset(4); break;
                case 9:
                    for (var k = 0; k < 6; k++) { preset(k + 1); X.applyNow(); }
                    preset(12);
                    break;
            }
            X.applyNow();
            await wait(60);
            sample(i, i % 10 === 7 ? 0.04 * Math.pow(10, -6 / 20) : 0.04);
        }
        // Inject a completely silent output after the last transition has
        // settled. The one-shot check must recover without toggling bypass.
        if ("recoveries" in X.state) {
            src.gain.value = 0;
            preset(3);
            X.applyNow();
            await wait(410);
            result.silentInputSkips = X.status().recoveries === 0;
            src.gain.value = 0.04;
            preset(2);
            st.outputGain = -6;
            X.applyNow();
            await wait(40);
            X.state.internalTail.gain.value = 0;
            await wait(75);
            meter.getFloatTimeDomainData(wave);
            result.faultInjected = wave.every(function (x) { return x === 0; });
            await wait(470);
            result.recoveries = X.status().recoveries;
            sample(count, 0.04 * Math.pow(10, -6 / 20));
            st.bypass = true;
            X.applyNow();
            await wait(65);
            sample(count + 1, 0.04);
            st.bypass = false;
            X.applyNow();
            await wait(65);
            sample(count + 2, 0.04 * Math.pow(10, -6 / 20));
        }
        return result;
    } finally {
        osc.stop();
        X.detach();
        await ctx.close();
    }
}
