#!/usr/bin/env python3
"""
生成离线字典 dict.js（拼音 + 常用词语 + emoji），供家长管理台自动补全。

用法:
    python3 tools/build_dict.py [数据缓存目录]

数据来源（均为开源许可，首次运行自动下载）:
  - 通用规范汉字表 8105 字拼音   mozillazg/pinyin-data  kTGHZ2013.txt   (MIT)
  - 词语拼音（用于区分多音字）    mozillazg/phrase-pinyin-data  large_pinyin.txt (MIT)
  - 口语词频（影视字幕，更贴近孩子日常用语）hermitdave/FrequencyWords zh_cn_50k (CC BY-SA 4.0)
  - 词性/书面词频（过滤人名地名，补充候选）  fxsjy/jieba  dict.txt  (MIT)
  - emoji 中文名称               unicode-org/cldr-json  zh annotations (Unicode License)
"""
import json
import os
import re
import sys
import unicodedata
import urllib.request
from collections import defaultdict

SOURCES = {
    "kTGHZ2013.txt": "https://raw.githubusercontent.com/mozillazg/pinyin-data/master/kTGHZ2013.txt",
    "large_pinyin.txt": "https://raw.githubusercontent.com/mozillazg/phrase-pinyin-data/master/large_pinyin.txt",
    "dict.txt": "https://raw.githubusercontent.com/fxsjy/jieba/master/jieba/dict.txt",
    "zh_cn_50k.txt": "https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/zh_cn/zh_cn_50k.txt",
    "zh_annotations.json": "https://raw.githubusercontent.com/unicode-org/cldr-json/main/cldr-json/cldr-annotations-full/annotations/zh/annotations.json",
}
WORD_TABLE_BOOK_TOP = 60000  # 词语读音表覆盖：字幕常用词 + 书面词频前 6 万
WORDS_PER_READING = 6  # 管理台默认填前 3 个，其余作为备选
# 人名、地名、机构名、专有名词等不适合做识字词语
SKIP_POS = {"nr", "nrt", "nrfg", "ns", "nt", "nz", "x", "eng"}
# 词语中“另一个字”出现这些字时跳过（给小朋友看的）
BLOCK_CHARS = set("死杀尸奸淫赌嫖妓娼毙婊屌屄操毒枪葬癌逼屁屎尿骚贱艹妞嫁娶婚孕醉烟酒")
BLOCK_WORDS = {"狗日", "走狗", "妈的", "他妈", "你妈", "我妈的", "尼玛", "卧槽", "鸟人", "蛋疼", "混蛋", "笨蛋",
               "王八", "滚蛋", "去你", "该死", "见鬼", "鬼子", "傻瓜", "白痴", "废物", "垃圾", "日了", "干掉",
               "阳具", "阳痿", "阴茎", "阴道", "阴部", "太监", "性感", "性交", "做爱", "处女", "裸体", "胸部",
               "乳房", "屁股", "内裤", "色情", "色狼", "强奸", "勾引", "情妇", "情人", "上床", "下体", "春药",
               "伟哥", "老二", "鸡鸡", "小鸡鸡", "奶子", "裸照", "脱衣", "妖精", "雨果", "猫王", "老太", "太保", "好色", "地狱", "狗命", "狗食"}
