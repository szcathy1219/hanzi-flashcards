// ============================================================
//  字库文件 —— 家长只需要编辑这个文件
// ============================================================
//  每一组（lesson）包含：
//    name  : 组名，显示在首页
//    icon  : 组的小图标（emoji），可选
//    chars : 这一组的字
//
//  每个字包含：
//    char   : 汉字（必填）
//    pinyin : 拼音（建议填写，带声调）
//    words  : 常用词语，可选，最多建议 3 个
//    emoji  : 一个帮助记忆的小图标，可选
//
//  增加新的一组：复制一个 { name: ..., chars: [...] } 块，改内容即可。
//  注意：每一项后面的英文逗号 , 不要漏掉。
// ============================================================

window.LESSONS = [
  {
    name: "数字宝宝",
    icon: "🔢",
    chars: [
      { char: "一", pinyin: "yī",  words: ["一个", "一天"],   emoji: "☝️" },
      { char: "二", pinyin: "èr",  words: ["二月", "十二"],   emoji: "✌️" },
      { char: "三", pinyin: "sān", words: ["三个", "三角"],   emoji: "🔺" },
      { char: "四", pinyin: "sì",  words: ["四方", "四季"],   emoji: "🍀" },
      { char: "五", pinyin: "wǔ",  words: ["五个", "五星"],   emoji: "🖐️" },
      { char: "六", pinyin: "liù", words: ["六月", "六一"],   emoji: "🎲" },
      { char: "七", pinyin: "qī",  words: ["七天", "七彩"],   emoji: "🌈" },
      { char: "八", pinyin: "bā",  words: ["八个", "八月"],   emoji: "🐙" },
      { char: "九", pinyin: "jiǔ", words: ["九月", "九个"],   emoji: "9️⃣" },
      { char: "十", pinyin: "shí", words: ["十个", "十分"],   emoji: "🔟" },
    ],
  },
  {
    name: "大自然",
    icon: "🌳",
    chars: [
      { char: "日", pinyin: "rì",   words: ["日出", "生日"],  emoji: "☀️" },
      { char: "月", pinyin: "yuè",  words: ["月亮", "月饼"],  emoji: "🌙" },
      { char: "水", pinyin: "shuǐ", words: ["喝水", "水果"],  emoji: "💧" },
      { char: "火", pinyin: "huǒ",  words: ["火车", "大火"],  emoji: "🔥" },
      { char: "山", pinyin: "shān", words: ["高山", "山羊"],  emoji: "⛰️" },
      { char: "石", pinyin: "shí",  words: ["石头", "石子"],  emoji: "🪨" },
      { char: "田", pinyin: "tián", words: ["田地", "种田"],  emoji: "🌾" },
      { char: "木", pinyin: "mù",   words: ["木头", "树木"],  emoji: "🪵" },
      { char: "天", pinyin: "tiān", words: ["天空", "今天"],  emoji: "🌤️" },
      { char: "云", pinyin: "yún",  words: ["白云", "云朵"],  emoji: "☁️" },
    ],
  },
  {
    name: "我的身体",
    icon: "🧒",
    chars: [
      { char: "人", pinyin: "rén",  words: ["大人", "人们"],  emoji: "🧍" },
      { char: "口", pinyin: "kǒu",  words: ["口水", "门口"],  emoji: "👄" },
      { char: "目", pinyin: "mù",   words: ["目光", "目标"],  emoji: "👁️" },
      { char: "耳", pinyin: "ěr",   words: ["耳朵", "木耳"],  emoji: "👂" },
      { char: "手", pinyin: "shǒu", words: ["小手", "手指"],  emoji: "✋" },
      { char: "足", pinyin: "zú",   words: ["足球", "手足"],  emoji: "🦶" },
      { char: "头", pinyin: "tóu",  words: ["头发", "大头"],  emoji: "🙂" },
      { char: "大", pinyin: "dà",   words: ["大小", "大人"],  emoji: "🐘" },
      { char: "小", pinyin: "xiǎo", words: ["小鸟", "大小"],  emoji: "🐭" },
      { char: "心", pinyin: "xīn",  words: ["开心", "小心"],  emoji: "❤️" },
    ],
  },
];

// ============================================================
//  词库 —— 词语闪卡
// ============================================================
//  每个词可以只写词语本身（拼音、图标会自动补上），也可以写完整：
//    { word: "老师", pinyin: "lǎo shī", emoji: "🧑‍🏫", sentence: "老师教我们写字。" }
//  sentence 是例句，可选，会显示在卡片背面。
// ============================================================

