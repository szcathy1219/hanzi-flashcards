#!/usr/bin/env node
/*
 * 自动录制《识字小乐园 使用教程》视频（给家长看）
 *
 * 做法：用 Chrome 按脚本一步步操作游戏，同时截屏录像；
 *      每一步的旁白用 macOS 的“婷婷”语音生成，字幕显示在画面下方；最后用 ffmpeg 合成 mp4。
 *
 * 依赖（装在任意目录即可）：
 *   npm i puppeteer-core@23 ffmpeg-static@5
 * 运行（macOS，需要已安装 Google Chrome）：
 *   NODE_PATH=<上面装依赖的目录>/node_modules node tools/make_tutorial.js [输出.mp4] [临时目录]
 */
"use strict";
const fs = require("fs");
const path = require("path");
const os = require("os");
const { execFileSync } = require("child_process");
const puppeteer = require("puppeteer-core");
const FFMPEG = require("ffmpeg-static");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "tutorial", "识字小乐园使用教程.mp4"));
const TMP = path.resolve(process.argv[3] || fs.mkdtempSync(path.join(os.tmpdir(), "hanzi-tutorial-")));
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const VOICE = process.env.VOICE || "Tingting";
const W = 1280, H = 720;
const GAME = "file://" + path.join(ROOT, "index.html");
const PARENT = "file://" + path.join(ROOT, "parent.html");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(path.join(TMP, "frames"), { recursive: true });
fs.mkdirSync(path.dirname(OUT), { recursive: true });

// ---------- 画面上的字幕、手指、标题页（每次打开页面时注入） ----------
const OVERLAY = `
(() => {
  // 无头浏览器不能真的发声：模拟“读成功”，画面上显示正常的朗读状态（旁白另外配）
  if (window.speechSynthesis) {
    const ss = window.speechSynthesis;
    ss.speak = (u) => {
      setTimeout(() => u.onstart && u.onstart({}), 60);
      setTimeout(() => u.onend && u.onend({}), 400 + 180 * (u.text || "").length);
    };
    ss.cancel = () => {};
  }
  const css = \`
    /* 字幕是画面最下方单独的一条，页面内容缩到它上面，字幕永远不会挡住按钮 */
    html { --cap-h: 104px; }
    #app { height: calc(100% - var(--cap-h)) !important; }
    body.__parent { padding-bottom: var(--cap-h); }
    #__cap { position: fixed; left: 0; right: 0; bottom: 0; height: var(--cap-h); z-index: 2147483000;
      display: flex; align-items: center; justify-content: center; padding: 0 60px;
      background: #2b2520; color: #fff; font: 600 26px/1.45 "PingFang SC", sans-serif; text-align: center;
      pointer-events: none; border-top: 4px solid #ffc53d; }
    #__ptr { position: fixed; z-index: 2147483001; left: 640px; top: 360px; width: 34px; height: 34px;
      margin: -6px 0 0 -6px; pointer-events: none; transition: left .5s ease, top .5s ease; font-size: 34px;
      filter: drop-shadow(0 3px 4px rgba(0,0,0,.35)); }
    .__tap { position: fixed; z-index: 2147483000; width: 20px; height: 20px; margin: -10px 0 0 -10px;
      border-radius: 50%; border: 4px solid #ff9f43; pointer-events: none; animation: __tap .65s ease-out forwards; }
    @keyframes __tap { to { width: 90px; height: 90px; margin: -45px 0 0 -45px; opacity: 0; } }
    #__slide { position: fixed; inset: 0; z-index: 2147482999; display: flex; flex-direction: column;
      align-items: center; justify-content: center; gap: 18px; text-align: center;
      background: linear-gradient(135deg, #fff1c9, #ffd6e4); font-family: "PingFang SC", sans-serif; color: #4a3b2c; }
    #__slide[hidden] { display: none; }
    #__slide .big { font-size: 96px; } #__slide h1 { font-size: 64px; margin: 0; color: #ff6f61; }
    #__slide p { font-size: 30px; margin: 0; color: #8a6d4f; } #__slide .url { font-size: 26px; color: #3d7fd1; }
  \`;
  const init = () => {
    if (document.getElementById("__cap")) return;
    const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
    const cap = document.createElement("div"); cap.id = "__cap"; document.body.appendChild(cap);
    if (!document.getElementById("app")) document.body.classList.add("__parent");
    const ptr = document.createElement("div"); ptr.id = "__ptr"; ptr.textContent = "👆"; document.body.appendChild(ptr);
    const sl = document.createElement("div"); sl.id = "__slide"; sl.hidden = true; document.body.appendChild(sl);
    const last = JSON.parse(sessionStorage.getItem("__ptr") || "null");
    if (last) { ptr.style.transition = "none"; ptr.style.left = last[0] + "px"; ptr.style.top = last[1] + "px"; }
  };
  window.__cap = (t) => { init(); document.getElementById("__cap").textContent = t || ""; };
  window.__move = (x, y) => { init(); const p = document.getElementById("__ptr"); p.style.transition = "";
    p.style.left = x + "px"; p.style.top = y + "px"; sessionStorage.setItem("__ptr", JSON.stringify([x, y])); };
  window.__tap = (x, y) => { const d = document.createElement("div"); d.className = "__tap";
    d.style.left = x + "px"; d.style.top = y + "px"; document.body.appendChild(d); setTimeout(() => d.remove(), 700); };
  window.__slide = (html) => { init(); const s = document.getElementById("__slide");
    if (html) { s.innerHTML = html; s.hidden = false; } else s.hidden = true;
    document.getElementById("__ptr").style.visibility = html ? "hidden" : ""; };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();`;