# 词语读音修正：原始数据里不是口语常用读音（多为轻声）的词
PINYIN_OVERRIDES = {
    "东西": "dōng xi", "衣服": "yī fu", "时候": "shí hou", "认识": "rèn shi", "喜欢": "xǐ huan",
    "漂亮": "piào liang", "舒服": "shū fu", "地方": "dì fang", "事情": "shì qing", "意思": "yì si",
    "明白": "míng bai", "清楚": "qīng chu", "眼睛": "yǎn jing", "耳朵": "ěr duo", "告诉": "gào su",
    "窗户": "chuāng hu", "豆腐": "dòu fu", "葡萄": "pú tao", "萝卜": "luó bo", "骆驼": "luò tuo",
    "月亮": "yuè liang", "太阳": "tài yáng", "暖和": "nuǎn huo", "热闹": "rè nao", "聪明": "cōng ming",
    "名字": "míng zi", "学生": "xué shēng", "头发": "tóu fa", "音乐": "yīn yuè", "早上": "zǎo shang", "晚上": "wǎn shang", "便宜": "pián yi", "休息": "xiū xi", "消息": "xiāo xi", "麻烦": "má fan",
}
# 单字首选读音修正：语气词的轻声没有例词，按词频会排到后面（吗→má）。值：(读音, 例词)
CHAR_PRIMARY_OVERRIDES = {"吗": ("ma", ["好吗", "是吗", "对吗"]), "呢": ("ne", ["你呢", "在哪呢"]), "啊": ("a", ["好啊", "是啊"])}
# 常用词的手选 emoji
WORD_EMOJI_OVERRIDES = {
    "医生": "🧑‍⚕️", "喜欢": "😍", "快乐": "😄", "开心": "😄", "朋友": "👫", "妈妈": "👩", "爸爸": "👨",
    "以前": "⏪", "以后": "⏩", "怎么": "🤔", "什么": "❓", "为什么": "❓", "谢谢": "🙏", "爷爷": "👴",
    "奶奶": "👵", "哥哥": "👦", "姐姐": "👧", "弟弟": "👦", "妹妹": "👧", "漂亮": "✨", "音乐": "🎵",
    "唱歌": "🎤", "跳舞": "💃", "吃饭": "🍚", "睡觉": "😴", "下雨": "🌧️", "月亮": "🌙", "星星": "⭐",
    "小猫": "🐱", "小狗": "🐶", "小鸟": "🐦", "苹果": "🍎", "生日": "🎂", "礼物": "🎁", "书包": "🎒",
    "铅笔": "✏️", "上学": "🏫", "回家": "🏠", "今天": "📅", "明天": "📅", "昨天": "📅", "早上": "🌅",
    "晚上": "🌙", "中午": "🕛", "看书": "📖", "写字": "✍️", "画画": "🎨", "游泳": "🏊", "跑步": "🏃",
    "医院": "🏥", "公园": "🏞️", "超市": "🛒", "动物": "🐾", "老虎": "🐯", "熊猫": "🐼", "兔子": "🐰",
    "大象": "🐘", "猴子": "🐵", "花朵": "🌸", "大树": "🌳", "天空": "🌤️", "白云": "☁️", "大海": "🌊",
}
# 常用字的手选 emoji（自动匹配不理想的字）
EMOJI_OVERRIDES = {
    "大": "🐘", "小": "🐜", "日": "☀️", "阳": "☀️", "月": "🌙", "星": "⭐", "车": "🚗", "羊": "🐑",
    "口": "👄", "人": "🧍", "目": "👁️", "耳": "👂", "足": "🦶", "头": "🙂", "天": "🌤️", "田": "🌾",
    "木": "🪵", "石": "🪨", "土": "🌱", "上": "⬆️", "下": "⬇️", "左": "⬅️", "右": "➡️", "笑": "😄",
    "哭": "😢", "家": "🏠", "爸": "👨", "妈": "👩", "我": "🙋", "你": "👉", "他": "👦", "她": "👧",
    "雪": "❄️", "风": "🌬️", "电": "⚡", "光": "💡", "学": "🏫", "书": "📖", "米": "🍚", "瓜": "🍉",
    "果": "🍎", "玩": "🧸", "吃": "🍽️", "喝": "🥤", "走": "🚶", "跑": "🏃", "飞": "🕊️", "睡": "😴",
    "冷": "🥶", "热": "🥵", "好": "👍", "爱": "❤️", "开": "🔓", "关": "🔒", "白": "🤍", "红": "🟥",
    "黄": "🟨", "绿": "🟩", "蓝": "🟦", "黑": "⬛", "早": "🌅", "晚": "🌃", "多": "🍇", "少": "🍒",
    "太": "🌞", "草": "🌿", "林": "🌳", "森": "🌲", "江": "🏞️", "河": "🏞️", "海": "🌊", "船": "⛵",
    "歌": "🎵", "画": "🎨", "球": "⚽", "个": "1️⃣", "牙": "🦷", "衣": "👕", "鞋": "👟", "帽": "🧢",
}
# 符号类 emoji（方块、圈字、键帽等）不适合做识字图标
HAN = re.compile(r"^[㐀-鿿]+$")

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "dict.js")


def toneless(py):
    return "".join(c for c in unicodedata.normalize("NFD", py) if not unicodedata.combining(c)).replace("ü", "v")


def fetch(data_dir):
    os.makedirs(data_dir, exist_ok=True)
    for name, url in SOURCES.items():
        path = os.path.join(data_dir, name)
        if not os.path.exists(path):
            print("下载", url)
            urllib.request.urlretrieve(url, path)
    return {n: os.path.join(data_dir, n) for n in SOURCES}