window.WORD_LESSONS = [
  {
    name: "时间词",
    icon: "⏰",
    words: [
      { word: "以前", sentence: "以前我不会游泳。" },
      { word: "以后", sentence: "吃完饭以后去散步。" },
      { word: "今天", sentence: "今天天气真好。" },
      { word: "明天", sentence: "明天我们去公园。" },
      { word: "早上", sentence: "早上我七点起床。" },
      { word: "晚上", sentence: "晚上妈妈给我讲故事。" },
    ],
  },
  {
    name: "身边的人",
    icon: "🧑‍🤝‍🧑",
    words: [
      { word: "老师", sentence: "老师教我们写字。" },
      { word: "医生", sentence: "医生给我看病。" },
      { word: "朋友", sentence: "我和好朋友一起玩。" },
      { word: "爸爸" },
      { word: "妈妈" },
      { word: "同学", sentence: "我的同学很友好。" },
    ],
  },
  {
    name: "问一问",
    icon: "❓",
    words: [
      { word: "怎么", sentence: "这道题怎么做？" },
      { word: "什么", sentence: "你在看什么？" },
      { word: "为什么", sentence: "天为什么是蓝的？" },
      { word: "哪里", sentence: "你家在哪里？" },
    ],
  },
  {
    name: "家庭树",
    icon: "👨‍👩‍👧‍👦",
    words: [
      { word: "爷爷", sentence: "爷爷是爸爸的爸爸。" },
      { word: "奶奶", sentence: "奶奶是爸爸的妈妈。" },
      { word: "外公", emoji: "👴", sentence: "外公是妈妈的爸爸。" },
      { word: "外婆", emoji: "👵", sentence: "外婆是妈妈的妈妈。" },
      { word: "爸爸", sentence: "爸爸陪我踢球。" },
      { word: "妈妈", sentence: "妈妈给我讲故事。" },
      { word: "哥哥", sentence: "哥哥比我高。" },
      { word: "姐姐", sentence: "姐姐教我画画。" },
      { word: "弟弟", sentence: "弟弟喜欢小汽车。" },
      { word: "妹妹", sentence: "妹妹会唱歌了。" },
      { word: "叔叔", emoji: "👨", sentence: "叔叔是爸爸的弟弟。" },
      { word: "阿姨", emoji: "👩", sentence: "阿姨送我一本书。" },
    ],
  },
  {
    name: "职业",
    icon: "🧑‍🚒",
    words: [
      { word: "老师", sentence: "老师在教室里上课。" },
      { word: "医生", sentence: "医生在医院给人看病。" },
      { word: "护士", emoji: "🧑‍⚕️", sentence: "护士帮我量体温。" },
      { word: "警察", sentence: "警察叔叔保护大家。" },
      { word: "司机", emoji: "🚕", sentence: "司机开车送我们回家。" },
      { word: "厨师", sentence: "厨师做的菜真好吃。" },
      { word: "农民", sentence: "农民伯伯在田里种地。" },
      { word: "工人", sentence: "工人在盖新房子。" },
      { word: "画家", emoji: "🧑‍🎨", sentence: "画家画了一幅山水画。" },
      { word: "科学家", sentence: "我长大想当科学家。" },
      { word: "消防员", sentence: "消防员勇敢地去救火。" },
      { word: "快递员", emoji: "📦", sentence: "快递员送来一个包裹。" },
    ],
  },
  {
    name: "动物",
    icon: "🦁",
    words: [
      { word: "小猫", sentence: "小猫喜欢吃鱼。" },
      { word: "小狗", sentence: "小狗汪汪叫。" },
      { word: "老虎", sentence: "老虎是森林之王。" },
      { word: "熊猫", sentence: "熊猫爱吃竹子。" },
      { word: "兔子", sentence: "兔子的耳朵长长的。" },
      { word: "大象", sentence: "大象的鼻子很长。" },
      { word: "猴子", sentence: "猴子在树上爬。" },
      { word: "长颈鹿", sentence: "长颈鹿的脖子很长。" },
      { word: "小鸟", sentence: "小鸟在天上飞。" },
      { word: "金鱼", emoji: "🐠", sentence: "金鱼在水里游。" },
      { word: "狮子", sentence: "狮子的叫声很大。" },
      { word: "企鹅", sentence: "企鹅走路摇摇摆摆。" },
    ],
  },
  {
    name: "节日",
    icon: "🧧",
    words: [
      { word: "春节", emoji: "🧧", sentence: "春节我们一起吃饺子。" },
      { word: "除夕", emoji: "🧨", sentence: "除夕晚上全家吃年夜饭。" },
      { word: "元宵节", emoji: "🏮", sentence: "元宵节我们看花灯。" },
      { word: "清明节", emoji: "🌿", sentence: "清明节我们去踏青。" },
      { word: "端午节", emoji: "🐉", sentence: "端午节有龙舟比赛。" },
      { word: "儿童节", emoji: "🎈", sentence: "六月一日是儿童节。" },
      { word: "中秋节", emoji: "🥮", sentence: "中秋节我们吃月饼。" },
      { word: "国庆节", emoji: "🇨🇳", sentence: "十月一日是国庆节。" },
      { word: "重阳节", emoji: "⛰️", sentence: "重阳节我们去看爷爷奶奶。" },
      { word: "新年", emoji: "🎆", sentence: "新年快乐！" },
    ],
  },

];