// ---------- 录像：不停截屏，记录时间 ----------
let page, cdp, recording = true, navigating = false, t0 = 0;
const frames = []; // { file, t }
let captureErrors = 0;
async function captureLoop() {
  let n = 0;
  while (recording) {
    const t = (Date.now() - t0) / 1000;
    try {
      // 页面跳转时不截屏：puppeteer 的截屏是排队执行的，跳转中卡住的一次会挡住后面所有截屏。
      // 这里直接用 DevTools 协议截屏（不排队），并加超时。
      if (navigating) { await sleep(40); continue; }
      const res = await Promise.race([
        cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 82 }),
        sleep(1500).then(() => { throw new Error("截屏超时"); }),
      ]);
      const buf = Buffer.from(res.data, "base64");
      const file = path.join(TMP, "frames", `f${String(n++).padStart(6, "0")}.jpg`);
      fs.writeFileSync(file, buf);
      frames.push({ file, t });
    } catch (e) { // 页面跳转时截不到，跳过
      captureErrors++;
      if (captureErrors === 1) console.warn("截屏失败（会自动重试）：", e.message);
      await sleep(30);
    }
    await sleep(15);
  }
}

// ---------- 小工具 ----------
/** 跳转页面（期间暂停截屏） */
async function navigate(fn) {
  navigating = true;
  try { await fn(); } finally { await sleep(250); navigating = false; }
}
async function goto(url) {
  await navigate(() => page.goto(url, { waitUntil: "load" }));
  await sleep(300);
}
async function center(sel, index = 0) {
  const hs = await page.$$(sel);
  const h = hs[index];
  if (!h) throw new Error("找不到元素：" + sel + " #" + index);
  await h.evaluate((el) => el.scrollIntoView({ behavior: "smooth", block: "center" }));
  await sleep(450);
  const b = await h.boundingBox();
  return [b.x + b.width / 2, b.y + b.height / 2];
}
async function pointAt(sel, index = 0) {
  const [x, y] = await center(sel, index);
  await page.evaluate((x, y) => __move(x, y), x, y);
  await sleep(600);
  return [x, y];
}
/** 手指移过去，点一下（真实鼠标点击） */
async function tap(sel, index = 0, after = 350) {
  const [x, y] = await pointAt(sel, index);
  await page.evaluate((x, y) => __tap(x, y), x, y);
  await page.mouse.click(x, y);
  await sleep(after);
}
/** 按文字点击（在 sel 里找 textContent 等于 text 的那一个） */
async function tapText(sel, text, after) {
  const i = await page.$$eval(sel, (els, t) => els.findIndex((e) => e.textContent.trim() === t || e.querySelector(".bank-text")?.textContent === t), text);
  return tap(sel, i, after);
}
async function typeInto(sel, text) {
  await tap(sel);
  await page.keyboard.type(text, { delay: 90 });
  await sleep(300);
}
async function scrollTo(sel) {
  await page.$eval(sel, (el) => el.scrollIntoView({ behavior: "smooth", block: "start" }));
  await sleep(900);
}
const screenIs = (id) => page.$eval("#" + id, (e) => e.classList.contains("active")).catch(() => false);
/** 翻卡 + 回答；quick = 不移动手指，快速过 */
async function answerCard(yes, quick) {
  if (quick) {
    await page.click("#card"); await sleep(700);
    await page.click(yes ? "#btn-yes" : "#btn-no"); await sleep(1450);
  } else {
    await tap("#card", 0, 1500);
    await tap(yes ? "#btn-yes" : "#btn-no", 0, 1500);
  }
}

// ---------- 旁白 ----------
const audio = []; // { file, start }
function narrate(text, idx) {
  const file = path.join(TMP, `say${idx}.aiff`);
  execFileSync("say", ["-v", VOICE, "-r", "185", "-o", file, text]);
  const info = execFileSync("afinfo", [file]).toString();
  return { file, dur: parseFloat(/estimated duration: ([\d.]+)/.exec(info)[1]) };
}

