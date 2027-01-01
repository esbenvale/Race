import assert from "node:assert/strict";
import fs from "node:fs";
import { createServer } from "vite";
import { launchBrowser } from "./browser.mjs";
// Test audio directly: no game/terrain/renderer needed for DSP regression checks.
const html = `<button>Enable audio</button><script type="module">
const [audio,engine,design,physics,config]=await Promise.all([
 import('/Race/src/systems/Audio.ts'),import('/Race/src/systems/EngineVoice.ts'),import('/Race/src/systems/AudioDesign.ts'),
 import('/Race/src/physics/Motorcycle.ts'),import('/Race/src/core/config.ts')]);
window.modules={...audio,...engine,...design,...physics,...config};window.loaded=true;
document.querySelector('button').onclick=async()=>{
 window.a=new modules.RaceAudio();await a.unlock();window.b=new modules.Motorcycle({...modules.DEFAULT_BUILD});
 window.state={active:false,throttle:.7,options:{}};
 window.meter=node=>{const m=a.ctx.createAnalyser();m.fftSize=4096;node.connect(m);return m;};
 const split=a.ctx.createChannelSplitter(2);a.output.connect(split);
 window.outChannels=[0,1].map(i=>{const m=a.ctx.createAnalyser();m.fftSize=4096;split.connect(m,i);return m;});
 window.meters={out:meter(a.output),bed:meter(a.beds),engine:meter(a.playerEngine.gate),tire:meter(a.tire)};
 window.nap=ms=>new Promise(r=>setTimeout(r,ms));
 window.read=async(ms,node=meters.out)=>{let peak=0,square=0,n=0;const samples=new Float32Array(node.fftSize);
  for(let i=0;i<Math.ceil(ms/12);i++){await nap(12);for(const channel of node===meters.out ? outChannels : [node]){channel.getFloatTimeDomainData(samples);for(const v of samples){peak=Math.max(peak,Math.abs(v));square+=v*v;n++;}}}
  return {peak,rms:Math.sqrt(square/n)};};
 window.tick=setInterval(()=>a.update(b,state.throttle,state.active,state.options),16);window.ready=true;
};</script>`;
const server = await createServer({
  plugins: [
    {
      name: "audio-design-fixture",
      configureServer(s) {
        s.middlewares.use("/Race/__audio_test", (_req, res) => {
          res.setHeader("Content-Type", "text/html");
          res.end(html);
        });
      },
    },
  ],
  server: { host: "127.0.0.1", port: 0, watch: null, open: false },
});
let browser;
try {
  await server.listen();
  browser = await launchBrowser();
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto(
    `http://127.0.0.1:${server.httpServer.address().port}/Race/__audio_test`,
  );
  await page.waitForFunction(() => window.loaded);
  const spectra = await page.evaluate(async () => {
    const { EngineVoice, ENGINE_PROFILES } = modules,
      result = {};
    for (const bike of ["Superbike", "Supersport", "Naked"]) {
      const ctx = new OfflineAudioContext(1, 48000, 48000),
        noise = ctx.createBuffer(1, 48000, 48000),
        data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++)
        data[i] = ((Math.sin(i * 127.1 + 311.7) * 43758.5453) % 1) * 0.5;
      const v = new EngineVoice(ctx, ctx.destination, noise);
      // Same 200Hz firing pitch: differences must be timbre, not pitch alone.
      const rpm = 12000 / ENGINE_PROFILES[bike].firing;
      v.update(
        {
          bike,
          rpm,
          redline: 16000,
          throttle: 0.75,
          shiftTime: 0,
          crashed: false,
        },
        0,
      );
      const rendered = await ctx.startRendering(),
        samples = rendered.getChannelData(0),
        start = 28800,
        length = 19200;
      const spectrum = [];
      let rms = 0,
        peak = 0;
      for (let i = start; i < start + length; i++) {
        rms += samples[i] * samples[i];
        peak = Math.max(peak, Math.abs(samples[i]));
      }
      for (let h = 1; h <= 24; h++) {
        let real = 0,
          imag = 0;
        for (let i = 0; i < length; i++) {
          const t = (2 * Math.PI * (h * 100) * i) / 48000;
          real += samples[start + i] * Math.cos(t);
          imag += samples[start + i] * Math.sin(t);
        }
        spectrum.push(Math.hypot(real, imag) / length);
      }
      const total = spectrum.reduce((s, v) => s + v * v, 0),
        centroid =
          spectrum.reduce((s, v, i) => s + (i + 1) * 100 * v * v, 0) / total;
      result[bike] = {
        rms: Math.sqrt(rms / length),
        peak,
        centroid,
        spectrum: spectrum.map((v) => v / Math.sqrt(total)),
      };
      v.stop();
    }
    return result;
  });
  for (const [bike, s] of Object.entries(spectra)) {
    assert(
      s.rms > 0.01 && s.peak < 0.7 && Number.isFinite(s.centroid),
      `${bike} produces a valid native offline waveform`,
    );
  }
  const distance = (a, b) =>
    Math.sqrt(a.spectrum.reduce((s, v, i) => s + (v - b.spectrum[i]) ** 2, 0));
  assert(
    distance(spectra.Superbike, spectra.Supersport) > 0.1,
    "sport classes need different actual matched-pitch spectra",
  );
  assert(
    spectra.Naked.centroid < spectra.Superbike.centroid,
    "Naked should retain a warmer low-mid balance",
  );
  assert(
    spectra.Supersport.rms < spectra.Superbike.rms,
    "Supersport should carry less low-mid weight",
  );
  await page.click("button");
  await page.waitForFunction(() => window.ready);
  const duck = await page.evaluate(async () => {
    state.active = true;
    b.speed = 60;
    b.rpm = 6500;
    b.slip = 0;
    // Settle the 300–350ms wind/filter ramps before comparing ducked energy.
    // Otherwise rising wind biases the short, noise-based before/after probe.
    await nap(2100);
    const before = {
      bed: await read(500, meters.bed),
      engine: await read(100, meters.engine),
    };
    b.slip = 1;
    await nap(500);
    const during = {
      bed: await read(500, meters.bed),
      engine: await read(100, meters.engine),
      tire: await read(100, meters.tire),
      gain: a.beds.gain.value,
    };
    b.slip = 0;
    await nap(850);
    return { before, during, recovered: a.beds.gain.value };
  });
  const duckDb = 20 * Math.log10(duck.during.bed.rms / duck.before.bed.rms);
  assert(duckDb < -4.5 && duckDb > -7.5, `actual ambient duck = ${duckDb}dB`);
  assert(
    duck.during.gain > 0.49 && duck.during.gain < 0.53 && duck.recovered > 0.95,
  );
  assert(duck.during.tire.rms > 1e-4);
  assert(
    Math.abs(20 * Math.log10(duck.during.engine.rms / duck.before.engine.rms)) <
      1,
    "duck must not suppress player engine",
  );
  const limiter = await page.evaluate(async () => {
    await nap(150);
    const before = a.activeVoices,
      cuts = a.playerEngine.scheduledCuts;
    b.rpm = b.spec.redline;
    state.throttle = 1;
    let min = 1,
      max = 0;
    for (let i = 0; i < 35; i++) {
      await nap(10);
      min = Math.min(min, a.playerEngine.gate.gain.value);
      max = Math.max(max, a.playerEngine.gate.gain.value);
    }
    const result = {
      min,
      max,
      cuts: a.playerEngine.scheduledCuts - cuts,
      voices: a.activeVoices - before,
      limiting: a.playerEngine.limiting,
    };
    state.throttle = 0;
    b.rpm = 6000;
    await nap(130);
    result.released = a.playerEngine.gate.gain.value;
    result.off = !a.playerEngine.limiting;
    b.rpm = b.spec.redline;
    state.throttle = 1;
    await nap(100);
    b.shiftTime = 0.12;
    await nap(60);
    result.shiftRelease = !a.playerEngine.limiting;
    b.shiftTime = 0;
    b.rpm = b.spec.redline;
    state.throttle = 1;
    await nap(80);
    state.active = false;
    await nap(100);
    result.paused = !a.playerEngine.limiting;
    return result;
  });
  assert(
    limiter.min < 0.3 &&
      limiter.max > 0.8 &&
      limiter.cuts >= 3 &&
      limiter.cuts < 10 &&
      limiter.limiting,
  );
  assert.equal(
    limiter.voices,
    0,
    "limiter must cut engine, not spawn tone voices",
  );
  assert(
    limiter.off &&
      limiter.shiftRelease &&
      limiter.paused &&
      limiter.released > 0.98,
  );
  const suspension = await page.evaluate(async () => {
    state.active = true;
    state.throttle = 0.5;
    b.rpm = 6000;
    b.slip = 0;
    b.frontCompressionVelocity = 0;
    b.rearCompressionVelocity = 0;
    await nap(100);
    const start = a.played.suspension ?? 0;
    b.frontCompressionVelocity = 0.7;
    b.frontCompression = 0.09;
    await nap(700);
    const held = (a.played.suspension ?? 0) - start;
    b.frontCompressionVelocity = 0;
    await nap(70);
    b.rearCompressionVelocity = 0.8;
    b.rearCompression = 0.1;
    await nap(100);
    const rear = (a.played.suspension ?? 0) - start;
    b.rearCompressionVelocity = 0;
    await nap(400);
    b.frontCompressionVelocity = 0.8;
    b.rearCompressionVelocity = 0.8;
    await nap(100);
    const combined = (a.played.suspension ?? 0) - start;
    state.active = false;
    await nap(70);
    b.frontCompressionVelocity = 0;
    b.rearCompressionVelocity = 0;
    return { held, rear, combined };
  });
  assert.deepEqual(
    suspension,
    { held: 1, rear: 2, combined: 3 },
    "actual suspension cues: one held hit, independent rear, then merged axles",
  );
  const surface = await page.evaluate(async () => {
    state.active = true;
    b.rpm = 6000;
    b.speed = 35;
    state.throttle = 0.5;
    const result = [];
    for (const [offroad, wet] of [
      [false, false],
      [false, true],
      [true, true],
    ]) {
      state.options = { offroad, wet };
      await nap(900);
      result.push({
        cutoff: a.roadFilter.frequency.value,
        gain: a.road.gain.value,
      });
    }
    return result;
  });
  assert(
    surface[0].cutoff < surface[1].cutoff &&
      surface[1].cutoff < surface[2].cutoff,
  );
  const ui = await page.evaluate(async () => {
    state.active = false;
    await nap(400);
    const result = {};
    for (const [cue, duration] of [
      ["ui", 150],
      ["save", 240],
      ["finish", 650],
    ]) {
      a.cue(cue);
      result[cue] = await read(duration);
      result[cue].remaining = a.activeVoices;
    }
    return result;
  });
  assert(
    ui.ui.peak < ui.finish.peak * 0.5 && ui.save.peak < ui.finish.peak * 0.6,
    "routine UI/save must sit well below a rare race milestone",
  );
  assert(
    ui.ui.remaining === 0 &&
      ui.save.remaining === 0 &&
      ui.finish.remaining === 0,
  );
  const mix = await page.evaluate(async () => {
    a.setVolume(1);
    state.active = true;
    state.throttle = 1;
    state.options = { offroad: true, wet: true, brake: 1, opponents: [] };
    const reports = [];
    for (const bike of ["Superbike", "Supersport", "Naked"]) {
      window.b = new modules.Motorcycle({ ...modules.DEFAULT_BUILD, bike });
      b.speed = 75;
      b.rpm = b.spec.redline;
      b.slip = 1;
      state.options.opponents = [1, -1].map((side, i) => {
        const o = new modules.Motorcycle({
          ...modules.DEFAULT_BUILD,
          bike: i ? "Naked" : "Supersport",
        });
        o.x = side * 3;
        o.rpm = o.spec.redline;
        o.acceleration = 8;
        return o;
      });
      for (const mode of ["loaded", "limiter", "crash"]) {
        b.rpm = b.spec.redline * (mode === "loaded" ? 0.84 : 1);
        b.crashed = mode === "crash";
        await nap(350);
        let peak = 0,
          rms = 0,
          voices = 0,
          reduction = 0;
        for (let i = 0; i < 9; i++) {
          if (i % 3 === 0)
            for (const cue of ["impact", "crash", "go", "best"]) a.cue(cue);
          const r = await read(60);
          peak = Math.max(peak, r.peak);
          rms += r.rms;
          voices = Math.max(voices, a.activeVoices);
          reduction = Math.min(reduction, a.compressor.reduction);
        }
        reports.push({
          bike,
          mode,
          peak,
          peakDb: 20 * Math.log10(peak),
          rms: rms / 9,
          voices,
          maxReduction: reduction,
        });
        a.setMuted(true);
        await nap(100);
        a.setMuted(false);
      }
    }
    return {
      ratio: a.compressor.ratio.value,
      threshold: a.compressor.threshold.value,
      reports,
    };
  });
  assert.equal(mix.ratio, 3);
  for (const m of mix.reports) {
    assert(
      m.peak > 1e-3 && m.peak < 0.9 && Number.isFinite(m.rms),
      `${m.bike}/${m.mode}: combined sampled peak ${m.peak}`,
    );
    assert(m.voices <= 24);
  }
  const silence = await page.evaluate(async () => {
    a.setMuted(true);
    for (const cue of ["ui", "impact", "go", "finish"]) a.cue(cue);
    await nap(220);
    const muted = await read(80);
    a.setMuted(false);
    await nap(130);
    const unmuted = await read(80);
    a.setHidden(true);
    await nap(220);
    const hidden = await read(80);
    a.setHidden(false);
    a.setVolume(0);
    await nap(220);
    const zero = await read(80);
    clearInterval(tick);
    await a.dispose();
    return { muted, unmuted, hidden, zero };
  });
  assert(
    silence.muted.peak < 1e-5 &&
      silence.hidden.peak < 1e-5 &&
      silence.zero.peak < 1e-5 &&
      silence.unmuted.rms > 1e-4,
  );
  assert.deepEqual(errors, []);
  fs.mkdirSync(".artifacts", { recursive: true });
  const report = {
    spectra,
    duckDb,
    limiter,
    suspension,
    surface,
    ui,
    mix,
    silence,
  };
  fs.writeFileSync(
    ".artifacts/audio-design.json",
    JSON.stringify(report, null, 2) + "\n",
  );
  console.log(
    "PASS native offline class spectra, ambient-only slip ducking, engine-cut limiter/release, surface crossfades, restrained UI, full-volume combined headroom, voice limits and all-channel silence",
    JSON.stringify(
      {
        ...report,
        spectra: Object.fromEntries(
          Object.entries(spectra).map(([k, v]) => [
            k,
            { rms: v.rms, centroid: v.centroid },
          ]),
        ),
      },
      null,
      2,
    ),
  );
} finally {
  await browser?.close();
  await server.close();
}
