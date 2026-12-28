// Browser-only integration check. Run with an isolated PEQ scope, never a live player.
function verifyPeqResponse(scope) {
    var C = scope.FP3PeqCore, D = scope.FP3PeqDspCore, X = scope.FP3PeqDsp;
    C.load();
    var st = C.getState();
    st.engine = "native";
    st.limiter.enabled = false;
    var results = [];
    [44100, 48000, 96000].forEach(function (fs) {
        var ctx = new OfflineAudioContext(2, 512, fs);
        X.attach({ audioContext: ctx, source: ctx.createGain(), analyser: ctx.createAnalyser() });
        var max = 0, points = 0, cutoff = 0;
        var f = new Float32Array(257);
        for (var j = 0; j < 256; j++) f[j] = 20 * Math.pow(1000, j / 255);
        f[256] = 1000;
        ["highpass", "lowpass", "peaking", "lowshelf", "highshelf", "tilt"].forEach(function (type) {
            [12, 48].forEach(function (slope) {
                st.bands = [D.normalizeBand({type: type, freq: 1000, gain: 12, q: 1.6, slope: slope}, "test")];
                X.applyNow();
                var expected = D.magnitudeDb(st.bands, fs, f);
                var actual = new Float64Array(f.length);
                X.state.filters.forEach(function (node) {
                    var m = new Float32Array(f.length);
                    node.getFrequencyResponse(f, m, new Float32Array(f.length));
                    for (var i = 0; i < m.length; i++) actual[i] += 20 * Math.log10(m[i]);
                });
                if (type === "highpass" && slope === 48) cutoff = actual[256];
                for (var i = 0; i < f.length; i++) {
                    if (expected[i] < -80) continue;
                    max = Math.max(max, Math.abs(expected[i] - actual[i]));
                    points++;
                }
            });
        });
        results.push({fs: fs, points: points, maxDb: max, cutoffDb: cutoff, pass: max < 0.001});
        X.detach();
    });
    return results;
}