def main():
    data_dir = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(OUT), ".dict-cache")
    f = fetch(data_dir)

    # 1. 8105 个规范字及其读音
    readings = {}
    order = []
    for line in open(f["kTGHZ2013.txt"], encoding="utf-8"):
        m = re.match(r"U\+([0-9A-F]+):\s*([^#]+?)\s*#", line)
        if m:
            ch = chr(int(m.group(1), 16))
            readings[ch] = [p.strip() for p in m.group(2).split(",") if p.strip()]
            order.append(ch)

    # 2. 词频：jieba 用来过滤词性（人名地名等），字幕词频决定排序
    book, book_all = {}, {}  # book: 过滤了人名地名等；book_all: 全部（只用于词语读音表）
    for line in open(f["dict.txt"], encoding="utf-8"):
        parts = line.split()
        if len(parts) >= 3 and HAN.match(parts[0]) and 2 <= len(parts[0]) <= 4:
            book_all[parts[0]] = int(parts[1])
            if parts[2] not in SKIP_POS:
                book[parts[0]] = int(parts[1])
    spoken, spoken_all = {}, {}
    for line in open(f["zh_cn_50k.txt"], encoding="utf-8"):
        parts = line.split()
        if len(parts) == 2 and parts[0] in book_all:
            spoken_all[parts[0]] = int(parts[1])
            if parts[0] in book:
                spoken[parts[0]] = int(parts[1])
    # 字的“容易程度”：按口语里出现的总频次排名
    char_freq = defaultdict(int)
    for w, n in spoken.items():
        for c in w:
            char_freq[c] += n
    char_rank = {c: i for i, (c, _) in enumerate(sorted(char_freq.items(), key=lambda x: -x[1]))}

    def easiness(word, skip_index):
        """词里其他字越常见越好：前 600 名不扣分，越往后扣得越多"""
        f = 1.0
        for j, c in enumerate(word):
            if j == skip_index:
                continue
            r = char_rank.get(c, 99999)
            f *= 1.0 if r < 600 else 0.4 if r < 1200 else 0.15 if r < 2500 else 0.05
        return f

    # 口语词优先；口语里没有的词作为补充，排在后面
    block = re.compile("|".join(map(re.escape, BLOCK_WORDS)))  # 包含屏蔽词的词也跳过（如“他妈的”）
    freq = {w: (1e9 + spoken[w]) if w in spoken else b for w, b in book.items() if not block.search(w)}

    # 3. 词语拼音（只读入有词频的词）
    word_py = {}
    for line in open(f["large_pinyin.txt"], encoding="utf-8"):
        if line.startswith("#"):
            continue
        w, _, py = line.partition(":")
        w = w.strip()
        if w in book_all and w not in word_py:  # 同一个词有多行时取第一行（最常用读音）
            syl = py.split()
            if len(syl) == len(w):
                word_py[w] = syl

    # 4. 每个字、每个读音下的候选词
    cand = defaultdict(lambda: defaultdict(list))  # ch -> reading -> [(score, word)]
    for w, syl in word_py.items():
        if w not in freq:
            continue
        for i, ch in enumerate(w):
            rs = readings.get(ch)
            if not rs:
                continue
            if len(w) > 3 or any(o in BLOCK_CHARS for j, o in enumerate(w) if j != i):
                continue
            r = syl[i]
            if r not in rs:  # 变调（一个 yí gè）等：按不带声调的拼音归到对应读音
                same = [x for x in rs if toneless(x) == toneless(r)]
                if not same:
                    continue
                r = same[0]
            score = freq[w] * (1.0 if len(w) == 2 else 0.25)
            if w in spoken:  # 口语词再按长度排：两字词优先
                score = 1e9 * (2 if len(w) == 2 else 1) + spoken[w] * easiness(w, i)
            cand[ch][r].append((score, w))

    # 5. emoji：CLDR 中文名称/关键词与字匹配
    ann = json.load(open(f["zh_annotations.json"], encoding="utf-8"))["annotations"]["annotations"]
    emoji_for = {}
    def pictograph(e):
        cp = [ord(c) for c in e if ord(c) not in (0xFE0F, 0x200D)]
        if not cp:
            return None
        c0 = cp[0]
        if not (0x1F300 <= c0 <= 0x1FAFF or 0x2600 <= c0 <= 0x27BF or c0 == 0x2B50):
            return None
        if len(cp) == 1:
            return chr(c0) + "\uFE0F"  # 强制彩色 emoji 显示
        return e

    for e, a in ann.items():
        e = pictograph(e)
        if not e:
            continue
        tts = (a.get("tts") or [""])[0]
        kws = a.get("default") or []
        if any(x in tts for x in "色形号键钮框圈块"):  # 彩色方块、菱形、键帽等
            continue
        age = ord(e[0]) * 1e-9  # 码位越小越老，各设备支持越好
        for ch in set(tts) | {k for k in kws if len(k) == 1}:
            if ch not in readings:
                continue
            if tts == ch:
                s = 3 - age
            elif ch in kws and ch in tts:
                s = 2 - len(tts) * 0.01 - age
            else:
                continue
            if s > emoji_for.get(ch, (0, ""))[0]:
                emoji_for[ch] = (s, e)

    # 5b. 词语 emoji：CLDR 名称/关键词正好等于某个词（如 医生、蛋糕）
    word_emoji = {}
    for e, a in ann.items():
        e = pictograph(e)
        if not e:
            continue
        tts = (a.get("tts") or [""])[0]
        if any(x in tts for x in "色形号键钮框圈块"):
            continue
        for k, s in [(tts, 2)]:  # 只认名称完全相同（关键词匹配太宽泛，如 快乐→😹）
            if 2 <= len(k) <= 4 and HAN.match(k) and s - ord(e[0]) * 1e-9 > word_emoji.get(k, (0, ""))[0]:
                word_emoji[k] = (s - ord(e[0]) * 1e-9, e)

    # 6. 输出：每字一行  字<TAB>emoji<TAB>读音:词,词,词<TAB>读音:词...
    primary = {}
    lines = []
    for ch in order:
        rs = readings[ch]
        total = {r: sum(spoken.get(w, 0) for _, w in cand[ch][r]) or sum(s for s, _ in cand[ch][r]) * 1e-6 for r in rs}
        rs_sorted = sorted(rs, key=lambda r: (-total[r], rs.index(r)))
        if ch in CHAR_PRIMARY_OVERRIDES and CHAR_PRIMARY_OVERRIDES[ch][0] in rs:
            py, extra = CHAR_PRIMARY_OVERRIDES[ch]
            rs_sorted = [py] + [r for r in rs_sorted if r != py]
            cand[ch][py] = [(1e9 - i, w) for i, w in enumerate(extra)]  # 原始例词不可靠（如 线呢 其实读 ní）
        primary[ch] = rs_sorted[0]
        parts = []
        for r in rs_sorted:
            words = list(dict.fromkeys(w for _, w in sorted(cand[ch][r], reverse=True)))[:WORDS_PER_READING]
            parts.append(r + ":" + ",".join(words))
        emoji = EMOJI_OVERRIDES.get(ch) or emoji_for.get(ch, (0, ""))[1]
        lines.append("\t".join([ch, emoji] + parts))

    body = "\n".join(lines)
    assert "`" not in body and "\\" not in body and "${" not in body

    # 7. 词语表：只存“逐字取常用读音会读错”的词（多音字、轻声、变调）和有 emoji 的词
    #    其余词语的拼音 = 每个字的常用读音，运行时现算
    common_words = set(spoken_all) | {w for w, _ in sorted(book_all.items(), key=lambda x: -x[1])[:WORD_TABLE_BOOK_TOP]}
    for w, e in WORD_EMOJI_OVERRIDES.items():
        word_emoji[w] = (9, e)
        common_words.add(w)
    for w, py in PINYIN_OVERRIDES.items():
        word_py[w] = py.split()
        common_words.add(w)
    wlines = []
    for w in sorted(common_words, key=lambda w: -book_all.get(w, 0)):
        syl = word_py.get(w)
        if not syl or any(c not in primary for c in w):
            continue
        py = " ".join(syl) if syl != [primary[c] for c in w] else ""
        em = word_emoji.get(w, (0, ""))[1]
        if py or em:
            wlines.append(f"{w}\t{py}\t{em}")
    wbody = "\n".join(wlines)
    assert "`" not in wbody and "\\" not in wbody and "${" not in wbody
    with open(OUT, "w", encoding="utf-8") as out:
        out.write("// 自动生成，请勿手动编辑。重新生成：python3 tools/build_dict.py\n")
        out.write("// 数据来源：mozillazg/pinyin-data、mozillazg/phrase-pinyin-data、fxsjy/jieba (MIT)；Unicode CLDR (Unicode License)；\n")
        out.write("// 词频：hermitdave/FrequencyWords (CC BY-SA 4.0, https://github.com/hermitdave/FrequencyWords)。\n")
        out.write("// 本文件中由上述词频派生的数据同样以 CC BY-SA 4.0 授权。\n")
        out.write("window.HANZI_DICT_RAW = `" + body + "`;\n")
        out.write("window.HANZI_WORDS_RAW = `" + wbody + "`;\n")
    print(f"已生成 {os.path.normpath(OUT)}：{len(lines)} 字，{os.path.getsize(OUT) // 1024} KB，"
          f"{sum(1 for c in order if c in emoji_for)} 字有 emoji，词语读音例外表 {len(wlines)} 条")


if __name__ == "__main__":
    main()