// ---------- 教程脚本 ----------
const WEEK_LIST = "王老师 医生 银行 以后 以前 上 下 的 他 是";
const SCENES = [
  {
    say: "欢迎使用识字小乐园。这是一个给十岁以下小朋友的中文识字闪卡游戏。接下来，花三分钟带您看看怎么用。",
    run: async () => {
      await goto(GAME);
      await page.evaluate(() => __slide(`<div class="big">🐼🌈</div><h1>识字小乐园 · 使用教程</h1><p>给家长的 3 分钟上手指南</p>`));
    },
  },
  {
    say: "首先，在游戏首页的最下面，点“家长管理”，进入家长管理台。",
    run: async () => {
      await page.evaluate(() => __slide(""));
      await sleep(600);
      const [x, y] = await pointAt(".parent-link");
      await page.evaluate((x, y) => __tap(x, y), x, y);
      await sleep(300);
      await navigate(() => Promise.all([page.waitForNavigation({ waitUntil: "load" }), page.mouse.click(x, y)]));
      await sleep(500);
    },
  },
  {
    say: "在“本周重点”里，一次输入这周要考的字和词，用空格隔开就行，然后点“加入”。",
    run: async () => {
      await typeInto("#quick-input", WEEK_LIST);
      await tap("#quick-add button[type=submit]", 0, 1200);
    },
  },
  {
    say: "原来不在字库里的字词，会自动放进“我的字词库”，拼音、组词和小图标都自动填好。多音字，可以点读音来切换。",
    run: async () => {
      await scrollTo("#item-form");
      await typeInto("#ff-text", "长");
      await sleep(800);
      await tapText("#ff-suggest .sg-chip", "cháng", 1400);
    },
  },
  {
    say: "也可以从现成的字库、词库里挑选。在分组下拉菜单里选一组，点字或词，就能加入或移出本周重点。",
    run: async () => {
      await page.$eval("#ff-text", (e) => { e.value = ""; e.dispatchEvent(new Event("input")); });
      await scrollTo("#lib-select");
      await pointAt("#lib-select");
      await page.select("#lib-select", "w5"); // 动物
      await sleep(900);
      await tap("#library .lib-tile", 3, 600);
      await tap("#library .lib-tile", 3, 600); // 再点一次取消，保持本周列表不变
    },
  },
  {
    say: "如果朗读的声音听起来奇怪，可以在“发音设置”里换一个语音，调一下语速，再点“试听”。",
    run: async () => {
      await scrollTo("#voice-select");
      await pointAt("#voice-select");
      await sleep(600);
      await tap("#voice-test-form button", 0, 1500);
    },
  },
  {
    say: "设置好以后，回到游戏首页。最上面是本周重点；下面的识字卡片和词语卡片，点一下就能展开。",
    run: async () => {
      await goto(GAME);
      await tap("#word-section > summary", 0, 1200);
      await tap("#word-section > summary", 0, 600);
    },
  },
  {
    say: "点“本周重点”，开始第一关。先看卡片上的字，想一想怎么读，再点一下卡片翻面。",
    run: async () => {
      await tap(".weekly-card", 0, 1200);
      await tap("#card", 0, 1600);
    },
  },
  {
    say: "背面有拼音、组词或例句，还会自动读出来。认识就点“我认识”，不认识就点“还不会”，会听到表扬或者鼓励。",
    run: async () => {
      await tap("#btn-yes", 0, 1600);
      await tap("#card", 0, 1400);
      await tap("#btn-no", 0, 1600);
    },
  },
  {
    say: "屏幕下方列出这一关所有的字词。绿色打勾的是认识的，橙色的是还要再练的，不会的字隔两张会再出现。",
    run: async () => {
      await pointAt("#round-strip");
      for (let i = 0; i < 3 && !(await screenIs("result")); i++) await answerCard(true, true);
    },
  },
  {
    say: "",
    run: async () => {
      for (let i = 0; i < 20 && !(await screenIs("result")); i++) await answerCard(true, true);
      await sleep(600);
    },
  },
  {
    say: "全部认识以后，会看到星星和小熊猫。点“继续”，进入第二关：造句。",
    run: async () => {
      await sleep(1500);
      await tap("#btn-next", 0, 1000);
    },
  },
  {
    say: "用这一关学过的字和词拼一句话，比如：王老师、以前、是、医生。点“造好了”，句子会读出来，并保存下来。",
    run: async () => {
      for (const w of ["王老师", "以前", "是", "医生"]) await tapText("#bank .bank-tile", w, 500);
      await sleep(400);
      await tap("#btn-done", 0, 1800);
    },
  },
  {
    say: "每个页面左上角的黄色“首页”按钮，随时可以回到首页；旁边的路径告诉您现在在哪一步。",
    run: async () => {
      await pointAt(".screen.active .home-pill");
      await sleep(1500);
      await pointAt(".screen.active .crumb.current");
      await sleep(800);
    },
  },
  {
    say: "在家长管理台的“考察情况”里，可以看到每个字词练了几次、正确率多少，需要加强的排在最前面。孩子造的句子，也会保存在这里。",
    run: async () => {
      await goto(PARENT);
      await scrollTo("#stat-tiles");
      await sleep(1500);
      await pointAt("#stats-body tr", 0);
      await sleep(1200);
      await scrollTo("#sentence-list");
      await pointAt("#sentence-list .sentence-row", 0);
    },
  },
  {
    say: "小提示：在手机或平板的浏览器里打开，点“分享”，再点“添加到主屏幕”，就能像应用一样使用。换设备时，记得先在“数据备份”里导出，再在新设备上导入。祝小朋友学习愉快！",
    run: async () => {
      await scrollTo("#btn-export");
      await pointAt("#btn-export");
      await sleep(2500);
      await page.evaluate(() => __slide(`<div class="big">📱✨</div><h1>祝小朋友学习愉快！</h1>
        <p>手机 / 平板：浏览器 → 分享 → 添加到主屏幕</p>
        <p class="url">https://szcathy1219.github.io/hanzi-flashcards/</p>`));
    },
  },
];

