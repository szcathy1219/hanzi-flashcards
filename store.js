// ============================================================
//  数据层：小朋友游戏 (index.html) 和家长管理台 (parent.html) 共用
//  所有数据都存在浏览器 localStorage 里
// ============================================================
(function () {
  "use strict";

  const KEYS = {
    progress: "hanzi-progress-v1",   // { 字: {seen, known, streak} } 累计记录
    custom: "hanzi-custom-v1",       // [ {char, pinyin, words, emoji} ] 家长在管理台添加的字
    customWords: "hanzi-customwords-v1", // [ {word, pinyin, emoji, sentence} ] 家长添加的词语
    weekly: "hanzi-weekly-v1",       // { week: "2026-11-30", title, items: ["王老师", "上", ...] } 本周重点（字词混合）
    weekStats: "hanzi-weekstats-v1", // { "2026-11-30": { 字或词: {seen, known, last} } } 按自然周统计
    sentences: "hanzi-sentences-v1", // [ { text: "王老师以前是医生。", tiles: ["王老师", ...], at: 时间戳 } ] 第二关造的句子
    collections: "hanzi-collections-v1", // [ { id, name: "第1周", items: ["王老师", "上", ...], created, updated } ] 家长保存的合集
  };
  const MASTER_STREAK = 2; // 连续认识 2 次 = 学会
  const CUSTOM_GROUP = "自定义字";
  const CUSTOM_WORD_GROUP = "自定义词";
  // 学习记录里字和词共用一张表：一个字的 key 是单字，词语的 key 是两个字以上，不会冲突

  const load = (k, d) => {
    try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; }
  };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

  // ---------- 周 ----------
  const pad = (n) => String(n).padStart(2, "0");
  const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  /** 某天所在周的周一，格式 YYYY-MM-DD */
  function weekId(date = new Date()) {
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return fmt(d);
  }
  /** "11月30日 – 12月6日" */
  function weekLabel(id) {
    const [y, m, dd] = id.split("-").map(Number);
    const a = new Date(y, m - 1, dd), b = new Date(y, m - 1, dd + 6);
    return `${a.getMonth() + 1}月${a.getDate()}日 – ${b.getMonth() + 1}月${b.getDate()}日`;
  }

  // ---------- 离线字典（dict.js，可选） ----------
  // 第一次查询时建索引：字 -> 原始行，查到时才解析该行。8105 字建索引约几毫秒，之后每次查询 O(1)。
  let DICT = null;
  /** 查字典：{ emoji, readings: [{ pinyin, words: [最多 6 个] }] }，第一个读音最常用；查不到返回 null */
  function lookup(ch) {
    if (!window.HANZI_DICT_RAW || !ch) return null;
    if (!DICT) {
      DICT = new Map();
      for (const line of window.HANZI_DICT_RAW.split("\n")) DICT.set(line.slice(0, line.indexOf("\t")), line);
    }
    const line = DICT.get(ch);
    if (!line) return null;
    const [, emoji, ...rs] = line.split("\t");
    return {
      emoji,
      readings: rs.map((r) => {
        const i = r.indexOf(":");
        const w = r.slice(i + 1);
        return { pinyin: r.slice(0, i), words: w ? w.split(",") : [] };
      }),
    };
  }
  /** 自动补全建议：最常用读音 + 前 3 个词 + emoji */
  function suggest(ch, pinyin) {
    const d = lookup(ch);
    if (!d) return null;
    const r = d.readings.find((x) => x.pinyin === pinyin) || d.readings[0];
    return { pinyin: r.pinyin, words: r.words.slice(0, 3), emoji: d.emoji };
  }

  // 词语读音例外表：只收“逐字取常用读音会读错”的词（多音字、轻声、变调）和有 emoji 的词
  let WORDS = null;
  function wordEntry(w) {
    if (!window.HANZI_WORDS_RAW) return null;
    if (!WORDS) {
      WORDS = new Map();
      for (const line of window.HANZI_WORDS_RAW.split("\n")) {
        const [w0, py, em] = line.split("\t");
        WORDS.set(w0, { pinyin: py, emoji: em });
      }
    }
    return WORDS.get(w) || null;
  }
  /** 词语拼音：先查例外表（最长匹配，可拆出“看+医生”），查不到的字用常用读音 */
  function wordPinyin(w) {
    const chars = [...w], out = [];
    for (let i = 0; i < chars.length;) {
      let hit = false;
      for (let len = Math.min(4, chars.length - i); len >= 2; len--) {
        const e = wordEntry(chars.slice(i, i + len).join(""));
        if (e && e.pinyin) { out.push(e.pinyin); i += len; hit = true; break; }
      }
      if (!hit) {
        const d = lookup(chars[i]);
        out.push(d ? d.readings[0].pinyin : "?");
        i++;
      }
    }
    return out.join(" ");
  }
  /** 词语建议：{ pinyin: "yǐ qián", emoji }；不是汉字组成的返回 null */
  function suggestWord(w) {
    if (!w || ![...w].every((c) => lookup(c))) return null;
    return { pinyin: wordPinyin(w), emoji: wordEntry(w)?.emoji || "" };
  }

  // ---------- 字库 ----------
  // words.js 里没写 pinyin / words / emoji 字段的字，自动用字典补上（写了空值则保持空）
  const cleanChar = (c) => {
    const char = String(c.char || "").trim();
    const auto = c.pinyin == null || c.words == null || c.emoji == null ? suggest(char, c.pinyin) : null;
    return {
      char,
      pinyin: c.pinyin ?? auto?.pinyin ?? "",
      words: Array.isArray(c.words) ? c.words.filter(Boolean) : auto?.words || [],
      emoji: c.emoji ?? auto?.emoji ?? "",
    };
  };
  function getCustom() { return load(KEYS.custom, []).map(cleanChar).filter((c) => c.char); }
  function setCustom(list) { save(KEYS.custom, list.map(cleanChar).filter((c) => c.char)); }

  /** words.js 里的组 + 家长添加的组 */
  function getLessons() {
    const base = (window.LESSONS || []).map((l) => ({
      name: l.name || "未命名",
      icon: l.icon || "",
      chars: (l.chars || []).filter((c) => c && c.char).map(cleanChar),
    }));
    const custom = getCustom();
    if (custom.length) base.push({ name: CUSTOM_GROUP, icon: "✏️", chars: custom, custom: true });
    return base;
  }
  // ---------- 词库 ----------
  const cleanWord = (w) => {
    const word = String(w.word || "").trim();
    const auto = w.pinyin == null || w.emoji == null ? suggestWord(word) : null;
    return {
      word,
      pinyin: w.pinyin ?? auto?.pinyin ?? "",
      emoji: w.emoji ?? auto?.emoji ?? "",
      sentence: w.sentence || "",
    };
  };
  function getCustomWords() { return load(KEYS.customWords, []).map(cleanWord).filter((w) => w.word); }
  function setCustomWords(list) { save(KEYS.customWords, list.map(cleanWord).filter((w) => w.word)); }
  /** words.js 里的 WORD_LESSONS + 家长添加的词 */
  function getWordLessons() {
    const base = (window.WORD_LESSONS || []).map((l) => ({
      name: l.name || "未命名",
      icon: l.icon || "",
      words: (l.words || []).map((w) => (typeof w === "string" ? { word: w } : w)).filter((w) => w && w.word).map(cleanWord),
    }));
    const custom = getCustomWords();
    if (custom.length) base.push({ name: CUSTOM_WORD_GROUP, icon: "📝", words: custom, custom: true });
    return base;
  }
  function getAllWords() {
    const m = new Map();
    getWordLessons().forEach((l) => l.words.forEach((w) => { if (!m.has(w.word)) m.set(w.word, w); }));
    return m;
  }

  /** 字 -> 数据（重复的字以第一次出现为准） */
  function getAllChars() {
    const m = new Map();
    getLessons().forEach((l) => l.chars.forEach((c) => { if (!m.has(c.char)) m.set(c.char, c); }));
    return m;
  }

  // ---------- 学习记录 ----------
  const getProgress = () => load(KEYS.progress, {});
  const isMastered = (ch, p = getProgress()) => (p[ch]?.streak || 0) >= MASTER_STREAK;

  /** 小朋友每答一张卡调用一次 */
  function recordAnswer(ch, known) {
    const p = getProgress();
    const r = p[ch] || (p[ch] = { seen: 0, known: 0, streak: 0 });
    r.seen++;
    if (known) { r.known++; r.streak++; } else { r.streak = 0; }
    save(KEYS.progress, p);

    const all = load(KEYS.weekStats, {});
    const w = weekId();
    const s = ((all[w] = all[w] || {})[ch] = all[w][ch] || { seen: 0, known: 0, last: 0 });
    s.seen++;
    if (known) s.known++;
    s.last = Date.now();
    save(KEYS.weekStats, all);
  }
  const getWeekStats = (id = weekId()) => load(KEYS.weekStats, {})[id] || {};
  const getStatWeeks = () => Object.keys(load(KEYS.weekStats, {})).sort().reverse();

  // ---------- 本周重点 ----------
  /** 本周重点：items 是字和词混在一起的有序列表；chars / words 是按长度分出来的，方便使用 */
  function getWeekly() {
    const w = load(KEYS.weekly, null);
    if (!w) return null;
    const items = [...new Set(w.items || [...(w.chars || []), ...(w.words || [])])]; // 兼容旧格式
    return {
      week: w.week || weekId(),
      title: w.title || "本周重点",
      items,
      chars: items.filter((k) => [...k].length === 1),
      words: items.filter((k) => [...k].length > 1),
    };
  }
  /** 只改传入的字段：setWeekly({ items }) / setWeekly({ title })；保存即视为本周的设置 */
  function setWeekly(patch) {
    const cur = getWeekly() || { title: "本周重点", items: [] };
    save(KEYS.weekly, {
      week: weekId(),
      title: (patch.title ?? cur.title) || "本周重点",
      items: [...new Set(patch.items ?? cur.items)],
    });
  }

  // ---------- 合集（第1周 / 第2周 …） ----------
  const getCollections = () => load(KEYS.collections, []).filter((c) => c && c.id && Array.isArray(c.items));
  const saveCollections = (list) => save(KEYS.collections, list);
  const findCollection = (id) => getCollections().find((c) => c.id === id) || null;
  /** 新建或覆盖同名合集，返回合集 */
  function saveCollection(name, items) {
    name = String(name || "").trim() || suggestCollectionName();
    const list = getCollections();
    const now = Date.now();
    let c = list.find((x) => x.name === name);
    if (c) Object.assign(c, { items: [...new Set(items)], updated: now });
    else list.push((c = { id: "c" + now.toString(36) + Math.random().toString(36).slice(2, 6), name, items: [...new Set(items)], created: now, updated: now }));
    saveCollections(list);
    return c;
  }
  function updateCollection(id, patch) {
    const list = getCollections();
    const c = list.find((x) => x.id === id);
    if (!c) return null;
    if (patch.items) patch.items = [...new Set(patch.items)];
    Object.assign(c, patch, { updated: Date.now() });
    saveCollections(list);
    return c;
  }
  function removeCollection(id) { saveCollections(getCollections().filter((c) => c.id !== id)); }
  /** 下一个合集名：已有“第3周”就建议“第4周” */
  function suggestCollectionName() {
    const nums = getCollections().map((c) => +(/第\s*(\d+)\s*周/.exec(c.name) || [])[1]).filter((n) => n > 0);
    return `第${(nums.length ? Math.max(...nums) : 0) + 1}周`;
  }

  // ---------- 第二关：造句 ----------
  const getSentences = () => load(KEYS.sentences, []);
  function addSentence(text, tiles) {
    const list = getSentences();
    list.push({ text, tiles, at: Date.now() });
    save(KEYS.sentences, list.slice(-500)); // 最多保留 500 句
  }
  function removeSentence(at) { save(KEYS.sentences, getSentences().filter((x) => x.at !== at)); }

  // ---------- 导入 / 导出 / 清空 ----------
  function exportAll() {
    const out = { app: "hanzi-flashcards", version: 1, exportedAt: new Date().toISOString() };
    Object.entries(KEYS).forEach(([name, k]) => (out[name] = load(k, null)));
    return out;
  }
  function importAll(data) {
    if (!data || data.app !== "hanzi-flashcards") throw new Error("不是识字小乐园的备份文件");
    Object.entries(KEYS).forEach(([name, k]) => {
      if (data[name] != null) save(k, data[name]);
    });
  }
  function resetProgress() {
    localStorage.removeItem(KEYS.progress);
    localStorage.removeItem(KEYS.weekStats);
    localStorage.removeItem(KEYS.sentences);
  }

  // ---------- 示例数据（demo.js，演示用） ----------
  const DEMO_FLAG = "hanzi-demo-seeded";
  /** 载入示例：把示例里的字词和合集补进来（已有的不动），并设为本周重点 */
  function loadDemo() {
    const d = window.HANZI_DEMO;
    if (!d) return false;
    if (d.custom?.length) {
      const have = new Set(getCustom().map((c) => c.char));
      setCustom([...getCustom(), ...d.custom.filter((c) => c && c.char && !have.has(c.char))]);
    }
    if (d.customWords?.length) {
      const have = new Set(getCustomWords().map((w) => w.word));
      setCustomWords([...getCustomWords(), ...d.customWords.filter((w) => w && w.word && !have.has(w.word))]);
    }
    if (d.collections?.length) {
      // 合集：同名的已有合集不动，只补上没有的
      const have = new Set(getCollections().map((c) => c.name));
      d.collections.filter((c) => c && c.name && c.items?.length && !have.has(c.name)).forEach((c) => saveCollection(c.name, c.items));
    }
    if (d.weekly?.items?.length) save(KEYS.weekly, { week: weekId(), title: d.weekly.title || "本周重点", items: [...new Set(d.weekly.items)] });
    return true;
  }
  // 全新访客（这个浏览器里还没有任何数据）：自动载入示例，打开就能看到“本周重点”。已有数据的不会被改动。
  try {
    const fresh = Object.values(KEYS).every((k) => localStorage.getItem(k) == null) && !localStorage.getItem(DEMO_FLAG);
    if (fresh && loadDemo()) localStorage.setItem(DEMO_FLAG, "1");
  } catch (e) {}

  window.HanziStore = {
    loadDemo,
    hasDemo: () => !!window.HANZI_DEMO,
    KEYS, MASTER_STREAK, CUSTOM_GROUP,
    CUSTOM_WORD_GROUP,
    weekId, weekLabel, lookup, suggest, suggestWord, wordPinyin,
    getLessons, getAllChars, getCustom, setCustom,
    getWordLessons, getAllWords, getCustomWords, setCustomWords,
    getProgress, isMastered, recordAnswer, getWeekStats, getStatWeeks,
    getWeekly, setWeekly,
    getCollections, findCollection, saveCollection, updateCollection, removeCollection, suggestCollectionName,
    getSentences, addSentence, removeSentence,
    exportAll, importAll, resetProgress,
  };
})();
