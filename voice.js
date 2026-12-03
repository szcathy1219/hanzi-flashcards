// ============================================================
//  朗读：用浏览器/系统自带的中文语音（Web Speech API）
//  自动挑选音质最好的普通话语音；家长可以在管理台里换语音、调语速
// ============================================================
(function () {
  "use strict";
  const KEY = "hanzi-voice-v1"; // { voiceURI, rate }
  const DEFAULT_RATE = 0.8;
  const ok = "speechSynthesis" in window;

  // macOS / iOS 的“趣味”语音，听起来很怪，不适合识字
  const NOVELTY = /\b(Eddy|Flo|Grandma|Grandpa|Reed|Rocko|Sandy|Shelley|Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Good News|Jester|Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox|Junior|Kathy|Ralph|Fred)\b/i;

  /** 给语音打分：越高越好 */
  function score(v) {
    const name = `${v.name} ${v.voiceURI}`;
    const lang = (v.lang || "").replace("_", "-");
    let s = 0;
    if (/^zh-CN|^cmn/i.test(lang)) s += 30;               // 普通话（中国大陆）
    else if (/^zh-TW/i.test(lang)) s += 10;               // 台湾腔普通话
    else if (/^zh-HK|yue/i.test(lang)) s -= 40;           // 粤语
    if (/premium|高级|高品质/i.test(name)) s += 50;
    if (/enhanced|增强|优化/i.test(name)) s += 40;
    if (/natural|online|neural/i.test(name)) s += 45;      // Edge 的微软在线自然语音（晓晓等），很自然
    if (/xiaoxiao|xiaoyi|yunxi|yunjian|yunyang|xiaochen|xiaohan|xiaomo|晓晓|晓伊|云希/i.test(name)) s += 25;
    if (/tingting|lili|lilian|yu-shu|yaoyao|huihui|kangkang|婷婷|莉莉|瑶瑶|慧慧/i.test(name)) s += 20;
    if (/google/i.test(name)) s += 15;
    if (NOVELTY.test(name)) s -= 60;
    if (v.localService === false) s -= 5; // 需要联网：网络不好或被拦截时会没声音
    return s;
  }

  let voices = [];
  const listeners = [];
  function refresh() {
    if (!ok) return;
    voices = speechSynthesis.getVoices()
      .filter((v) => /^(zh|cmn|yue)/i.test(v.lang || ""))
      .sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name));
  }
  if (ok) {
    refresh();
    const onVoices = () => { refresh(); listeners.forEach((f) => f()); };
    if (speechSynthesis.addEventListener) speechSynthesis.addEventListener("voiceschanged", onVoices);
    else speechSynthesis.onvoiceschanged = onVoices; // 旧版 Safari
  }

  const getSettings = () => {
    try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; }
  };
  function setSettings(patch) {
    try { localStorage.setItem(KEY, JSON.stringify({ ...getSettings(), ...patch })); } catch (e) {}
  }

  /** 当前要用的语音：家长选的（如果这台设备上有），否则自动选最好的 */
  // 本次打开页面里读不出声音的语音（例如需要联网、但网络把它拦了），之后自动跳过
  const failed = new Set();
  const usable = (v) => v && !failed.has(v.voiceURI);

  function current() {
    const { voiceURI } = getSettings();
    // 家长选的语音不能用时：先找正常的普通话语音，实在没有才用“趣味音”
    return voices.find((v) => v.voiceURI === voiceURI && usable(v))
      || voices.find((v) => usable(v) && !NOVELTY.test(v.name))
      || voices.find(usable) || null;
  }
  /** 出问题时的备用语音：优先本机语音（不需要联网） */
  function backup(except) {
    const ok2 = (v) => v !== except && usable(v) && !NOVELTY.test(v.name);
    return voices.find((v) => ok2(v) && v.localService) || voices.find(ok2) || null;
  }

  let gen = 0;     // 每次朗读 +1，旧的回调发现自己过期了就不再处理
  let keep = [];   // Chrome 会提前回收 utterance 导致没声音，这里留住引用

  /**
   * 朗读。opts.onStatus(state, info) 可选，state：
   *   "start"（info=语音） / "end" / "retry"（info={ from, to, why }） / "error"（info=原因）
   */
  function speak(text, opts = {}) {
    const report = opts.onStatus || (() => {});
    if (!ok) return report("error", "unsupported");
    if (!text) return;
    const my = ++gen;
    const wasBusy = speechSynthesis.speaking || speechSynthesis.pending;
    speechSynthesis.cancel();
    if (speechSynthesis.paused) speechSynthesis.resume(); // Chrome 偶尔卡在暂停状态
    keep = [];

    const attempt = (v, retried) => {
      if (my !== gen) return;
      const u = new SpeechSynthesisUtterance(text);
      u.lang = v?.lang || "zh-CN";
      if (v) u.voice = v;
      u.rate = opts.rate ?? getSettings().rate ?? DEFAULT_RATE;
      let started = false, settled = false;

      const giveUp = (why) => {
        if (settled || my !== gen) return;
        settled = true;
        if (v) failed.add(v.voiceURI);
        speechSynthesis.cancel();
        const alt = !retried && backup(v);
        if (alt) {
          report("retry", { from: v, to: alt, why });
          setTimeout(() => attempt(alt, true), 80);
        } else {
          report("error", why);
        }
      };
      u.onstart = () => { started = true; if (my === gen) report("start", v); };
      u.onend = () => { settled = true; if (my === gen) report("end"); };
      u.onerror = (e) => {
        if (my !== gen || settled) return;
        if (e.error === "interrupted" || e.error === "canceled") { settled = true; return; }
        if (e.error === "not-allowed") { settled = true; return report("error", "not-allowed"); }
        giveUp(e.error || "error");
      };
      // 迟迟不开始 = 这个语音读不出来（联网语音被拦截时 Chrome 不会报错，只会一直等）
      setTimeout(() => { if (!started) giveUp("timeout"); }, v && !v.localService ? 2500 : 1500);
      keep.push(u);
      speechSynthesis.speak(u);
    };
    // Chrome：cancel() 之后立刻 speak() 有时会被吞掉，所以正在读的时候稍等一下再读；
    // 没在读的时候直接读 —— iOS Safari 要求在点击事件里同步调用 speak()，延迟了会没声音
    const v0 = opts.voice || current();
    if (wasBusy) setTimeout(() => attempt(v0, false), 40);
    else attempt(v0, false);
  }

  // iOS / 部分安卓浏览器：第一次点屏幕时“解锁”朗读（读一个无声的空格）
  if (ok) {
    const unlock = () => {
      try {
        const u = new SpeechSynthesisUtterance(" ");
        u.volume = 0;
        speechSynthesis.speak(u);
      } catch (e) {}
      window.removeEventListener("touchend", unlock, true);
      window.removeEventListener("click", unlock, true);
    };
    window.addEventListener("touchend", unlock, true);
    window.addEventListener("click", unlock, true);
  }

  window.HanziVoice = {
    supported: ok,
    DEFAULT_RATE,
    list: () => voices.slice(),
    score,
    isNovelty: (v) => NOVELTY.test(`${v.name} ${v.voiceURI}`),
    current,
    isFailed: (v) => !!v && failed.has(v.voiceURI),
    getSettings,
    setSettings,
    speak,
    onChange: (f) => listeners.push(f),
  };
})();