// ---------- 主流程 ----------
module.exports = { OVERLAY };
if (require.main === module) (async () => {
  console.log("临时目录：", TMP);
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    defaultViewport: { width: W, height: H, deviceScaleFactor: 1 },
    args: ["--allow-file-access-from-files", "--autoplay-policy=no-user-gesture-required", `--window-size=${W},${H}`],
  });
  page = (await browser.pages())[0] || (await browser.newPage()); // 用第一个标签页，后台标签页不会渲染
  await page.bringToFront();
  cdp = await page.createCDPSession();
  await page.evaluateOnNewDocument(OVERLAY);
  // 全新的数据
  await page.goto(GAME);
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });

  t0 = Date.now();
  const cap = captureLoop();
  for (let i = 0; i < SCENES.length; i++) {
    const sc = SCENES[i];
    const start = (Date.now() - t0) / 1000;
    let dur = 0;
    if (sc.say) {
      const n = narrate(sc.say, i);
      audio.push({ file: n.file, start });
      dur = n.dur;
    }
    // 字幕随旁白显示；页面跳转后重新显示
    const showCap = () => page.evaluate((t) => window.__cap && __cap(t), sc.say).catch(() => {});
    await showCap();
    const ticker = setInterval(showCap, 400);
    const act = sc.run();
    await act;
    const elapsed = (Date.now() - t0) / 1000 - start;
    if (elapsed < dur + 0.6) await sleep((dur + 0.6 - elapsed) * 1000);
    clearInterval(ticker);
    console.log(`第 ${i + 1}/${SCENES.length} 段：${((Date.now() - t0) / 1000 - start).toFixed(1)} 秒`);
  }
  await sleep(1500);
  recording = false;
  await cap;
  if (!frames.length) throw new Error(`一帧都没录到（截屏失败 ${captureErrors} 次）`);
  const total = (Date.now() - t0) / 1000;
  await browser.close();

  // 视频：每张截图显示到下一张为止
  const list = frames.map((f, i) => {
    const next = i + 1 < frames.length ? frames[i + 1].t : total;
    return `file '${f.file}'\nduration ${Math.max(0.001, next - f.t).toFixed(3)}`;
  });
  list.push(`file '${frames[frames.length - 1].file}'`);
  fs.writeFileSync(path.join(TMP, "frames.txt"), list.join("\n"));

  // 音频：每段旁白放在它那一段开始的时间
  const args = ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", path.join(TMP, "frames.txt")];
  audio.forEach((a) => args.push("-i", a.file));
  const filters = audio.map((a, i) => `[${i + 1}:a]aresample=44100,adelay=${Math.round(a.start * 1000)}:all=1[a${i}]`);
  filters.push(`${audio.map((_, i) => `[a${i}]`).join("")}amix=inputs=${audio.length}:normalize=0:duration=longest[aout]`);
  args.push(
    "-filter_complex", filters.join(";"),
    "-map", "0:v", "-map", "[aout]",
    "-vf", "fps=25,format=yuv420p",
    "-c:v", "libx264", "-preset", "medium", "-crf", "23",
    "-c:a", "aac", "-b:a", "128k",
    "-t", total.toFixed(2), "-movflags", "+faststart",
    OUT,
  );
  execFileSync(FFMPEG, args, { stdio: ["ignore", "ignore", "inherit"] });
  console.log(`完成：${OUT}（${total.toFixed(0)} 秒，${frames.length} 帧）`);
})().catch((e) => { console.error(e); process.exit(1); });
