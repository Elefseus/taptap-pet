/* 喵屋 · 云养一只 — 单文件逻辑，无任何外部依赖 */
(function () {
  'use strict';

  /* 调试/测试：URL 加 ?seed=123 可固定随机数，便于复现随机事件 */
  try {
    var seedMatch = /(?:\?|&)seed=(\d+)/.exec(location.search || '');
    if (seedMatch) {
      var seedState = parseInt(seedMatch[1], 10) >>> 0;
      Math.random = function () {
        seedState = (seedState + 0x6D2B79F5) >>> 0;
        var t = seedState;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }
  } catch (e) {}
  var SAVE_KEY = 'meow_house_save_v1';
  var SLOT_KEYS = [SAVE_KEY, 'meow_house_save_slot_2', 'meow_house_save_slot_3'];
  var SLOT_BAK_KEYS = SLOT_KEYS.map(function (k) { return k + '_bak'; });
  var ACTIVE_SLOT_KEY = 'meow_house_active_slot';
  var SETTINGS_KEY = 'meow_house_settings';
  var MAX_OFFLINE = 8 * 3600 * 1000;     // 离线基础上限 8 小时
  var OFFLINE_BANK_MAX = 7 * 24 * 3600 * 1000; // 超出基础离线上限后最多再累积 7 天
  var OFFLINE_BANK_RATE = 0.25;           // 超出基础上限后的离线银行比例
  var TICK = 1000;
  var SAVE_V = 5;
  var LEVEL_CAP = Infinity; // 等级没有上限
  var quietMode = false;

  /* ---------------- 静态数据 ---------------- */
  var RATE = {            // 每小时衰减
    sat: { awake: -9,  sleep: -6 },
    mood:{ awake: -7,  sleep: -3 },
    clean:{awake: -4,  sleep: -1 },
    energy:{awake: -5, sleep: 26 }
  };

  var STAGES = [
    { min: 1,  key: 'baby',   name: '幼猫',   scale: 1.0 },
    { min: 3,  key: 'teen',   name: '少年猫', scale: 1.02 },
    { min: 6,  key: 'adult',  name: '成猫',   scale: 1.06 },
    { min: 15, key: 'grace',  name: '优雅猫', scale: 1.09 },
    { min: 25, key: 'spirit', name: '灵气猫', scale: 1.12 },
    { min: 40, key: 'fairy',  name: '仙猫',   scale: 1.15 },
    { min: 55, key: 'legend', name: '传说猫', scale: 1.18 },
    { min: 70, key: 'star', name: '星灵猫', scale: 1.21 },
    { min: 85, key: 'divine', name: '神猫', scale: 1.24 },
    { min: 100, key: 'meowgod', name: '猫神', scale: 1.27 }
  ];

  var ZONES = [
    { id: 'yard',   name: '后院',     ico: '🌿', minLv: 1,  mins: 2,   coins: [8, 16],     exp: [5, 9],      fish: 0.2, cats: [],                  catChance: 0,    desc: '在院子里追蝴蝶，轻松又安全' },
    { id: 'park',   name: '街角公园', ico: '🌳', minLv: 3,  mins: 5,   coins: [18, 32],    exp: [12, 20],    fish: 0.5, cats: ['calico'],          catChance: 0.06, desc: '公园里藏着不少新朋友' },
    { id: 'book',   name: '旧书店',   ico: '📚', minLv: 7,  mins: 12,  coins: [45, 70],    exp: [26, 42],    fish: 1.0, cats: ['siamese'],         catChance: 0.07, desc: '书堆里飘着旧时光的味道' },
    { id: 'cellar', name: '旧宅地窖', ico: '🕯️', minLv: 9,  mins: 14,  coins: [40, 65],    exp: [28, 46],    fish: 0.6, cats: [],                  catChance: 0,    gearChance: 0.35, dungeon: true, desc: '尘封的地下酒窖，角落藏着旧时代的装备' },
    { id: 'dock',   name: '河边码头', ico: '⛵', minLv: 12, mins: 30,  coins: [105, 160],  exp: [60, 92],    fish: 1.8, cats: ['ragdoll', 'blue'], catChance: 0.07, desc: '河风里全是小鱼干的味道' },
    { id: 'crypt',  name: '幽影地牢', ico: '🏰', minLv: 16, mins: 28,  coins: [80, 125],   exp: [48, 72],    fish: 0.3, cats: [],                  catChance: 0,    gearChance: 0.50, dungeon: true, desc: '越往深处，装备的微光越明显' },
    { id: 'forest', name: '月光森林', ico: '🌙', minLv: 20, mins: 60,  coins: [240, 330],  exp: [135, 195],  fish: 3.5, cats: ['starry', 'ghost'],  catChance: 0.06, desc: '夜晚会发光的森林，神秘又浪漫' },
    { id: 'dragon', name: '古龙宝库', ico: '🐉', minLv: 26, mins: 55,  coins: [180, 260],  exp: [110, 160],  fish: 3.0, cats: ['qilin'],          catChance: 0.02, gearChance: 0.60, dungeon: true, desc: '守着财宝的幼龙正在打盹，宝库里藏满了装备' },
    { id: 'ruins',  name: '云端遗迹', ico: '☁️', minLv: 30, mins: 120, coins: [520, 740],  exp: [310, 440],  fish: 6.5, cats: ['qilin'],           catChance: 0.05, desc: '传说中的猫咪圣地' }
  ];

  var CATS = [
    { id: 'orange',  name: '橘座',  emoji: '🐱', rarity: 1, price: 300, cur: 'coins', how: '初始伙伴 / 商店购买', fur: ['#e8a76b', '#dd9457', '#f6cfa4'], bonus: { coins: 0.05 }, desc: '金币收益 +5%' },
    { id: 'shorthair', name: '美短', emoji: '🐈', rarity: 1, price: 300, cur: 'coins', how: '初始伙伴 / 商店购买', fur: ['#c3ccd6', '#98a4b1', '#eef2f6'], bonus: { exp: 0.05 }, desc: '经验收益 +5%' },
    { id: 'cream',   name: '奶盖',  emoji: '😺', rarity: 1, price: 320, cur: 'coins', how: '商店购买',       fur: ['#f3d9b1', '#e7c796', '#fdf3e0'], bonus: { exp: 0.08 },                  desc: '经验收益 +8%' },
    { id: 'charcoal',name: '煤球',  emoji: '😾', rarity: 1, price: 650, cur: 'coins', how: '商店购买',       fur: ['#6f6a68', '#5a5552', '#b8afa9'], bonus: { aff: 0.25 },                  desc: '亲密度获取 +25%' },
    { id: 'snow',    name: '雪团',  emoji: '😸', rarity: 2, price: 12,  cur: 'fish',  how: '商店购买',       fur: ['#f4f1ec', '#e2dcd2', '#ffffff'], bonus: { coins: 0.12 },                desc: '金币收益 +12%' },
    { id: 'calico',  name: '三花',  emoji: '🐈', rarity: 2, price: 0,   cur: 'coins', how: '公园偶遇',       fur: ['#f0d9b8', '#d9a55f', '#fff4e6'], bonus: { fish: 0.12 },                 desc: '小鱼干收益 +12%' },
    { id: 'siamese', name: '暹罗',  emoji: '😼', rarity: 2, price: 0,   cur: 'coins', how: '旧书店偶遇',     fur: ['#e9dcc9', '#8a6f5c', '#f4e9da'], bonus: { exp: 0.12 },                  desc: '经验收益 +12%' },
    { id: 'ragdoll', name: '布偶',  emoji: '😻', rarity: 3, price: 40,  cur: 'fish',  how: '商店 / 码头偶遇', fur: ['#efe6dc', '#c9b6a6', '#fbf7f1'], bonus: { coins: 0.15 },                desc: '金币收益 +15%' },
    { id: 'blue',    name: '蓝胖',  emoji: '😽', rarity: 3, price: 0,   cur: 'coins', how: '码头偶遇',       fur: ['#9aa6b2', '#7f8b98', '#cdd6de'], bonus: { exp: 0.15 },                  desc: '经验收益 +15%' },
    { id: 'gold',    name: '金渐层', emoji: '😹', rarity: 3, price: 90,  cur: 'fish',  how: '商店购买',       fur: ['#f2cf86', '#e0b160', '#fff0c9'], bonus: { coins: 0.2 },                 desc: '金币收益 +20%' },
    { id: 'starry',  name: '星野',  emoji: '🌌', rarity: 4, price: 0,   cur: 'coins', how: '月光森林偶遇',   fur: ['#a8a3e8', '#8c86d6', '#dedbff'], bonus: { coins: 0.1, exp: 0.1 },       desc: '金币与经验 +10%' },
    { id: 'ghost',   name: '幽灵',  emoji: '👻', rarity: 4, price: 0,   cur: 'coins', how: '月光森林偶遇',   fur: ['#d8e0ea', '#b8c4d2', '#f4f8fc'], bonus: { fish: 0.3 },                  desc: '小鱼干收益 +30%' },
    { id: 'qilin',   name: '小麒麟', emoji: '🐲', rarity: 5, price: 0,   cur: 'coins', how: '云端遗迹偶遇',   fur: ['#ffcf8a', '#f2a94e', '#fff0cf'], bonus: { coins: 0.15, exp: 0.15 },     desc: '金币与经验 +15%' }
  ];

  var CAT_STORIES = {
    orange: '橘座是在纸箱里睡着的橘猫，醒来后把整间小屋都当成了自己的沙发。',
    shorthair: '美短喜欢在窗台上观察飞鸟，也喜欢偷偷把你的毛线球藏进角落。',
    cream: '奶盖总在午后晒太阳，蓬松的尾巴像一团刚打发的奶油。',
    charcoal: '煤球看起来高冷，其实每天都会在门口等你回家。',
    snow: '雪团怕水却爱干净，最喜欢在泡泡浴机旁边打转。',
    calico: '三花是在公园长椅上遇见的流浪猫，现在已经是小屋里的社交达人。',
    siamese: '暹罗总爱在旧书店里翻书，据说能听懂半本童话。',
    ragdoll: '布偶被抱起来就会放松成一条猫，是小镇上最温柔的访客。',
    blue: '蓝胖在码头等过很多船，也等过很多鱼干。',
    gold: '金渐层相信每一枚硬币都会带来好运，走路都带着招财的节奏。',
    starry: '星野来自月光森林，尾巴尖上总像落着一点星光。',
    ghost: '幽灵喜欢在夜里飘过屋顶，偶尔会把你的钥匙藏起来。',
    qilin: '小麒麟守护着云端遗迹，传说它出现的地方会有好事发生。'
  };
  var DEX_REWARDS = [
    { id: 'dex3', need: 3, coins: 500, exp: 150, dust: 10, label: '收集 3 只猫咪' },
    { id: 'dex6', need: 6, coins: 1500, exp: 400, dust: 20, label: '收集 6 只猫咪' },
    { id: 'dex10', need: 10, coins: 5000, exp: 1200, fish: 3, dust: 40, label: '收集 10 只猫咪' },
    { id: 'dexAll', need: 13, coins: 10000, exp: 3000, fish: 10, dust: 80, label: '收集全部 13 只猫咪' }
  ];

  var CAT_PROFESSIONS = {
    merchant: { id: 'merchant', name: '招财', ico: '🪙', bond: '全工坊产出 +5%', activeName: '幸运金币', activeDesc: '恢复 15% 体力，并获得 30 秒金币产量', cd: 45 },
    warrior:  { id: 'warrior',  name: '战士', ico: '⚔️', bond: '挑战伤害 +5%', activeName: '猫爪猛击', activeDesc: '造成 2.5 倍战力伤害', cd: 45 },
    explorer: { id: 'explorer', name: '探险', ico: '🧭', bond: '探险收益 +5%', activeName: '灵动护盾', activeDesc: '8 秒内承伤 -40%', cd: 40 },
    healer:   { id: 'healer',   name: '治疗', ico: '💚', bond: '挑战体力 +5%', activeName: '呼噜疗愈', activeDesc: '恢复 22% 体力', cd: 40 },
    scholar:  { id: 'scholar',  name: '学者', ico: '📚', bond: '技能冷却 -5%', activeName: '专注凝视', activeDesc: '10 秒内伤害 +50%', cd: 50 }
  };
  var CAT_PROFESSION = {
    orange: 'merchant', gold: 'merchant', qilin: 'merchant',
    charcoal: 'warrior', ghost: 'warrior',
    shorthair: 'explorer', blue: 'explorer',
    cream: 'healer', ragdoll: 'healer', snow: 'healer',
    calico: 'scholar', siamese: 'scholar', starry: 'scholar'
  };
  var CHALLENGE_BLESSINGS = [
    { id: 'power', name: '利爪祝福', ico: '⚔️', desc: '挑战伤害 +10%' },
    { id: 'vitality', name: '强健祝福', ico: '❤️', desc: '挑战体力上限 +15%' },
    { id: 'guard', name: '铁壁祝福', ico: '🛡️', desc: '受到伤害 -8%' },
    { id: 'haste', name: '迅捷祝福', ico: '⚡', desc: '技能冷却 -15%' },
    { id: 'regen', name: '回春祝福', ico: '🌿', desc: '每秒回复 1% 体力' }
  ];
  var CHAPTERS = [
    { id: 'ch1', title: '第一章 · 搬进喵屋', story: '你带着一只小猫搬进了这间小屋，第一件事是让它安心。', reward: { coins: 500, exp: 150, dust: 5 }, steps: [
      { id: 'pets', label: '抚摸猫猫 3 次', target: 3, cur: function (s) { return s.pets || 0; } },
      { id: 'feed', label: '喂食 3 次', target: 3, cur: function (s) { return s.totalFeeds || 0; } },
      { id: 'play', label: '陪玩 3 次', target: 3, cur: function (s) { return s.totalPlays || 0; } }
    ] },
    { id: 'ch2', title: '第二章 · 猫猫伙伴', story: '小屋渐渐热闹起来，你开始认识每一只猫的脾气。', reward: { coins: 1200, exp: 300, fish: 2, dust: 10 }, steps: [
      { id: 'cats', label: '收集 3 只猫咪', target: 3, cur: function (s) { return s.cats.length; } },
      { id: 'pets', label: '累计抚摸 15 次', target: 15, cur: function (s) { return s.pets || 0; } }
    ] },
    { id: 'ch3', title: '第三章 · 第一次轮回', story: '你决定让猫猫开启新的轮回，带着猫爪印重新出发。', reward: { coins: 2500, exp: 700, fish: 3, dust: 20 }, steps: [
      { id: 'rebirth', label: '完成 1 次转生', target: 1, cur: function (s) { return s.rebirths || 0; } },
      { id: 'challenge', label: '挑战达到第 10 层', target: 10, cur: function (s) { return (s.challenge && s.challenge.best) || 0; } }
    ] },
    { id: 'ch4', title: '第四章 · 遗迹探索者', story: '你带着猫猫穿过旧书和月光森林，开始收集遗物。', reward: { coins: 4000, exp: 1200, fish: 5, dust: 30 }, steps: [
      { id: 'relics', label: '收集 2 件遗物', target: 2, cur: function (s) { return (s.relics || []).length; } },
      { id: 'challenge', label: '挑战达到第 30 层', target: 30, cur: function (s) { return (s.challenge && s.challenge.best) || 0; } }
    ] },
    { id: 'ch5', title: '第五章 · 云端守望', story: '猫猫们已经能独当一面，云端遗迹的钟声在远处响起。', reward: { coins: 6000, exp: 2000, fish: 8, dust: 50 }, steps: [
      { id: 'star', label: '完成 1 次星尘升华或挑战 50 层', target: 1, cur: function (s) { return (s.starReset || 0) + ((s.challenge && s.challenge.best >= 50) ? 1 : 0); } }
    ] }
  ];
  var DAILY_FOCUS = [
    { id: 'coins', name: '金币专注', ico: '🪙', desc: '今日金币生产 +10%' },
    { id: 'exp', name: '经验专注', ico: '✨', desc: '今日经验生产 +10%' },
    { id: 'fish', name: '小鱼干专注', ico: '🐟', desc: '今日小鱼干生产 +10%' }
  ];
  var WEEKLY_FOCUS = [
    { id: 'prod', name: '工坊专注', ico: '🏭', desc: '本周工坊产出 +6%' },
    { id: 'explore', name: '探险专注', ico: '🧭', desc: '本周探险收益 +8%' },
    { id: 'challenge', name: '挑战专注', ico: '⚔️', desc: '本周挑战战力 +5%' }
  ];
  var EXPED_ROUTES = {
    safe: { id: 'safe', name: '稳妥路线', ico: '🛡️', desc: '时长 -15%，收益 -10%', dur: 0.85, reward: 0.90 },
    balanced: { id: 'balanced', name: '均衡路线', ico: '🧭', desc: '时长与收益正常', dur: 1, reward: 1 },
    risk: { id: 'risk', name: '冒险路线', ico: '🔥', desc: '时长 +15%，收益 +25%', dur: 1.15, reward: 1.25 }
  };
  var CAFE_THEMES = [
    { id: 'warm', name: '温馨咖啡', ico: '☕', desc: '金币收益更高', match: ['merchant', 'healer'], coins: 1.0, exp: 0.6, fish: 0.4, dust: 0.4 },
    { id: 'forest', name: '森林茶会', ico: '🌿', desc: '经验与粉尘更多', match: ['explorer', 'healer'], coins: 0.5, exp: 1.0, fish: 0.4, dust: 0.7 },
    { id: 'star', name: '星空夜宴', ico: '🌌', desc: '小鱼干与粉尘更多', match: ['scholar', 'merchant'], coins: 0.5, exp: 0.6, fish: 1.0, dust: 0.8 }
  ];
  var GEAR_SLOTS = [
    { id: 'collar', name: '项圈', ico: '📿', stat: 'coins', label: '金币收益' },
    { id: 'hat', name: '帽子', ico: '🎩', stat: 'exp', label: '经验收益' },
    { id: 'bell', name: '铃铛', ico: '🔔', stat: 'fish', label: '小鱼干收益' }
  ];
  var GEAR_RARITIES = [
    { id: 1, name: '普通', color: '#77808a', weight: 56, value: 0.02 },
    { id: 2, name: '精良', color: '#3f86c6', weight: 25, value: 0.04 },
    { id: 3, name: '稀有', color: '#6c5ce7', weight: 12, value: 0.07 },
    { id: 4, name: '史诗', color: '#b94fc0', weight: 5, value: 0.11 },
    { id: 5, name: '传说', color: '#c07a00', weight: 1.7, value: 0.16 },
    { id: 6, name: '神话', color: '#d94f68', weight: 0.3, value: 0.24 }
  ];
  var LINEAGES = [
    { id: 'merchant', name: '商猫血统', ico: '💰', desc: '金币收益 +25%', coins: 0.25 },
    { id: 'explorer', name: '探险家血统', ico: '🧭', desc: '探险奖励 +20%，遇见新猫概率 +40%', explore: 0.20, catChance: 0.40 },
    { id: 'scholar', name: '学者血统', ico: '📚', desc: '经验收益 +25%，专精经验获取 +20%', exp: 0.25, mastery: 0.20 },
    { id: 'gourmet', name: '美食家血统', ico: '🍖', desc: '饱食下降 -20%，亲密度 +25%，小鱼干收益 +15%', satDecay: 0.20, aff: 0.25, fish: 0.15 }
  ];
  var STAR_UPGRADES = [
    { id: 'prod', name: '星光生产线', ico: '🌌', base: 10, growth: 1.5, max: 10, desc: '工坊生产速度 +15%/级' },
    { id: 'coins', name: '财运星辉', ico: '✨', base: 12, growth: 1.5, max: 10, desc: '金币收益 +12%/级' },
    { id: 'exp', name: '智慧星辉', ico: '📘', base: 12, growth: 1.5, max: 10, desc: '经验收益 +12%/级' },
    { id: 'explore', name: '远行星图', ico: '🗺️', base: 15, growth: 1.55, max: 10, desc: '探险奖励 +10%/级' },
    { id: 'offline', name: '长夜星辉', ico: '🌙', base: 18, growth: 1.6, max: 6, desc: '离线上限 +1 小时/级' },
    { id: 'challengeHp', name: '挑战体魄', ico: '🛡️', base: 18, growth: 1.6, max: 10, desc: '猫猫挑战体力 +12%/级' },
    { id: 'challengeAtk', name: '破魔利爪', ico: '🗡️', base: 20, growth: 1.65, max: 10, desc: '猫猫挑战伤害 +10%/级' }
  ];
  var POLICIES = [
    { id: 'balance', name: '均衡', ico: '⚖️', desc: '没有额外偏重，稳定经营。' },
    { id: 'trade', name: '经营', ico: '💰', desc: '金币与经验收益 +20%；探险奖励 -15%，挑战伤害 -10%。' },
    { id: 'explore', name: '探险', ico: '🧭', desc: '探险奖励 +30%；工坊产出 -15%。' },
    { id: 'challenge', name: '挑战', ico: '⚔️', desc: '挑战伤害 +20%、挑战体力 +15%；工坊产出 -15%。' }
  ];
  var POLICY_COOLDOWN = 5 * 60 * 1000;
  var MASTERY_CHECKPOINTS = [
    { lv: 10, coins: 0.10, exp: 0, fish: 0, prod: 0, desc: '金币收益 +10%' },
    { lv: 25, coins: 0, exp: 0.10, fish: 0, prod: 0, desc: '经验收益 +10%' },
    { lv: 50, coins: 0, exp: 0, fish: 0.10, prod: 0, desc: '小鱼干收益 +10%' },
    { lv: 80, coins: 0.10, exp: 0.10, fish: 0.10, prod: 0, desc: '全部收益 +10%' },
    { lv: 120, coins: 0, exp: 0, fish: 0, prod: 0.20, desc: '工坊生产速度 +20%' }
  ];
  var PERSONALITIES = [
    { id: 'clingy',  name: '粘人', ico: '💞', desc: '抚摸与陪伴获得的亲密度 +20%，心情下降稍快' },
    { id: 'aloof',   name: '高冷', ico: '😼', desc: '亲密度获取 -10%，但探险更容易遇见稀有猫咪' },
    { id: 'glutton', name: '贪吃', ico: '🍖', desc: '饱食下降更快，但喂食时获得的亲密度 +50%' },
    { id: 'curious', name: '好奇', ico: '🔍', desc: '探险奖励 +10%，并且更容易遇见新朋友' },
    { id: 'lazy',    name: '懒散', ico: '😴', desc: '精力消耗 -20%，睡觉时精力恢复 +25%' }
  ];

  var UNLOCK_DEFS = [
    { key: 'explore', lv: 3, name: '出门探险', tab: true, tip: '派猫出门，途中会遇到事件卡与地牢装备；离线归来的事件会补发。' },
    { key: 'mini',    lv: 4, name: '接小鱼小游戏', tip: '在小屋里点「接小鱼」，移动篮子接鱼、躲开炸弹。' },
    { key: 'shop',    lv: 5, name: '喵喵商店', tab: true, tip: '商店里有一次性升级和可重复使用的照料道具。' },
    { key: 'cats',    lv: 6, name: '猫咪图鉴', tab: true, tip: '图鉴里可以切换陪伴猫、查看性格与专属技能、管理装备。' },
    { key: 'fun',     lv: 8, name: '喵喵工坊', tab: true, tip: '安排店长猫、开启自动升级；专精与转生都在工坊里。' },
    { key: 'games',   lv: 10, name: '幸运乐园', tip: '乐园里有转盘、扭蛋和魔法猫爪矿洞，免费券会随时间恢复。' },
    { key: 'challenge', lv: 14, name: '猫猫挑战', tab: true, tip: '和越来越强的怪物连续战斗；战力来自工坊产出、等级、转生与装备等所有加成。' }
  ];
  var TAB_UNLOCK = { explore: 'explore', fun: 'shop', cats: 'cats' };

  var UPGRADES = [
    { id: 'catnip', name: '猫薄荷',    ico: '🌿', price: 25,   cur: 'coins', repeat: true, desc: '立即恢复 20 精力（可重复购买）' },
    { id: 'treat',  name: '小鱼干零食', ico: '🐟', price: 30,   cur: 'coins', repeat: true, desc: '立即恢复饱食 +15、心情 +8（可重复购买）' },
    { id: 'medicine', name: '营养膏',   ico: '💊', price: 35,   cur: 'coins', repeat: true, desc: '立即恢复健康 +25、心情 +4（可重复购买）' },
    { id: 'persona', name: '性格饼干',  ico: '🍪', price: 80,   cur: 'coins', repeat: true, desc: '重新随机当前猫咪的性格（可重复购买）' },
    { id: 'bowl',   name: '陶瓷食盆',   ico: '🥣', price: 350,  cur: 'coins', desc: '喂食回复饱食 +8、心情 +2' },
    { id: 'wand',   name: '逗猫棒',     ico: '🎣', price: 180,  cur: 'coins', desc: '玩耍心情 +5，精力消耗 -2' },
    { id: 'yarn',   name: '毛线球',     ico: '🧶', price: 500,  cur: 'coins', desc: '玩耍获得金币 +4' },
    { id: 'washer', name: '泡泡浴机',   ico: '🧼', price: 450,  cur: 'coins', desc: '洗澡清洁 +8，花销 -1' },
    { id: 'bed',    name: '云朵软垫',   ico: '🛏️', price: 700,  cur: 'coins', desc: '睡觉精力恢复 +25%' },
    { id: 'bell',   name: '幸运铃铛',   ico: '🔔', price: 1400, cur: 'coins', desc: '探险金币收益 +20%' },
    { id: 'magpick', name: '附魔矿镐', ico: '⛏️', price: 600, cur: 'coins', desc: '魔法矿洞最终得分 +25%' },
    { id: 'pack',   name: '探险背包',   ico: '🎒', price: 2200, cur: 'coins', desc: '探险耗时 -15%' },
    { id: 'autobless', name: '祝福罗盘', ico: '🧭', price: 1800, cur: 'coins', desc: '解锁自动选择祝福：挑战出现祝福时自动挑选当前最合适的一项，可在挑战界面开关（永久解锁，转生保留）' },
    { id: 'tree',   name: '猫爬架',     ico: '🌳', price: 2600, cur: 'coins', desc: '所有经验获取 +15%' },
    { id: 'pond',   name: '迷你鱼塘',   ico: '🐠', price: 35,   cur: 'fish',  desc: '探险小鱼干收益 +30%' },
    { id: 'gacha',  name: '招财猫摆件', ico: '🐈', price: 4000, cur: 'coins', desc: '所有金币收益 +10%' },
    { id: 'water',      name: '循环饮水机', ico: '🚰', price: 900,  cur: 'coins', desc: '饱食下降速度 -15%' },
    { id: 'scratch',    name: '猫抓板',     ico: '🪵', price: 1600, cur: 'coins', desc: '抚摸获得的金币 +50%' },
    { id: 'diffuser',   name: '猫薄荷香薰', ico: '🕯️', price: 2400, cur: 'coins', desc: '心情下降速度 -15%' },
    { id: 'robot',      name: '扫毛机器人', ico: '🤖', price: 3200, cur: 'coins', desc: '清洁下降速度 -20%' },
    { id: 'camera',     name: '拍立得相机', ico: '📷', price: 4200, cur: 'coins', desc: '探险遇见新猫概率 +10%' },
    { id: 'charm',      name: '幸运御守',   ico: '🧧', price: 6500, cur: 'coins', desc: '金色小鱼出现概率 +8%，Buff 延长至 45 秒' },
    { id: 'aquarium',   name: '生态鱼缸',   ico: '🐠', price: 18,   cur: 'fish',  desc: '小鱼干收益 +20%' },
    { id: 'planetarium',name: '星空投影仪', ico: '🌌', price: 9000, cur: 'coins', desc: '离线上限 +2 小时' },
    { id: 'autopet',    name: '自动猫爪',   ico: '🖱️', price: 500, cur: 'coins', fixed: true, max: 10, desc: '前期减负：每 x 秒自动抚摸一次，固定 ◉2 金币与 ✨1 经验，升级缩短间隔（离线也累计）' },
    { id: 'vitamin',    name: '常备维生素', ico: '💊', price: 7000, cur: 'coins', desc: '健康自然恢复 +50%，健康流失 -20%' },
    { id: 'vault',       name: '黄金存钱罐', ico: '🐷', price: 150000,  cur: 'coins', desc: '所有金币收益 +20%' },
    { id: 'greenhouse',  name: '猫薄荷温室', ico: '🌱', price: 300000,  cur: 'coins', desc: '所有经验收益 +25%' },
    { id: 'atelier',     name: '大师工坊',   ico: '🛠️', price: 120,     cur: 'fish',  desc: '设施升级花费 -15%' },
    { id: 'observatory', name: '星空观测台', ico: '🌠', price: 600000,  cur: 'coins', desc: '所有工坊产出 +20%' },
    { id: 'moonpond',    name: '月光鱼池',   ico: '🌙', price: 180,     cur: 'fish',  desc: '鱼干收益 +40%' },
    { id: 'royalcrown',  name: '猫王皇冠',   ico: '👑', price: 1000000, cur: 'coins', desc: '金币与经验收益 +15%' },
    { id: 'dust_exchange', name: '鱼干换装备粉尘', ico: '🧹', price: 5, cur: 'fish', repeat: true, desc: '消耗 5 小鱼干，换取 25 装备粉尘（可重复购买）' },
    { id: 'fish_exchange', name: '金币换小鱼干', ico: '🐟', price: 5000, cur: 'coins', repeat: true, desc: '消耗金币换取 1 小鱼干；价格随当前金币产出上涨（可重复购买）' }
  ];

  var DECOS = [
    { id: 'plant2',   name: '龟背竹',    ico: '🍃', price: 200,  cur: 'coins', style: { left: '6%',  top: '32%' } },
    { id: 'lamp',     name: '暖光落地灯', ico: '💡', price: 450,  cur: 'coins', style: { left: '82%', bottom: '38%' } },
    { id: 'fishbowl', name: '小鱼缸',    ico: '🐟', price: 900,  cur: 'coins', style: { left: '70%', top: '42%' } },
    { id: 'books',    name: '小书架',    ico: '📚', price: 1200, cur: 'coins', style: { left: '20%', top: '36%' } },
    { id: 'star',     name: '星星串灯',  ico: '✨', price: 2000, cur: 'coins', style: { right: '6%', top: '9%' } },
    { id: 'bed',      name: '藤编猫窝',  ico: '🧺', price: 2600, cur: 'coins', style: { right: '18%', bottom: '9%' } },
    { id: 'tree',     name: '猫爬树',    ico: '🎄', price: 3500, cur: 'coins', style: { left: '3%',  bottom: '9%' } },
    { id: 'cake',     name: '生日蛋糕',  ico: '🎂', price: 8,    cur: 'fish',  style: { left: '40%', bottom: '21%' } },
    { id: 'ufo',      name: '飞碟玩具',  ico: '🛸', price: 25,   cur: 'fish',  style: { right: '8%', bottom: '42%' } },
    { id: 'castle',   name: '猫咪城堡',  ico: '🏰', price: 60,   cur: 'fish',  style: { left: '30%', bottom: '14%' } },
    { id: 'sofa',     name: '懒人沙发',  ico: '🛋️', price: 4800,  cur: 'coins', style: { left: '42%', top: '14%' } },
    { id: 'piano',    name: '小钢琴',    ico: '🎹', price: 8000,  cur: 'coins', style: { left: '60%', top: '16%' } },
    { id: 'fireplace',name: '暖炉',      ico: '🔥', price: 12000, cur: 'coins', style: { left: '8%',  bottom: '36%' } },
    { id: 'telescope',name: '望远镜',    ico: '🔭', price: 16000, cur: 'coins', style: { left: '74%', top: '22%' } },
    { id: 'tent',     name: '小帐篷',    ico: '⛺', price: 20000, cur: 'coins', style: { left: '12%', bottom: '22%' } },
    { id: 'sakura',   name: '樱花盆栽',  ico: '🌸', price: 28000, cur: 'coins', style: { left: '58%', top: '38%' } },
    { id: 'painting', name: '猫咪挂画',  ico: '🎨', price: 36000, cur: 'coins', style: { left: '34%', top: '8%' } },
    { id: 'carousel', name: '猫咪旋转木马', ico: '🎠', price: 55,  cur: 'fish',  style: { right: '26%', bottom: '24%' } },
    { id: 'moonlamp', name: '月亮吊灯',  ico: '🌙', price: 110,   cur: 'fish',  style: { right: '10%', top: '20%' } },
    { id: 'arcade',   name: '迷你街机',  ico: '🕹️', price: 150,   cur: 'fish',  style: { left: '86%', bottom: '12%' } },
    { id: 'fountain', name: '小鱼喷泉',  ico: '⛲', price: 45,    cur: 'fish',  style: { left: '50%', top: '30%' } },
    { id: 'stage',    name: '小舞台',    ico: '🎪', price: 260,   cur: 'fish',  style: { right: '6%', bottom: '30%' } },
    { id: 'orrery',    name: '行星仪',     ico: '🪐', price: 90000,  cur: 'coins', style: { left: '86%', top: '34%' } },
    { id: 'sunflower', name: '向日葵花圃', ico: '🌻', price: 160000, cur: 'coins', style: { left: '2%',  bottom: '50%' } },
    { id: 'throne',    name: '猫王宝座',   ico: '👑', price: 320000, cur: 'coins', style: { left: '46%', top: '5%' } },
    { id: 'diamond',   name: '钻石猫窝',   ico: '💎', price: 350,    cur: 'fish',  style: { left: '60%', bottom: '12%' } },
    { id: 'bookshelf', name: '猫猫书架',   ico: '📚', price: 26000,  cur: 'coins', style: { left: '14%', top: '18%' } },
    { id: 'telescope', name: '观星望远镜', ico: '🔭', price: 65000,  cur: 'coins', style: { right: '8%', bottom: '30%' } },
    { id: 'cafeSet',   name: '猫咖桌椅',   ico: '☕', price: 120,    cur: 'fish',  style: { left: '30%', bottom: '30%' } },
    { id: 'sakura',    name: '樱花拱门',   ico: '🌸', price: 220,    cur: 'fish',  style: { left: '50%', top: '18%' } }
  ];

  var DECO_REACTIONS = {
    plant2:    { line: '叶子沙沙响，猫咪凑过去闻了闻。', cat: '是猫薄荷的味道吗？' },
    lamp:      { line: '暖光亮了一点，整个小屋都暖洋洋的。', cat: '好舒服的光…' },
    fishbowl:  { line: '鱼缸里冒出一串泡泡，小鱼转了个圈。', cat: '鱼鱼在看我！', fx: 'bubble' },
    books:     { line: '书页被风吹开，掉出一张旧书签。', cat: '今天讲什么故事？' },
    star:      { line: '星星串灯一闪一闪，像把夜空挂进了屋里。', cat: '星星在眨眼诶～' },
    bed:       { line: '藤编猫窝轻轻晃了晃，看起来很软。', cat: '这是我的专属宝座！' },
    tree:      { line: '猫爬树晃了一下，顶上传来清脆的铃声。', cat: '我要爬到最高处！' },
    cake:      { line: '蛋糕上的蜡烛闪了闪，像在等你许愿。', cat: '今天是谁的生日呀？' },
    ufo:       { line: '飞碟玩具转了一圈，发出嗡嗡的小声音。', cat: '咻——外星猫来啦！', cls: 'deco-spin' },
    castle:    { line: '猫咪城堡的吊桥放下了，像在邀请谁进去。', cat: '本喵要回城堡巡视了！' },
    sofa:      { line: '懒人沙发陷下去一个猫形小坑。', cat: '这里归我了，谁也别想抢。' },
    piano:     { line: '钢琴自己响了一个音，叮——', cat: '我来弹一首猫猫进行曲！', fx: 'spark' },
    fireplace: { line: '暖炉噼啪响了一声，火星跳了跳。', cat: '好暖和…想在这里打盹。', fx: 'spark' },
    telescope: { line: '望远镜镜片闪过一道光，好像能望到很远的地方。', cat: '我看到云朵上有一只猫！', fx: 'spark' },
    tent:      { line: '小帐篷的帘子动了动，里面传来窸窣声。', cat: '这是秘密基地，要进来吗？' },
    sakura:    { line: '樱花盆栽飘下两片花瓣，空气都变甜了。', cat: '像下了一场小花雨～', fx: 'spark' },
    painting:  { line: '挂画里的猫咪好像眨了眨眼。', cat: '画里那只猫是谁呀？' },
    carousel:  { line: '旋转木马转了起来，响起轻快的音乐。', cat: '我要坐那匹白色的小马！', cls: 'deco-spin' },
    moonlamp:  { line: '月亮吊灯亮了，洒下一圈柔和的月光。', cat: '晚安月亮，晚安你～', cls: 'deco-wiggle' },
    arcade:    { line: '迷你街机亮起屏幕，发出经典的滴滴声。', cat: '来一局吗？这次我肯定赢！', cls: 'deco-wiggle' },
    fountain:  { line: '小鱼喷泉喷起水花，水珠在灯光下闪闪发亮。', cat: '好多泡泡！', fx: 'bubble' },
    stage:     { line: '小舞台亮起彩灯，像有一场演出要开始。', cat: '灯光就位，本喵要登台啦！', fx: 'spark' },
    orrery:    { line: '行星仪缓缓转了起来，九颗小行星排成一条线。', cat: '原来星星也会排队呀！', cls: 'deco-spin' },
    sunflower: { line: '向日葵花圃齐刷刷转向了阳光。', cat: '好大一朵太阳！', fx: 'spark' },
    throne:    { line: '猫王宝座上的软垫弹了弹，像在等一位小国王。', cat: '本喵的王座，闲猫免坐！', cls: 'deco-wiggle' },
    diamond:   { line: '钻石猫窝折射出细碎的彩光。', cat: '今天的我，闪闪发光～', fx: 'spark' }
  };

  var DAILY_POOL = [
    { id: 'feed',  type: 'feed',    target: 3,  text: '喂食 3 次',         coins: 35, exp: 10 },
    { id: 'play',  type: 'play',    target: 5,  text: '陪猫咪玩耍 5 次',    coins: 55, exp: 15 },
    { id: 'pet',   type: 'pet',     target: 30, text: '抚摸猫咪 30 次',     coins: 35, exp: 10 },
    { id: 'bath',  type: 'bath',    target: 2,  text: '给猫咪洗澡 2 次',    coins: 45, exp: 12 },
    { id: 'medicine', type: 'medicine', target: 1, text: '给猫咪使用 1 次营养膏', coins: 35, exp: 10 },
    { id: 'explore', type: 'explore', target: 1, text: '完成 1 次探险',     coins: 60, exp: 20, fish: 1 },
    { id: 'game',  type: 'game',    target: 2,  text: '玩 2 局接小鱼',      coins: 50, exp: 12 },
    { id: 'pet30', type: 'pet',     target: 60, text: '抚摸猫咪 60 次',     coins: 70, exp: 18 },
    { id: 'game2', type: 'game',    target: 3,  text: '玩 3 局接小鱼',      coins: 80, exp: 20 },
    { id: 'spin',  type: 'spin',    target: 1,  text: '转 1 次幸运转盘',     coins: 35, exp: 10 },
    { id: 'gacha', type: 'gacha',   target: 1,  text: '扭 1 次猫猫扭蛋',     coins: 45, exp: 12 },
    { id: 'combo', type: 'combo',   target: 1,  text: '抚摸达成 25 连击',    coins: 50, exp: 15 },
    { id: 'event', type: 'event',   target: 2,  text: '抓住 2 次随机惊喜',   coins: 55, exp: 14 },
    { id: 'gold',  type: 'gold',    target: 1,  text: '接住 1 次金色小鱼',   coins: 45, exp: 12 },
    { id: 'explore2', type: 'explore', target: 2, text: '完成 2 次探险',     coins: 90, exp: 30, fish: 1 },
    { id: 'dungeon', type: 'dungeon', target: 1, text: '完成 1 次地牢探险',  coins: 80, exp: 25, fish: 1 },
    { id: 'work',    type: 'work',    target: 5,  text: '在工坊升级设施 5 次', coins: 90, exp: 25 },
    { id: 'quarry',  type: 'quarry',  target: 1,  text: '玩 1 局魔法矿洞',    coins: 60, exp: 18 }
  ];

  var ACH = [
    { id: 'sign1',    name: '初次见面',   desc: '完成第一次签到',            coins: 20,   exp: 5,    test: function (s) { return !!s.lastSign; } },
    { id: 'pet100',   name: '摸猫达人',   desc: '累计抚摸 300 次',           coins: 150,  exp: 50,   test: function (s) { return s.pets >= 300; } },
    { id: 'pet1000',  name: '撸猫宗师',   desc: '累计抚摸 3000 次',          coins: 600,  exp: 200,  test: function (s) { return s.pets >= 3000; } },
    { id: 'feed50',   name: '干饭王',     desc: '累计喂食 150 次',           coins: 200,  exp: 60,   test: function (s) { return s.totalFeeds >= 150; } },
    { id: 'feed300',  name: '大胃王',     desc: '累计喂食 800 次',           coins: 900,  exp: 300,  test: function (s) { return s.totalFeeds >= 800; } },
    { id: 'play50',   name: '好搭档',     desc: '累计玩耍 150 次',           coins: 200,  exp: 60,   test: function (s) { return s.totalPlays >= 150; } },
    { id: 'play300',  name: '最佳玩伴',   desc: '累计玩耍 800 次',           coins: 900,  exp: 300,  test: function (s) { return s.totalPlays >= 800; } },
    { id: 'bath30',   name: '香喷喷',     desc: '累计洗澡 100 次',           coins: 200,  exp: 60,   test: function (s) { return s.totalBaths >= 100; } },
    { id: 'explore10',name: '探险新星',   desc: '完成 20 次探险',            coins: 120,  exp: 60,   test: function (s) { return s.totalExplores >= 20; } },
    { id: 'explore100',name:'旅行家',     desc: '完成 200 次探险',           coins: 1200, exp: 450,  test: function (s) { return s.totalExplores >= 200; } },
    { id: 'explore500',name:'传奇探险家', desc: '完成 800 次探险',           coins: 5000, exp: 1500, fish: 30, test: function (s) { return s.totalExplores >= 800; } },
    { id: 'cats3',    name: '猫猫成群',   desc: '收集 4 只猫咪',             coins: 200,  exp: 70,   test: function (s) { return s.cats.length >= 4; } },
    { id: 'cats6',    name: '猫咪乐园',   desc: '收集 8 只猫咪',             coins: 600,  exp: 180,  fish: 6,  test: function (s) { return s.cats.length >= 8; } },
    { id: 'cats12',   name: '全图鉴大师', desc: '收集全部 13 只猫咪',        coins: 2500, exp: 700,  fish: 30, test: function (s) { return s.cats.length >= CATS.length; } },
    { id: 'lv10',     name: '小有名气',   desc: '达到 Lv.15',                coins: 150,  exp: 0,    test: function (s) { return levelInfo(s.exp).lv >= 15; } },
    { id: 'lv30',     name: '猫屋名人',   desc: '达到 Lv.40',                coins: 800,  exp: 0,    test: function (s) { return levelInfo(s.exp).lv >= 40; } },
    { id: 'lv60',     name: '传说猫主',   desc: '达到 Lv.80',                coins: 4000, exp: 0,    fish: 25, test: function (s) { return levelInfo(s.exp).lv >= 80; } },
    { id: 'streak7',  name: '坚持一周',   desc: '连续签到 14 天',            coins: 300,  exp: 80,   fish: 3,  test: function (s) { return s.streak >= 14; } },
    { id: 'streak30', name: '月度铲屎官', desc: '连续签到 60 天',            coins: 2500, exp: 500,  fish: 20, test: function (s) { return s.streak >= 60; } },
    { id: 'game50',   name: '捕鱼高手',   desc: '接小鱼单局得分达到 80',     coins: 300,  exp: 80,   test: function (s) { return s.bestGame >= 80; } },
    { id: 'game100',  name: '捕鱼大师',   desc: '接小鱼单局得分达到 150',    coins: 1200, exp: 300,  fish: 8,  test: function (s) { return s.bestGame >= 150; } },
    { id: 'deco5',    name: '室内设计师', desc: '拥有 8 件房间装饰',         coins: 500,  exp: 120,  test: function (s) { return s.deco.length >= 8; } },
    { id: 'coin10000',name: '小富婆',     desc: '累计获得 50000 金币',       coins: 800,  exp: 160,  test: function (s) { return s.totalCoins >= 50000; } },
    { id: 'rebirth1', name: '初次转生',   desc: '完成第一次转生',            coins: 500,  exp: 100,  fish: 5,  test: function (s) { return (s.rebirths || 0) >= 1 || (s.totalPaw || 0) >= 1; } },
    { id: 'rebirth10',name: '轮回大师',   desc: '完成 20 次转生',            coins: 8000, exp: 1500, fish: 50, test: function (s) { return (s.rebirths || 0) >= 20; } },
    { id: 'trial3',   name: '试炼全通',   desc: '通关全部 3 个试炼',         coins: 3000, exp: 500,  test: function (s) { return !!(s.trials && s.trials.ascetic && s.trials.swift && s.trials.silent); } },
    { id: 'work50',   name: '工坊主人',   desc: '工坊设施总等级达到 120',    coins: 1500, exp: 400,  test: function (s) { var n = 0; for (var k in s.workshop) n += s.workshop[k] || 0; return n >= 120; } },
    { id: 'paw100',   name: '百印收藏家', desc: '累计获得 300 个猫爪印',     coins: 5000, exp: 800,  fish: 20, test: function (s) { return (s.totalPaw || 0) >= 300; } },
    { id: 'med10',    name: '健康小卫士', desc: '累计使用 25 次营养膏',      coins: 300,  exp: 80,   test: function (s) { return (s.totalMeds || 0) >= 25; } },
    { id: 'gold20',   name: '幸运猎手',   desc: '接住 20 次金色小鱼',        coins: 250,  exp: 80,   test: function (s) { return (s.goldFish || 0) >= 20; } },
    { id: 'gold80',   name: '锦鲤体质',   desc: '接住 80 次金色小鱼',        coins: 1200, exp: 350,  fish: 10, test: function (s) { return (s.goldFish || 0) >= 80; } },
    { id: 'gear3',    name: '地牢新手',   desc: '寻获 3 件地牢装备',         coins: 200,  exp: 60,   test: function (s) { return (s.gearFound || 0) >= 3; } },
    { id: 'gear20',   name: '寻宝行家',   desc: '寻获 20 件地牢装备',        coins: 1000, exp: 300,  fish: 5,  test: function (s) { return (s.gearFound || 0) >= 20; } },
    { id: 'legend1',  name: '传说在手',   desc: '获得 1 件传说及以上装备',   coins: 1500, exp: 400,  test: function (s) { return (s.gearBest || 0) >= 5; } },
    { id: 'mastery10',name: '专精入门',   desc: '专精池总等级达到 10',       coins: 300,  exp: 80,   test: function (s) { return masteryTotalLevels(s) >= 10; } },
    { id: 'mastery40',name: '专精大师',   desc: '专精池总等级达到 40',       coins: 1500, exp: 400,  fish: 5,  test: function (s) { return masteryTotalLevels(s) >= 40; } },
    { id: 'mgr1',     name: '第一位店长', desc: '安排 1 位猫店长',           coins: 150,  exp: 40,   test: function (s) { return managerCount(s) >= 1; } },
    { id: 'mgr4',     name: '连锁店老板', desc: '安排 4 位猫店长',           coins: 600,  exp: 150,  test: function (s) { return managerCount(s) >= 4; } },
    { id: 'auto100',  name: '自动经营',   desc: '店长自动升级设施 100 次',   coins: 1000, exp: 300,  test: function (s) { return (s.autoBuy && s.autoBuy.count || 0) >= 100; } },
    { id: 'event10',  name: '旅途见闻',   desc: '完成 10 次探险事件选择',    coins: 300,  exp: 100,  test: function (s) { return (s.expedEvents || 0) >= 10; } },
    { id: 'event50',  name: '冒险家',     desc: '完成 50 次探险事件选择',    coins: 1500, exp: 400,  fish: 5,  test: function (s) { return (s.expedEvents || 0) >= 50; } },
    { id: 'dungeon3', name: '地牢探险者', desc: '完成 3 次地牢探险',         coins: 300,  exp: 80,   test: function (s) { return (s.dungeonRuns || 0) >= 3; } },
    { id: 'dungeon30',name: '地牢常客',   desc: '完成 30 次地牢探险',        coins: 2000, exp: 500,  fish: 10, test: function (s) { return (s.dungeonRuns || 0) >= 30; } },
    { id: 'quarry10', name: '矿洞新手',   desc: '玩 10 局魔法矿洞',          coins: 200,  exp: 60,   test: function (s) { return (s.totalQuarry || 0) >= 10; } },
    { id: 'quarry50', name: '矿洞达人',   desc: '玩 50 局魔法矿洞',          coins: 1000, exp: 300,  test: function (s) { return (s.totalQuarry || 0) >= 50; } },
    { id: 'quarry200',name: '矿洞纪录',   desc: '魔法矿洞单局得分达到 200',  coins: 800,  exp: 200,  test: function (s) { return (s.bestQuarry || 0) >= 200; } },
    { id: 'star1',    name: '第一颗星',   desc: '完成 1 次星尘升华',         coins: 2000, exp: 500,  fish: 10, test: function (s) { return (s.starReset || 0) >= 1; } },
    { id: 'star5',    name: '星河旅人',   desc: '完成 5 次星尘升华',         coins: 8000, exp: 2000, fish: 30, test: function (s) { return (s.starReset || 0) >= 5; } },
    { id: 'lv100',    name: '猫神降临',   desc: '达到 Lv.100',               coins: 12000, exp: 3000, fish: 80, test: function (s) { return levelInfo(s.exp).lv >= 100; } },
    { id: 'trial7',   name: '七试全通',   desc: '通关全部 7 个试炼',         coins: 6000, exp: 1200, fish: 30, test: function (s) { return !!(s.trials && s.trials.ascetic && s.trials.swift && s.trials.silent && s.trials.merchantTrial && s.trials.explorerTrial && s.trials.scholarTrial && s.trials.gourmetTrial); } },
    { id: 'relic3',   name: '旅记收藏家', desc: '收集 3 件地区遗物',         coins: 400, exp: 120, test: function (s) { return (s.relics && s.relics.length >= 3); } },
    { id: 'relic9',   name: '猫猫旅记',   desc: '集齐全部 9 件地区遗物',     coins: 3000, exp: 800, fish: 20, test: function (s) { return (s.relics && s.relics.length >= 9); } },
    { id: 'weekly3',  name: '周常达人',   desc: '累计完成 3 次周常委托',     coins: 800, exp: 200, fish: 5, test: function (s) { return (s.weeklyDone || 0) >= 3; } },
    { id: 'set1',     name: '套装收藏',   desc: '同时装备 3 件史诗及以上装备', coins: 600, exp: 150, test: function (s) { var g = s.gear || {}; var a = ['collar', 'hat', 'bell']; for (var i = 0; i < a.length; i++) { var it = g[a[i]]; if (!it || it.rarity < 4) return false; } return true; } },
    { id: 'ch10',  name: '挑战新星', desc: '猫猫挑战最高通过第 10 层', coins: 300, exp: 100, fish: 2, test: function (s) { return !!(s.challenge && s.challenge.best >= 10); } },
    { id: 'ch30',  name: '挑战达人', desc: '猫猫挑战最高通过第 30 层', coins: 1500, exp: 400, fish: 6, test: function (s) { return !!(s.challenge && s.challenge.best >= 30); } },
    { id: 'ch60',  name: '挑战大师', desc: '猫猫挑战最高通过第 60 层', coins: 6000, exp: 1200, fish: 15, test: function (s) { return !!(s.challenge && s.challenge.best >= 60); } },
    { id: 'ch100', name: '百层传说', desc: '猫猫挑战最高通过第 100 层', coins: 20000, exp: 3000, fish: 40, test: function (s) { return !!(s.challenge && s.challenge.best >= 100); } }
  ];

  var QUESTS = [
    { text: '完成一次每日签到',   target: 1, cur: function (s) { return s.lastSign ? 1 : 0; }, coins: 40, exp: 10 },
    { text: '给猫咪喂食 2 次',    target: 2, cur: function (s) { return s.totalFeeds; }, coins: 50, exp: 15 },
    { text: '抚摸猫咪 10 次',     target: 10, cur: function (s) { return s.pets; }, coins: 40, exp: 10 },
    { text: '陪猫咪玩耍 2 次',    target: 2, cur: function (s) { return s.totalPlays; }, coins: 60, exp: 20 },
    { text: '给猫咪洗一次澡',     target: 1, cur: function (s) { return s.totalBaths; }, coins: 50, exp: 15 },
    { text: '完成 1 次探险',      target: 1, cur: function (s) { return s.totalExplores; }, coins: 80, exp: 25, fish: 1 },
    { text: '玩 1 局接小鱼',      target: 1, cur: function (s) { return s.totalGames || 0; }, coins: 80, exp: 20 },
    { text: '在喵喵乐园转一次转盘', target: 1, cur: function (s) { return s.totalSpins || 0; }, coins: 60, exp: 15 },
    { text: '开启 1 次猫猫扭蛋',   target: 1, cur: function (s) { return s.totalGacha || 0; }, coins: 80, exp: 20 },
    { text: '达到 Lv.5',          target: 5, cur: function (s) { return levelInfo(s.exp).lv; }, coins: 150, exp: 0, fish: 1 },
    { text: '收集 2 只猫咪',      target: 2, cur: function (s) { return s.cats.length; }, coins: 150, exp: 40 },
    { text: '完成 5 次探险',      target: 5, cur: function (s) { return s.totalExplores; }, coins: 250, exp: 80, fish: 2 },
    { text: '给猫咪使用 1 次营养膏', target: 1, cur: function (s) { return s.totalMeds || 0; }, coins: 100, exp: 30 },
    { text: '接住 1 次金色小鱼',      target: 1, cur: function (s) { return s.goldFish || 0; }, coins: 80, exp: 20 },
    { text: '安排 1 位猫店长',        target: 1, cur: function (s) { return managerCount(s); }, coins: 150, exp: 40 },
    { text: '完成 1 次地牢探险',      target: 1, cur: function (s) { return s.dungeonRuns || 0; }, coins: 150, exp: 40 },
    { text: '寻获 1 件地牢装备',      target: 1, cur: function (s) { return s.gearFound || 0; }, coins: 150, exp: 50 },
    { text: '让专精池总等级达到 5',   target: 5, cur: function (s) { return masteryTotalLevels(s); }, coins: 250, exp: 60 },
    { text: '玩 1 局魔法矿洞',        target: 1, cur: function (s) { return s.totalQuarry || 0; }, coins: 100, exp: 30 },
    { text: '完成 1 次星尘升华',      target: 1, cur: function (s) { return s.starReset || 0; }, coins: 500, exp: 120, fish: 2 }
  ];

  /* ---------------- 放置玩法数据 ---------------- */
  var PRODUCERS = [
    { id: 'scratch',  name: '抓抓乐贩卖机', ico: '🐾', minLv: 8,  cost: 50,    growth: 1.15, out: 'coins', rate: 1,   desc: '自动卖出猫爪玩具，躺赚第一桶金' },
    { id: 'fishshop', name: '小鱼干工坊',   ico: '🐟', minLv: 10, cost: 150,   growth: 1.25, out: 'fish',  rate: 0.015, desc: '晾晒香喷喷的小鱼干，离线也有收成' },
    { id: 'cafe',     name: '猫猫咖啡屋',   ico: '☕', minLv: 8,  cost: 400,   growth: 1.15, out: 'coins', rate: 8,   desc: '客人来撸猫，顺便点一杯猫布奇诺' },
    { id: 'garden',   name: '猫薄荷园',     ico: '🌿', minLv: 12, cost: 700,   growth: 1.16, out: 'exp',   rate: 1.5, desc: '猫薄荷的香气让猫猫飞快成长' },
    { id: 'orb',      name: '招财水晶球',   ico: '🔮', minLv: 18, cost: 3500,  growth: 1.16, out: 'coins', rate: 45,  desc: '咕噜咕噜，预测今天的财运' },
    { id: 'tower',    name: '星愿许愿塔',   ico: '🌠', minLv: 25, cost: 18000, growth: 1.17, out: 'coins', rate: 260, desc: '每一颗流星都是一枚金币' },
    { id: 'hourglass',name: '时光沙漏',     ico: '⏳', minLv: 32, cost: 90000, growth: 1.18, out: 'exp',   rate: 35,  desc: '把流逝的时间酿成经验' }
  ];

  var REBIRTH_UPS = [
    { id: 'prod',        ico: '🏭', name: '星光生产线', max: 25, base: 2,  growth: 1.6,  desc: '工坊生产速度 +25%/级' },
    { id: 'coins',       ico: '🧧', name: '招财祝福',   max: 25, base: 2,  growth: 1.65, desc: '金币收益 +10%/级' },
    { id: 'exp',         ico: '📘', name: '智慧祝福',   max: 25, base: 2,  growth: 1.65, desc: '经验收益 +10%/级' },
    { id: 'offline',     ico: '🌙', name: '长夜守候',   max: 6,  base: 4,  growth: 2,    desc: '离线上限 +2 小时/级（基础 8 小时）' },
    { id: 'start',       ico: '🎁', name: '启程红包',   max: 15, base: 2,  growth: 1.5,  desc: '转生后初始金币 +150/级' },
    { id: 'startLv',     ico: '🚀', name: '轮回起点',   max: 10, base: 10, growth: 1.65, desc: '转生后从 Lv.4 开始，每级 +3 起始等级（最高 Lv.31）' },
    { id: 'aff',         ico: '💞', name: '亲密羁绊',   max: 10, base: 3,  growth: 1.8,  desc: '亲密度获取 +15%/级' },
    { id: 'autoFeed',    ico: '🍚', name: '自动喂食器', max: 1,  base: 8,  growth: 1,    desc: '饱食低于 55 时自动喂食（每 20 秒）' },
    { id: 'autoPlay',    ico: '🎾', name: '自动逗猫棒', max: 1,  base: 15, growth: 1,    desc: '心情低于 70 时自动陪玩（每 25 秒）' },
    { id: 'autoBath',    ico: '🛁', name: '自动泡泡机', max: 1,  base: 25, growth: 1,    desc: '清洁低于 60 时自动洗澡（每 40 秒）' },
    { id: 'autoExplore', ico: '🧭', name: '自动探险队', max: 1,  base: 60, growth: 1,    desc: '自动派猫去当前最高级已解锁区域探险' },
    { id: 'autoRebirth', ico: '🔄', name: '轮回法阵',   max: 1,  base: 200, growth: 1,   desc: '达到自动转生等级时自动转生（Lv.30 起，始终高于起始等级 10 级；需已转生 1 次）' }
  ];

  var TRIALS = [
    { id: 'ascetic', name: '苦行试炼', ico: '🧘', target: 12, desc: '试炼中金币收益 -50%，达到 Lv.12 即通关', rewardText: '永久金币收益 +15%' },
    { id: 'swift',   name: '疾风试炼', ico: '💨', target: 18, desc: '试炼中工坊生产 -50%，达到 Lv.18 即通关', rewardText: '永久经验收益 +15%' },
    { id: 'silent',  name: '静心试炼', ico: '🌙', target: 20, desc: '试炼中经验收益 -50%，达到 Lv.20 即通关', rewardText: '永久生产效率 +20%' },
    { id: 'merchantTrial', name: '商猫试炼', ico: '💰', lineage: 'merchant', target: 24, desc: '试炼中金币收益 -50%，达到 Lv.24 即通关', rewardText: '永久金币收益 +10%' },
    { id: 'explorerTrial', name: '探险试炼', ico: '🧭', lineage: 'explorer', target: 26, desc: '试炼中工坊生产 -40%，达到 Lv.26 即通关', rewardText: '永久小鱼干收益 +15%' },
    { id: 'scholarTrial',  name: '学者试炼', ico: '📚', lineage: 'scholar',  target: 28, desc: '试炼中金币收益 -40%，达到 Lv.28 即通关', rewardText: '永久专精经验 +15%' },
    { id: 'gourmetTrial',  name: '美食试炼', ico: '🍖', lineage: 'gourmet',  target: 28, desc: '试炼中经验收益 -40%，达到 Lv.28 即通关', rewardText: '永久探险收益 +15%' }
  ];

  var WHEEL = [
    { label: '金币 +30',  apply: function () { return '金币 +' + grantCoins(30, 30); } },
    { label: '经验 +25',  apply: function () { return '经验 +' + grantExp(25, 30); } },
    { label: '金币 +80',  apply: function () { return '金币 +' + grantCoins(80, 45); } },
    { label: '🐟 +1',     apply: function () { return '🐟 +' + grantFish(1, 30); } },
    { label: '金币 +150', apply: function () { return '金币 +' + grantCoins(150, 60); } },
    { label: '精力 +20',  apply: function () { S.energy = clamp(S.energy + 20, 0, 100); return '精力 +20'; } },
    { label: '金币 +40',  apply: function () { return '金币 +' + grantCoins(40, 30); } },
    { label: '🐟 +2',     apply: function () { return '🐟 +' + grantFish(2, 45); } }
  ];
  var WHEEL_COLORS = ['#ffd9a8', '#ffecb8', '#ffc9b0', '#ffe0d2', '#ffd9a8', '#ffecb8', '#ffc9b0', '#ffe0d2'];

  var GACHA_POOL = [
    { w: 22, run: function () { var c = gainCoins(60); return '金币 +' + c; } },
    { w: 16, run: function () { var c = gainCoins(120); return '金币 +' + c; } },
    { w: 8,  run: function () { var c = gainCoins(250); return '金币 +' + c; } },
    { w: 16, run: function () { var e = addExp(35); return '经验 +' + e; } },
    { w: 8,  run: function () { var e = addExp(90); return '经验 +' + e; } },
    { w: 10, run: function () { var f = gainFish(1); return '🐟 +' + f; } },
    { w: 4,  run: function () { var f = gainFish(3); return '🐟 +' + f; } },
    { w: 8,  run: function () { S.energy = clamp(S.energy + 25, 0, 100); return '精力 +25'; } },
    { w: 6,  run: function () { S.sat = clamp(S.sat + 15, 0, 100); S.mood = clamp(S.mood + 15, 0, 100); return '饱食心情 +15'; } },
    { w: 6,  run: function () { addAff(25); return '亲密度 +25'; } },
    { w: 8,  run: function () { addMasteryXpRandom(60); return '设施精通 XP +60'; } }
  ];

  var EVENTS = [
    { ico: '🦋', name: '蝴蝶', apply: function () { var c = gainCoins(15); var e = addExp(10); S.mood = clamp(S.mood + 8, 0, 100); return '金币 +' + c + ' 经验 +' + e + ' 心情 +8'; } },
    { ico: '🎁', name: '神秘宝箱', apply: function () { var c = gainCoins(40 + Math.floor(Math.random() * 60)); var e = addExp(15); return '金币 +' + c + ' 经验 +' + e; } },
    { ico: '🐟', name: '蹦出来的小鱼', apply: function () { var f = gainFish(1); var e = addExp(8); return '小鱼干 +' + f + ' 经验 +' + e; } },
    { ico: '💫', name: '流星', apply: function () { var e = addExp(40); return '经验 +' + e; } },
    { ico: '🌿', name: '猫薄荷', apply: function () { S.energy = clamp(S.energy + 20, 0, 100); return '精力 +20'; } },
    { ico: '🐞', name: '小瓢虫', apply: function () { var c = gainCoins(25); addAff(5); return '金币 +' + c + ' 亲密度 +5'; } }
  ];

  var EXPED_EVENTS = [
    { id: 'stray', ico: '🐈', title: '路边的小猫', text: '一只脏兮兮的小猫从纸箱后探出头，眼巴巴地看着你。', choices: [
      { text: '分它一条小鱼干（-1🐟）', key: 'share', needFish: 1 },
      { text: '蹲下打个招呼', key: 'greet' },
      { text: '悄悄绕开', key: 'ignore' }
    ] },
    { id: 'chest', ico: '📦', title: '落灰的宝箱', text: '废墟里有一个上锁的旧宝箱，锁已经有些松动。', choices: [
      { text: '试着撬开', key: 'open' },
      { text: '把整箱搬回去', key: 'carry' },
      { text: '记下位置继续走', key: 'leave' }
    ] },
    { id: 'rain', ico: '🌧️', title: '突降大雨', text: '雨点砸下来，前面的路有些泥泞。', choices: [
      { text: '冒雨赶路', key: 'run' },
      { text: '找地方躲雨', key: 'shelter' },
      { text: '原地吃点东西（-5◉）', key: 'snack', needCoins: 5 }
    ] },
    { id: 'fork', ico: '🚏', title: '岔路口', text: '路牌指向两个方向：左边飘来书香，右边隐约有金币的声音。', choices: [
      { text: '走左边（经验）', key: 'left' },
      { text: '走右边（金币）', key: 'right' },
      { text: '原地休息一下', key: 'rest' }
    ] },
    { id: 'shrine', ico: '⛩️', title: '路边小祠堂', text: '一座安静的小祠堂，供台上落着薄薄的灰。', choices: [
      { text: '献上 10 金币祈福', key: 'offer', needCoins: 10 },
      { text: '轻轻打扫一下', key: 'sweep' },
      { text: '拜一拜就离开', key: 'bow' }
    ] },
    { id: 'oldtree', ico: '🌳', title: '老树洞', zones: ['yard', 'park', 'book', 'forest'], text: '一棵老树的树洞深不见底，里面似乎藏着什么。', choices: [
      { text: '伸手进去摸一摸', key: 'reach' },
      { text: '在树下听一会儿风声', key: 'listen' },
      { text: '把树洞记在心里', key: 'mark' }
    ] },
    { id: 'moonwell', ico: '🌕', title: '月光井', zones: ['forest', 'ruins'], text: '井水映着月亮，水面浮着细碎的星光。', choices: [
      { text: '投入 20 金币许愿', key: 'wish', needCoins: 20 },
      { text: '捧一口井水喝', key: 'drink' },
      { text: '静静看一会儿月亮', key: 'leave' }
    ] },
    { id: 'traveler', ico: '🧙', title: '神秘旅人', zones: ['dock', 'crypt', 'dragon', 'ruins'], text: '一位披着斗篷的旅人向你打听路，也愿意交换些东西。', choices: [
      { text: '用 3 条小鱼干换情报', key: 'trade', needFish: 3 },
      { text: '为旅人指路', key: 'guide' },
      { text: '点头告别', key: 'wave' }
    ] }
  ];

  function goldBuffMs() { return (S && S.upgrades && S.upgrades.charm) ? 45000 : 30000; }
  var GOLD_FISH = {
    ico: '🌟', name: '金色小鱼干',
    apply: function () {
      S.goldFish = (S.goldFish || 0) + 1;
      bump('gold');
      var ps = prodPerSec();
      var windC = addCoinsRaw(Math.round(ps.coins * 120));
      var windE = addExpRaw(Math.round(ps.exp * 120));
      var windTxt = (windC || windE) ? ' + 当前 2 分钟产量 ◉' + fmtNum(windC) + ' ✨' + fmtNum(windE) : '';
      var buffMs = goldBuffMs(), buffSec = Math.round(buffMs / 1000);
      if (Math.random() < 0.5) { goldProdUntil = Date.now() + buffMs; return '生产狂热：工坊产出 ×2（' + buffSec + ' 秒）' + windTxt + '！'; }
      goldPetUntil = Date.now() + buffMs; return '互动狂欢：抚摸收益 ×2（' + buffSec + ' 秒）' + windTxt + '！';
    }
  };

  var AFF_TIERS = [0, 40, 120, 300, 650, 1200, 2000, 3200, 5000, 8000];

  /* ---------------- v1.8 扩展数据 ---------------- */
  var RELICS = [
    { id: 'r_yard', zone: 'yard', name: '蝴蝶发夹', ico: '🦋', desc: '金币收益 +4%', bonus: { coins: 0.04 } },
    { id: 'r_park', zone: 'park', name: '三叶草徽章', ico: '🍀', desc: '经验收益 +4%', bonus: { exp: 0.04 } },
    { id: 'r_book', zone: 'book', name: '旧书签', ico: '🔖', desc: '专精经验 +8%', bonus: { mastery: 0.08 } },
    { id: 'r_cellar', zone: 'cellar', name: '地窖钥匙', ico: '🗝️', desc: '探险金币 +8%', bonus: { explore: 0.08 } },
    { id: 'r_dock', zone: 'dock', name: '船锚吊坠', ico: '⚓', desc: '小鱼干收益 +5%', bonus: { fish: 0.05 } },
    { id: 'r_crypt', zone: 'crypt', name: '幽影提灯', ico: '🏮', desc: '离线上限 +1 小时', bonus: { offline: 1 } },
    { id: 'r_forest', zone: 'forest', name: '月光露珠', ico: '🌙', desc: '遇猫概率 +10%', bonus: { catChance: 0.10 } },
    { id: 'r_dragon', zone: 'dragon', name: '龙鳞护符', ico: '🐉', desc: '装备掉率 +10%', bonus: { gearChance: 0.10 } },
    { id: 'r_ruins', zone: 'ruins', name: '云端羽毛', ico: '☁️', desc: '所有收益 +5%', bonus: { coins: 0.05, exp: 0.05, fish: 0.05 } }
  ];

  var CAT_SKILLS = {
    orange:   { ico: '💰', name: '招财', desc: '抚摸获得的金币 +50%，金币收益 +3%', petCoin: 0.5, coins: 0.03 },
    shorthair:{ ico: '📖', name: '专注', desc: '工坊经验产出 +8%', exp: 0.08 },
    cream:    { ico: '🌙', name: '好梦', desc: '离线上限 +1 小时', offline: 1 },
    charcoal: { ico: '🛡️', name: '守护', desc: '健康低于 50 时产出惩罚减半', guard: true },
    snow:     { ico: '🍀', name: '幸运', desc: '探险遇见新猫概率 +15%', catChance: 0.15 },
    calico:   { ico: '🎣', name: '捕鱼', desc: '小鱼干收益 +6%', fish: 0.06 },
    siamese:  { ico: '🧠', name: '博学', desc: '专精经验获取 +15%', mastery: 0.15 },
    ragdoll:  { ico: '🤝', name: '亲和', desc: '担任店长时设施加成 +5%', manager: 0.05 },
    blue:     { ico: '💞', name: '黏人', desc: '亲密度获取 +10%', aff: 0.10 },
    gold:     { ico: '🪙', name: '聚财', desc: '金币收益 +6%', coins: 0.06 },
    starry:   { ico: '🧭', name: '远行', desc: '探险奖励 +10%', explore: 0.10 },
    ghost:    { ico: '🌌', name: '夜行', desc: '睡觉精力恢复 +15%', sleep: 0.15 },
    qilin:    { ico: '🐉', name: '祥瑞', desc: '金币、经验、小鱼干收益 +5%', coins: 0.05, exp: 0.05, fish: 0.05 }
  };

  var GEAR_AFFIXES = [
    { id: 'coins',   name: '招财铭文', stat: 'coins',   label: '金币收益',      min: 0.02, max: 0.05, pct: true },
    { id: 'exp',     name: '慧光铭文', stat: 'exp',     label: '经验收益',      min: 0.02, max: 0.05, pct: true },
    { id: 'fish',    name: '泉涌铭文', stat: 'fish',    label: '小鱼干收益',    min: 0.02, max: 0.05, pct: true },
    { id: 'explore', name: '远行铭文', stat: 'explore', label: '探险奖励',      min: 0.03, max: 0.08, pct: true },
    { id: 'mastery', name: '悟道铭文', stat: 'mastery', label: '专精经验',      min: 0.05, max: 0.12, pct: true },
    { id: 'offline', name: '守夜铭文', stat: 'offline', label: '离线上限(小时)', min: 0.5,  max: 1.5,  pct: false }
  ];

  var SIGN_REWARDS = [
    { coins: 50,  exp: 10, fish: 0 },
    { coins: 70,  exp: 15, fish: 0 },
    { coins: 100, exp: 20, fish: 1 },
    { coins: 140, exp: 30, fish: 0 },
    { coins: 200, exp: 45, fish: 1 },
    { coins: 280, exp: 60, fish: 2 },
    { coins: 420, exp: 100, fish: 4 }
  ];

  var WEEKLY_POOL = [
    { type: 'feed',     target: 25,  text: '本周喂食 25 次',          coins: 180, exp: 50,  fish: 0 },
    { type: 'play',     target: 30,  text: '本周陪猫咪玩耍 30 次',    coins: 200, exp: 60,  fish: 0 },
    { type: 'pet',      target: 300, text: '本周抚摸猫咪 300 次',     coins: 180, exp: 50,  fish: 0 },
    { type: 'bath',     target: 15,  text: '本周给猫咪洗澡 15 次',    coins: 180, exp: 50,  fish: 0 },
    { type: 'explore',  target: 10,  text: '本周完成 10 次探险',      coins: 260, exp: 90,  fish: 2 },
    { type: 'dungeon',  target: 3,   text: '本周完成 3 次地牢探险',   coins: 300, exp: 110, fish: 2 },
    { type: 'work',     target: 25,  text: '本周手动升级设施 25 次',  coins: 300, exp: 100, fish: 0 },
    { type: 'game',     target: 15,  text: '本周玩 15 局接小鱼',      coins: 240, exp: 80,  fish: 1 },
    { type: 'quarry',   target: 8,   text: '本周玩 8 局魔法矿洞',     coins: 240, exp: 80,  fish: 1 },
    { type: 'event',    target: 15,  text: '本周抓住 15 次随机惊喜',  coins: 220, exp: 70,  fish: 0 },
    { type: 'gold',     target: 5,   text: '本周接住 5 次金色小鱼',   coins: 220, exp: 70,  fish: 1 },
    { type: 'combo',    target: 10,  text: '本周达成 10 次连击奖励',  coins: 220, exp: 70,  fish: 0 },
    { type: 'gacha',    target: 8,   text: '本周扭蛋 8 次',           coins: 240, exp: 80,  fish: 0 },
    { type: 'spin',     target: 8,   text: '本周转盘 8 次',           coins: 200, exp: 60,  fish: 0 },
    { type: 'medicine', target: 5,   text: '本周使用 5 次营养膏',     coins: 220, exp: 70,  fish: 0 }
  ];

  /* ---------------- 版本更新日志 ---------------- */
  var GAME_VERSION = 'v1.28';
  var VERSION_LOG = [
    { version: 'v1.28', date: '2026-12-17', title: '冒险体验优化：地点优先与自动选择祝福', changes: [
      '探险页将「指派猫猫 / 路线 / 小队」收成紧凑的「出发准备」摘要，默认折叠；进入冒险首屏即可看到目的地列表，点「更改」再展开配置。',
      '挑战祝福选择卡移到挑战页顶部并整行显示；出现祝福时自动滚动到选择卡，不再需要下滑。',
      '商店新增永久道具「祝福罗盘」（1800 金币起，随稳定产量定价）：购买后解锁自动选择祝福开关，转生后保留。',
      '开启自动选择后，出现祝福会自动挑选当前最合适的一项（承伤压力高时优先铁壁/强健/回春，压力较低时优先利爪/迅捷），可随时在挑战页关闭。',
      '未购买时挑战页会显示锁定开关；关闭自动后仍保留 15 秒未选择自动随机选择。'
    ] },
    { version: 'v1.26', date: '2026-12-17', title: '小屋界面重构：五维圆环、房间热点与底部抽屉', changes: [
      '小屋顶部改为紧凑的等级/亲密度标题行 + 五个圆形状态环，五维数值收进详情抽屉。',
      '房间里新增互动热点：点食盆喂食、点玩具玩耍、点浴缸洗澡、点猫窝睡觉；底部快捷操作栏继续保留。',
      '新增「小屋详情」底部抽屉，包含照料、状态、日记、布置、今日五个子页；签到、在线礼盒、接小鱼收进「今日」。',
      '下一步建议和完整状态条移入「照料」页，抽屉收起后不占用首屏空间。',
      '布置页列出已拥有装饰和拖动说明，装饰仍可长按拖动。'
    ] },
    { version: 'v1.25.2', date: '2026-12-17', title: '冒险 UI 修复：远征卡片收起与选项换行', changes: [
      '远征完成、撤离或失败后，不再保留占位的大卡片，立即恢复下方地点选择空间。',
      '远征路线、祝福、事件、营地和路线选择按钮改为整行自适应高度，长文字自动换行，不再重叠或溢出。'
    ] },
    { version: 'v1.25.1', date: '2026-12-17', title: '工坊解锁修复：设施不再提前解锁', changes: [
      '工坊设施现在必须先解锁「喵喵工坊」（Lv.8）才会解锁；工坊子页在解锁前保持锁定。',
      '抓抓乐贩卖机调整为 Lv.8 解锁，小鱼干工坊调整为 Lv.10 解锁，避免工坊刚解锁时设施已经提前可用。',
      '购买工坊设施的接口增加工坊解锁校验，不再只检查玩家等级。'
    ] },
    { version: 'v1.25', date: '2026-12-17', title: '战斗重构：三猫小队、能量终极与首领破韧', changes: [
      '猫猫挑战改为三猫小队（主猫 + 最多 2 只支援猫，不足 3 只时自动补位）；猫猫按速度依次行动，分为前排/中排/后排。',
      '每只猫拥有能量条，能量满 100 后可释放职业终极：战士高额伤害、治疗恢复体力、探险减伤、学者增伤、招财回复并得金币。',
      '默认自动战斗，满能量自动释放终极；可一键切换为手动战斗，在关键时刻点击队员的「释放终极」。',
      '敌人会提前显示下一步意图；每 10 层首领拥有弱点和韧性条，用对应职业攻击可更快破韧，破韧后眩晕 2 回合。',
      '原强攻/均衡/坚守战术、三种通用技能、猫猫主动技能、挑战祝福、支援猫加成和首领机制全部保留。'
    ] },
    { version: 'v1.24', date: '2026-12-17', title: '冒险重构：远征路线图与局内祝福', changes: [
      '探险页新增「远征」肉鸽路线玩法：每局 6 层（5 次路线选择 + 最终首领），路线节点包含战斗、精英、事件、营地和宝箱。',
      '每支远征队由队长 + 最多 2 只支援猫组成（共 3 只），职业会影响事件判定、体力、战力和奖励；装备、转生与工坊战力继续生效。',
      '战斗节点复用猫猫挑战的公式自动结算；击败精英/首领会掉落装备；获胜后有概率三选一获得局内祝福（利爪/强健/铁壁/迅捷/回春）。',
      '远征失败或提前撤离会保留 50% 资源；成功通关会记录区域通关次数并写入猫猫日记。',
      '原有限时探险保留为「一键派遣」放置模式，支持离线计时；远征进行中不能同时一键派遣。'
    ] },
    { version: 'v1.23', date: '2026-12-16', title: '体验修复：祝福自动选择、装饰拖动与工坊按钮刷新', changes: [
      '挑战祝福 15 秒未选择会自动随机选择，并显示倒计时。',
      '房间装饰支持长按拖动调整位置，位置随存档保存。',
      '工坊升级按钮会随金币变化即时刷新可点击状态，无需切换界面。',
      '新建存档改为先填写名字并选择猫咪类型，点击「确认并开始」后才创建。',
      '任务红点可直接点击定位：自动切到成就页并滚动到可领取按钮；任务页顶部新增可领取快捷入口。'
    ] },
    { version: 'v1.22.1', date: '2026-12-16', title: '商店定价修复：停止价格膨胀', changes: [
      '商店道具与装饰的定价改用稳定产量，排除每日/每周专注、招财羁绊、健康波动和金色小鱼等加成，价格不再反复上涨。',
      '装饰不再保留历史最高价，临时加成结束后价格会回落；转生后按新的当前产量重新定价。',
      '整体缩短商店回本秒数：金币道具和鱼干道具约 15–150 秒，金币兑换小鱼干从 300 秒降到 180 秒。',
      '保留动态定价与高价值物品，商店不会在中期被一次性买空。'
    ] },
    { version: 'v1.22', date: '2026-12-16', title: '核心玩法扩展：猫猫职业、猫咖营业与肉鸽挑战', changes: [
      '13 只猫咪加入职业定位（招财/战士/探险/治疗/学者）、同职业羁绊与主动技能；亲密度 Lv.2 解锁主动技能与猫咪故事。',
      '猫猫挑战每 5 层三选一肉鸽祝福，祝福保留至本轮转生结束（最多 12 个）；新增挑战周榜、好友挑战名片与本地好友榜。',
      '新增每日一次的猫咖营业：3 种主题，主猫职业匹配 +20%，装饰越多收益越高（最高 +50%），并记录猫猫日记。',
      '新增 5 章主线章节与奖励；猫猫故事成为可领取支线任务。',
      '离线归来生成猫猫日记，可在任务页查看最近记录。',
      '每日灵感三选一（金币/经验/小鱼干专注 +10%）；本周专注三选一（工坊/探险/挑战）；选择后当周期内锁定。',
      '探险可挑选稳妥/均衡/冒险路线，并指派最多 2 只空闲猫加入探险小队；同职业额外加成。',
      '新增挑战名片分享码与本地好友榜；设置、任务、工坊、挑战与探险页同步更新。'
    ] },
    { version: 'v1.21', date: '2026-12-16', title: '长线目标、Boss 机制与体验完善', changes: [
      '自动猫爪满级后的视觉与粒子反馈节流为每 2.5 秒最多一次，点击、金币、经验与离线结算数量不变。',
      'TapTap 云存档支持自动同步（每分钟最多一次）、云端较新提示与手动恢复；设置中可开关自动云同步，并补充关键行为埋点。',
      '离开 7 天以上新增可领取「回归礼盒」；存档管理新增本地快照，导入文件前显示等级/爪印/猫咪数量预览。',
      '猫猫挑战首领新增狂暴、再生、铁甲、蓄力四种机制；新增最多 2 只支援猫（提升战力、体力与探险收益）和推荐层数估算。',
      '装备背包新增锁定、稀有度筛选、低稀有度批量分解，以及 3 套配装方案保存与切换。',
      '工坊新增每日订单：交付金币、小鱼干或装备粉尘，换取其他资源；每日 0 点刷新。',
      '任务页新增月度赛季目标与奖励；首页新增「下一步」建议条，可直接跳转对应玩法。',
      '新增 13 只猫咪的图鉴故事、图鉴收集奖励与 4 件新装饰。',
      '调试模式支持 ?seed= 固定随机数，便于复现随机事件。'
    ] },
    { version: 'v1.20', date: '2026-12-15', title: 'P0 体验优化：导航精简、方针兑换与 TapTap 接入', changes: [
      '底部导航精简为 5 个标签：小屋 / 经营（工坊、商店、转生、乐园）/ 冒险（探险、挑战）/ 任务 / 图鉴。',
      '新增猫屋方针（均衡 / 经营 / 探险 / 挑战），提供不同收益偏重与代价；切换后 5 分钟内不能再次切换。',
      '商店新增可重复兑换：5 小鱼干换 25 装备粉尘；金币可换小鱼干（价格随当前金币产出变化）。',
      '离开 24 小时以上可获回归补给（1 / 3 / 7 天分别额外 1 / 3 / 6 小时产量）；离线报告支持今日不再弹出，设置中可开启离线自动处理探险事件。',
      '任务和成就支持一键领取；设置新增反馈与诊断面板，可复制版本、进度与最近事件。',
      '接入 TapTap H5 平台能力：Android / iOS 使用 TapDB 上报关键事件（PC H5 自动降级）；TapTap 容器内支持云存档上传与恢复，普通浏览器保持本地存档。',
      '新增多标签页写入锁与导出备份提醒，降低多开和长期未备份导致的丢档风险。'
    ] },
    { version: 'v1.19', date: '2026-12-15', title: '挑战曲线优化与离线银行', changes: [
      '猫猫挑战 50 层后怪物 HP 成长从 1.18× 放缓到 1.15×、攻击成长从 1.06× 放缓到 1.04×，避免中期出现无解硬墙。',
      '星尘祭坛新增「挑战体魄」（挑战体力 +12%/级）与「破魔利爪」（挑战伤害 +10%/级）；每通过 25 层额外获得星尘。',
      '离线超出基础上限的时间按 25% 进入「离线银行」，最多额外累积 7 天；工坊显示离线收益预览，归来报告列出离线银行收益。'
    ] },
    { version: 'v1.18', date: '2026-12-15', title: '自动猫爪升级费用递增', changes: [
      '自动猫爪解锁仍为 500 金币，之后每级费用递增：Lv.2 750、Lv.3 1,100、Lv.4 1,700、Lv.5 2,500……Lv.10 19,000（升满共 56,550 金币）。',
      '升级价格只随自动猫爪自身等级变化，仍然不随玩家等级或工坊产出上涨。'
    ] },
    { version: 'v1.17', date: '2026-12-15', title: '自动猫爪可升级', changes: [
      '自动猫爪可升级到 Lv.10：每级缩短自动点击间隔，从 6 秒缩短到约 0.41 秒，高等级每秒可以点击多次（间隔可低于 1 秒）。',
      '每次自动点击固定产出 ◉2 金币、✨1 经验与少量心情/亲密度，不受收益倍率影响；金币和经验只支撑前期，中后期可忽略。',
      '自动猫爪所有等级均为固定的 500 金币升级，不随玩家等级或工坊产出涨价；转生后重新解锁和升级。'
    ] },
    { version: 'v1.16', date: '2026-12-15', title: '自动猫爪定位调整', changes: [
      '自动猫爪改为固定 500 金币，不再随等级或工坊产出涨价；转生后重新购买即可在新一轮前期使用。',
      '自动猫爪每 6 秒只增加少量心情与亲密度，不再提供金币、经验或连击奖励，离线同样只累计这些基础收益；越到后期存在感越低。'
    ] },
    { version: 'v1.15', date: '2026-12-15', title: '等级无上限、起始等级强化、怪物固定攻击与自动猫爪', changes: [
      '等级不再有上限：取消转生等级上限与经验封顶，等级可以持续提升，旧存档等级原样保留。',
      '新增转生强化「轮回起点」：每级让转生后的起始等级 +3（最高 Lv.31）；试炼仍从 Lv.1 开始；自动转生会等到比起始等级高 10 级（至少 Lv.30）再触发。',
      '猫猫挑战的怪物改为按层数递增的固定攻击力，不再按猫猫体力百分比计算；高等级怪物可以一击击倒等级不足的猫猫，界面会提示秒杀风险。',
      '工坊新增「自动猫爪」升级：每 6 秒自动抚摸猫猫一次，离线也会累计心情、亲密度与经验。',
      '修复转生和工坊页面在点击升级后滚动位置跳回顶部的问题。'
    ] },
    { version: 'v1.14', date: '2026-12-15', title: '探险指派、自动化开关与界面精简', changes: [
      '小屋互动按钮现在明确显示金币变化（◉−5 / ◉+3 / ◉−2），并补充了按钮说明。',
      '探险可以指派任意已拥有的猫咪；派空闲猫咪出门时，陪伴猫会留在小屋继续互动、挑战和接小鱼。',
      '转生强化的五种自动效果（自动喂食、陪玩、洗澡、探险、转生）可在「转生 → 强化」中单独开关。',
      '转生界面拆分为「转生 / 试炼 / 强化 / 星辰」四个子页，减少单页元素。',
      '修复自动睡醒时的浮点误差：精力达到 99 时会稳定醒来并自动补满。'
    ] },
    { version: 'v1.13', date: '2026-12-15', title: '挑战策略化与节奏调整', changes: [
      '猫猫挑战新增「强攻 / 均衡 / 坚守」战术、猫猫体力与怪物攻击；三种主动技能（猫爪猛击、呼噜疗愈、专注凝视）带冷却，可手动释放。',
      '挑战界面显示战力构成、预计击杀时间与预计存活时间，并给出战术建议；装备现在直接提供战力增伤与减伤。',
      '升级曲线整体放缓；等级上限改为随转生提升：首次 Lv.20，每次转生上限 +15，最高 Lv.100；不转生无法继续升级。',
      '解锁等级整体后移：探险 Lv.3、接小鱼 Lv.4、商店 Lv.5、图鉴 Lv.6、工坊 Lv.8、乐园 Lv.10、挑战 Lv.14。',
      '旧存档会自动保留当前等级，不会因新上限规则降级。'
    ] },
    { version: 'v1.12', date: '2026-12-15', title: '商店定价改革与高价值物品', changes: [
      '商店永久道具改为动态定价：价格随当前工坊产出上涨，不再在中期被一次买空。',
      '房间装饰按历史最高产出计价，转生后也不会重新变便宜；商店底部每 5 秒刷新价格。',
      '新增 6 种高价值道具：黄金存钱罐、猫薄荷温室、大师工坊、星空观测台、月光鱼池、猫王皇冠。',
      '新增 4 件高价值装饰：行星仪、向日葵花圃、猫王宝座、钻石猫窝；商店增加定价说明。'
    ] },
    { version: 'v1.11.1', date: '2026-12-15', title: '图鉴与装备界面拆分', changes: [
      '图鉴页拆分为「猫咪 / 装备 / 背包」三个子页，装备和背包不再把猫猫列表挤出屏幕。',
      '修复 7 个底部标签在窄屏下换行、装备栏和重铸按钮横向溢出的问题。',
      '装备栏改为自适应三列，重铸按钮与属性文字自动换行；地区遗物改为两列卡片；提高稀有度文字对比度。',
      '背包为空时增加空状态提示；装备与背包子页会显示已装备数量、粉尘、遗物与背包容量。'
    ] },
    { version: 'v1.11', date: '2026-12-15', title: '数值再平衡与猫猫挑战', changes: [
      '领取类奖励取消「按当前产量额外加成」：每日任务、本轮目标、周常、签到、转盘、在线礼盒、成长目标、小游戏与矿洞恢复为字面奖励（仍受正常收益倍率影响）。',
      '工坊每 10 级产量加成从翻倍 / +60% 调整为 +50%，中后期产出增长明显放缓。',
      '新增「⚔️ 猫猫挑战」标签页（Lv.10 解锁）：猫猫自动攻击越来越强的怪物，最高层数永久记录；战力来自工坊产出、等级、转生、专精、装备与遗物等全部加成。',
      '每击败 1 层奖励随机设施精通 XP，每 10 层掉落一件装备；新增挑战成就（10 / 30 / 60 / 100 层）。'
    ] },
    { version: 'v1.10', date: '2026-12-15', title: '装饰互动与成就优化', changes: [
      '转生界面只保留一个转生按钮，选择血统后在原处即可确认转生。',
      '可领取的成就自动置顶，并在「成就」标签上显示小红点提示。',
      '商店新增 9 种中后期道具：循环饮水机、猫抓板、猫薄荷香薰、扫毛机器人、拍立得相机、幸运御守、生态鱼缸、星空投影仪、常备维生素。',
      '房间新增 12 件装饰，价格覆盖中后期；所有房间装饰都可以点击互动，有专属动画、台词、粒子和猫猫反应。'
    ] },
    { version: 'v1.9.1', date: '2026-12-15', title: '成就奖励校正', changes: [
      '成就领取奖励恢复为字面数值，只受正常收益倍率影响，不再额外叠加 60 秒当前产量。',
      '修复领取成就可以一次性获得大量金币、经验和小鱼干，明显缩短游戏进程的问题。'
    ] },
    { version: 'v1.9', date: '2026-12-15', title: '版本日志上线', changes: [
      '设置页新增「版本更新日志」入口，可随时查看 v1.0 到 v1.9 的全部更新内容。',
      '游戏内版本号升级为 v1.9，与版本日志保持同步。',
      '版本日志数据内置于游戏，离线 H5 和 Android 内测包都可以打开查看。'
    ] },
    { version: 'v1.8', date: '2026-12-15', title: '长线体验大修', changes: [
      '等级上限提升至 Lv.100，30 级后采用新的成长曲线；旧存档自动迁移并保留当前等级，修复 Lv.80 成就不可达成的问题。',
      '调整经验、小鱼干与专精数值；每日任务、签到、转盘、礼盒、小游戏等奖励改为按当前产量缩放。',
      '新增自动睡觉与自动醒来；离线时自动喂食、陪玩、洗澡、店长自动升级、自动探险和自动转生都会补结算。',
      '探险事件不再丢失：离线归来会补发事件卡，处理完再结算；新增老树洞、月光井、神秘旅人事件。',
      '新增「欢迎回来」离线汇总弹窗；小屋礼盒改为离线也累计、可一键领取。',
      '存档新增自动备份与损坏恢复、完整字段校验、导入时选择存档位和覆盖确认；转生与试炼重置增加二次确认。',
      '新增每周委托、7 天签到日历、本轮目标、4 个血统专属试炼与成就进度显示。',
      '装备新增 6 种铭文、18 格背包、分解粉尘、重铸与三件套加成；新增 9 件地区遗物、13 只猫的专属技能与遇猫保底。',
      '金色小鱼额外给予当前 2 分钟产量；工坊刷新优化为 15 秒且不打断店长选择，修正离线时长显示。'
    ] },
    { version: 'v1.7', date: '2026-12-14', title: '金色小鱼与放置深度', changes: [
      '新增「金色小鱼」随机惊喜：点击后获得 30 秒生产或互动双倍效果。',
      '新增店长猫与自动升级策略，可切换稳健 / 均衡 / 激进。',
      '探险新增三选一事件卡、3 个地牢区域与六档稀有度猫猫装备，获得更强装备会自动替换，较弱装备自动分解。',
      '工坊新增设施专精与专精池检查点，每项设施专精最高 25 级。',
      '新增血统选择与第二层转生「星尘祭坛」，以及更多试炼和永久强化。',
      '新增 15 秒「魔法猫爪矿洞」小游戏。',
      '每日任务与成就门槛整体上调，新增 20+ 长线成就与 7 条目标链。',
      '更新 10 张商店截图，Android 内测包升级至 1.7.0。'
    ] },
    { version: 'v1.6', date: '2026-12-14', title: '互动、命名与提前召回', changes: [
      '点击猫咪新增 3 种互动动画，并按粘人 / 高冷 / 贪吃 / 好奇 / 懒散的性格显示不同台词。',
      '新游戏可给猫咪起名，游戏中可在设置或双击名字花 100 金币改名。',
      '设置页的「存档管理」改为单独入口，不再平铺存档卡片。',
      '探险可提前召回，按已用时间比例结算奖励，但提前回来不会遇到新猫咪。',
      '新增健康值、5 种随机性格与亲密度阶段显示；商店新增营养膏和性格饼干。',
      '补充对应的每日任务、成就与成长目标。',
      '更新 8 张截图，Android 内测包升级至 1.6.0。'
    ] },
    { version: 'v1.5', date: '2026-12-14', title: '睡眠进度与初始猫咪', changes: [
      '睡觉时显示精力恢复进度、预计睡饱时间与恢复速度。',
      '新游戏可选择初始猫咪：橘猫或美短。',
      '功能按等级逐步解锁：探险 Lv.2、接小鱼 / 商店 Lv.3、图鉴 Lv.4、工坊 Lv.5、乐园 Lv.6。',
      '清理「向数十小时」等时长文案，更新新手指引与解锁提示。',
      '更新 7 张截图，Android 内测包升级至 1.5.0。'
    ] },
    { version: 'v1.4', date: '2026-12-14', title: '入口、存档与设置', changes: [
      '修复转生页永久强化缺少图标的问题，补齐图标并修复 undefined 文案。',
      '新增入口界面、3 个存档位与独立存档管理，支持导出、复制、下载和导入存档。',
      '新增设置界面：背景音乐 / 音效开关与音量、4 套浅色主题、3 档动画效果。',
      '新增 6 步新手指引，新存档自动弹出，可跳过或重新观看。',
      '首次发布 TapTap H5 页面，并打包首个签名 Android 内测包（1.4.0 / versionCode 6）。'
    ] },
    { version: 'v1.3', date: '2026-12-14', title: '工坊、转生与试炼', changes: [
      '新增「喵喵工坊」挂机生产设施，7 种设施自动产出金币、经验和小鱼干。',
      '新增转生与 11 项永久强化（猫爪印商店），包含启程红包、离线延长、自动照料等。',
      '新增转生后解锁的 3 个试炼关卡：苦行、疾风、静心。',
      '新增离线产出，以及自动喂食、陪玩、洗澡、探险和转生。',
      '参考《Antimatter Dimensions》《Trimps》《Revolution Idle》《土拨鼠人生》设计长期放置循环。'
    ] },
    { version: 'v1.2', date: '2026-12-14', title: '上瘾循环与喵喵乐园', changes: [
      '新增在线礼盒：在线满 3 分钟可领 1 个，每日最多 10 个，奖励逐次递增。',
      '新增抚摸连击：2.5 秒内连续抚摸累积连击，25 / 50 连击触发额外奖励。',
      '新增「喵喵乐园」标签页：幸运转盘与猫猫扭蛋，支持免费券、十连和每 10 抽保底。',
      '新增随机惊喜事件：蝴蝶、宝箱、小鱼、流星等可点击目标。',
      '新增 12 步成长目标链与可重复购买道具；调低小游戏精力消耗，优化前期循环。'
    ] },
    { version: 'v1.1', date: '2026-12-14', title: '探险与图鉴', changes: [
      '新增探险系统：6 个地图依次解锁（后院到云端遗迹），可偶遇新猫咪，离线也会计时。',
      '新增猫咪图鉴：12 只猫咪，按稀有度划分，收集后提供永久收益加成。',
      '新增每日任务（每天 3 个）与 23 个长期成就。',
      '新增商店和 10 个永久升级、10 件房间装饰。',
      '新增 20 秒 Canvas「接小鱼」小游戏。',
      '等级上限提升至 60 级，新增 4 个成长阶段并重做数值平衡。'
    ] },
    { version: 'v1.0', date: '2026-11-24', title: '首次发布', changes: [
      '《咪咪小屋》在 TapTap 首次发布：饱食、心情、清洁、精力四项状态随时间衰减。',
      '支持喂食、玩耍、洗澡、睡觉和抚摸互动，每日签到领取金币。',
      '经验升级与幼猫 → 少年猫 → 成猫成长阶段。',
      '本地存档、离线最多 8 小时结算、夜间模式、气泡台词、飘字与粒子特效。',
      '纯前端 H5、零依赖；创建 TapTap 游戏、上传 H5 包并绑定主包位。'
    ] }
  ];

  /* ---------------- 状态 ---------------- */
  var S = null;
  var dirty = true;
  var sleeping = false;
  var lastPetAt = 0;
  var lastAutoPetAt = 0;
  var lastAutoPetFxAt = 0;
  var lastCloudAutoAt = 0, cloudSyncing = false, cloudNewerDetected = false, cloudConflictChecked = false, lastLocalSaveAt = 0, lastCloudStatusText = '';
  var gearFilter = 'all';
  var petCombo = 0;
  var petReactTimer = 0;
  var bubbleTimer = 0;
  var currentTab = 'home';
  var decoKey = '';
  var suppressDecoClickUntil = 0;
  var onlineSec = 0;
  var comboCount = 0;
  var comboLastAt = 0;
  var gachaLog = [];
  var wheelRot = 0;
  var wheelResultText = '';
  var spinning = false;
  var eventNext = 0;
  var goldProdUntil = 0, goldPetUntil = 0;
  var lastAutoManage = 0, starConfirmUntil = 0;
  var pendingRebirthUntil = 0, pendingTrialId = '', pendingTrialUntil = 0, pendingAbandonUntil = 0, pendingImportUntil = 0;
  var offlineReportData = null;
  var quarryGame = { active: false, score: 0, combo: 0, lastHit: 0, timeLeft: 0, timer: 0, lastSpawn: 0, cells: [] };
  var eventEl = null;
  var activeFunSeg = 'work';
  var activeAdvSeg = 'explore';
  var expedPickerOpen = false;
  var activeRebSeg = 'main';
  var autoT = { feed: 0, play: 0, bath: 0, explore: 0 };
  var activeSlot = -1;
  var gameStarted = false;
  var SET = null;
  var EVENTS_KEY = 'meow_house_events_v1';
  var UID_KEY = 'meow_house_uid_v1';
  var LOCK_KEY = 'meow_house_tab_lock_v1';
  var TAB_ID = 'tab_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  var tabLockOwner = false;
  var pendingCloudRestoreUntil = 0;
  var tapdbReady = false, tapdbInitStarted = false, tapdbQueue = [];
  function tapHost() { try { return (typeof window !== 'undefined' && window.tap) ? window.tap : null; } catch (e) { return null; } }
  function localUid() {
    try {
      var u = localStorage.getItem(UID_KEY);
      if (!u) { u = 'mh_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10); localStorage.setItem(UID_KEY, u); }
      return u;
    } catch (e) { return 'mh_local'; }
  }
  function tapdbManager() {
    try {
      var t = tapHost();
      if (t && typeof t.getTapDBDataAnalysisManager === 'function') return t.getTapDBDataAnalysisManager();
    } catch (e) {}
    return null;
  }
  function localEvents() {
    try { var a = JSON.parse(localStorage.getItem(EVENTS_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; }
  }
  function flushTapQueue() {
    var mgr = tapdbManager();
    if (!mgr || !tapdbReady) return;
    while (tapdbQueue.length) {
      var q = tapdbQueue.shift();
      try { mgr.logEvent({ eventName: q.n, properties: q.p || {} }); } catch (e) {}
    }
  }
  function initAnalytics() {
    if (tapdbInitStarted) return;
    var mgr = tapdbManager();
    if (!mgr) return;
    tapdbInitStarted = true;
    try {
      mgr.initialize({
        channel: 'taptap_h5', gameVersion: GAME_VERSION,
        success: function () {
          tapdbReady = true;
          try { mgr.setUser({ userId: localUid(), properties: { version: GAME_VERSION } }); } catch (e) {}
          flushTapQueue();
        },
        fail: function () { tapdbInitStarted = false; }
      });
    } catch (e) { tapdbInitStarted = false; }
  }
  function trackEvent(name, props) {
    if (!name) return;
    var clean = {};
    if (props) for (var k in props) if (Object.prototype.hasOwnProperty.call(props, k)) {
      var v = props[k];
      if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') clean[k] = v;
    }
    var rec = { t: Date.now(), n: name, p: clean };
    try { var a = localEvents(); a.push(rec); if (a.length > 200) a = a.slice(-200); localStorage.setItem(EVENTS_KEY, JSON.stringify(a)); } catch (e) {}
    tapdbQueue.push(rec);
    if (tapdbQueue.length > 50) tapdbQueue.shift();
    if (tapdbReady) flushTapQueue(); else initAnalytics();
  }
  function trackOnce(key, name, props) {
    try {
      var k = 'meow_house_once_' + key;
      if (localStorage.getItem(k)) return;
      localStorage.setItem(k, '1');
    } catch (e) {}
    trackEvent(name, props);
  }
  function readTabLock() { try { return JSON.parse(localStorage.getItem(LOCK_KEY) || 'null'); } catch (e) { return null; } }
  function writeTabLock() { try { localStorage.setItem(LOCK_KEY, JSON.stringify({ id: TAB_ID, at: Date.now() })); } catch (e) {} }
  function ensureTabLockOverlay() {
    var o = $('tabLockOverlay');
    if (o) return o;
    o = document.createElement('div');
    o.className = 'overlay';
    o.id = 'tabLockOverlay';
    o.hidden = true;
    o.innerHTML = '<div class="sheet-panel"><div class="sheet-head"><b>⚠️ 游戏已在另一个标签页运行</b></div>' +
      '<div class="sheet-body"><div class="mini-note">为避免两个标签页同时写入导致存档互相覆盖，当前标签页暂不写入存档。</div>' +
      '<div class="fun-row wrap" style="margin-top:8px"><button class="btn primary small" id="tabLockTake">在此标签页继续</button></div>' +
      '<div class="mini-note">点击后会接管存档写入，另一个标签页将自动暂停写入。</div></div></div>';
    document.body.appendChild(o);
    o.addEventListener('click', function (e) { e.stopPropagation(); });
    $('tabLockTake').addEventListener('click', function () { acquireTabLock(true); trackEvent('tab_lock_takeover', {}); toast('已接管此标签页的存档写入'); });
    return o;
  }
  function showTabLockOverlay() { ensureTabLockOverlay().hidden = false; }
  function hideTabLockOverlay() { var o = $('tabLockOverlay'); if (o) o.hidden = true; }
  function acquireTabLock(force) {
    var cur = readTabLock(), now = Date.now();
    if (force || !cur || cur.id === TAB_ID || !cur.at || now - cur.at > 8000) {
      writeTabLock(); tabLockOwner = true; hideTabLockOverlay(); return true;
    }
    tabLockOwner = false; showTabLockOverlay(); return false;
  }
  function tabLockTick() {
    var cur = readTabLock(), now = Date.now();
    if (tabLockOwner) {
      if (cur && cur.id !== TAB_ID && cur.at && now - cur.at <= 8000) { tabLockOwner = false; showTabLockOverlay(); }
      else writeTabLock();
    } else if (!cur || !cur.at || now - cur.at > 8000) acquireTabLock(false);
  }
  function releaseTabLock() {
    var cur = readTabLock();
    if (tabLockOwner || (cur && cur.id === TAB_ID)) { try { localStorage.removeItem(LOCK_KEY); } catch (e) {} }
    tabLockOwner = false;
  }
  function cloudSaveManager() {
    try {
      var t = tapHost();
      if (!t || typeof t.getCloudSaveManager !== 'function' || typeof t.getFileSystemManager !== 'function') return null;
      var cloud = t.getCloudSaveManager(), fs = t.getFileSystemManager();
      if (!cloud || !fs) return null;
      var base = (t.env && t.env.USER_DATA_PATH) ? t.env.USER_DATA_PATH : 'tapfile://usr';
      return { cloud: cloud, fs: fs, base: base };
    } catch (e) { return null; }
  }
  function cloudSaveAvailable() { return !!cloudSaveManager(); }
  function cloudArchives(res) { return (res && (res.saves || res.archives || res.list)) || []; }
  function cloudFindSlot(saves, slotName) {
    for (var i = 0; i < saves.length; i++) {
      var s = saves[i] || {};
      if (s.name === slotName || s.archiveName === slotName || (s.archiveMetaData && s.archiveMetaData.name === slotName)) return s;
    }
    return null;
  }
  function cloudArchiveTime(a) {
    if (!a) return 0;
    return Number(a.lastModifiedTime || a.modifiedTime || a.updatedTime || a.updateTime || a.mtime || a.time || 0) || 0;
  }
  function cloudConflictCheck() {
    if (cloudConflictChecked || !gameStarted || activeSlot < 0) return;
    var api = cloudSaveManager();
    if (!api) return;
    cloudConflictChecked = true;
    var slotName = 'meow_slot_' + (activeSlot + 1);
    try {
      api.cloud.getArchiveList({ success: function (res) {
        var slot = cloudFindSlot(cloudArchives(res), slotName);
        var ct = cloudArchiveTime(slot);
        if (ct && ct > (lastLocalSaveAt || 0) + 10000) {
          cloudNewerDetected = true;
          lastCloudStatusText = '云端可能较新，请到设置里检查并恢复';
          toast('☁️ 发现云端存档较新，去 设置 → 存档管理 查看');
          trackEvent('cloud_conflict', { slot: activeSlot + 1 });
        }
      }, fail: function () {} });
    } catch (e) {}
  }
  function cloudAutoTick(now) {
    if (!gameStarted || activeSlot < 0) return;
    if (!SET || SET.autoCloud === false) return;
    if (!cloudSaveAvailable()) return;
    if (!cloudConflictChecked) cloudConflictCheck();
    if (cloudNewerDetected || cloudSyncing) return;
    if (now - lastCloudAutoAt < 60000) return;
    if (Date.now() < pendingCloudRestoreUntil) return;
    lastCloudAutoAt = now;
    cloudUpload(true);
  }
  function cloudUpload(silent) {
    if (!gameStarted || activeSlot < 0) return;
    if (cloudSyncing) return;
    var api = cloudSaveManager();
    if (!api) { if (!silent) toast('当前环境不支持 TapTap 云存档'); return; }
    cloudSyncing = true;
    setTimeout(function () { cloudSyncing = false; }, 12000);
    cloudNewerDetected = false;
    lastCloudStatusText = '上传中…';
    save();
    var slotName = 'meow_slot_' + (activeSlot + 1);
    var path = api.base + '/meow_house_slot_' + activeSlot + '.json';
    try {
      api.fs.writeFile({ filePath: path, data: JSON.stringify(S), encoding: 'utf8', success: function () {
        try {
          api.cloud.getArchiveList({ success: function (res) {
            var saves = cloudArchives(res), existing = cloudFindSlot(saves, slotName);
            var opts = {
              archiveMetaData: { name: slotName, summary: 'Lv.' + levelInfo(S.exp).lv + ' · ' + (S.name || '咪咪'), playtime: Math.floor(((S.totalFeeds || 0) + (S.totalPlays || 0)) * 30) },
              archiveFilePath: path,
              success: function () { cloudSyncing = false; lastCloudStatusText = '已上传 ' + new Date().toLocaleTimeString(); trackEvent('cloud_upload', { slot: activeSlot + 1, auto: !!silent }); if (!silent) toast('☁️ 云存档上传成功'); },
              fail: function () { cloudSyncing = false; lastCloudStatusText = '上传失败'; if (!silent) toast('☁️ 云存档上传失败，请稍后再试'); }
            };
            if (existing) { opts.archiveUUID = existing.uuid || existing.archiveUUID; api.cloud.updateArchive(opts); }
            else api.cloud.createArchive(opts);
          }, fail: function () { cloudSyncing = false; lastCloudStatusText = '读取云端列表失败'; if (!silent) toast('☁️ 读取云端存档列表失败'); } });
        } catch (e) { cloudSyncing = false; if (!silent) toast('☁️ 云存档初始化失败'); }
      }, fail: function () { cloudSyncing = false; lastCloudStatusText = '写入临时存档失败'; if (!silent) toast('☁️ 写入临时存档失败'); } });
    } catch (e) { cloudSyncing = false; if (!silent) toast('☁️ 当前环境不支持 TapTap 云存档'); }
  }
  function cloudRestore() {
    if (!gameStarted || activeSlot < 0) return;
    var api = cloudSaveManager();
    if (!api) { toast('当前环境不支持 TapTap 云存档'); return; }
    var now = Date.now();
    if (now > pendingCloudRestoreUntil) { pendingCloudRestoreUntil = now + 4000; toast('⚠️ 从云端恢复会覆盖当前存档，再点一次确认'); return; }
    pendingCloudRestoreUntil = 0;
    var slotName = 'meow_slot_' + (activeSlot + 1);
    try {
      api.cloud.getArchiveList({ success: function (res) {
        var slot = cloudFindSlot(cloudArchives(res), slotName);
        if (!slot) { toast('☁️ 没有找到该存档位的云存档'); return; }
        var temp = api.base + '/meow_house_cloud_restore_' + activeSlot + '.json';
        var uuid = slot.uuid || slot.archiveUUID;
        api.cloud.getArchiveData({ archiveUUID: uuid, archiveFileId: slot.fileId || slot.archiveFileId, targetFilePath: temp, success: function (r2) {
          api.fs.readFile({ filePath: (r2 && r2.filePath) || temp, encoding: 'utf8', success: function (fr) {
            try {
              var ns = normalizeSave(JSON.parse(fr.data));
              if (!ns) { toast('☁️ 云端存档格式无法识别'); return; }
              S = ns; resetRuntime(); ensureDaily(); ensureWeekly(); applyLevelUnlocks(levelInfo(S.exp).lv, false); S.t = Date.now(); save(); applySettings(); paint(); refreshCurrent(); renderSettings();
              toast('☁️ 云存档恢复成功'); trackEvent('cloud_restore', { slot: activeSlot + 1 });
            } catch (e) { toast('☁️ 云端存档解析失败'); }
          }, fail: function () { toast('☁️ 读取云端存档失败'); } });
        }, fail: function () { toast('☁️ 下载云端存档失败'); } });
      }, fail: function () { toast('☁️ 读取云端存档列表失败'); } });
    } catch (e) { toast('☁️ 当前环境不支持 TapTap 云存档'); }
  }
  function buildDiagText() {
    var ev = localEvents().slice(-8).map(function (x) { return x.n + (x.p && Object.keys(x.p).length ? JSON.stringify(x.p) : ''); }).join(' | ');
    return '版本：' + GAME_VERSION + '\n环境：' + (tapHost() ? 'TapTap H5 容器' : '浏览器') + '\n等级：Lv.' + (S ? levelInfo(S.exp).lv : 1) + ' · 转生 ' + ((S && S.rebirths) || 0) + ' · 挑战最高 ' + ((S && S.challenge && S.challenge.best) || 0) + ' 层\n方针：' + (S ? activePolicy().name : '均衡') + ' · 存档位：' + (activeSlot + 1) + '\n最近事件：' + (ev || '无');
  }
  function ensureFeedbackSheet() {
    var o = $('feedbackSheet');
    if (o) return o;
    o = document.createElement('div');
    o.className = 'overlay sheet';
    o.id = 'feedbackSheet';
    o.hidden = true;
    o.innerHTML = '<div class="sheet-panel"><div class="sheet-head"><b>💬 玩家反馈</b><button class="btn ghost small" id="feedbackClose">关闭</button></div>' +
      '<div class="sheet-body"><div class="mini-note">描述遇到的问题或建议，复制后到 TapTap 社区《咪咪小屋》论坛发帖反馈。</div>' +
      '<textarea id="feedbackText" class="mgr-select" rows="4" style="width:100%;margin-top:6px" placeholder="例如：某个界面显示异常、某一步卡住、数值不对……"></textarea>' +
      '<div id="feedbackDiag" class="mini-note" style="margin-top:6px;word-break:break-all"></div>' +
      '<div class="fun-row wrap" style="margin-top:8px"><button class="btn primary small" id="feedbackCopy">复制反馈内容</button><button class="btn ghost small" id="feedbackCopyDiag">仅复制诊断信息</button></div></div></div>';
    document.body.appendChild(o);
    o.addEventListener('click', function (e) { if (e.target === o) o.hidden = true; });
    $('feedbackClose').addEventListener('click', function () { o.hidden = true; });
    $('feedbackDiag').textContent = buildDiagText();
    $('feedbackCopyDiag').addEventListener('click', function () { copyText(buildDiagText()); trackEvent('feedback_copy', { type: 'diag' }); });
    $('feedbackCopy').addEventListener('click', function () {
      var ta = $('feedbackText');
      var txt = ((ta && ta.value) || '').trim() + '\n\n--- 诊断信息 ---\n' + buildDiagText();
      copyText(txt); trackEvent('feedback_copy', { type: 'full', chars: txt.length });
    });
    return o;
  }
  function openFeedbackSheet() {
    var o = ensureFeedbackSheet();
    $('feedbackDiag').textContent = buildDiagText();
    o.hidden = false;
    trackEvent('feedback_open', {});
  }
  function markBackupDone() { if (!S || !gameStarted) return; S.lastBackupAt = Date.now(); save(); }
  function maybeBackupReminder() {
    if (!S || !gameStarted) return;
    if ((S.pets || 0) < 20 && (S.rebirths || 0) < 1) return;
    if (S.lastBackupAt && Date.now() - S.lastBackupAt < 7 * 86400000) return;
    var today = dayKey(0);
    try { if (localStorage.getItem('meow_house_backup_remind') === today) return; localStorage.setItem('meow_house_backup_remind', today); } catch (e) {}
    setTimeout(function () { if (gameStarted) toast('💾 有一段时间没备份存档了，可在设置 → 存档管理里导出备份'); }, 2200);
  }
  var tutStep = 0;
  var pendingDel = -1;
  var audioCtx = null;
  var bgmTimer = null;
  var bgmStep = 0;
  var ioTarget = 0;
  var ioMode = 'export';

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function round1(v) { return Math.round(v * 10) / 10; }

  function dayKey(offsetDays) {
    var d = new Date(Date.now() + (offsetDays || 0) * 86400000);
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }

  function defaultState() {
    return {
      v: 5,
      name: '咪咪',
      born: Date.now(),
      t: Date.now(),
      exp: 0,
      coins: 60,
      fish: 0,
      sat: 72, mood: 76, clean: 84, energy: 80, health: 100,
      asleep: false,
      streak: 0,
      lastSign: '',
      pets: 0,
      totalFeeds: 0, totalPlays: 0, totalBaths: 0, totalExplores: 0, totalCoins: 0, totalGames: 0, totalMeds: 0,
      goldFish: 0, expedEvents: 0, dungeonRuns: 0, gearFound: 0, gearBest: 0, totalQuarry: 0, bestQuarry: 0, quarryAt: 0,
      pricePeakCoins: 0, pricePeakFish: 0,
      legacyLevelCap: 0,
      cats: ['orange'],
      activeCat: 'orange',
      affinity: { orange: 0 },
      personalities: {},
      upgrades: {},
      deco: [],
      decoPos: {},
      daily: { date: '', counters: {}, tasks: [] },
      achievements: {},
      exped: null,
      expedRun: null,
      zoneClears: {},
      expedCat: '',
      bestGame: 0,
      log: [],
      questIdx: 0,
      gachaPulls: 0,
      gachaTokens: 1,
      gachaAt: Date.now() + 25 * 60000,
      spinTokens: 1,
      spinAt: Date.now() + 20 * 60000,
      totalSpins: 0,
      totalGacha: 0,
      workshop: {},
      ticks: 0,
      paw: 0,
      totalPaw: 0,
      rebirths: 0,
      rebirthUp: {},
      trials: {},
      trial: null,
      prodAcc: { coins: 0, exp: 0, fish: 0 },
      managers: {},
      autoBuy: { on: false, mode: 'balanced', count: 0 },
      autoToggles: {},
      gear: { collar: null, hat: null, bell: null },
      gearBag: [],
      gearDust: 0,
      relics: [],
      catPity: 0,
      weekly: { key: '', counters: {}, tasks: [] },
      weeklyDone: 0,
      runCount: 0,
      runStats: {},
      runGoalsClaimed: [],
      policy: 'balance',
      policyAt: 0,
      lastBackupAt: 0,
      supportCats: [],
      gearPresets: [],
      ordersClaimed: [],
      season: { key: '', best: 0, claimed: [] },
      returnGift: null,
      dexClaimed: [],
      catStories: [],
      diary: [],
      lastDiaryAt: 0,
      chaptersClaimed: [],
      dailyFocus: { date: '', id: '' },
      weeklyFocus: { key: '', id: '' },
      cafe: { date: '', done: false, theme: 'warm', rewardText: '' },
      expedSquad: [],
      expedRoute: 'balanced',
      challengeWeekBest: 0,
      challengeWeekKey: '',
      challenge: { stage: 1, best: 0, enemyHp: 0, active: false, kills: 0, hp: 0, stance: 'balance', defeated: false, burstAt: 0, healAt: 0, focusAt: 0, focusUntil: 0, blessings: [], blessingOffer: [], blessingUntil: 0, catSkillAt: 0, catGuardUntil: 0, catFuryUntil: 0 },
      autoBlessUnlocked: false,
      autoBless: false,
      masteryXp: {},
      lineage: '',
      nextLineage: '',
      stardust: 0,
      stardustUp: {},
      starReset: 0,
      tutorial: { done: false, step: 0 },
      unlocked: { explore: false, mini: false, shop: false, cats: false, fun: false, games: false }
    };
  }

  /* ---------------- 存档 ---------------- */
  function saveLocalSnapshot() {
    if (!S || activeSlot < 0) return;
    try {
      var raw = localStorage.getItem(SLOT_KEYS[activeSlot]);
      if (!raw) { toast('当前存档尚未写入'); return; }
      localStorage.setItem('meow_snapshot_' + activeSlot, JSON.stringify({ at: Date.now(), raw: raw }));
      toast('📸 已保存本地快照');
      renderSettings();
    } catch (e) { toast('快照保存失败'); }
  }
  function restoreLocalSnapshot() {
    if (!S || activeSlot < 0) return;
    var snap = null;
    try { snap = JSON.parse(localStorage.getItem('meow_snapshot_' + activeSlot) || 'null'); } catch (e) {}
    if (!snap || !snap.raw) { toast('还没有本地快照'); return; }
    if (typeof window.confirm === 'function' && !window.confirm('恢复本地快照会覆盖当前进度，确定吗？')) return;
    var restored = null;
    try { restored = normalizeSave(JSON.parse(snap.raw)); } catch (e) {}
    if (!restored) { toast('快照数据损坏'); return; }
    S = restored;
    save(); applySettings(); paint(); refreshCurrent(); renderSettings();
    toast('📸 已恢复本地快照');
  }
  function save() {
    if (activeSlot < 0 || !tabLockOwner) return;
    try {
      S.t = Date.now();
      var json = JSON.stringify(S);
      var prev = localStorage.getItem(SLOT_KEYS[activeSlot]);
      if (prev && prev !== json) {
        try { localStorage.setItem(SLOT_BAK_KEYS[activeSlot], prev); } catch (e2) {}
      }
      localStorage.setItem(SLOT_KEYS[activeSlot], json);
      lastLocalSaveAt = Date.now();
      save._warned = false;
    } catch (e) {
      if (!save._warned) {
        save._warned = true;
        try { toast('⚠️ 存档写入失败，请尽快导出备份！'); } catch (e3) {}
      }
    }
  }

  function normalizeSave(o) {
    if (!o || typeof o !== 'object' || (o.v !== 1 && o.v !== 2 && o.v !== 3 && o.v !== 4 && o.v !== 5)) return null;
    var legacyTut = !('tutorial' in o);
    if (o.v < 5) {
      // 旧等级曲线迁移：保留玩家当前等级，避免更新后等级下降
      var oldExp = (typeof o.exp === 'number' && isFinite(o.exp)) ? o.exp : 0;
      var oldLv = 1, oldNeed = levelNeedV4(1), oldAcc = 0;
      while (oldAcc + oldNeed <= oldExp && oldLv < 60) { oldAcc += oldNeed; oldLv++; oldNeed = levelNeedV4(oldLv); }
      var frac = oldLv >= 60 ? 0 : Math.min(1, Math.max(0, (oldExp - oldAcc) / Math.max(1, oldNeed)));
      var newAcc = newExpForLevel(oldLv);
      o.exp = Math.round(newAcc + frac * levelNeed(oldLv));
    }
    var base = defaultState();
    for (var k in base) if (!(k in o) || o[k] === undefined) o[k] = base[k];
    o.v = 5;
    if (typeof o.health !== 'number') o.health = 100;
    o.health = clamp(o.health, 0, 100);
    if (typeof o.totalMeds !== 'number') o.totalMeds = 0;
    if (typeof o.goldFish !== 'number') o.goldFish = 0;
    if (typeof o.expedEvents !== 'number') o.expedEvents = 0;
    if (typeof o.dungeonRuns !== 'number') o.dungeonRuns = 0;
    if (typeof o.gearFound !== 'number') o.gearFound = 0;
    if (typeof o.gearBest !== 'number') o.gearBest = 0;
    if (typeof o.totalQuarry !== 'number') o.totalQuarry = 0;
    if (typeof o.bestQuarry !== 'number') o.bestQuarry = 0;
    if (typeof o.quarryAt !== 'number') o.quarryAt = 0;
    if (!o.managers || typeof o.managers !== 'object') o.managers = {};
    if (!o.autoBuy || typeof o.autoBuy !== 'object') o.autoBuy = { on: false, mode: 'balanced', count: 0 };
    if (typeof o.autoBuy.on !== 'boolean') o.autoBuy.on = false;
    if (!o.autoBuy.mode) o.autoBuy.mode = 'balanced';
    if (typeof o.autoBuy.count !== 'number') o.autoBuy.count = 0;
    if (!o.gear || typeof o.gear !== 'object') o.gear = { collar: null, hat: null, bell: null };
    if (!o.masteryXp || typeof o.masteryXp !== 'object') o.masteryXp = {};
    if (typeof o.lineage !== 'string') o.lineage = '';
    if (typeof o.nextLineage !== 'string') o.nextLineage = '';
    if (typeof o.stardust !== 'number') o.stardust = 0;
    if (!o.stardustUp || typeof o.stardustUp !== 'object') o.stardustUp = {};
    if (typeof o.starReset !== 'number') o.starReset = 0;
    if (!Array.isArray(o.cats) || !o.cats.length) o.cats = ['orange'];
    if (!o.affinity || typeof o.affinity !== 'object') o.affinity = {};
    if (!o.personalities || typeof o.personalities !== 'object') o.personalities = {};
    for (var pi = 0; pi < o.cats.length; pi++) {
      var pkey = o.cats[pi];
      if (!o.personalities[pkey] || !personalityById(o.personalities[pkey])) o.personalities[pkey] = pick(PERSONALITIES).id;
    }
    if (!o.upgrades || typeof o.upgrades !== 'object') o.upgrades = {};
    if (!Array.isArray(o.deco)) o.deco = [];
    if (!o.decoPos || typeof o.decoPos !== 'object') o.decoPos = {};
    Object.keys(o.decoPos).forEach(function (k) {
      var p = o.decoPos[k];
      if (!p || typeof p.x !== 'number' || typeof p.y !== 'number' || !isFinite(p.x) || !isFinite(p.y)) { delete o.decoPos[k]; return; }
      o.decoPos[k] = { x: clamp(p.x, 2, 94), y: clamp(p.y, 2, 90) };
    });
    if (!o.achievements || typeof o.achievements !== 'object') o.achievements = {};
    if (!o.daily || typeof o.daily !== 'object') o.daily = { date: '', counters: {}, tasks: [] };
    if (!Array.isArray(o.log)) o.log = [];
    if (catById(o.activeCat) === null || o.cats.indexOf(o.activeCat) < 0) o.activeCat = o.cats[0];
    if (typeof o.totalFeeds !== 'number') o.totalFeeds = 0;
    if (!o.workshop || typeof o.workshop !== 'object') o.workshop = {};
    if (!o.rebirthUp || typeof o.rebirthUp !== 'object') o.rebirthUp = {};
    if (!o.autoToggles || typeof o.autoToggles !== 'object') o.autoToggles = {};
    if (!o.trials || typeof o.trials !== 'object') o.trials = {};
    if (!o.prodAcc || typeof o.prodAcc !== 'object') o.prodAcc = { coins: 0, exp: 0, fish: 0 };
    if (!o.zoneClears || typeof o.zoneClears !== 'object') o.zoneClears = {};
    if (o.expedRun && (typeof o.expedRun !== 'object' || !Array.isArray(o.expedRun.map) || !Array.isArray(o.expedRun.squad))) o.expedRun = null;
    if (o.exped && typeof o.exped === 'object') {
      if (!Array.isArray(o.exped.eventTimes)) o.exped.eventTimes = [];
      if (typeof o.exped.eventIdx !== 'number') o.exped.eventIdx = 0;
      if (o.exped.pendingEvent === undefined) o.exped.pendingEvent = null;
    }
    if (legacyTut || !o.tutorial || typeof o.tutorial !== 'object') o.tutorial = { done: true, step: 0 };
    if (!o.unlocked || typeof o.unlocked !== 'object') o.unlocked = {};
    if (!o.policy || !policyById(o.policy)) o.policy = 'balance';
    if (typeof o.policyAt !== 'number' || !isFinite(o.policyAt)) o.policyAt = 0;
    if (typeof o.lastBackupAt !== 'number' || !isFinite(o.lastBackupAt)) o.lastBackupAt = 0;
    // —— v1.8 数据修复与校验 ——
    function num(v, def) { v = Number(v); return isFinite(v) ? v : def; }
    o.exp = Math.max(0, num(o.exp, 0));
    o.coins = Math.max(0, num(o.coins, 0));
    o.fish = Math.max(0, num(o.fish, 0));
    o.sat = clamp(num(o.sat, 72), 0, 100);
    o.mood = clamp(num(o.mood, 76), 0, 100);
    o.clean = clamp(num(o.clean, 84), 0, 100);
    o.energy = clamp(num(o.energy, 80), 0, 100);
    o.health = clamp(num(o.health, 100), 0, 100);
    o.streak = Math.max(0, Math.floor(num(o.streak, 0)));
    o.pets = Math.max(0, Math.floor(num(o.pets, 0)));
    o.totalFeeds = Math.max(0, Math.floor(num(o.totalFeeds, 0)));
    o.totalPlays = Math.max(0, Math.floor(num(o.totalPlays, 0)));
    o.totalBaths = Math.max(0, Math.floor(num(o.totalBaths, 0)));
    o.totalExplores = Math.max(0, Math.floor(num(o.totalExplores, 0)));
    o.totalCoins = Math.max(0, num(o.totalCoins, 0));
    o.pricePeakCoins = Math.max(0, num(o.pricePeakCoins, 0));
    o.pricePeakFish = Math.max(0, num(o.pricePeakFish, 0));
    o.totalGames = Math.max(0, Math.floor(num(o.totalGames, 0)));
    o.totalMeds = Math.max(0, Math.floor(num(o.totalMeds, 0)));
    o.goldFish = Math.max(0, Math.floor(num(o.goldFish, 0)));
    o.expedEvents = Math.max(0, Math.floor(num(o.expedEvents, 0)));
    o.dungeonRuns = Math.max(0, Math.floor(num(o.dungeonRuns, 0)));
    o.gearFound = Math.max(0, Math.floor(num(o.gearFound, 0)));
    o.gearBest = clamp(Math.floor(num(o.gearBest, 0)), 0, 6);
    o.totalQuarry = Math.max(0, Math.floor(num(o.totalQuarry, 0)));
    o.bestQuarry = Math.max(0, Math.floor(num(o.bestQuarry, 0)));
    o.bestGame = Math.max(0, Math.floor(num(o.bestGame, 0)));
    o.rebirths = Math.max(0, Math.floor(num(o.rebirths, 0)));
    o.paw = Math.max(0, num(o.paw, 0));
    o.totalPaw = Math.max(0, num(o.totalPaw, 0));
    o.gachaPulls = Math.max(0, Math.floor(num(o.gachaPulls, 0)));
    o.gachaTokens = clamp(Math.floor(num(o.gachaTokens, 0)), 0, 3);
    o.spinTokens = clamp(Math.floor(num(o.spinTokens, 0)), 0, 2);
    o.totalSpins = Math.max(0, Math.floor(num(o.totalSpins, 0)));
    o.totalGacha = Math.max(0, Math.floor(num(o.totalGacha, 0)));
    o.ticks = clamp(Math.floor(num(o.ticks, 0)), 0, 15);
    o.stardust = Math.max(0, num(o.stardust, 0));
    o.starReset = Math.max(0, Math.floor(num(o.starReset, 0)));
    o.gearDust = Math.max(0, num(o.gearDust, 0));
    o.catPity = clamp(Math.floor(num(o.catPity, 0)), 0, 999);
    o.weeklyDone = Math.max(0, Math.floor(num(o.weeklyDone, 0)));
    o.runCount = Math.max(0, Math.floor(num(o.runCount, 0)));
    o.questIdx = clamp(Math.floor(num(o.questIdx, 0)), 0, QUESTS.length);
    o.name = String(o.name == null ? '咪咪' : o.name).trim().slice(0, 8) || '咪咪';
    o.lastSign = typeof o.lastSign === 'string' ? o.lastSign : '';
    if (!Array.isArray(o.cats) || !o.cats.length) o.cats = ['orange'];
    o.cats = o.cats.filter(function (id, idx, arr) { return catById(id) && arr.indexOf(id) === idx; });
    if (!o.cats.length) o.cats = ['orange'];
    if (!o.personalities || typeof o.personalities !== 'object') o.personalities = {};
    o.cats.forEach(function (cid) {
      o.affinity[cid] = Math.max(0, num(o.affinity[cid], 0));
      if (!o.personalities[cid] || !personalityById(o.personalities[cid])) o.personalities[cid] = pick(PERSONALITIES).id;
    });
    if (catById(o.activeCat) === null || o.cats.indexOf(o.activeCat) < 0) o.activeCat = o.cats[0];
    if (typeof o.expedCat !== 'string' || o.cats.indexOf(o.expedCat) < 0) o.expedCat = '';
    if (o.exped && typeof o.exped === 'object' && (typeof o.exped.cat !== 'string' || o.cats.indexOf(o.exped.cat) < 0)) o.exped.cat = o.activeCat;
    if (!o.weekly || typeof o.weekly !== 'object' || !Array.isArray(o.weekly.tasks) || !o.weekly.counters || typeof o.weekly.counters !== 'object') o.weekly = { key: '', counters: {}, tasks: [] };
    if (!o.runStats || typeof o.runStats !== 'object') o.runStats = {};
    if (!Array.isArray(o.runGoalsClaimed)) o.runGoalsClaimed = [];
    if (!Array.isArray(o.relics)) o.relics = [];
    o.relics = o.relics.filter(function (id, idx, arr) { return RELICS.some(function (r) { return r.id === id; }) && arr.indexOf(id) === idx; });
    if (!Array.isArray(o.gearBag)) o.gearBag = [];
    o.gearBag = o.gearBag.filter(function (g) { return g && typeof g === 'object' && typeof g.value === 'number' && g.rarity >= 1 && g.rarity <= 6; }).slice(0, 18);
    if (o.daily && typeof o.daily === 'object') {
      if (!o.daily.counters || typeof o.daily.counters !== 'object') o.daily.counters = {};
      if (!Array.isArray(o.daily.tasks)) o.daily.tasks = [];
      if (typeof o.daily.onlinePending !== 'number' || !isFinite(o.daily.onlinePending)) o.daily.onlinePending = 0;
      if (typeof o.daily.onlineAt !== 'number' || !isFinite(o.daily.onlineAt)) o.daily.onlineAt = Date.now() + 180000;
    } else {
      o.daily = { date: '', counters: {}, tasks: [], onlineGifts: 0, onlinePending: 0, onlineAt: Date.now() + 180000 };
    }
    if (!o.weekly.tasks.length) o.weekly.key = '';
    for (var rsk in o.runStats) if (typeof o.runStats[rsk] === 'number') o.runStats[rsk] = Math.max(0, Math.floor(o.runStats[rsk]));
    if (o.gear && typeof o.gear === 'object') {
      ['collar', 'hat', 'bell'].forEach(function (slot) {
        var it = o.gear[slot];
        if (!it || typeof it !== 'object' || typeof it.value !== 'number' || !isFinite(it.value) || it.rarity < 1 || it.rarity > 6) { o.gear[slot] = null; return; }
        it.slot = slot;
        if (it.affix && (typeof it.affix !== 'object' || !GEAR_AFFIXES.some(function (a) { return a.id === it.affix.id; }))) it.affix = null;
      });
    }
    if (!o.challenge || typeof o.challenge !== 'object') o.challenge = { stage: 1, best: 0, enemyHp: 0, active: false, kills: 0, hp: 0, stance: 'balance', defeated: false, burstAt: 0, healAt: 0, focusAt: 0, focusUntil: 0 };
    o.challenge.stage = Math.max(1, Math.floor(num(o.challenge.stage, 1)));
    o.challenge.best = Math.max(0, Math.floor(num(o.challenge.best, 0)));
    o.challenge.kills = Math.max(0, Math.floor(num(o.challenge.kills, 0)));
    o.challenge.enemyHp = Math.max(0, num(o.challenge.enemyHp, 0));
    o.challenge.active = !!o.challenge.active;
    o.challenge.hp = Math.max(0, num(o.challenge.hp, 0));
    o.challenge.defeated = !!o.challenge.defeated;
    if (!CHALLENGE_STANCES[o.challenge.stance]) o.challenge.stance = 'balance';
    o.challenge.burstAt = Math.max(0, num(o.challenge.burstAt, 0));
    o.challenge.healAt = Math.max(0, num(o.challenge.healAt, 0));
    o.challenge.focusAt = Math.max(0, num(o.challenge.focusAt, 0));
    o.challenge.focusUntil = Math.max(0, num(o.challenge.focusUntil, 0));
    if (!(o.challenge.enemyHp > 0)) o.challenge.enemyHp = challengeMaxHp(o.challenge.stage);
    if (!Array.isArray(o.supportCats)) o.supportCats = [];
    o.supportCats = o.supportCats.filter(function (id, idx, arr) { return id !== o.activeCat && o.cats.indexOf(id) >= 0 && arr.indexOf(id) === idx; }).slice(0, 2);
    if (!Array.isArray(o.gearPresets)) o.gearPresets = [];
    o.gearPresets = o.gearPresets.slice(0, 3).map(function (pr) { return pr && typeof pr === 'object' ? pr : null; });
    if (!Array.isArray(o.ordersClaimed)) o.ordersClaimed = [];
    if (!o.season || typeof o.season !== 'object') o.season = { key: '', best: 0, claimed: [] };
    o.season.best = Math.max(0, Math.floor(num(o.season.best, 0)));
    o.season.claimed = Array.isArray(o.season.claimed) ? o.season.claimed : [];
    if (!o.returnGift || typeof o.returnGift !== 'object') o.returnGift = null;
    if (!Array.isArray(o.dexClaimed)) o.dexClaimed = [];
    if (!Array.isArray(o.catStories)) o.catStories = [];
    if (!Array.isArray(o.diary)) o.diary = [];
    o.lastDiaryAt = Math.max(0, num(o.lastDiaryAt, 0));
    if (!Array.isArray(o.chaptersClaimed)) o.chaptersClaimed = [];
    if (!o.dailyFocus || typeof o.dailyFocus !== 'object') o.dailyFocus = { date: '', id: '' };
    if (!o.weeklyFocus || typeof o.weeklyFocus !== 'object') o.weeklyFocus = { key: '', id: '' };
    if (!o.cafe || typeof o.cafe !== 'object') o.cafe = { date: '', done: false, theme: 'warm', rewardText: '' };
    if (!Array.isArray(o.expedSquad)) o.expedSquad = [];
    if (o.expedRoute !== 'safe' && o.expedRoute !== 'risk') o.expedRoute = 'balanced';
    o.challengeWeekBest = Math.max(0, Math.floor(num(o.challengeWeekBest, 0)));
    if (typeof o.challengeWeekKey !== 'string') o.challengeWeekKey = '';
    if (o.challenge) {
      if (!Array.isArray(o.challenge.blessings)) o.challenge.blessings = [];
      if (!Array.isArray(o.challenge.blessingOffer)) o.challenge.blessingOffer = [];
      o.challenge.blessingUntil = Math.max(0, num(o.challenge.blessingUntil, 0));
      o.challenge.catSkillAt = Math.max(0, num(o.challenge.catSkillAt, 0));
      o.challenge.catGuardUntil = Math.max(0, num(o.challenge.catGuardUntil, 0));
      o.challenge.catFuryUntil = Math.max(0, num(o.challenge.catFuryUntil, 0));
    }
    o.autoBlessUnlocked = !!o.autoBlessUnlocked;
    if (!o.autoBlessUnlocked) o.autoBless = false;
    o.autoBless = !!o.autoBless;
    o.legacyLevelCap = Math.max(0, Math.floor(num(o.legacyLevelCap, 0)));
    var lvNow = levelInfo(o.exp || 0).lv;
    for (var ui = 0; ui < UNLOCK_DEFS.length; ui++) {
      if (lvNow >= UNLOCK_DEFS[ui].lv) o.unlocked[UNLOCK_DEFS[ui].key] = true;
    }
    return o;
  }

  function loadRawSlot(i) {
    var raw = null;
    try { raw = localStorage.getItem(SLOT_KEYS[i]); } catch (e) {}
    return raw;
  }
  function readSlot(i) {
    var raw = null, bak = null;
    try { raw = localStorage.getItem(SLOT_KEYS[i]); } catch (e) {}
    if (raw) {
      try {
        var st = normalizeSave(JSON.parse(raw));
        if (st) return { state: st, recovered: false };
      } catch (e) {}
    }
    try { bak = localStorage.getItem(SLOT_BAK_KEYS[i]); } catch (e) {}
    if (bak) {
      try {
        var st2 = normalizeSave(JSON.parse(bak));
        if (st2) return { state: st2, recovered: true };
      } catch (e2) {}
    }
    return { state: null, recovered: false };
  }

  function load() {
    if (activeSlot < 0) return defaultState();
    var r = readSlot(activeSlot);
    if (r.state) {
      if (r.recovered) {
        try { localStorage.setItem(SLOT_KEYS[activeSlot], JSON.stringify(r.state)); } catch (e) {}
      }
      return r.state;
    }
    return defaultState();
  }

  /* ---------------- 查询工具 ---------------- */
  function catById(id) {
    for (var i = 0; i < CATS.length; i++) if (CATS[i].id === id) return CATS[i];
    return null;
  }
  function zoneById(id) {
    for (var i = 0; i < ZONES.length; i++) if (ZONES[i].id === id) return ZONES[i];
    return null;
  }
  function upgradeById(id) {
    for (var i = 0; i < UPGRADES.length; i++) if (UPGRADES[i].id === id) return UPGRADES[i];
    return null;
  }
  function decoById(id) {
    for (var i = 0; i < DECOS.length; i++) if (DECOS[i].id === id) return DECOS[i];
    return null;
  }
  function achById(id) {
    for (var i = 0; i < ACH.length; i++) if (ACH[i].id === id) return ACH[i];
    return null;
  }
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
  function achProgressText(a, s) {
    var pairs = {
      pet100: [s.pets || 0, 300], pet1000: [s.pets || 0, 3000], feed50: [s.totalFeeds || 0, 150], feed300: [s.totalFeeds || 0, 800],
      play50: [s.totalPlays || 0, 150], play300: [s.totalPlays || 0, 800], bath30: [s.totalBaths || 0, 100],
      explore10: [s.totalExplores || 0, 20], explore100: [s.totalExplores || 0, 200], explore500: [s.totalExplores || 0, 800],
      cats3: [s.cats.length, 4], cats6: [s.cats.length, 8], cats12: [s.cats.length, CATS.length],
      lv10: [levelInfo(s.exp).lv, 15], lv30: [levelInfo(s.exp).lv, 40], lv60: [levelInfo(s.exp).lv, 80], lv100: [levelInfo(s.exp).lv, 100],
      streak7: [s.streak || 0, 14], streak30: [s.streak || 0, 60], game50: [s.bestGame || 0, 80], game100: [s.bestGame || 0, 150],
      deco5: [s.deco.length, 8], coin10000: [s.totalCoins || 0, 50000], rebirth1: [s.rebirths || 0, 1], rebirth10: [s.rebirths || 0, 20],
      work50: [totalWorkshopLvOf(s), 120], paw100: [s.totalPaw || 0, 300], med10: [s.totalMeds || 0, 25], gold20: [s.goldFish || 0, 20],
      gold80: [s.goldFish || 0, 80], gear3: [s.gearFound || 0, 3], gear20: [s.gearFound || 0, 20], legend1: [s.gearBest || 0, 5],
      mastery10: [masteryTotalLevels(s), 10], mastery40: [masteryTotalLevels(s), 40], mgr1: [managerCount(s), 1], mgr4: [managerCount(s), 4],
      auto100: [(s.autoBuy && s.autoBuy.count) || 0, 100], event10: [s.expedEvents || 0, 10], event50: [s.expedEvents || 0, 50],
      dungeon3: [s.dungeonRuns || 0, 3], dungeon30: [s.dungeonRuns || 0, 30], quarry10: [s.totalQuarry || 0, 10], quarry50: [s.totalQuarry || 0, 50],
      quarry200: [s.bestQuarry || 0, 200], star1: [s.starReset || 0, 1], star5: [s.starReset || 0, 5], relic3: [s.relics.length, 3], relic9: [s.relics.length, 9],
      weekly3: [s.weeklyDone || 0, 3],
      ch10: [(s.challenge && s.challenge.best) || 0, 10], ch30: [(s.challenge && s.challenge.best) || 0, 30], ch60: [(s.challenge && s.challenge.best) || 0, 60], ch100: [(s.challenge && s.challenge.best) || 0, 100]
    };
    if (!pairs[a.id]) return '';
    var p = pairs[a.id];
    return ' <span class="mini-note">（' + Math.min(p[0], p[1]) + '/' + p[1] + '）</span>';
  }
  function catSkillOf(cid) { return CAT_SKILLS[cid] || {}; }
  function activeSkill() { return catSkillOf(S && S.activeCat); }
  function relicBonus() {
    var b = { coins: 0, exp: 0, fish: 0, explore: 0, mastery: 0, offline: 0, catChance: 0, gearChance: 0 };
    if (!S || !Array.isArray(S.relics)) return b;
    RELICS.forEach(function (r) {
      if (S.relics.indexOf(r.id) < 0) return;
      for (var k in r.bonus) b[k] = (b[k] || 0) + r.bonus[k];
    });
    return b;
  }
  function relicByZone(zoneId) {
    for (var i = 0; i < RELICS.length; i++) if (RELICS[i].zone === zoneId) return RELICS[i];
    return null;
  }
  function gearAffixValue(it) {
    if (!it || !it.affix) return 0;
    var v = Number(it.affix.value);
    return isFinite(v) && v > 0 ? v : 0;
  }
  function gearAffixLabel(it) {
    if (!it || !it.affix) return '';
    var a = null;
    for (var i = 0; i < GEAR_AFFIXES.length; i++) if (GEAR_AFFIXES[i].id === it.affix.id) a = GEAR_AFFIXES[i];
    if (!a) return '';
    return a.name + '：' + a.label + ' +' + (a.pct ? (gearAffixValue(it) * 100).toFixed(1) + '%' : gearAffixValue(it).toFixed(1) + '小时');
  }
  function offlineCapMs() {
    var ru = (S && S.rebirthUp) || {}, su = (S && S.stardustUp) || {};
    var extraH = 2 * (ru.offline || 0) + 1 * (su.offline || 0) + (activeSkill().offline || 0) + (gearBonus().offline || 0) + (relicBonus().offline || 0) + (S.upgrades.planetarium ? 2 : 0);
    return Math.max(1, 8 + extraH) * 3600000;
  }

  function affLevel(v) {
    var lv = 0;
    for (var i = 0; i < AFF_TIERS.length; i++) if (v >= AFF_TIERS[i]) lv = i;
    return lv;
  }

  function fmtMins(m) { return m < 60 ? (m + ' 分钟') : (m / 60 + ' 小时'); }
  function fmtTime(ms) {
    var s = Math.max(0, Math.ceil(ms / 1000));
    var m = Math.floor(s / 60); s = s % 60;
    if (m >= 60) { var h = Math.floor(m / 60); m = m % 60; return h + '时' + m + '分'; }
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }

  function fmtNum(v) {
    v = Number(v) || 0;
    if (v < 1000) return v < 1 ? (Math.round(v * 100) / 100).toString() : v < 10 ? (Math.round(v * 10) / 10).toString() : Math.round(v).toString();
    var units = ['K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];
    var i = -1;
    while (v >= 1000 && i < units.length - 1) { v /= 1000; i++; }
    return (v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2)) + units[i];
  }

  /* ---------------- 等级 ---------------- */
  function levelNeedV4(lv) {
    var n = 12 + lv * 6;
    if (lv > 30) n += (lv - 30) * 12;
    return n;
  }
  function levelNeed(lv) {
    var n = 24 + lv * 9;
    if (lv > 30) n = Math.round(n * Math.pow(1.16, lv - 30));
    return n;
  }
  function levelCapNow() { return Infinity; }
  function newExpForLevel(lv) {
    var acc = 0;
    for (var i = 1; i < lv && i < LEVEL_CAP; i++) acc += levelNeed(i);
    return acc;
  }
  function levelInfo(exp) {
    var lv = 1, need = levelNeed(1), acc = 0;
    while (acc + need <= exp && lv < LEVEL_CAP) { acc += need; lv++; need = levelNeed(lv); }
    return { lv: lv, cur: Math.max(0, exp - acc), need: need };
  }
  function stageOf(lv) {
    var s = STAGES[0];
    for (var i = 0; i < STAGES.length; i++) if (lv >= STAGES[i].min) s = STAGES[i];
    return s;
  }

  /* ---------------- 加成 ---------------- */
  function bonus() {
    var b = { coins: 0, exp: 0, fish: 0, aff: 0 };
    var extra = Math.max(0, S.cats.length - 1);
    b.coins += extra * 0.02;
    b.exp += extra * 0.02;
    var c = catById(S.activeCat);
    if (c && c.bonus) for (var k in c.bonus) b[k] = (b[k] || 0) + c.bonus[k];
    var sk = activeSkill();
    b.coins += sk.coins || 0; b.exp += sk.exp || 0; b.fish += sk.fish || 0; b.aff += sk.aff || 0;
    var rb = relicBonus();
    b.coins += rb.coins || 0; b.exp += rb.exp || 0; b.fish += rb.fish || 0;
    var al = affLevel(S.affinity[S.activeCat] || 0);
    b.coins += al * 0.02;
    b.exp += al * 0.03;
    b.fish += al * 0.02;
    if (S.upgrades.gacha) b.coins += 0.10;
    if (S.upgrades.vault) b.coins += 0.20;
    if (S.upgrades.royalcrown) { b.coins += 0.15; b.exp += 0.15; }
    var achN = 0;
    for (var ak in S.achievements) if (S.achievements[ak]) achN++;
    b.coins += achN * 0.01;
    b.exp += achN * 0.01;
    var ru = S.rebirthUp || {};
    b.coins += (ru.coins || 0) * 0.10;
    b.exp += (ru.exp || 0) * 0.10;
    b.aff += (ru.aff || 0) * 0.15;
    if (S.trials && S.trials.ascetic) b.coins += 0.15;
    if (S.trials && S.trials.swift) b.exp += 0.15;
    if (S.trials && S.trials.merchantTrial) b.coins += 0.10;
    if (S.trials && S.trials.explorerTrial) b.fish += 0.15;
    var lg = lineageById(S.lineage);
    if (lg) { b.coins += lg.coins || 0; b.exp += lg.exp || 0; b.fish += lg.fish || 0; b.aff += lg.aff || 0; }
    var su = S.stardustUp || {};
    b.coins += (su.coins || 0) * 0.12;
    b.exp += (su.exp || 0) * 0.12;
    var gb = gearBonus();
    b.coins += gb.coins; b.exp += gb.exp; b.fish += gb.fish;
    var mt = masteryTotalLevels();
    for (var mi = 0; mi < MASTERY_CHECKPOINTS.length; mi++) {
      var mc = MASTERY_CHECKPOINTS[mi];
      if (mt >= mc.lv) { b.coins += mc.coins || 0; b.exp += mc.exp || 0; b.fish += mc.fish || 0; }
    }
    return b;
  }
  function coinMult() {
    var pen = 1;
    if (S.trial === 'ascetic' || S.trial === 'merchantTrial') pen *= 0.5;
    if (S.trial === 'scholarTrial') pen *= 0.6;
    return (1 + bonus().coins) * pen * (activePolicy().id === 'trade' ? 1.20 : 1);
  }
  function expMult() { return (1 + bonus().exp + (S.upgrades.tree ? 0.15 : 0) + (S.upgrades.greenhouse ? 0.25 : 0)) * ((S.trial === 'silent' || S.trial === 'gourmetTrial') ? 0.5 : 1) * healthFactor() * (activePolicy().id === 'trade' ? 1.20 : 1); }
  function fishRate() { return 1 + bonus().fish + (S.upgrades.pond ? 0.30 : 0) + (S.upgrades.aquarium ? 0.20 : 0) + (S.upgrades.moonpond ? 0.40 : 0); }

  function gainCoins(n) {
    var g = Math.max(0, Math.round(n * coinMult()));
    S.coins += g;
    S.totalCoins = (S.totalCoins || 0) + g;
    return g;
  }
  function gainFish(n) {
    var g = Math.max(0, Math.round(n * fishRate()));
    S.fish = (S.fish || 0) + g;
    return g;
  }
  function addAff(n, catId) {
    var id = (catId && S.cats.indexOf(catId) >= 0) ? catId : S.activeCat;
    var p = (S.personalities && S.personalities[id] && personalityById(S.personalities[id])) || PERSONALITIES[0];
    var pm = p.id === 'clingy' ? 1.2 : (p.id === 'aloof' ? 0.9 : 1);
    var add = Math.max(1, Math.round(n * (1 + bonus().aff) * pm));
    S.affinity[id] = (S.affinity[id] || 0) + add;
  }
  function personalityById(id) {
    for (var i = 0; i < PERSONALITIES.length; i++) if (PERSONALITIES[i].id === id) return PERSONALITIES[i];
    return null;
  }
  function ensurePersonalities() {
    if (!S.personalities || typeof S.personalities !== 'object') S.personalities = {};
    for (var i = 0; i < S.cats.length; i++) {
      var cid = S.cats[i];
      if (!S.personalities[cid] || !personalityById(S.personalities[cid])) S.personalities[cid] = pick(PERSONALITIES).id;
    }
  }
  function activePersonality() {
    if (S && S.personalities && S.activeCat && personalityById(S.personalities[S.activeCat])) return personalityById(S.personalities[S.activeCat]);
    return PERSONALITIES[0];
  }
  function healthFactor() {
    var h = (S && typeof S.health === 'number') ? S.health : 100;
    if (S && activeSkill().guard) return Math.max(0.85, 0.7 + 0.3 * clamp(h, 0, 100) / 100);
    return 0.7 + 0.3 * clamp(h, 0, 100) / 100;
  }
  function sleepRatePerHour() {
    var r = RATE.energy.sleep * (S.upgrades.bed ? 1.25 : 1);
    if (activePersonality().id === 'lazy') r *= 1.25;
    r *= 1 + (activeSkill().sleep || 0);
    return r;
  }
  function affStageName(aff) {
    var lv = affLevel(aff);
    if (lv <= 1) return '陌生';
    if (lv <= 3) return '熟悉';
    if (lv <= 5) return '亲密';
    return '羁绊';
  }
  function lineageById(id) {
    for (var i = 0; i < LINEAGES.length; i++) if (LINEAGES[i].id === id) return LINEAGES[i];
    return null;
  }
  function policyById(id) {
    for (var i = 0; i < POLICIES.length; i++) if (POLICIES[i].id === id) return POLICIES[i];
    return POLICIES[0];
  }
  function activePolicy() { return policyById(S && S.policy); }
  function policyLeftMs() { return Math.max(0, (((S && S.policyAt) || 0) - Date.now())); }
  function setPolicy(id) {
    if (!S || !POLICIES.some(function (p) { return p.id === id; })) return;
    if (S.policy === id) { toast('当前已是「' + policyById(id).name + '」方针'); return; }
    var left = policyLeftMs();
    if (left > 0) { toast('方针切换冷却中，还需 ' + Math.ceil(left / 60000) + ' 分钟'); return; }
    if (activeAway()) { toast('猫猫正在探险，归来后再调整方针'); return; }
    if (S.challenge && S.challenge.active) { toast('挑战进行中，暂停挑战后再调整方针'); return; }
    if (S.trial) { toast('试炼中不能调整方针'); return; }
    S.policy = id;
    S.policyAt = Date.now() + POLICY_COOLDOWN;
    var p = policyById(id);
    toast('方针切换为：' + p.ico + ' ' + p.name);
    trackEvent('policy_change', { policy: id });
    save(); refreshCurrent();
  }
  function masteryNeed(lv) { return 15 + lv * 20 + lv * lv * 4; }
  function masteryLevelOf(xp) {
    var lv = 0, rem = xp || 0;
    while (lv < 25 && rem >= masteryNeed(lv)) { rem -= masteryNeed(lv); lv++; }
    return lv;
  }
  function masteryTotalLevels(st) {
    var src = st || S;
    var t = 0;
    if (src && src.masteryXp) for (var k in src.masteryXp) t += masteryLevelOf(src.masteryXp[k] || 0);
    return t;
  }
  function addMasteryXpRandom(amount) {
    var owned = [];
    for (var k in S.workshop) if ((S.workshop[k] || 0) > 0) owned.push(k);
    if (!owned.length) owned = PRODUCERS.map(function (p) { return p.id; });
    if (!S.masteryXp || typeof S.masteryXp !== 'object') S.masteryXp = {};
    var pid = pick(owned);
    S.masteryXp[pid] = (S.masteryXp[pid] || 0) + Math.max(0, amount || 0);
  }
  function masteryProdBonus() {
    var t = masteryTotalLevels();
    for (var i = 0; i < MASTERY_CHECKPOINTS.length; i++) {
      if (t >= MASTERY_CHECKPOINTS[i].lv && MASTERY_CHECKPOINTS[i].prod) return MASTERY_CHECKPOINTS[i].prod;
    }
    return 0;
  }
  function managerCount(st) {
    var src = st || S;
    var n = 0;
    if (src && src.managers) for (var k in src.managers) if (src.managers[k]) n++;
    return n;
  }
  function managerBonus(p) {
    if (!S || !S.managers) return 1;
    var cid = S.managers[p.id];
    if (!cid || S.cats.indexOf(cid) < 0) return 1;
    var pdef = personalityById(S.personalities && S.personalities[cid]) || PERSONALITIES[0];
    var lv = affLevel(S.affinity[cid] || 0);
    var b = 1.05 + lv * 0.01;
    if (pdef.id === 'clingy' && p.out === 'coins') b += 0.10;
    if (pdef.id === 'curious' && p.out === 'exp') b += 0.10;
    if (pdef.id === 'glutton' && p.out === 'fish') b += 0.10;
    if (pdef.id === 'aloof') b += 0.03;
    b += (catSkillOf(cid).manager || 0);
    return b;
  }
  function gearBonus() {
    var b = { coins: 0, exp: 0, fish: 0, explore: 0, mastery: 0, offline: 0, setBonus: 0 };
    if (!S || !S.gear) return b;
    GEAR_SLOTS.forEach(function (gs) {
      var it = S.gear[gs.id];
      if (it && typeof it.value === 'number') b[gs.stat] = (b[gs.stat] || 0) + it.value / 100;
      if (it && it.affix) {
        var stat = it.affix.stat || it.affix.id;
        var v = gearAffixValue(it);
        if (stat === 'offline') b.offline += v; else b[stat] = (b[stat] || 0) + v;
      }
    });
    var rar = ['collar', 'hat', 'bell'].map(function (s) { return S.gear[s] ? S.gear[s].rarity : 0; });
    var minR = Math.min.apply(null, rar);
    var setB = 0;
    if (minR >= 6) setB = 0.15; else if (minR >= 5) setB = 0.10; else if (minR >= 4) setB = 0.07; else if (minR >= 3) setB = 0.04;
    if (setB) { b.coins += setB; b.exp += setB; b.fish += setB; }
    b.setBonus = setB;
    return b;
  }
  function masteryPoolText() {
    var t = masteryTotalLevels();
    for (var i = 0; i < MASTERY_CHECKPOINTS.length; i++) {
      if (t < MASTERY_CHECKPOINTS[i].lv) return '下一档 Lv.' + MASTERY_CHECKPOINTS[i].lv + '（' + MASTERY_CHECKPOINTS[i].desc + '）';
    }
    return '已达成全部专精池加成';
  }
  function managerOptions(pid) {
    var html = '<option value="">未安排</option>';
    var used = {};
    for (var k in S.managers) if (S.managers[k] && k !== pid) used[S.managers[k]] = true;
    S.cats.forEach(function (cid) {
      var c = catById(cid);
      if (!c) return;
      var pdef = personalityById(S.personalities && S.personalities[cid]) || PERSONALITIES[0];
      var sel = S.managers[pid] === cid ? ' selected' : '';
      html += '<option value="' + cid + '"' + sel + (used[cid] ? ' disabled' : '') + '>' + c.name + ' · ' + pdef.ico + pdef.name + '</option>';
    });
    return html;
  }
  function trialCountOf(st) {
    var src = st || S, n = 0;
    if (src && src.trials) for (var k in src.trials) if (src.trials[k]) n++;
    return n;
  }
  function starGain() {
    return Math.max(1, Math.floor((S.rebirths || 0) * 2 + totalWorkshopLv() * 0.2 + trialCountOf(S) * 2));
  }
  function starCost(up, lv) { return Math.ceil(up.base * Math.pow(up.growth, lv)); }
  function starUpById(id) {
    for (var i = 0; i < STAR_UPGRADES.length; i++) if (STAR_UPGRADES[i].id === id) return STAR_UPGRADES[i];
    return null;
  }


  function addExpRaw(n) {
    n = Math.max(0, Math.round(n));
    if (n <= 0) return 0;
    var before = levelInfo(S.exp).lv;
    S.exp = Math.max(S.exp, 0) + n;
    var after = levelInfo(S.exp).lv;
    if (after > before) {
      trackOnce('first_level', 'first_level_up', { level: after });
      if (Math.floor(after / 10) > Math.floor(before / 10)) trackEvent('level_milestone', { level: Math.floor(after / 10) * 10 });
      S.coins += 8;
      var s = stageOf(after);
      unlockNotice(before, after);
      checkTrial();
      sfx('level');
      var silentLevel = quietMode;
      if (!silentLevel) {
        setTimeout(function () {
          say('我长大啦！现在是 Lv.' + after + ' ' + s.name + ' ✨');
          burst('spark', 14);
          var cb = document.getElementById('coinBox');
          if (cb) { cb.classList.add('pop'); setTimeout(function () { cb.classList.remove('pop'); }, 420); }
        }, 420);
      }
    }
    return n;
  }
  function addExp(n) {
    n = Math.max(1, Math.round(n * expMult()));
    return addExpRaw(n);
  }
  function addCoinsRaw(n) {
    n = Math.max(0, Math.round(n));
    if (n <= 0) return 0;
    S.coins += n;
    S.totalCoins = (S.totalCoins || 0) + n;
    return n;
  }
  function grantCoins(base) { return gainCoins(base || 0); }
  function grantExp(base) { return addExp(base || 0); }
  function grantFish(base) { return gainFish(base || 0); }

  /* ---------------- 每日任务 ---------------- */
  function hashStr(s) {
    var h = 0;
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
    return Math.abs(h) || 1;
  }
  function taskAvailable(t) {
    var u = (S && S.unlocked) || {};
    if (t.type === 'explore') return !!u.explore;
    if (t.type === 'game') return !!u.mini;
    if (t.type === 'spin' || t.type === 'gacha') return !!u.games;
    if (t.type === 'medicine') return !!u.shop;
    if (t.type === 'dungeon') return levelInfo(S.exp).lv >= 9;
    if (t.type === 'quarry') return !!u.games;
    if (t.type === 'work') return !!u.fun;
    return true;
  }
  function newDaily(date) {
    var seed = hashStr(date);
    var pool = DAILY_POOL.filter(function (t) { return taskAvailable(t); });
    for (var i = pool.length - 1; i > 0; i--) {
      seed = (seed * 1664525 + 1013904223) & 0x7fffffff;
      var j = seed % (i + 1);
      var t = pool[i]; pool[i] = pool[j]; pool[j] = t;
    }
    var tasks = pool.slice(0, 3).map(function (t) {
      return { id: t.id, type: t.type, target: t.target, text: t.text, coins: t.coins, exp: t.exp, fish: t.fish || 0, claimed: false };
    });
    return { date: date, counters: {}, tasks: tasks, onlineGifts: 0, onlinePending: 0, onlineAt: Date.now() + 180000 };
  }
  function ensureDaily() {
    var today = dayKey(0);
    if (!S.daily || S.daily.date !== today || !S.daily.tasks || !S.daily.tasks.length) {
      S.daily = newDaily(today);
    } else {
      if (typeof S.daily.onlinePending !== 'number') S.daily.onlinePending = 0;
      if (typeof S.daily.onlineAt !== 'number') S.daily.onlineAt = Date.now() + 180000;
      if (typeof S.daily.onlineGifts !== 'number') S.daily.onlineGifts = 0;
      if (!S.daily.counters) S.daily.counters = {};
    }
  }
  function weekKey(offsetWeeks) {
    var d = new Date(Date.now() + (offsetWeeks || 0) * 7 * 86400000);
    var day = d.getDay() || 7;
    d.setDate(d.getDate() - (day - 1));
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }
  function newWeekly(key) {
    var seed = hashStr('w' + key);
    var pool = WEEKLY_POOL.filter(function (t) { return taskAvailable(t); });
    for (var i = pool.length - 1; i > 0; i--) {
      seed = (seed * 1664525 + 1013904223) & 0x7fffffff;
      var j = seed % (i + 1);
      var t = pool[i]; pool[i] = pool[j]; pool[j] = t;
    }
    var tasks = pool.slice(0, 3).map(function (t) {
      return { id: t.type + '_w', type: t.type, target: t.target, text: t.text, coins: t.coins, exp: t.exp, fish: t.fish || 0, claimed: false };
    });
    return { key: key, counters: {}, tasks: tasks };
  }
  function ensureWeekly() {
    var wk = weekKey(0);
    if (!S.weekly || typeof S.weekly !== 'object' || S.weekly.key !== wk || !Array.isArray(S.weekly.tasks) || S.weekly.tasks.length < 3) {
      S.weekly = newWeekly(wk);
    }
    if (!S.weekly.counters || typeof S.weekly.counters !== 'object') S.weekly.counters = {};
  }
  function bump(type, n) {
    ensureDaily();
    var inc = n || 1;
    S.daily.counters[type] = (S.daily.counters[type] || 0) + inc;
    ensureWeekly();
    S.weekly.counters[type] = (S.weekly.counters[type] || 0) + inc;
    if (!S.runStats || typeof S.runStats !== 'object') S.runStats = {};
    S.runStats[type] = (S.runStats[type] || 0) + inc;
  }
  function runGoals() {
    if (!S) return [];
    var n = Math.max(0, S.runCount || 0);
    var lvTarget = Math.min(90, 20 + n * 2);
    var workTarget = 10 + n * 8;
    var exploreTarget = 3 + n;
    return [
      { ico: '🌟', text: '本轮达到 Lv.' + lvTarget, target: lvTarget, cur: function (s) { return levelInfo(s.exp).lv; }, coins: 80 + n * 10, exp: 30 + n * 6, fish: 0 },
      { ico: '⚙️', text: '本轮手动升级设施 ' + workTarget + ' 次', target: workTarget, cur: function (s) { return (s.runStats && s.runStats.work) || 0; }, coins: 120 + n * 12, exp: 40 + n * 8, fish: 0 },
      { ico: '🧭', text: '本轮完成 ' + exploreTarget + ' 次探险', target: exploreTarget, cur: function (s) { return (s.runStats && s.runStats.explore) || 0; }, coins: 140 + n * 14, exp: 50 + n * 10, fish: 1 }
    ];
  }
  function claimRunGoal(idx) {
    var goals = runGoals();
    var g = goals[idx];
    if (!g || (S.runGoalsClaimed || []).indexOf(idx) >= 0) return;
    if (g.cur(S) < g.target) { toast('这个目标还没完成哦'); return; }
    if (!Array.isArray(S.runGoalsClaimed)) S.runGoalsClaimed = [];
    S.runGoalsClaimed.push(idx);
    var c = grantCoins(g.coins, 150);
    var e = grantExp(g.exp, 150);
    var f = g.fish ? grantFish(g.fish, 60) : 0;
    toast('📜 本轮目标达成：金币 +' + c + ' 经验 +' + e + (f ? ' 小鱼干 +' + f : ''));
    burst('spark', 10);
    save(); refreshCurrent();
  }
  function pendingCount() {
    ensureDaily();
    ensureWeekly();
    var c = 0;
    for (var i = 0; i < S.daily.tasks.length; i++) {
      var t = S.daily.tasks[i];
      if (!t.claimed && (S.daily.counters[t.type] || 0) >= t.target) c++;
    }
    for (var wi = 0; wi < S.weekly.tasks.length; wi++) {
      var wt = S.weekly.tasks[wi];
      if (!wt.claimed && (S.weekly.counters[wt.type] || 0) >= wt.target) c++;
    }
    var rgs = runGoals();
    for (var ri = 0; ri < rgs.length; ri++) {
      if ((S.runGoalsClaimed || []).indexOf(ri) < 0 && rgs[ri].cur(S) >= rgs[ri].target) c++;
    }
    var qi = S.questIdx || 0;
    if (qi < QUESTS.length) {
      var q = QUESTS[qi];
      if (q.cur(S) >= q.target) c++;
    }
    for (var j = 0; j < ACH.length; j++) {
      var a = ACH[j];
      if (!S.achievements[a.id] && a.test(S)) c++;
    }
    return c;
  }

  /* ---------------- 时间推进 ---------------- */
  function applyStatSegment(hours, mode) {
    var pId = activePersonality().id;
    var satRate = RATE.sat[mode], moodRate = RATE.mood[mode], cleanRate = RATE.clean[mode], eRate = RATE.energy[mode];
    var lgNow = lineageById(S.lineage);
    if (lgNow && lgNow.satDecay) satRate *= (1 - lgNow.satDecay);
    if (pId === 'glutton') satRate *= 1.25;
    if (S.upgrades.water) satRate *= 0.85;
    if (pId === 'clingy') moodRate *= 1.12;
    if (pId === 'aloof') moodRate *= 0.88;
    if (S.upgrades.diffuser) moodRate *= 0.85;
    if (S.upgrades.robot) cleanRate *= 0.80;
    if (pId === 'lazy') { eRate *= 0.8; if (mode === 'sleep') eRate *= 1.25; }
    if (mode === 'sleep' && S.upgrades.bed) eRate *= 1.25;
    if (mode === 'sleep') eRate *= 1 + (activeSkill().sleep || 0);
    S.sat   = clamp(S.sat   + satRate * hours, 0, 100);
    S.mood  = clamp(S.mood  + moodRate * hours, 0, 100);
    S.clean = clamp(S.clean + cleanRate * hours, 0, 100);
    S.energy = clamp(S.energy + eRate * hours, 0, 100);
    if (S.sat <= 0) S.mood = clamp(S.mood - 3 * hours, 0, 100);
    if (S.clean <= 0) S.mood = clamp(S.mood - 2 * hours, 0, 100);
    var hp = (typeof S.health === 'number') ? S.health : 100;
    var vit = S.upgrades.vitamin ? 0.8 : 1;
    if (S.sat < 20) hp -= 4 * vit * hours;
    if (S.clean < 20) hp -= 3 * vit * hours;
    if (S.sat >= 60 && S.clean >= 50) hp += (S.upgrades.vitamin ? 2.25 : 1.5) * hours;
    S.health = clamp(hp, 0, 100);
    return eRate;
  }
  function advance(now) {
    var rawMs = Math.max(0, now - S.t);
    var capMs = offlineCapMs();
    var fullHours = Math.min(rawMs, capMs) / 3600000;
    var bankHours = Math.min(Math.max(0, rawMs - capMs), OFFLINE_BANK_MAX) / 3600000;
    if (fullHours <= 0 && bankHours <= 0) {
      advance.lastGain = { sec: 0, coins: 0, exp: 0, fish: 0 };
      advance.lastBank = { sec: 0, coins: 0, exp: 0, fish: 0 };
      S.t = now;
      return 0;
    }
    var remaining = fullHours, total = { coins: 0, exp: 0, fish: 0 };
    var bankGain = { coins: 0, exp: 0, fish: 0 };
    var autoSlept = false;
    for (var seg = 0; seg < 10 && remaining > 1e-7; seg++) {
      var mode = S.asleep ? 'sleep' : 'awake';
      var segDt = remaining;
      if (mode === 'awake' && !activeAway()) {
        if (S.energy <= 8) { S.asleep = true; sleeping = true; autoSlept = true; continue; }
        var awakeDecay = RATE.energy.awake * (activePersonality().id === 'lazy' ? 0.8 : 1);
        var tTired = (S.energy - 8) / Math.max(0.001, -awakeDecay);
        if (tTired < segDt) segDt = tTired;
      } else if (mode === 'sleep') {
        var sleepRate = sleepRatePerHour();
        if (sleepRate > 0) {
          var tWake = (99 - S.energy) / sleepRate;
          if (tWake < segDt) segDt = Math.max(0, tWake);
        }
      }
      if (segDt < 0) segDt = 0;
      applyStatSegment(segDt, mode);
      if (segDt > 0) {
        var got = applyProduction(segDt * 3600);
        total.coins += got.coins; total.exp += got.exp; total.fish += got.fish;
        remaining -= segDt;
      }
      if (S.asleep && S.energy >= 98.999999) { S.energy = 99; S.asleep = false; sleeping = false; }
      else if (!S.asleep && !activeAway() && S.energy <= 8) { S.asleep = true; sleeping = true; autoSlept = true; }
      if (segDt <= 0 && remaining > 1e-7) {
        if (S.asleep && S.energy >= 98.999999) { S.energy = 99; S.asleep = false; sleeping = false; }
        else if (!S.asleep && !activeAway() && S.energy <= 8) { S.asleep = true; sleeping = true; autoSlept = true; }
        else { break; }
      }
    }
    if (bankHours > 0) {
      var bg = applyProduction(bankHours * 3600 * OFFLINE_BANK_RATE);
      total.coins += bg.coins; total.exp += bg.exp; total.fish += bg.fish;
      bankGain = bg;
    }
    if (autoSlept && !quietMode && gameStarted && !activeAway()) say('有点困了…先睡一会儿', 2200);
    advance.lastGain = { sec: (fullHours + bankHours * OFFLINE_BANK_RATE) * 3600, coins: total.coins, exp: total.exp, fish: total.fish };
    advance.lastBank = { sec: bankHours * 3600, coins: bankGain.coins, exp: bankGain.exp, fish: bankGain.fish };
    checkTrial();
    S.t = now;
    return fullHours;
  }

  /* ---------------- 放置工坊 / 转生 / 试炼 ---------------- */
  function producerById(id) {
    for (var i = 0; i < PRODUCERS.length; i++) if (PRODUCERS[i].id === id) return PRODUCERS[i];
    return null;
  }
  function trialById(id) {
    for (var i = 0; i < TRIALS.length; i++) if (TRIALS[i].id === id) return TRIALS[i];
    return null;
  }
  function rebirthUpById(id) {
    for (var i = 0; i < REBIRTH_UPS.length; i++) if (REBIRTH_UPS[i].id === id) return REBIRTH_UPS[i];
    return null;
  }
  function prodMult() {
    var m = 1 + 0.12 * (S.ticks || 0);
    m *= 1 + 0.25 * (((S.rebirthUp && S.rebirthUp.prod) || 0));
    if (S.trials && S.trials.silent) m *= 1.20;
    if (S.trial === 'swift') m *= 0.50;
    if (S.trial === 'explorerTrial') m *= 0.60;
    m *= healthFactor();
    m *= 1 + 0.15 * (((S.stardustUp && S.stardustUp.prod) || 0));
    m *= 1 + masteryProdBonus();
    if (S.upgrades.observatory) m *= 1.20;
    if (Date.now() < goldProdUntil) m *= 2;
    if (activePolicy().id === 'explore' || activePolicy().id === 'challenge') m *= 0.85;
    m *= 1 + professionBond('merchant');
    m *= 1 + weeklyFocusBonus('prod');
    return m;
  }
  function producerRate(p) {
    var lv = (S.workshop && S.workshop[p.id]) || 0;
    if (lv <= 0) return 0;
    var step = Math.pow(1.5, Math.floor(lv / 10));
    return p.rate * lv * step * (1 + 0.02 * masteryLevelOf((S.masteryXp && S.masteryXp[p.id]) || 0)) * managerBonus(p);
  }
  function producerCost(p, lv) { return Math.floor(p.cost * Math.pow(p.growth, lv) * (S.upgrades.atelier ? 0.85 : 1)); }
  function totalProdBase() {
    var t = { coins: 0, exp: 0, fish: 0 };
    for (var i = 0; i < PRODUCERS.length; i++) {
      var p = PRODUCERS[i];
      t[p.out] += producerRate(p);
    }
    t.coins *= 1 + focusBuff('coins');
    t.exp *= 1 + focusBuff('exp');
    t.fish *= 1 + focusBuff('fish');
    return t;
  }
  function prodPerSec() {
    var b = totalProdBase(), m = prodMult();
    return { coins: b.coins * m * coinMult(), exp: b.exp * m * expMult(), fish: b.fish * m * fishRate() };
  }
  function tickCost() { return Math.floor(150 * Math.pow(3, S.ticks || 0)); }
  function totalWorkshopLv() {
    var n = 0;
    for (var k in S.workshop) n += S.workshop[k] || 0;
    return n;
  }
  function totalWorkshopLvOf(st) {
    var src = st || S, n = 0;
    if (src && src.workshop) for (var k in src.workshop) n += src.workshop[k] || 0;
    return n;
  }
  function unlockDef(key) {
    for (var i = 0; i < UNLOCK_DEFS.length; i++) if (UNLOCK_DEFS[i].key === key) return UNLOCK_DEFS[i];
    return null;
  }
  function unlockLv(key) { var d = unlockDef(key); return d ? d.lv : 0; }
  function isUnlocked(key) { return !!(S && S.unlocked && S.unlocked[key]); }
  function applyLevelUnlocks(lv, announce) {
    if (!S.unlocked || typeof S.unlocked !== 'object') S.unlocked = {};
    for (var i = 0; i < UNLOCK_DEFS.length; i++) {
      var d = UNLOCK_DEFS[i];
      if (lv >= d.lv && !S.unlocked[d.key]) {
        S.unlocked[d.key] = true;
        if (announce) { toast('🆕 新功能解锁：' + d.name + (d.tip ? ' —— ' + d.tip : '')); sfx('level'); }
      }
    }
  }
  function unlockNotice(before, after) {
    for (var i = 0; i < PRODUCERS.length; i++) {
      if (PRODUCERS[i].minLv > before && PRODUCERS[i].minLv <= after) {
        toast('🆕 工坊新设施解锁：' + PRODUCERS[i].ico + ' ' + PRODUCERS[i].name);
      }
    }
    if (before < 20 && after >= 20) toast('🌟 转生已解锁！去工坊的「转生」页看看吧');
    applyLevelUnlocks(after, true);
  }
  function applyProduction(sec) {
    if (!S.prodAcc || typeof S.prodAcc !== 'object') S.prodAcc = { coins: 0, exp: 0, fish: 0 };
    var base = totalProdBase();
    var mult = prodMult();
    var acc = S.prodAcc;
    acc.coins = (acc.coins || 0) + base.coins * mult * sec;
    acc.exp = (acc.exp || 0) + base.exp * mult * sec;
    acc.fish = (acc.fish || 0) + base.fish * mult * sec;
    if (!S.masteryXp || typeof S.masteryXp !== 'object') S.masteryXp = {};
    var mx = 1 + ((lineageById(S.lineage) || {}).mastery || 0);
    mx *= 1 + (activeSkill().mastery || 0);
    mx *= 1 + (gearBonus().mastery || 0);
    mx *= 1 + (relicBonus().mastery || 0);
    if (S.trials && S.trials.scholarTrial) mx *= 1.15;
    for (var mi = 0; mi < PRODUCERS.length; mi++) {
      var pp = PRODUCERS[mi], plv = (S.workshop && S.workshop[pp.id]) || 0;
      if (plv > 0) S.masteryXp[pp.id] = (S.masteryXp[pp.id] || 0) + plv * sec / 3600 * mx;
    }
    var wc = Math.floor(acc.coins), we = Math.floor(acc.exp), wf = Math.floor(acc.fish);
    acc.coins -= wc; acc.exp -= we; acc.fish -= wf;
    var got = { coins: 0, exp: 0, fish: 0 };
    if (wc > 0) got.coins = gainCoins(wc);
    if (we > 0) got.exp = addExp(we);
    if (wf > 0) got.fish = gainFish(wf);
    return got;
  }
  function producerUnlocked(p) {
    if (!p || !isUnlocked('fun')) return false;
    return levelInfo(S.exp).lv >= p.minLv;
  }
  function buyProducer(id, mode) {
    var p = producerById(id);
    if (!p) return;
    if (!isUnlocked('fun')) { toast('达到 Lv.' + unlockLv('fun') + ' 解锁「喵喵工坊」'); return; }
    if (levelInfo(S.exp).lv < p.minLv) { toast('达到 Lv.' + p.minLv + ' 解锁'); return; }
    if (!S.workshop || typeof S.workshop !== 'object') S.workshop = {};
    var lv = S.workshop[p.id] || 0;
    var n = mode === 'max' ? 100000 : (mode === '10' ? 10 : 1);
    var bought = 0, spent = 0;
    for (var i = 0; i < n && lv < 500; i++) {
      var c = producerCost(p, lv);
      if (S.coins < c) break;
      S.coins -= c; spent += c; lv++; bought++;
    }
    if (!bought) {
      toast(lv >= 500 ? '已达最高等级' : '金币不足～');
      return;
    }
    S.workshop[p.id] = lv;
    if (!S.masteryXp || typeof S.masteryXp !== 'object') S.masteryXp = {};
    S.masteryXp[p.id] = (S.masteryXp[p.id] || 0) + bought * 3;
    bump('work', 1);
    trackOnce('first_producer', 'first_producer_upgrade', { producer: p.id });
    trackEvent('producer_upgrade', { producer: p.id, bought: bought, level: lv });
    toast('升级成功：' + p.ico + p.name + ' Lv.' + lv + (bought > 1 ? '（×' + bought + '）' : '') + ' 花费 ' + fmtNum(spent) + ' 金币');
    burst('spark', 8);
    save(); refreshCurrent();
  }
  function buyTick() {
    if ((S.ticks || 0) >= 15) { toast('时间齿轮已满级'); return; }
    var c = tickCost();
    if (S.coins < c) { toast('金币不足～'); return; }
    S.coins -= c;
    S.ticks = (S.ticks || 0) + 1;
    toast('⏱ 时间齿轮 Lv.' + S.ticks + '：生产速度 +' + (S.ticks * 12) + '%');
    burst('spark', 8);
    save(); refreshCurrent();
  }
  function rebirthGain() {
    var lv = levelInfo(S.exp).lv;
    if (lv < 20) return 0;
    var v = (lv - 19) + totalWorkshopLv() * 0.25 + (S.totalExplores || 0) * 0.02;
    v *= 1 + (S.rebirths || 0) * 0.10;
    return Math.max(1, Math.floor(v * 2));
  }
  function rebirthStartLevel() {
    var lv = Math.max(0, Math.min(10, (S.rebirthUp && S.rebirthUp.startLv) || 0));
    return 1 + lv * 3;
  }
  function autoRebirthLevel() {
    return Math.max(30, rebirthStartLevel() + 10);
  }
  function resetRun(skipStartLevel) {
    S.runCount = (S.runCount || 0) + 1;
    S.runStats = {};
    S.runGoalsClaimed = [];
    S.exp = skipStartLevel ? 0 : newExpForLevel(rebirthStartLevel());
    S.coins = 50 + 150 * (((S.rebirthUp && S.rebirthUp.start) || 0));
    S.fish = 0;
    S.sat = 72; S.mood = 76; S.clean = 84; S.energy = 80; S.health = 100;
    S.asleep = false;
    sleeping = false;
    S.upgrades = {};
    S.workshop = {};
    S.ticks = 0;
    S.exped = null;
    S.prodAcc = { coins: 0, exp: 0, fish: 0 };
    S.trial = null;
    if (S.challenge) {
      S.challenge.active = false;
      S.challenge.hp = 0;
      S.challenge.defeated = false;
      S.challenge.enemyHp = challengeMaxHp(S.challenge.stage);
      if (!CHALLENGE_STANCES[S.challenge.stance]) S.challenge.stance = 'balance';
      S.challenge.blessings = [];
      S.challenge.blessingOffer = [];
      S.challenge.catSkillAt = 0;
      S.challenge.catGuardUntil = 0;
      S.challenge.catFuryUntil = 0;
      S.challenge.bossTurn = 0;
    }
    if (eventEl && eventEl.parentNode) eventEl.parentNode.removeChild(eventEl);
    eventEl = null; eventNext = 0;
    if (el.stage) el.stage.classList.remove('night');
    S.t = Date.now();
    dirty = true;
  }
  function doRebirth(lineageId, auto) {
    if (levelInfo(S.exp).lv < 20) { toast('达到 Lv.20 才能转生'); return; }
    var g = rebirthGain();
    if (g <= 0) { toast('还没达到转生条件'); return; }
    if (S.trial) { toast('试炼进行中，完成或放弃试炼后才能转生'); return; }
    if (!auto) {
      var nowR = Date.now();
      if (nowR > pendingRebirthUntil) {
        pendingRebirthUntil = nowR + 4000;
        toast('⚠️ 转生会清空等级、金币、工坊和探险进度，再点一次确认');
        return;
      }
      pendingRebirthUntil = 0;
    }
    var chosenLineage = lineageId || S.nextLineage || S.lineage || 'merchant';
    S.lineage = lineageByChosen(chosenLineage);
    S.nextLineage = '';
    S.paw = (S.paw || 0) + g;
    S.totalPaw = (S.totalPaw || 0) + g;
    S.rebirths = (S.rebirths || 0) + 1;
    trackOnce('first_rebirth', 'first_rebirth', { lineage: S.lineage });
    trackEvent('rebirth', { count: S.rebirths, lineage: S.lineage });
    resetRun();
    trackEvent('rebirth', { count: S.rebirths || 0, gift_paw: g, level: levelInfo(S.exp).lv, paw: S.paw || 0 });
    toast('🌟 转生成功！猫爪印 +' + g + '，这是第 ' + S.rebirths + ' 次轮回');
    say('又长大一次啦，我们从头再来！✨', 3000);
    burst('spark', 20);
    save(); refreshCurrent();
  }
  function lineageByChosen(id) {
    var lg = lineageById(id);
    return lg ? lg.id : 'merchant';
  }
  function tryStarReset() {
    if ((S.rebirths || 0) < 3 || levelInfo(S.exp).lv < 20) { toast('星尘升华需要完成 3 次转生并达到 Lv.20'); return; }
    if (Date.now() > starConfirmUntil) { starConfirmUntil = Date.now() + 4000; toast('✨ 再点一次「星尘升华」确认重置'); return; }
    starConfirmUntil = 0;
    var gain = starGain();
    S.stardust = (S.stardust || 0) + gain;
    S.starReset = (S.starReset || 0) + 1;
    S.trial = null;
    S.exped = null;
    resetRun();
    S.rebirths = 0;
    S.paw = 0;
    S.lineage = S.nextLineage || S.lineage;
    S.nextLineage = '';
    toast('✨ 星尘升华完成！星尘 +' + gain + ' · 第 ' + S.starReset + ' 次升华');
    burst('spark', 20);
    save(); refreshCurrent();
  }
  function buyStarUp(id) {
    var up = starUpById(id);
    if (!up) return;
    if (!S.stardustUp || typeof S.stardustUp !== 'object') S.stardustUp = {};
    var lv = S.stardustUp[id] || 0;
    if (lv >= up.max) { toast('已满级'); return; }
    var c = starCost(up, lv);
    if ((S.stardust || 0) < c) { toast('星尘不足，星尘升华可以获得更多'); return; }
    S.stardust -= c;
    S.stardustUp[id] = lv + 1;
    toast('✨ ' + up.ico + ' ' + up.name + ' Lv.' + (lv + 1));
    save(); refreshCurrent();
  }
  function startTrial(id) {
    var tr = trialById(id);
    if (!tr) return;
    if ((S.rebirths || 0) < 1) { toast('完成 1 次转生后解锁试炼'); return; }
    if (S.trial) { toast('已有试炼进行中'); return; }
    if (S.trials && S.trials[id]) { toast('该试炼已通关'); return; }
    if (tr.lineage && S.lineage !== tr.lineage) { toast('需要「' + ((lineageById(tr.lineage) || {}).name || tr.lineage) + '」血统才能开始'); return; }
    var nowT = Date.now();
    if (pendingTrialId !== id || nowT > pendingTrialUntil) {
      pendingTrialId = id; pendingTrialUntil = nowT + 4000;
      toast('⚠️ 开始试炼会重置本轮进度，再点一次确认');
      return;
    }
    pendingTrialId = ''; pendingTrialUntil = 0;
    resetRun(true);
    S.trial = id;
    if (!S.trials) S.trials = {};
    toast('开始试炼：' + tr.ico + tr.name + ' —— 达到 Lv.' + tr.target + ' 通关');
    say('新的试炼开始了，加油！');
    save(); refreshCurrent();
  }
  function abandonTrial() {
    if (!S.trial) return;
    var nowA = Date.now();
    if (nowA > pendingAbandonUntil) { pendingAbandonUntil = nowA + 4000; toast('⚠️ 放弃试炼会重置本轮进度，再点一次确认'); return; }
    pendingAbandonUntil = 0;
    resetRun();
    toast('已放弃试炼，本轮进度重置');
    save(); refreshCurrent();
  }
  function checkTrial() {
    if (!S.trial) return;
    var tr = trialById(S.trial);
    if (!tr) { S.trial = null; return; }
    if (levelInfo(S.exp).lv >= tr.target) {
      if (!S.trials) S.trials = {};
      S.trials[tr.id] = 1;
      S.trial = null;
      S.stardust = (S.stardust || 0) + 2;
      toast('✨ 试炼通关！' + tr.rewardText + ' · 星尘 +2');
      say('试炼通过啦，我变强了！', 3000);
      burst('spark', 16);
      save();
    }
  }
  function rebirthUpCost(up, lv) { return Math.floor(up.base * Math.pow(up.growth, lv)); }
  function buyRebirthUp(id) {
    var up = rebirthUpById(id);
    if (!up) return;
    if (!S.rebirthUp || typeof S.rebirthUp !== 'object') S.rebirthUp = {};
    var lv = S.rebirthUp[id] || 0;
    if (lv >= up.max) { toast('已满级'); return; }
    if (id === 'autoRebirth' && (S.rebirths || 0) < 1) { toast('需要先完成 1 次转生'); return; }
    var c = rebirthUpCost(up, lv);
    if ((S.paw || 0) < c) { toast('猫爪印不足，转生可以获得更多'); return; }
    S.paw -= c;
    S.rebirthUp[id] = lv + 1;
    toast('🌟 ' + up.ico + ' ' + up.name + ' Lv.' + (lv + 1));
    save(); refreshCurrent();
  }
  function autoManagePass() {
    if (!S || !S.autoBuy || !S.autoBuy.on || !S.managers) return 0;
    var mode = S.autoBuy.mode || 'balanced';
    var keep = mode === 'steady' ? 0.6 : (mode === 'aggressive' ? 0.15 : 0.35);
    var changed = 0;
    PRODUCERS.forEach(function (p) {
      if (!S.managers[p.id] || S.cats.indexOf(S.managers[p.id]) < 0) return;
      if (levelInfo(S.exp).lv < p.minLv) return;
      var lv = (S.workshop && S.workshop[p.id]) || 0;
      if (lv >= 500) return;
      var c = producerCost(p, lv);
      if (c > S.coins) return;
      if (S.coins - c < S.coins * keep) return;
      S.coins -= c;
      S.workshop[p.id] = lv + 1;
      if (!S.masteryXp || typeof S.masteryXp !== 'object') S.masteryXp = {};
      S.masteryXp[p.id] = (S.masteryXp[p.id] || 0) + 2;
      S.autoBuy.count = (S.autoBuy.count || 0) + 1;
      changed++;
    });
    return changed;
  }
  function autoManage(now) {
    if (!S || !S.autoBuy || !S.autoBuy.on || !S.managers) return;
    if (now - lastAutoManage < 1800) return;
    lastAutoManage = now;
    var changed = autoManagePass();
    if (changed) { dirty = true; save(); }
  }
  function autoEnabled(id) { return !S.autoToggles || S.autoToggles[id] !== false; }
  function autoPetMaxLevel() { return 10; }
  function autoPetLevel() {
    var v = S && S.upgrades ? S.upgrades.autopet : 0;
    v = Number(v);
    if (!isFinite(v) || v <= 0) return 0;
    return Math.min(autoPetMaxLevel(), Math.floor(v));
  }
  function autoPetInterval(lv) {
    lv = Math.max(1, Math.min(autoPetMaxLevel(), Math.floor(lv || 1)));
    return 6 / (1 + 1.5 * (lv - 1));
  }
  function autoPetIntervalText(sec) {
    var v = sec >= 1 ? Math.round(sec * 10) / 10 : Math.round(sec * 100) / 100;
    return v + ' 秒';
  }
  function autoPetCost(lv) {
    lv = Math.max(0, Math.min(autoPetMaxLevel() - 1, Math.floor(lv || 0)));
    var cost = 500 * Math.pow(1.5, lv);
    if (cost >= 10000) return Math.round(cost / 1000) * 1000;
    if (cost >= 1000) return Math.round(cost / 100) * 100;
    return Math.round(cost / 50) * 50;
  }
  function applyAutoPets(n) {
    if (!(n > 0)) return;
    var clicks = Math.min(300, Math.floor(n));
    if (clicks <= 0) return;
    var aid = S.activeCat;
    S.pets += clicks;
    S.mood = clamp(S.mood + 1.5 * clicks, 0, 100);
    S.affinity[aid] = (S.affinity[aid] || 0) + clicks;
    addCoinsRaw(2 * clicks);
    addExpRaw(clicks);
    for (var i = 0; i < clicks; i++) bump('pet');
  }
  function autoPetOnce(now) {
    now = now || Date.now();
    S.pets++;
    S.mood = clamp(S.mood + 1.5, 0, 100);
    S.affinity[S.activeCat] = (S.affinity[S.activeCat] || 0) + 1;
    addCoinsRaw(2);
    addExpRaw(1);
    bump('pet');
    if (now - lastAutoPetFxAt >= 2500) { lastAutoPetFxAt = now; petReact(); }
    dirty = true;
  }
  function autoPetTick(now) {
    var lv = autoPetLevel();
    if (!lv) return;
    if (activeAway() || S.asleep) return;
    var intervalMs = autoPetInterval(lv) * 1000;
    if (!lastAutoPetAt || now - lastAutoPetAt > Math.max(3000, intervalMs * 3)) { lastAutoPetAt = now; return; }
    var guard = 0;
    while (now - lastAutoPetAt >= intervalMs && guard++ < 50) {
      lastAutoPetAt += intervalMs;
      autoPetOnce(now);
    }
  }
  function autoTick(now) {
    var ru = S.rebirthUp || {};
    if (!ru.autoFeed && !ru.autoPlay && !ru.autoBath && !ru.autoExplore && !ru.autoRebirth) return;
    if (activeAway() || S.asleep) return;
    var did = false;
    if (ru.autoFeed && autoEnabled('autoFeed') && S.sat < 55 && S.coins >= 5 && now - autoT.feed > 20000) { autoT.feed = now; ACTIONS.feed(); did = true; }
    if (ru.autoPlay && autoEnabled('autoPlay') && S.mood < 70 && S.energy >= 12 && now - autoT.play > 25000) { autoT.play = now; ACTIONS.play(); did = true; }
    if (ru.autoBath && autoEnabled('autoBath') && S.clean < 60 && S.coins >= (S.upgrades.washer ? 1 : 2) && now - autoT.bath > 40000) { autoT.bath = now; ACTIONS.bath(); did = true; }
    if (ru.autoExplore && autoEnabled('autoExplore') && !S.exped && now - autoT.explore > 45000) {
      var lv = levelInfo(S.exp).lv, pz = null;
      for (var i = 0; i < ZONES.length; i++) if (lv >= ZONES[i].minLv) pz = ZONES[i];
      if (pz && !canDispatch(pz)) { autoT.explore = now; dispatch(pz.id); did = true; }
    }
    if (ru.autoRebirth && autoEnabled('autoRebirth') && !S.trial && (S.rebirths || 0) >= 1 && levelInfo(S.exp).lv >= autoRebirthLevel()) { doRebirth(null, true); did = true; }
    if (did) save();
  }
  function offlineAutoExplore(awayMs, ru) {
    if (!S || !ru || !ru.autoExplore || !autoEnabled('autoExplore') || S.trial || S.exped) return 0;
    var cid = expedCatPick();
    if (S.asleep && cid === S.activeCat) return 0;
    var lv = levelInfo(S.exp).lv, z = null;
    for (var i = 0; i < ZONES.length; i++) if (lv >= ZONES[i].minLv) z = ZONES[i];
    if (!z) return 0;
    var dur = z.mins * 60000 * (S.upgrades.pack ? 0.85 : 1);
    var maxCycles = Math.min(30, Math.floor(awayMs / Math.max(60000, dur)));
    var cycles = 0;
    for (var c = 0; c < maxCycles; c++) {
      if (cid === S.activeCat) {
        if (S.energy < 15 || S.sat < 20 || S.asleep) break;
        S.energy = clamp(S.energy - 15, 0, 100);
        S.sat = clamp(S.sat - 15, 0, 100);
      }
      S.exped = { zone: z.id, startAt: 0, endAt: 0, total: dur, eventTimes: [], eventIdx: 0, pendingEvent: null, cat: cid };
      finishExped(false, true);
      cycles++;
    }
    return cycles;
  }
  function runOfflineAuto(before, awayMs, now) {
    var report = { care: { feed: 0, play: 0, bath: 0 }, managerBuys: 0, autoExploreRuns: 0, autoRebirth: 0, catsGained: 0, gearGained: 0, eventsPending: false, autoPets: 0 };
    var ru = S.rebirthUp || {};
    var guard = 0;
    if (!S.asleep && !activeAway()) {
      while (guard++ < 30) {
        var acted = false;
        if (ru.autoFeed && autoEnabled('autoFeed') && S.sat < 55 && S.coins >= 5) { var f0 = S.totalFeeds; ACTIONS.feed(); if (S.totalFeeds > f0) { report.care.feed++; acted = true; } }
        if (ru.autoBath && autoEnabled('autoBath') && S.clean < 60 && S.coins >= (S.upgrades.washer ? 1 : 2)) { var b0 = S.totalBaths; ACTIONS.bath(); if (S.totalBaths > b0) { report.care.bath++; acted = true; } }
        if (ru.autoPlay && autoEnabled('autoPlay') && S.mood < 70 && S.energy >= 12) { var p0 = S.totalPlays; ACTIONS.play(); if (S.totalPlays > p0) { report.care.play++; acted = true; } }
        if (!acted) break;
      }
    }
    var autoPetLv = autoPetLevel();
    if (autoPetLv && !S.asleep && !activeAway()) {
      var petIntervalMs = autoPetInterval(autoPetLv) * 1000;
      var petN = Math.min(300, Math.floor(awayMs / Math.max(50, petIntervalMs)));
      if (petN > 0) { applyAutoPets(petN); report.autoPets = petN; }
    }
    if (S.autoBuy && S.autoBuy.on && S.managers) {
      var buysBefore = S.autoBuy.count || 0;
      for (var step = 0; step < 200; step++) {
        if (!autoManagePass()) break;
      }
      report.managerBuys = (S.autoBuy.count || 0) - buysBefore;
    }
    if (ru.autoExplore && autoEnabled('autoExplore') && !before.hadExped && !S.trial) {
      report.autoExploreRuns = offlineAutoExplore(awayMs, ru);
    }
    if (ru.autoRebirth && autoEnabled('autoRebirth') && !S.trial && !S.exped && (S.rebirths || 0) >= 1 && levelInfo(S.exp).lv >= autoRebirthLevel()) {
      doRebirth(null, true);
      report.autoRebirth = 1;
    }
    report.catsGained = Math.max(0, S.cats.length - before.cats);
    report.gearGained = Math.max(0, (S.gearFound || 0) - before.gearFound);
    report.eventsPending = !!(S.exped && S.exped.pendingEvent);
    return report;
  }

  function returnGiftFor(rawMs) {
    if (!(rawMs >= 24 * 3600 * 1000)) return null;
    var hours = rawMs >= 7 * 86400000 ? 6 : (rawMs >= 3 * 86400000 ? 3 : 1);
    var wasQuiet = quietMode;
    quietMode = true;
    var got = applyProduction(hours * 3600);
    quietMode = wasQuiet;
    if (rawMs >= 7 * 86400000 && (!S.returnGift || S.returnGift.claimed)) S.returnGift = { days: Math.floor(rawMs / 86400000), claimed: false };
    return { hours: hours, days: Math.floor(rawMs / 86400000), coins: got.coins, exp: got.exp, fish: got.fish };
  }
  function claimReturnGift() {
    if (!S.returnGift || S.returnGift.claimed) { toast('暂无可领取的回归礼盒'); return; }
    var was = quietMode;
    quietMode = true;
    var got = applyProduction(1800);
    quietMode = was;
    if (!got.coins && !got.exp && !got.fish) { addCoinsRaw(200); addExpRaw(50); got.coins = 200; got.exp = 50; }
    S.gearDust = (S.gearDust || 0) + 20;
    S.returnGift.claimed = true;
    trackEvent('return_gift_claim', { days: S.returnGift.days || 7, coins: got.coins || 0 });
    toast('🎁 回归礼盒：金币 +' + fmtNum(got.coins || 0) + ' 经验 +' + fmtNum(got.exp || 0) + ' 粉尘 +20');
    burst('spark', 12);
    save(); refreshCurrent();
  }
  function offlineReportMuted() { return !!(SET && SET.offlineQuietDate === dayKey(0)); }

  /* ---------------- 语气 ---------------- */
  function worst() {
    var arr = [['sat', S.sat], ['mood', S.mood], ['clean', S.clean], ['energy', S.energy], ['health', (typeof S.health === 'number' ? S.health : 100)]];
    arr.sort(function (a, b) { return a[1] - b[1]; });
    return arr[0];
  }
  function moodOfPet() {
    if (S.asleep) return 'sleepy';
    if (S.clean < 30) return 'dirty';
    var w = worst();
    if (w[1] < 22) return 'sad';
    if (S.mood >= 80) return 'happy';
    return 'normal';
  }

  var LINES = {
    hungry: ['肚子在叫了…', '有吃的吗？', '咕噜咕噜…', '想吃小鱼干'],
    dirty:  ['我身上有点痒', '该洗澡啦', '毛毛打结了…'],
    tired:  ['好困，眼睛睁不开', '想睡一会儿…', '呼…好累'],
    lonely: ['陪我玩一下嘛', '有点无聊…', '你在忙什么呀'],
    happy:  ['今天心情超好！', '最喜欢你了', '再来一次！', '喵～'],
    clean:  ['我很干净的哦', '香香的～']
  };
  function ambientLine() {
    if (S.asleep || activeAway()) return null;
    var w = worst();
    if (w[1] < 30) {
      if (w[0] === 'sat') return pick(LINES.hungry);
      if (w[0] === 'clean') return pick(LINES.dirty);
      if (w[0] === 'energy') return pick(LINES.tired);
      return pick(LINES.lonely);
    }
    if (S.mood >= 85) return pick(LINES.happy);
    if (S.clean >= 95) return pick(LINES.clean);
    return Math.random() < 0.5 ? pick(LINES.happy) : null;
  }

  /* ---------------- DOM ---------------- */
  var $ = function (id) { return document.getElementById(id); };
  var el = {};
  function cacheDom() {
    ['pet', 'petWrap', 'fxLayer', 'bubble', 'bubbleText', 'stage', 'petName', 'stageTag',
     'lvFill', 'lvText', 'coinNum', 'coinBox', 'fishNum', 'signBtn', 'miniBtn', 'hint',
     'decoLayer', 'satNum', 'satBar', 'moodNum', 'moodBar', 'cleanNum', 'cleanBar', 'energyNum', 'energyBar',
     'onlineBtn', 'comboBadge', 'comboNum', 'sleepBox', 'sleepPct', 'sleepFill', 'sleepEta', 'healthNum', 'healthBar']
      .forEach(function (k) { el[k] = $(k); });
    el.actBtns = document.querySelectorAll('.act, .room-act');
    el.tabBtns = document.querySelectorAll('.tab');
  }

  /* ---------------- 反馈 ---------------- */
  function say(text, ms) {
    if (!text || quietMode) return;
    el.bubbleText.textContent = text;
    el.bubble.hidden = false;
    el.bubble.classList.add('show');
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(function () { el.bubble.classList.remove('show'); }, ms || 2600);
  }
  function toast(text) {
    if (quietMode) return;
    var wrap = $('toastWrap');
    if (!wrap) return;
    var d = document.createElement('div');
    d.className = 'toast';
    d.textContent = text;
    wrap.appendChild(d);
    setTimeout(function () { d.remove(); }, 2900);
  }
  function floatText(text, kind) {
    if (quietMode) return;
    var d = document.createElement('div');
    d.className = 'float-txt ' + (kind || '');
    d.textContent = text;
    d.style.left = (44 + Math.random() * 12) + '%';
    d.style.top = (46 + Math.random() * 10) + '%';
    el.fxLayer.appendChild(d);
    setTimeout(function () { d.remove(); }, 1000);
  }
  function burst(type, n) {
    if (quietMode || (SET && SET.anim === 'off')) return;
    n = n || 8;
    for (var i = 0; i < n; i++) {
      var d = document.createElement('div');
      var r = Math.random();
      if (type === 'bubble') {
        d.className = 'bubble-fx';
        var s = 8 + Math.random() * 16;
        d.style.width = s + 'px'; d.style.height = s + 'px';
        d.style.left = (30 + Math.random() * 40) + '%';
        d.style.top = (30 + Math.random() * 40) + '%';
        d.style.animationDelay = (r * 0.35) + 's';
      } else if (type === 'spark') {
        d.className = 'spark';
        d.style.left = '50%'; d.style.top = '50%';
        d.style.setProperty('--dx', (Math.random() * 120 - 60) + 'px');
        d.style.setProperty('--dy', (Math.random() * -90 - 10) + 'px');
        d.style.animationDelay = (r * 0.25) + 's';
      } else {
        d.className = 'drop-fx';
        d.style.left = (35 + Math.random() * 30) + '%';
        d.style.top = (40 + Math.random() * 20) + '%';
        d.style.animationDelay = (r * 0.3) + 's';
      }
      el.fxLayer.appendChild(d);
      (function (node) { setTimeout(function () { node.remove(); }, 1500); })(d);
    }
  }
  function shake() {
    if (SET && SET.anim === 'off') return;
    el.pet.style.animation = 'none';
    void el.pet.offsetWidth;
    el.pet.style.animation = 'breathe 3.4s ease-in-out infinite';
  }

  /* ---------------- 动作 ---------------- */
  var ACTIONS = {
    feed: function () {
      if (activeAway()) return say('猫猫出门探险啦，等它回来～');
      if (S.asleep) return say('嘘…它在睡觉');
      if (S.coins < 5) return say('金币不够啦，多陪它玩玩');
      if (S.sat >= 96) return say('我吃饱啦，再吃要胖了');
      S.coins -= 5;
      var b = S.upgrades.bowl ? 8 : 0;
      S.sat = clamp(S.sat + 24 + b, 0, 100);
      S.mood = clamp(S.mood + 4 + (b ? 2 : 0), 0, 100);
      S.clean = clamp(S.clean - 3, 0, 100);
      S.totalFeeds = (S.totalFeeds || 0) + 1;
      addAff(activePersonality().id === 'glutton' ? 3 : 2); bump('feed'); addExp(3);
      burst('drop', 10);
      floatText('饱食 +' + (24 + b), 'up');
      say(pick(['好香！谢谢～', '吧唧吧唧…', '还要还要！']));
    },
    play: function () {
      if (activeAway()) return say('猫猫出门探险啦，等它回来～');
      if (S.asleep) return say('嘘…它在睡觉');
      if (S.energy < 12) return say('太困了，玩不动…让它睡会儿');
      var eCost = 9 - (S.upgrades.wand ? 2 : 0);
      S.mood = clamp(S.mood + 20 + (S.upgrades.wand ? 5 : 0), 0, 100);
      S.energy = clamp(S.energy - eCost, 0, 100);
      S.sat = clamp(S.sat - 4, 0, 100);
      S.clean = clamp(S.clean - 5, 0, 100);
      S.totalPlays = (S.totalPlays || 0) + 1;
      var c = gainCoins(3 + (S.upgrades.yarn ? 4 : 0));
      addAff(3); bump('play'); addExp(5);
      burst('spark', 10);
      floatText('心情 +' + (20 + (S.upgrades.wand ? 5 : 0)) + '  金币 +' + c, 'up');
      say(pick(['再来再来！', '接住啦！', '喵哈哈～']));
    },
    bath: function () {
      if (activeAway()) return say('猫猫出门探险啦，等它回来～');
      if (S.asleep) return say('嘘…它在睡觉');
      var cost = S.upgrades.washer ? 1 : 2;
      if (S.coins < cost) return say('金币不够买泡泡了');
      if (S.clean >= 97) return say('我很干净呀，不用洗');
      S.coins -= cost;
      var add = 36 + (S.upgrades.washer ? 8 : 0);
      S.clean = clamp(S.clean + add, 0, 100);
      S.mood = clamp(S.mood + 5, 0, 100);
      S.totalBaths = (S.totalBaths || 0) + 1;
      addAff(1); bump('bath'); addExp(4);
      burst('bubble', 16);
      floatText('清洁 +' + add, 'up');
      say(pick(['泡泡好多！', '洗完香香的', '别弄到耳朵里啦']));
    },
    sleep: function () {
      if (activeAway()) return say('猫猫出门探险啦，等它回来～');
      S.asleep = !S.asleep;
      sleeping = S.asleep;
      if (S.asleep) {
        say('晚安…zzZ');
        el.stage.classList.add('night');
      } else {
        say('睡饱啦，精神满满！');
        el.stage.classList.remove('night');
        burst('spark', 8);
      }
      dirty = true;
      save();
    }
  };

  function petReact() {
    var p = activePersonality();
    var pool = [
      { cls: 'react-jump', fx: '💗', lines: ['喵～好舒服！', '再摸一下嘛～', '喜欢你摸摸！'] },
      { cls: 'react-wiggle', fx: '✨', lines: ['嘿嘿，痒痒的～', '尾巴都翘起来啦！', '蹭蹭你的手～'] },
      { cls: 'react-float', fx: '🎵', lines: ['咕噜咕噜…', '好开心！', '喵呜～'] }
    ];
    if (p.id === 'clingy') pool = pool.concat([{ cls: 'react-jump', fx: '💞', lines: ['最喜欢你啦！', '不要停嘛～', '贴贴！'] }]);
    if (p.id === 'aloof') pool = pool.concat([{ cls: 'react-wiggle', fx: '😼', lines: ['才、才没有很开心呢…', '勉强让你摸一下。', '哼，手感还不错。'] }]);
    if (p.id === 'glutton') pool = pool.concat([{ cls: 'react-jump', fx: '🍖', lines: ['摸完可以开饭吗？', '肚子咕咕叫了…', '有零食的味道？'] }]);
    if (p.id === 'curious') pool = pool.concat([{ cls: 'react-float', fx: '🔍', lines: ['你的手在动什么呀？', '这是什么新玩具？', '我看看你的手！'] }]);
    if (p.id === 'lazy') pool = pool.concat([{ cls: 'react-wiggle', fx: '😴', lines: ['再躺一会儿…', '摸得我都困了…', '呼噜呼噜…'] }]);
    var r = pick(pool);
    el.pet.classList.remove('react-jump', 'react-wiggle', 'react-float');
    void el.pet.offsetWidth;
    el.pet.classList.add(r.cls);
    clearTimeout(petReactTimer);
    petReactTimer = setTimeout(function () { el.pet.classList.remove(r.cls); }, 700);
    floatText(r.fx + ' ' + pick(['+2 心情', '亲密度 +1', '喵～']), 'up');
    burst(Math.random() < 0.35 ? 'spark' : 'bubble', Math.random() < 0.5 ? 3 : 4);
    say(pick(r.lines), 1700);
  }
  function pet() {
    var now = Date.now();
    if (activeAway()) { say('猫猫出门探险啦～'); return; }
    if (S.asleep) { say(pick(['（翻了个身）zzZ', '唔…再睡五分钟…', '（把脸埋进爪子里）zzZ'])); floatText('💤', 'up'); return; }
    if (now - lastPetAt < 420) return;
    lastPetAt = now;
    sfx('pet');
    petCombo++;
    S.pets++;
    comboHit();
    var petBuff = Date.now() < goldPetUntil ? 2 : 1;
    S.mood = clamp(S.mood + 2.2 * petBuff, 0, 100);
    if (petCombo % 3 === 1) gainCoins(petBuff * (1 + (activeSkill().petCoin || 0)) * (S.upgrades.scratch ? 1.5 : 1));
    addAff(petBuff); bump('pet'); addExp(petBuff);
    petReact();
    if (petCombo % 5 === 0) burst('spark', 6);
    dirty = true; paint();
  }

  function decoInteract(id, node) {
    if (!S) return;
    var d = decoById(id);
    if (!d) return;
    var r = DECO_REACTIONS[id] || { line: d.name + '轻轻晃了晃。', cat: '' };
    if (node) {
      var cls = r.cls || 'deco-pop';
      node.classList.remove('deco-pop', 'deco-spin', 'deco-wiggle');
      void node.offsetWidth;
      node.classList.add(cls);
      setTimeout(function () { node.classList.remove(cls); }, 760);
    }
    sfx('click');
    burst(r.fx || 'spark', 6);
    floatText(r.fx === 'bubble' ? '💧' : '✨', 'up');
    if (!activeAway()) say(r.cat || ('这个' + d.name + '好可爱～'), 2300);
  }
  function signRewardIndex(streak) { return (Math.max(1, streak) - 1) % 7; }
  function signIn() {
    var today = dayKey(0);
    if (S.lastSign === today) { say('今天已经签过啦'); toast('今天已经签到过了，明天再来～'); return; }
    var y = dayKey(-1);
    S.streak = (S.lastSign === y) ? S.streak + 1 : 1;
    S.lastSign = today;
    var rw = SIGN_REWARDS[signRewardIndex(S.streak)];
    var c = grantCoins(rw.coins, 120);
    var e = grantExp(rw.exp, 120);
    var f = rw.fish ? grantFish(rw.fish, 30) : 0;
    burst('spark', 12);
    floatText('金币 +' + c, 'up');
    say('签到成功！连续 ' + S.streak + ' 天 🎁' + (f ? ' 额外小鱼干 +' + f : ''));
    dirty = true; save(); refreshCurrent();
    if ($('signSheet') && !$('signSheet').hidden) renderSignSheet();
  }

  /* ---------------- 探险 ---------------- */
  function expedCatPick() {
    var cid = S.expedCat;
    if (!cid || S.cats.indexOf(cid) < 0) cid = S.activeCat;
    return cid;
  }
  function activeAway() {
    return !!(S && S.exped && (S.exped.cat || S.activeCat) === S.activeCat);
  }
  function canDispatch(zone) {
    if (S.exped) return '猫猫正在探险中';
    if (levelInfo(S.exp).lv < zone.minLv) return '需要 Lv.' + zone.minLv + ' 解锁';
    if (expedCatPick() === S.activeCat) {
      if (S.asleep) return '它在睡觉，先叫醒它';
      if (S.sat < 20) return '太饿了，先喂点东西';
      if (S.energy < 15) return '精力不足，让它休息一下';
    }
    return '';
  }
  function dispatch(zoneId) {
    var z = zoneById(zoneId);
    if (!z) return;
    if (S.expedRun && !S.expedRun.done) { toast('远征进行中，先完成或撤离当前远征'); return; }
    var err = canDispatch(z);
    if (err) { toast(err); say(err); return; }
    var cid = expedCatPick();
    var now = Date.now();
    var route = EXPED_ROUTES[S.expedRoute] || EXPED_ROUTES.balanced;
    var dur = z.mins * 60000 * (S.upgrades.pack ? 0.85 : 1) * route.dur;
    if (cid === S.activeCat) {
      S.sat = clamp(S.sat - 15, 0, 100);
      S.energy = clamp(S.energy - 15, 0, 100);
    }
    S.exped = { zone: z.id, startAt: now, endAt: now + dur, total: dur, eventTimes: [0.25, 0.55, 0.82].map(function (r) { return now + dur * r; }), eventIdx: 0, pendingEvent: null, cat: cid, route: route.id, routeMult: route.reward, squad: validExpedSquad().slice(), squadBonus: expedSquadBonus() };
    ensureDaily();
    save();
    var ec = catById(cid);
    say((cid === S.activeCat ? '出发去' : '让' + (ec ? ec.name : '猫猫') + '出发去') + z.name + '啦！');
    toast('🧭 ' + (ec ? ec.name : '猫猫') + '出发去' + z.name + '，' + fmtMins(z.mins) + '后回来');
    burst('spark', 8);
    refreshCurrent();
  }
  function finishExped(early, silent) {
    var e = S.exped;
    if (!e) return;
    var z = zoneById(e.zone);
    if (!z) { S.exped = null; return; }
    var now = Date.now();
    var ratio = early ? clamp((now - e.startAt) / Math.max(1, e.endAt - e.startAt), 0, 1) : 1;
    var explorerId = (e.cat && S.cats.indexOf(e.cat) >= 0) ? e.cat : S.activeCat;
    var p = (S.personalities && S.personalities[explorerId] && personalityById(S.personalities[explorerId])) || PERSONALITIES[0];
    var explorerSkill = catSkillOf(explorerId);
    var lg = lineageById(S.lineage);
    var gbx = gearBonus(), rbx = relicBonus();
    var lv = levelInfo(S.exp).lv;
    var lvScale = 1 + Math.max(0, lv - 1) * 0.06;
    var exploreBonus = (p.id === 'curious' ? 1.10 : 1) * (1 + ((lg && lg.explore) || 0)) * (1 + 0.10 * ((S.stardustUp && S.stardustUp.explore) || 0)) * (1 + ((explorerSkill || {}).explore || 0)) * (1 + (gbx.explore || 0)) * (1 + (rbx.explore || 0)) * ((S.trials && S.trials.gourmetTrial) ? 1.15 : 1) * (activePolicy().id === 'explore' ? 1.30 : (activePolicy().id === 'trade' ? 0.85 : 1)) * (1 + ((e && e.squadBonus) || 0)) * ((e && e.routeMult) || 1) * (1 + professionBond('explorer')) * (1 + weeklyFocusBonus('explore'));
    S.exped = null;
    function rnd(a) { return Math.floor(a[0] + Math.random() * (a[1] - a[0] + 1)); }
    var coins = Math.round(rnd(z.coins) * coinMult() * (1 + (S.upgrades.bell ? 0.20 : 0)) * exploreBonus * lvScale * ratio);
    var expBase = Math.max(1, Math.round(rnd(z.exp) * exploreBonus * lvScale * ratio));
    var fg = z.fish * fishRate() * exploreBonus * ratio;
    var fish = Math.floor(fg) + (Math.random() < fg - Math.floor(fg) ? 1 : 0);
    S.coins += coins;
    S.totalCoins = (S.totalCoins || 0) + coins;
    S.fish = (S.fish || 0) + fish;
    S.totalExplores = (S.totalExplores || 0) + 1;
    addAff(Math.max(1, Math.round(12 * ratio)), explorerId);
    bump('explore');
    var expGain = addExp(expBase);

    var newCat = null;
    if (!early && z.cats && z.cats.length) {
      var affLv = affLevel(S.affinity[explorerId] || 0);
      var chance = (z.catChance + Math.min(0.15, (S.catPity || 0) * 0.005)) * (p.id === 'curious' ? 1.25 : 1) * (p.id === 'aloof' ? 1.5 : 1) * (1 + ((lg && lg.catChance) || 0)) * (1 + (explorerSkill.catChance || 0)) * (1 + (rbx.catChance || 0)) * (1 + affLv * 0.03) * (S.upgrades.camera ? 1.10 : 1);
      var unowned = z.cats.filter(function (id) { return S.cats.indexOf(id) < 0; });
      if (Math.random() < chance) {
        if (unowned.length) {
          var cid = pick(unowned);
          S.cats.push(cid);
          S.affinity[cid] = 0;
          if (!S.personalities || typeof S.personalities !== 'object') S.personalities = {};
          S.personalities[cid] = pick(PERSONALITIES).id;
          S.catPity = 0;
          newCat = catById(cid);
        } else {
          fish += 2; S.fish += 2;
          S.catPity = 0;
        }
      } else if (unowned.length) {
        S.catPity = Math.min(60, (S.catPity || 0) + 1);
      }
    }

    var gearMsg = '', relicMsg = '';
    if (!early && z.gearChance && Math.random() < (z.gearChance + (rbx.gearChance || 0))) gearMsg = acquireGear(makeGear(z.dungeon ? 0.20 : 0.05));
    if (!early && z.dungeon) S.dungeonRuns = (S.dungeonRuns || 0) + 1;
    var rz = relicByZone(z.id);
    if (!early && rz && (!Array.isArray(S.relics) || S.relics.indexOf(rz.id) < 0)) {
      if (!Array.isArray(S.relics)) S.relics = [];
      var relicChance = (z.dungeon ? 0.10 : 0.05) + (lv >= 20 ? 0.02 : 0);
      if (Math.random() < relicChance) {
        S.relics.push(rz.id);
        relicMsg = ' · 发现遗物「' + rz.ico + ' ' + rz.name + '」';
      }
    }
    var summary = z.name + (early ? '（提前归来 ' + Math.round(ratio * 100) + '%）' : '') + ' 金币+' + coins + ' 经验+' + expGain + ' 小鱼干+' + fish + (newCat ? ' · 遇见新猫咪「' + newCat.name + '」!' : '') + (gearMsg ? ' · ' + gearMsg : '') + relicMsg;
    S.log.unshift({ t: Date.now(), text: summary });
    if (S.log.length > 12) S.log.length = 12;
    if (!silent) {
      save();
      toast((early ? '⚡ 提前召回 · ' : '🏠 探险归来 · ') + summary);
      if (newCat) say('咦？我认识了一位新朋友：' + newCat.name + '！去图鉴看看～', 3600);
      else if (early) say('提前回来啦～按进度拿到了这些奖励，下次再走远一点吧！');
      else say(pick(['我回来啦！外面超好玩～', '探险回来，收获满满！', '喵～给你带了礼物！']));
      burst('spark', 12);
      refreshCurrent();
    }
  }
  function recallExped() {
    if (!S || !S.exped) return;
    if (S.exped.pendingEvent || (Date.now() >= S.exped.endAt && S.exped.eventIdx < S.exped.eventTimes.length)) {
      toast('先处理完探险事件，再决定是否提前召回哦');
      return;
    }
    finishExped(true);
  }
  function rollGearRarity(luck) {
    var total = 0;
    GEAR_RARITIES.forEach(function (r) { total += r.weight; });
    var roll = Math.random() * total;
    var idx = 1;
    for (var i = 0; i < GEAR_RARITIES.length; i++) {
      if (roll < GEAR_RARITIES[i].weight) { idx = GEAR_RARITIES[i].id; break; }
      roll -= GEAR_RARITIES[i].weight;
    }
    if (luck && Math.random() < luck && idx < 6) idx++;
    return idx;
  }
  function rollGearAffix(rid) {
    var a = pick(GEAR_AFFIXES);
    var scale = 1 + (rid - 1) * 0.12;
    var raw = (a.min + Math.random() * (a.max - a.min)) * (a.pct ? scale : 1);
    var value = a.pct ? Math.round(raw * 1000) / 1000 : Math.round(raw * 10) / 10;
    return { id: a.id, stat: a.stat, value: value };
  }
  function gearText(it) {
    return it.name + ' +' + it.value + '%' + (it.affix ? '（' + gearAffixLabel(it) + '）' : '');
  }
  function makeGear(luck) {
    var slot = pick(GEAR_SLOTS);
    var rid = rollGearRarity(luck || 0);
    var rarity = GEAR_RARITIES[rid - 1];
    var value = Math.round(rarity.value * (0.85 + Math.random() * 0.30) * 1000) / 10;
    return { slot: slot.id, rarity: rid, value: value, name: rarity.name + '·' + slot.name, affix: rollGearAffix(rid) };
  }
  function acquireGear(item) {
    if (!item) return '';
    if (!S.gear || typeof S.gear !== 'object') S.gear = { collar: null, hat: null, bell: null };
    if (!Array.isArray(S.gearBag)) S.gearBag = [];
    S.gearFound = (S.gearFound || 0) + 1;
    if (item.rarity > (S.gearBest || 0)) S.gearBest = item.rarity;
    var old = S.gear[item.slot];
    if (!old || item.value > (old.value || 0)) {
      if (old) S.gearBag.push(old);
      S.gear[item.slot] = item;
      return '获得并装备「' + gearText(item) + '」';
    }
    if (S.gearBag.length < 18) {
      S.gearBag.push(item);
      return '获得「' + gearText(item) + '」，已放入装备背包';
    }
    var dust = 5 + item.rarity * 3;
    S.gearDust = (S.gearDust || 0) + dust;
    return '装备背包已满，分解「' + item.name + '」获得装备粉尘 +' + dust;
  }
  function equipGearFromBag(idx) {
    if (!Array.isArray(S.gearBag) || !S.gearBag[idx]) return;
    var item = S.gearBag[idx];
    if (!item.slot || !S.gear) return;
    var old = S.gear[item.slot];
    S.gearBag.splice(idx, 1);
    S.gear[item.slot] = item;
    if (old) S.gearBag.push(old);
    toast('已装备：' + gearText(item));
    save(); refreshCurrent();
  }
  function gearMatchesFilter(it) {
    if (!it) return false;
    var r = it.rarity || 1;
    if (gearFilter === 'low') return r <= 2;
    if (gearFilter === 'mid') return r >= 3 && r <= 4;
    if (gearFilter === 'high') return r >= 5;
    return true;
  }
  function cloneGear(item) { return item ? JSON.parse(JSON.stringify(item)) : null; }
  function saveGearPreset(idx) {
    if (!S.gearPresets) S.gearPresets = [];
    var snap = { collar: cloneGear(S.gear && S.gear.collar), hat: cloneGear(S.gear && S.gear.hat), bell: cloneGear(S.gear && S.gear.bell) };
    if (!snap.collar && !snap.hat && !snap.bell) { toast('当前没有穿戴装备'); return; }
    S.gearPresets[idx] = snap;
    toast('💾 已保存配装方案 ' + (idx + 1)); save(); refreshCurrent();
  }
  function applyGearPreset(idx) {
    var preset = S.gearPresets && S.gearPresets[idx];
    if (!preset) { toast('方案 ' + (idx + 1) + ' 还是空的'); return; }
    if (!S.gear) S.gear = { collar: null, hat: null, bell: null };
    if (!Array.isArray(S.gearBag)) S.gearBag = [];
    var oldItems = [];
    GEAR_SLOTS.forEach(function (gs) { if (S.gear[gs.id]) oldItems.push(S.gear[gs.id]); });
    if (S.gearBag.length + oldItems.length > 18) { toast('背包空间不足，无法切换配装'); return; }
    GEAR_SLOTS.forEach(function (gs) { S.gear[gs.id] = null; });
    oldItems.forEach(function (it) { S.gearBag.push(it); });
    GEAR_SLOTS.forEach(function (gs) { if (preset[gs.id]) S.gear[gs.id] = cloneGear(preset[gs.id]); });
    toast('🎽 已应用配装方案 ' + (idx + 1)); save(); refreshCurrent();
  }
  function toggleGearLock(idx) {
    if (!Array.isArray(S.gearBag) || !S.gearBag[idx]) return;
    S.gearBag[idx].locked = !S.gearBag[idx].locked;
    save(); refreshCurrent();
  }
  function shatterLowGear() {
    if (!Array.isArray(S.gearBag)) return;
    var n = 0, dust = 0;
    for (var i = S.gearBag.length - 1; i >= 0; i--) {
      var it = S.gearBag[i];
      if (!it || it.locked) continue;
      if ((it.rarity || 1) <= 2) { dust += 5 + (it.rarity || 1) * 3; S.gearBag.splice(i, 1); n++; }
    }
    if (!n) { toast('没有可分解的未锁定普通/精良装备'); return; }
    S.gearDust = (S.gearDust || 0) + dust;
    toast('♻️ 分解 ' + n + ' 件低稀有度装备，粉尘 +' + dust);
    save(); refreshCurrent();
  }
  function shatterGearFromBag(idx) {
    if (!Array.isArray(S.gearBag) || !S.gearBag[idx]) return;
    var item = S.gearBag[idx];
    if (item.locked) { toast('🔒 已锁定的装备不能分解'); return; }
    S.gearBag.splice(idx, 1);
    var dust = 5 + item.rarity * 3;
    S.gearDust = (S.gearDust || 0) + dust;
    toast('分解「' + item.name + '」获得装备粉尘 +' + dust);
    save(); refreshCurrent();
  }
  function reforgeGear(slotId) {
    if (!S.gear || !S.gear[slotId]) return;
    var it = S.gear[slotId];
    var cost = 8 + it.rarity * 5;
    if ((S.gearDust || 0) < cost) { toast('装备粉尘不足（需要 ' + cost + '）'); return; }
    S.gearDust -= cost;
    var rarity = GEAR_RARITIES[it.rarity - 1];
    it.value = Math.round(rarity.value * (0.85 + Math.random() * 0.30) * 1000) / 10;
    it.affix = rollGearAffix(it.rarity);
    var gs0 = GEAR_SLOTS.filter(function (gs) { return gs.id === slotId; })[0];
    it.name = rarity.name + '·' + (gs0 ? gs0.name : '装备');
    toast('🔨 重铸完成：' + gearText(it));
    save(); refreshCurrent();
  }
  function ensureExpedPlan(e) {
    if (!Array.isArray(e.eventTimes) || !e.eventTimes.length) {
      e.eventTimes = [0.25, 0.55, 0.82].map(function (r) { return e.startAt + (e.endAt - e.startAt) * r; });
      e.eventIdx = 0;
      e.pendingEvent = null;
    }
    if (typeof e.eventIdx !== 'number') e.eventIdx = 0;
    if (e.pendingEvent === undefined) e.pendingEvent = null;
  }
  function makeExpedEvent(e) {
    var z = e && zoneById(e.zone);
    var pool = EXPED_EVENTS.filter(function (ev2) { return !ev2.zones || (z && ev2.zones.indexOf(z.id) >= 0); });
    if (!pool.length) pool = EXPED_EVENTS;
    var ev = pick(pool);
    return { id: ev.id, ico: ev.ico, title: ev.title, text: ev.text, choices: ev.choices.map(function (c) { return { text: c.text, key: c.key, needFish: c.needFish || 0, needCoins: c.needCoins || 0 }; }) };
  }
  function autoResolveExpedEvents(now) {
    if (!SET || !SET.autoEvents) return 0;
    var n = 0, guard = 0;
    while (S.exped && S.exped.pendingEvent && guard++ < 8) {
      var choices = S.exped.pendingEvent.choices || [];
      var idx = -1;
      for (var i = 0; i < choices.length; i++) {
        var c = choices[i];
        if (!c.needFish && !c.needCoins) idx = i;
      }
      if (idx < 0) break;
      resolveExpedChoice(idx, true);
      n++;
      checkExpedEvent(now || Date.now());
    }
    return n;
  }
  function checkExpedEvent(now) {
    var e = S.exped;
    if (!e) return;
    ensureExpedPlan(e);
    if (e.pendingEvent) return;
    if (e.eventIdx >= e.eventTimes.length) return;
    if (now < e.eventTimes[e.eventIdx]) return;
    e.pendingEvent = makeExpedEvent(e);
    if (!(currentTab === 'explore' && activeAdvSeg === 'explore')) toast('🧭 探险途中遇到事件，去「冒险 → 探险」看看');
    if (currentTab === 'explore' && activeAdvSeg === 'explore') renderExplore();
  }
  function resolveExpedChoice(idx, silent) {
    var e = S.exped;
    if (!e || !e.pendingEvent) return;
    var ev = e.pendingEvent;
    var ch = ev.choices[idx];
    if (!ch) return;
    if (ch.needFish && (S.fish || 0) < ch.needFish) { toast('小鱼干不够'); return; }
    if (ch.needCoins && S.coins < ch.needCoins) { toast('金币不够'); return; }
    var msg = '';
    if (ev.id === 'stray') {
      if (ch.key === 'share') { S.fish -= 1; addAff(8); addExp(12); msg = '小鱼干 -1，亲密度 +8，经验 +12'; }
      else if (ch.key === 'greet') { var c1 = gainCoins(8); addExp(8); msg = '金币 +' + c1 + '，经验 +8'; }
      else { addExp(5); msg = '经验 +5'; }
    } else if (ev.id === 'chest') {
      if (ch.key === 'open') {
        if (Math.random() < 0.45) { msg = acquireGear(makeGear(0.05)); }
        else { var c2 = gainCoins(30); var e2 = addExp(12); msg = '金币 +' + c2 + '，经验 +' + e2; }
      } else if (ch.key === 'carry') { var c3 = gainCoins(38); addExp(8); msg = '金币 +' + c3 + '，经验 +8'; }
      else { addExp(6); msg = '经验 +6'; }
    } else if (ev.id === 'rain') {
      if (ch.key === 'run') { var c4 = gainCoins(18); var e4 = addExp(14); S.health = clamp(S.health - 3, 0, 100); msg = '金币 +' + c4 + '，经验 +' + e4 + '，健康 -3'; }
      else if (ch.key === 'shelter') { S.energy = clamp(S.energy + 8, 0, 100); S.health = clamp(S.health + 2, 0, 100); msg = '精力 +8，健康 +2'; }
      else { S.coins -= 5; S.mood = clamp(S.mood + 8, 0, 100); S.energy = clamp(S.energy + 10, 0, 100); msg = '金币 -5，心情 +8，精力 +10'; }
    } else if (ev.id === 'fork') {
      if (ch.key === 'left') { var e5 = addExp(30); msg = '经验 +' + e5; }
      else if (ch.key === 'right') { var c5 = gainCoins(45); msg = '金币 +' + c5; }
      else { S.health = clamp(S.health + 8, 0, 100); S.mood = clamp(S.mood + 6, 0, 100); msg = '健康 +8，心情 +6'; }
    } else if (ev.id === 'shrine') {
      if (ch.key === 'offer') { S.coins -= 10; var e6 = addExp(30); addAff(4); msg = '金币 -10，经验 +' + e6 + '，亲密度 +4'; }
      else if (ch.key === 'sweep') { var c6 = gainCoins(12); S.health = clamp(S.health + 5, 0, 100); msg = '金币 +' + c6 + '，健康 +5'; }
      else { S.mood = clamp(S.mood + 5, 0, 100); msg = '心情 +5'; }
    } else if (ev.id === 'oldtree') {
      if (ch.key === 'reach') {
        if (Math.random() < 0.35) { msg = acquireGear(makeGear(0.08)); }
        else { var f1 = grantFish(1, 30); msg = '小鱼干 +' + f1; }
      } else if (ch.key === 'listen') { var e10 = addExp(20); S.mood = clamp(S.mood + 6, 0, 100); msg = '经验 +' + e10 + '，心情 +6'; }
      else { var c7 = grantCoins(18, 30); msg = '金币 +' + c7; }
    } else if (ev.id === 'moonwell') {
      if (ch.key === 'wish') { S.coins -= 20; addAff(10); var e11 = addExp(35); msg = '金币 -20，亲密度 +10，经验 +' + e11; }
      else if (ch.key === 'drink') { S.health = clamp(S.health + 8, 0, 100); S.energy = clamp(S.energy + 12, 0, 100); msg = '健康 +8，精力 +12'; }
      else { var e12 = addExp(10); msg = '经验 +' + e12; }
    } else if (ev.id === 'traveler') {
      if (ch.key === 'trade') { S.fish -= 3; var c8 = grantCoins(60, 60); var e13 = addExp(30); msg = '小鱼干 -3，金币 +' + c8 + '，经验 +' + e13; }
      else if (ch.key === 'guide') { addAff(6); var e14 = addExp(22); msg = '亲密度 +6，经验 +' + e14; }
      else { S.mood = clamp(S.mood + 4, 0, 100); msg = '心情 +4'; }
    }
    S.expedEvents = (S.expedEvents || 0) + 1;
    e.pendingEvent = null;
    e.eventIdx = (e.eventIdx || 0) + 1;
    if (!silent) {
      toast('🧭 ' + ev.title + '：' + msg);
      save();
      refreshCurrent();
      if (Date.now() >= e.endAt) setTimeout(function () { checkExped(Date.now()); }, 250);
    }
  }
  function checkExped(now) {
    if (!S.exped || now < S.exped.endAt) return;
    ensureExpedPlan(S.exped);
    if (S.exped.pendingEvent) return; // 等待玩家处理当前事件
    if (S.exped.eventIdx < S.exped.eventTimes.length) return; // 还有事件待补发
    finishExped();
  }

  /* ---------------- 乐园 / 连击 / 在线礼盒 / 随机惊喜 ---------------- */
  function accrueTokens(now) {
    var changed = false;
    var gInt = 25 * 60000, sInt = 20 * 60000;
    if (!S.gachaAt) S.gachaAt = now + gInt;
    while ((S.gachaTokens || 0) < 3 && now >= S.gachaAt) { S.gachaTokens = (S.gachaTokens || 0) + 1; S.gachaAt += gInt; changed = true; }
    if ((S.gachaTokens || 0) >= 3 && now >= S.gachaAt) S.gachaAt = now + gInt;
    if (!S.spinAt) S.spinAt = now + sInt;
    while ((S.spinTokens || 0) < 2 && now >= S.spinAt) { S.spinTokens = (S.spinTokens || 0) + 1; S.spinAt += sInt; changed = true; }
    if ((S.spinTokens || 0) >= 2 && now >= S.spinAt) S.spinAt = now + sInt;
    return changed;
  }

  function accrueOnline(now) {
    ensureDaily();
    var d = S.daily;
    if (typeof d.onlineAt !== 'number') d.onlineAt = now + 180000;
    if (typeof d.onlinePending !== 'number') d.onlinePending = 0;
    if (typeof d.onlineGifts !== 'number') d.onlineGifts = 0;
    var guard = 0;
    while ((d.onlineGifts + d.onlinePending) < 10 && now >= d.onlineAt && guard++ < 20) {
      d.onlinePending++;
      d.onlineAt += 180000;
    }
    if ((d.onlineGifts + d.onlinePending) >= 10 && now >= d.onlineAt) d.onlineAt = now + 180000;
    return d.onlinePending;
  }
  function tickOnline() {
    if (!S) return;
    accrueOnline(Date.now());
  }
  function claimOnline() {
    ensureDaily();
    accrueOnline(Date.now());
    var d = S.daily;
    var pending = d.onlinePending || 0;
    if (pending <= 0) { toast('礼盒还在准备中，' + fmtTime(Math.max(0, (d.onlineAt || 0) - Date.now())) + ' 后攒够一个'); return; }
    var totalC = 0, totalE = 0, extra = [];
    for (var k = 0; k < pending && (d.onlineGifts || 0) < 10; k++) {
      d.onlinePending--;
      d.onlineGifts = (d.onlineGifts || 0) + 1;
      var n = d.onlineGifts;
      totalC += grantCoins(40 + n * 15, 45);
      totalE += grantExp(10 + n * 4, 45);
      if (n % 2 === 0) { S.energy = clamp(S.energy + 15, 0, 100); extra.push('精力 +15'); }
      if (n % 3 === 0) { var f = grantFish(1, 20); extra.push('小鱼干 +' + f); }
      if (n === 10) { var f2 = gainFish(3); extra.push('小鱼干 +' + f2); }
    }
    toast('🎁 领取礼盒：金币 +' + totalC + ' 经验 +' + totalE + (extra.length ? ' · ' + extra.join(' ') : ''));
    burst('spark', 12);
    save(); refreshCurrent();
  }

  function comboHit() {
    var now = Date.now();
    if (now - comboLastAt > 2500) comboCount = 0;
    comboLastAt = now;
    comboCount++;
    if (comboCount % 25 === 0) {
      var tier = comboCount / 25;
      var cc = gainCoins(20 + tier * 8);
      var ee = addExp(5 + tier * 2);
      var extra = '';
      if (comboCount % 50 === 0) { var ff = gainFish(1); extra = ' 小鱼干 +' + ff; }
      bump('combo');
      floatText('🔥 ' + comboCount + ' 连击 +' + cc, 'up');
      burst('spark', 10);
      toast('🔥 ' + comboCount + ' 连击奖励：金币 +' + cc + ' 经验 +' + ee + extra);
    }
  }

  function tickEvent(now) {
    if (eventEl) return;
    if (currentTab !== 'home' || activeAway()) return;
    if (!eventNext) { eventNext = now + 22000; return; }
    if (now < eventNext) return;
    spawnEvent();
    eventNext = now + 55000 + Math.random() * 65000;
  }

  function spawnEvent() {
    if (eventEl) return;
    var gold = Math.random() < (0.22 + (S.upgrades.charm ? 0.08 : 0));
    var ev = gold ? GOLD_FISH : pick(EVENTS);
    var d = document.createElement('button');
    d.className = 'rand-event' + (gold ? ' gold' : '');
    d.innerHTML = '<span class="rand-ico">' + ev.ico + '</span><span class="rand-name">' + ev.name + '</span>';
    d.style.left = (10 + Math.random() * 66) + '%';
    d.style.top = (26 + Math.random() * 34) + '%';
    d.addEventListener('click', function () {
      if (eventEl !== d) return;
      eventEl = null;
      var msg = ev.apply();
      bump('event');
      toast(ev.ico + ' 抓住' + ev.name + '！' + msg);
      floatText(ev.name + '!', 'up');
      burst('spark', 8);
      removeEventEl(d);
      save(); refreshCurrent();
    });
    el.stage.appendChild(d);
    eventEl = d;
    setTimeout(function () {
      if (eventEl === d) eventEl = null;
      removeEventEl(d);
    }, 14000);
  }
  function removeEventEl(d) {
    if (d && d.parentNode) d.parentNode.removeChild(d);
  }

  function claimQuest() {
    var idx = S.questIdx || 0;
    var q = QUESTS[idx];
    if (!q) return;
    if (q.cur(S) < q.target) { toast('目标还没完成哦'); return; }
    S.questIdx = idx + 1;
    var c = q.coins ? grantCoins(q.coins, 90) : 0;
    var e = q.exp ? grantExp(q.exp, 90) : 0;
    var f = q.fish ? grantFish(q.fish, 30) : 0;
    toast('🎯 目标达成：金币 +' + c + (e ? ' 经验 +' + e : '') + (f ? ' 小鱼干 +' + f : ''));
    burst('spark', 12);
    save(); refreshCurrent();
  }

  function spinWheel() {
    if (spinning) return;
    ensureDaily();
    if ((S.spinTokens || 0) < 1) { toast('转盘券还没攒够，等一会儿再来～'); return; }
    S.spinTokens--;
    spinning = true;
    var idx = Math.floor(Math.random() * WHEEL.length);
    var slice = 360 / WHEEL.length;
    var finalMod = (360 - (idx * slice + slice / 2) + 360) % 360;
    var currentMod = ((wheelRot % 360) + 360) % 360;
    wheelRot += 360 * 4 + ((finalMod - currentMod + 360) % 360);
    var dial = $('wheelDial');
    if (dial) dial.style.transform = 'rotate(' + wheelRot + 'deg)';
    S.totalSpins = (S.totalSpins || 0) + 1;
    bump('spin');
    save();
    setTimeout(function () {
      spinning = false;
      var w = WHEEL[idx];
      var wres = w.apply();
      var wmsg = typeof wres === 'string' ? wres : w.label;
      wheelResultText = '🎉 ' + wmsg;
      toast('🎡 幸运转盘：' + wmsg);
      burst('spark', 10);
      save(); refreshCurrent();
    }, 1150);
  }

  function gachaRoll() {
    var total = 0;
    for (var i = 0; i < GACHA_POOL.length; i++) total += GACHA_POOL[i].w;
    var r = Math.random() * total;
    for (var j = 0; j < GACHA_POOL.length; j++) {
      r -= GACHA_POOL[j].w;
      if (r <= 0) return { label: GACHA_POOL[j].run(), rare: false };
    }
    return { label: GACHA_POOL[0].run(), rare: false };
  }

  function doGacha(n, mode) {
    ensureDaily();
    var pulls = 0;
    if (mode === 'token') {
      if ((S.gachaTokens || 0) < 1) { toast('免费扭蛋券还没攒够，等一会儿再来～'); return; }
      S.gachaTokens--;
      pulls = 1;
    } else {
      var cost = (n === 10) ? 1100 : 120;
      if (S.coins < cost) { toast('金币不足～'); return; }
      S.coins -= cost;
      pulls = n;
    }
    var labels = [];
    var rareCount = 0;
    for (var i = 0; i < pulls; i++) {
      S.gachaPulls = (S.gachaPulls || 0) + 1;
      S.totalGacha = (S.totalGacha || 0) + 1;
      var res;
      if (S.gachaPulls % 10 === 0) {
        var f = grantFish(4, 30);
        var e = grantExp(120, 30);
        addAff(40);
        addMasteryXpRandom(120);
        res = { label: '✨ 稀有大奖 🐟+' + f + ' 经验+' + e + ' 亲密+40 精通+120', rare: true };
        rareCount++;
      } else {
        res = gachaRoll();
      }
      labels.push(res.label);
      gachaLog.unshift(res);
      if (gachaLog.length > 12) gachaLog.length = 12;
    }
    bump('gacha');
    toast(pulls === 1 ? '🥚 扭蛋：' + labels[0] : '🥚 十连完成！' + (rareCount ? '含 ' + rareCount + ' 个稀有大奖' : '奖励已入账'));
    burst('spark', pulls > 1 ? 16 : 8);
    save(); refreshCurrent();
  }

  function updateFunDot() {
    var dot = $('funDot');
    if (!dot) return;
    if (!isUnlocked('fun') || !isUnlocked('games')) { dot.hidden = true; return; }
    var ready = (S.gachaTokens || 0) > 0 || (S.spinTokens || 0) > 0 || ((S.daily.onlinePending || 0) > 0);
    dot.hidden = !ready;
  }

  /* ---------------- 任务 / 成就领取 ---------------- */
  function claimTask(i) {
    ensureDaily();
    var t = S.daily.tasks[i];
    if (!t || t.claimed) return;
    if ((S.daily.counters[t.type] || 0) < t.target) return;
    t.claimed = true;
    var c = grantCoins(t.coins, 90);
    var e = grantExp(t.exp, 90);
    var f = t.fish ? grantFish(t.fish, 30) : 0;
    toast('任务完成！金币 +' + c + ' 经验 +' + e + (f ? ' 小鱼干 +' + f : ''));
    burst('spark', 10);
    save(); refreshCurrent();
  }
  function claimWeekly(i) {
    ensureWeekly();
    var t = S.weekly.tasks[i];
    if (!t || t.claimed) return;
    if ((S.weekly.counters[t.type] || 0) < t.target) return;
    t.claimed = true;
    S.weeklyDone = (S.weeklyDone || 0) + 1;
    var c = grantCoins(t.coins, 300);
    var e = grantExp(t.exp, 300);
    var f = t.fish ? grantFish(t.fish, 60) : 0;
    toast('🗓️ 周常完成！金币 +' + c + ' 经验 +' + e + (f ? ' 小鱼干 +' + f : ''));
    burst('spark', 10);
    save(); refreshCurrent();
  }
  function claimAllTasks() {
    ensureDaily(); ensureWeekly();
    var got = { coins: 0, exp: 0, fish: 0, n: 0 };
    S.daily.tasks.forEach(function (t) {
      if (t.claimed || (S.daily.counters[t.type] || 0) < t.target) return;
      t.claimed = true; got.n++; got.coins += grantCoins(t.coins, 90); got.exp += grantExp(t.exp, 90); if (t.fish) got.fish += grantFish(t.fish, 30);
    });
    S.weekly.tasks.forEach(function (t) {
      if (t.claimed || ((S.weekly.counters || {})[t.type] || 0) < t.target) return;
      t.claimed = true; S.weeklyDone = (S.weeklyDone || 0) + 1; got.n++; got.coins += grantCoins(t.coins, 300); got.exp += grantExp(t.exp, 300); if (t.fish) got.fish += grantFish(t.fish, 60);
    });
    if (!got.n) { toast('暂无可领取的任务奖励'); return; }
    toast('📋 一键领取 ' + got.n + ' 项：金币 +' + got.coins + ' 经验 +' + got.exp + (got.fish ? ' 小鱼干 +' + got.fish : ''));
    burst('spark', 12); trackEvent('claim_all_tasks', { count: got.n }); save(); refreshCurrent();
  }
  function claimAllAch() {
    var ids = ACH.filter(function (a) { return !S.achievements[a.id] && a.test(S); }).map(function (a) { return a.id; });
    if (!ids.length) { toast('暂无可领取的成就'); return; }
    var got = { coins: 0, exp: 0, fish: 0 };
    ids.forEach(function (id) {
      var a = achById(id); if (!a) return;
      S.achievements[id] = 1;
      if (a.coins) got.coins += gainCoins(a.coins);
      if (a.exp) got.exp += addExp(a.exp);
      if (a.fish) got.fish += gainFish(a.fish);
    });
    toast('🏆 一键领取 ' + ids.length + ' 项成就：金币 +' + got.coins + (got.exp ? ' 经验 +' + got.exp : '') + (got.fish ? ' 小鱼干 +' + got.fish : ''));
    burst('spark', 14); trackEvent('claim_all_achievements', { count: ids.length }); save(); refreshCurrent();
  }
  function claimAch(id) {
    var a = achById(id);
    if (!a || S.achievements[id] || !a.test(S)) return;
    S.achievements[id] = 1;
    var c = a.coins ? gainCoins(a.coins) : 0;
    var e = a.exp ? addExp(a.exp) : 0;
    var f = a.fish ? gainFish(a.fish) : 0;
    toast('🏆 成就达成：' + a.name + '  金币 +' + c + (e ? ' 经验 +' + e : '') + (f ? ' 小鱼干 +' + f : ''));
    burst('spark', 14);
    save(); refreshCurrent();
  }

  /* ---------------- 商店 / 图鉴 ---------------- */
  function niceShopPrice(n) {
    n = Math.max(1, Math.ceil(n));
    if (n < 100) return n;
    var mag = Math.pow(10, Math.floor(Math.log(n) / Math.LN10) - 1);
    return Math.ceil(n / mag) * mag;
  }
  function shopPriceSeconds(item) {
    var base = item.price || 0;
    if (item.cur === 'fish') {
      if (base <= 10) return 15;
      if (base <= 35) return 30;
      if (base <= 60) return 45;
      if (base <= 110) return 60;
      if (base <= 150) return 80;
      if (base <= 260) return 100;
      if (base <= 400) return 120;
      return 150;
    }
    if (base <= 700) return 15;
    if (base <= 1500) return 25;
    if (base <= 2600) return 35;
    if (base <= 4500) return 50;
    if (base <= 9000) return 70;
    if (base <= 40000) return 90;
    if (base <= 150000) return 110;
    if (base <= 350000) return 130;
    return 150;
  }
  function priceAnchorRate(cur) {
    var b = totalProdBase();
    /* 定价使用“稳定产量”：剔除每日/每周专注、招财羁绊与健康波动，避免价格随临时加成反复上涨 */
    var fc = focusBuff('coins'); if (fc) b.coins /= 1 + fc;
    var fe = focusBuff('exp'); if (fe) b.exp /= 1 + fe;
    var ff = focusBuff('fish'); if (ff) b.fish /= 1 + ff;
    var m = prodMult();
    var hf = healthFactor();
    if (hf > 0) m /= hf;
    m /= 1 + professionBond('merchant');
    m /= 1 + weeklyFocusBonus('prod');
    if (Date.now() < goldProdUntil) m /= 2;
    if (!(m > 0)) m = 0.01;
    if (cur === 'fish') return b.fish * m * fishRate();
    if (cur === 'exp') return b.exp * m * expMult();
    return b.coins * m * coinMult();
  }
  function updatePricePeaks() {
    if (!S) return;
    var c = priceAnchorRate('coins');
    if (c > (S.pricePeakCoins || 0)) S.pricePeakCoins = c;
    var f = priceAnchorRate('fish');
    if (f > (S.pricePeakFish || 0)) S.pricePeakFish = f;
  }
  function upgradePrice(u) {
    if (u.id === 'fish_exchange') return niceShopPrice(Math.max(u.price, Math.ceil(priceAnchorRate('coins') * 180)));
    if (u.repeat || u.fixed) return u.price;
    var rate = priceAnchorRate(u.cur || 'coins');
    return niceShopPrice(Math.max(u.price, Math.ceil(rate * shopPriceSeconds(u))));
  }
  function decoPrice(d) {
    /* 装饰按当前稳定产量定价，不再保留历史最高价；即使曾享受临时加成，价格也会回落 */
    var rate = priceAnchorRate(d.cur || 'coins');
    return niceShopPrice(Math.max(d.price, Math.ceil(rate * shopPriceSeconds(d))));
  }
  function canAfford(item, price) {
    price = price === undefined ? item.price : price;
    return item.cur === 'fish' ? S.fish >= price : S.coins >= price;
  }

  function buyUpgrade(id) {
    var u = upgradeById(id);
    if (!u) return;
    if (id === 'autopet') {
      var apLv = autoPetLevel();
      if (apLv >= autoPetMaxLevel()) { toast('自动猫爪已经满级'); return; }
      var apCost = autoPetCost(apLv);
      if (S.coins < apCost) { toast('资源不足～'); return; }
      S.coins -= apCost;
      S.upgrades.autopet = apLv + 1;
      lastAutoPetAt = Date.now();
      toast('自动猫爪升到 Lv.' + (apLv + 1) + '：每 ' + autoPetIntervalText(autoPetInterval(apLv + 1)) + ' 秒点击一次');
      burst('spark', 10);
      save(); refreshCurrent();
      return;
    }
    if (id === 'autobless') {
      if (S.autoBlessUnlocked) { toast('已拥有「祝福罗盘」'); return; }
      var abPrice = upgradePrice(u);
      if (!canAfford(u, abPrice)) { toast('资源不足～'); return; }
      if (u.cur === 'fish') S.fish -= abPrice; else S.coins -= abPrice;
      S.autoBlessUnlocked = true;
      S.autoBless = true;
      trackOnce('first_shop', 'first_shop_upgrade', { item: id });
      trackEvent('shop_upgrade', { item: id });
      toast('🧭 已购买祝福罗盘：自动选择祝福已开启，可在挑战中关闭');
      burst('spark', 10);
      save(); refreshCurrent();
      return;
    }
    if (u.repeat) {
      var rp = upgradePrice(u);
      if (!canAfford(u, rp)) { toast('资源不足～'); return; }
      if (u.id === 'fish_exchange') {
        S.coins -= rp; S.fish = (S.fish || 0) + 1;
        toast('🐟 兑换成功：小鱼干 +1（花费 ' + fmtNum(rp) + ' 金币）');
        bump('exchange'); trackEvent('coin_to_fish', { cost: rp }); save(); refreshCurrent(); return;
      }
      if (u.id === 'dust_exchange') {
        S.fish -= rp; S.gearDust = (S.gearDust || 0) + 25;
        toast('🧹 兑换成功：装备粉尘 +25（花费 ' + fmtNum(rp) + ' 小鱼干）');
        bump('exchange'); trackEvent('fish_to_dust', { cost: rp }); save(); refreshCurrent(); return;
      }
      if (u.cur === 'fish') S.fish -= rp; else S.coins -= rp;
      if (u.id === 'catnip') S.energy = clamp(S.energy + 20, 0, 100);
      if (u.id === 'treat') { S.sat = clamp(S.sat + 15, 0, 100); S.mood = clamp(S.mood + 8, 0, 100); }
      if (u.id === 'medicine') { S.health = clamp((S.health === undefined ? 100 : S.health) + 25, 0, 100); S.mood = clamp(S.mood + 4, 0, 100); S.totalMeds = (S.totalMeds || 0) + 1; bump('medicine'); }
      if (u.id === 'persona') {
        ensurePersonalities();
        var oldP = S.personalities[S.activeCat];
        var opts = PERSONALITIES.filter(function (p) { return p.id !== oldP; });
        S.personalities[S.activeCat] = pick(opts).id;
        toast('性格变成了：' + activePersonality().ico + ' ' + activePersonality().name);
      }
      toast('已使用：' + u.ico + ' ' + u.name);
      burst('spark', 6);
      save(); refreshCurrent();
      return;
    }
    if (S.upgrades[id]) return;
    var price = upgradePrice(u);
    if (!canAfford(u, price)) { toast('资源不足～'); return; }
    if (u.cur === 'fish') S.fish -= price; else S.coins -= price;
    S.upgrades[id] = 1;
    trackOnce('first_shop', 'first_shop_upgrade', { item: id });
    trackEvent('shop_upgrade', { item: id });
    toast('已购买：' + u.ico + ' ' + u.name);
    burst('spark', 10);
    save(); refreshCurrent();
  }
  function buyDeco(id) {
    var d = decoById(id);
    if (!d || S.deco.indexOf(id) >= 0) return;
    var price = decoPrice(d);
    if (!canAfford(d, price)) { toast('资源不足～'); return; }
    if (d.cur === 'fish') S.fish -= price; else S.coins -= price;
    S.deco.push(id);
    decoKey = '';
    toast('已添置：' + d.ico + ' ' + d.name);
    burst('spark', 10);
    save(); refreshCurrent();
  }
  function buyCat(id) {
    var c = catById(id);
    if (!c || S.cats.indexOf(id) >= 0 || !(c.price > 0)) return;
    if (!canAfford(c)) { toast('资源不足～'); return; }
    if (c.cur === 'fish') S.fish -= c.price; else S.coins -= c.price;
    S.cats.push(id);
    S.affinity[id] = 0;
    if (!S.personalities || typeof S.personalities !== 'object') S.personalities = {};
    S.personalities[id] = pick(PERSONALITIES).id;
    toast('🎉 新伙伴加入：' + c.name + '！性格：' + personalityById(S.personalities[id]).name);
    burst('spark', 12);
    save(); refreshCurrent();
  }
  function setActiveCat(id) {
    if (S.cats.indexOf(id) < 0) return;
    S.activeCat = id;
    applyCatLook();
    toast('现在由「' + catById(id).name + '」陪伴你');
    save(); refreshCurrent();
  }
  function applyCatLook() {
    var c = catById(S.activeCat);
    if (!c || !el.pet) return;
    el.pet.style.setProperty('--fur', c.fur[0]);
    el.pet.style.setProperty('--fur-2', c.fur[1]);
    el.pet.style.setProperty('--fur-3', c.fur[2]);
  }

  /* ---------------- 渲染 ---------------- */
  function taskIco(type) {
    return ({ feed: '🍖', play: '🎾', pet: '🤚', bath: '🛁', explore: '🧭', game: '🎮', sign: '📅', spin: '🎡', gacha: '🥚', combo: '🔥', event: '✨', work: '⚙️', medicine: '💊', gold: '🌟', dungeon: '🏰', quarry: '⛏️' })[type] || '⭐';
  }
  function rewardText(o) {
    var parts = [];
    if (o.coins) parts.push('金币+' + o.coins);
    if (o.exp) parts.push('经验+' + o.exp);
    if (o.fish) parts.push('🐟+' + o.fish);
    return parts.join(' · ');
  }

  function validExpedSquad() {
    var leader = expedCatPick();
    if (!Array.isArray(S.expedSquad)) return [];
    return S.expedSquad.filter(function (id, idx, arr) { return id !== leader && id !== S.activeCat && S.cats.indexOf(id) >= 0 && arr.indexOf(id) === idx; }).slice(0, 2);
  }
  function toggleExpedSquad(cid) {
    if (cid === expedCatPick() || cid === S.activeCat || S.cats.indexOf(cid) < 0) return;
    if (!Array.isArray(S.expedSquad)) S.expedSquad = [];
    var arr = validExpedSquad();
    var idx = arr.indexOf(cid);
    if (idx >= 0) arr.splice(idx, 1);
    else if (arr.length >= 2) { toast('探险小队最多 2 只支援猫'); return; }
    else arr.push(cid);
    S.expedSquad = arr;
    var cc = catById(cid) || { name: cid };
    toast(idx >= 0 ? '已移出探险小队：' + cc.name : '已加入探险小队：' + cc.name);
    save(); renderExplore();
  }
  function setExpedRoute(route) {
    if (!EXPED_ROUTES[route]) return;
    S.expedRoute = route;
    save(); renderExplore();
  }
  function expedSquadBonus() {
    var arr = validExpedSquad();
    var leader = expedCatPick();
    var bonus = arr.length * 0.05;
    arr.forEach(function (id) { if (CAT_PROFESSION[id] && CAT_PROFESSION[id] === CAT_PROFESSION[leader]) bonus += 0.05; });
    return Math.min(0.20, bonus);
  }

  var EXPED_NODE_META = {
    battle: { name: '战斗', ico: '⚔️', desc: '普通战斗，获得资源' },
    elite: { name: '精英', ico: '💀', desc: '强敌，奖励更高并掉落装备' },
    event: { name: '事件', ico: '❓', desc: '一次选择，可能获得奖励或损失体力' },
    camp: { name: '营地', ico: '⛺', desc: '休整恢复体力，或整备获得祝福' },
    chest: { name: '宝箱', ico: '🎁', desc: '打开获得额外奖励' },
    boss: { name: '首领', ico: '👑', desc: '区域首领，击败后完成远征' }
  };
  var EXPED_RUN_EVENTS = [
    { id: 'wanderer', ico: '🐾', title: '受伤的流浪猫', text: '路边有一只小猫蜷缩着。队伍停下来看着你，等你决定。', options: [
      { text: '分它一点食物（恢复 15% 体力）', run: function (run) { run.hp = Math.min(expedRunMaxHp(run), run.hp + Math.round(expedRunMaxHp(run) * 0.15)); return '小猫蹭了蹭你，猫猫队伍恢复了一些体力。'; } },
      { text: '请探险/学者猫寻找线索', run: function (run) { if (expedSquadHasProfession('explorer') || expedSquadHasProfession('scholar')) { run.rewards.dust += 12 + run.layer * 4; run.rewards.exp += 20 + run.layer * 10; return '队伍在旧箱子旁找到了一些装备粉尘和经验。'; } run.hp = Math.max(1, run.hp - Math.round(expedRunMaxHp(run) * 0.10)); return '线索断了，还消耗了一些体力。'; } }
    ] },
    { id: 'ruins', ico: '🏚️', title: '废弃小屋', text: '一座半塌的小屋里似乎还留着些东西，但也可能藏着麻烦。', options: [
      { text: '进去搜刮（探险猫更容易成功）', run: function (run) { if (expedSquadHasProfession('explorer')) { run.rewards.coins += 80 + run.layer * 30; return '探险猫轻巧地翻出了几枚金币。'; } run.hp = Math.max(1, run.hp - Math.round(expedRunMaxHp(run) * 0.12)); return '地板突然塌了，队伍狼狈地退了出来。'; } },
      { text: '谨慎离开（恢复 8% 体力）', run: function (run) { run.hp = Math.min(expedRunMaxHp(run), run.hp + Math.round(expedRunMaxHp(run) * 0.08)); return '你们在屋外歇了一会儿，体力稍有恢复。'; } }
    ] },
    { id: 'peddler', ico: '🧳', title: '旅行商人', text: '一位背着大包小包的旅行商人想和你们交换些东西。', options: [
      { text: '用体力换一份旅途补给（少量粉尘）', run: function (run) { run.hp = Math.max(1, run.hp - Math.round(expedRunMaxHp(run) * 0.08)); run.rewards.dust += 10 + run.layer * 3; return '商人塞给你们一小袋装备粉尘。'; } },
      { text: '听他讲旅途见闻（获得少量金币）', run: function (run) { run.rewards.coins += 60 + run.layer * 25; return '故事很长，但商人临走时留下了一点金币。'; } }
    ] }
  ];
  function expedSquadHasProfession(prof) {
    var run = S.expedRun;
    if (!run || !Array.isArray(run.squad)) return false;
    return run.squad.some(function (id) { return CAT_PROFESSION[id] === prof; });
  }
  function expedRunBuffCount(run, id) {
    return run && Array.isArray(run.buffs) ? run.buffs.filter(function (x) { return x === id; }).length : 0;
  }
  function expedRunMaxHp(run) {
    var base = run && run.baseHp ? run.baseHp : 100;
    return Math.max(50, Math.round(base * (1 + 0.15 * expedRunBuffCount(run, 'vitality'))));
  }
  function expedRunPower(run) {
    var squadBonus = 1 + 0.05 * Math.max(0, ((run && run.squad) ? run.squad.length : 1) - 1);
    return Math.round(combatPower() * (1 + 0.10 * expedRunBuffCount(run, 'power')) * squadBonus * (1 + weeklyFocusBonus('challenge') * 0.5));
  }
  function expedZoneIndex(zoneId) {
    for (var i = 0; i < ZONES.length; i++) if (ZONES[i].id === zoneId) return i;
    return 0;
  }
  function expedBattleStage(run, node) {
    var stage = Math.floor(levelInfo(S.exp).lv * 0.8) + expedZoneIndex(run.zone) * 5 + (run.layer || 0) * 3 + 2;
    if (node && node.type === 'boss') stage += 4;
    if (node && node.type === 'elite') stage += 2;
    return Math.max(1, stage);
  }
  function generateExpedMap(zoneId) {
    var layers = [];
    for (var i = 0; i < 6; i++) {
      if (i === 5) { layers.push([{ type: 'boss', id: zoneId + '-boss' }]); break; }
      var pool = ['battle', 'event', 'camp', 'chest'];
      if (i >= 2) pool.push('elite');
      var count = i === 0 ? 2 : (Math.random() < 0.45 ? 3 : 2);
      var opts = [];
      if (i === 0) opts.push('battle');
      while (opts.length < count) {
        var t = pool[Math.floor(Math.random() * pool.length)];
        if (opts.indexOf(t) >= 0) continue;
        opts.push(t);
      }
      if (i === 4 && opts.indexOf('camp') < 0 && opts.indexOf('chest') < 0) opts[0] = Math.random() < 0.5 ? 'camp' : 'chest';
      layers.push(opts.map(function (type, idx) { return { type: type, id: zoneId + '-' + i + '-' + idx }; }));
    }
    return layers;
  }
  function startExpedRun(zoneId) {
    expedPickerOpen = false;
    if (!isUnlocked('explore')) { toast('达到 Lv.' + unlockLv('explore') + ' 解锁探险'); return; }
    var z = zoneById(zoneId);
    if (!z) return;
    if (levelInfo(S.exp).lv < z.minLv) { toast('达到 Lv.' + z.minLv + ' 解锁'); return; }
    if (S.exped) { toast('当前有一键派遣正在进行，先等待或召回后再开始远征'); return; }
    if (S.expedRun && !S.expedRun.done) { toast('当前远征还没结束'); return; }
    var leader = expedCatPick();
    var squad = [leader].concat(validExpedSquad()).filter(function (id, idx, arr) { return arr.indexOf(id) === idx; }).slice(0, 3);
    var healerCount = squad.filter(function (id) { return CAT_PROFESSION[id] === 'healer'; }).length;
    var baseHp = Math.round(challengeCatHp() * (1 + 0.08 * Math.max(0, squad.length - 1)) * (1 + 0.04 * healerCount));
    S.expedRun = {
      zone: z.id, squad: squad, layer: 0, map: generateExpedMap(z.id),
      hp: baseHp, baseHp: baseHp, buffs: [], rewards: { coins: 0, exp: 0, fish: 0, dust: 0, gear: 0 },
      log: [], pending: null, done: false, success: false, startedAt: Date.now()
    };
    trackEvent('exped_run_start', { zone: z.id, squad: squad.length });
    toast('🗺️ 远征开始：' + z.name + ' · ' + squad.length + ' 只猫');
    save(); renderExplore();
  }
  function expedNodeRewards(run, node) {
    var z = zoneById(run.zone) || { coins: [8, 16], exp: [5, 9], fish: 0.2 };
    function avg(v) { return Array.isArray(v) ? (v[0] + v[1]) / 2 : (Number(v) || 0); }
    var mult = node.type === 'boss' ? 2.4 : (node.type === 'elite' ? 1.5 : (node.type === 'chest' ? 0.7 : 0.8));
    var squadBonus = 1 + 0.05 * Math.max(0, run.squad.length - 1);
    return {
      coins: Math.max(1, Math.round(avg(z.coins) * mult * squadBonus)),
      exp: Math.max(1, Math.round(avg(z.exp) * mult * squadBonus)),
      fish: z.fish ? Math.max(0, Math.round(Number(z.fish) * (node.type === 'boss' ? 3 : 1) * (1 + (run.layer || 0) * 0.25))) : 0,
      dust: (node.type === 'boss' ? 10 : (node.type === 'elite' ? 6 : (node.type === 'chest' ? 4 : 2))) + (run.layer || 0),
      gear: node.type === 'boss' ? 1 : (node.type === 'elite' ? 1 : 0)
    };
  }
  function grantExpedNodeRewards(run, node) {
    if (!run.rewards) run.rewards = { coins: 0, exp: 0, fish: 0, dust: 0, gear: 0 };
    var rw = expedNodeRewards(run, node);
    run.rewards.coins += rw.coins; run.rewards.exp += rw.exp; run.rewards.fish += rw.fish; run.rewards.dust += rw.dust; run.rewards.gear += rw.gear;
    return rw;
  }
  function expedBlessingPool(run) {
    var counts = {};
    (run.buffs || []).forEach(function (id) { counts[id] = (counts[id] || 0) + 1; });
    var pool = CHALLENGE_BLESSINGS.filter(function (b) { return (counts[b.id] || 0) < 3; });
    var picked = [];
    while (picked.length < 3 && pool.length) {
      var idx = Math.floor(Math.random() * pool.length);
      picked.push(pool.splice(idx, 1)[0].id);
    }
    return picked;
  }
  function offerExpedBlessing(run) {
    if (!run || run.done) return;
    var pool = expedBlessingPool(run);
    if (!pool.length) { run.pending = null; return; }
    run.pending = { type: 'blessing', choices: pool };
  }
  function advanceExpedRun(run, offer) {
    run.layer++;
    if (run.layer >= run.map.length) { settleExpedRun(run, true); return; }
    if (offer) offerExpedBlessing(run);
    save(); renderExplore();
  }
  function resolveExpedBattle(node) {
    var run = S.expedRun;
    if (!run || run.done) return;
    var stage = expedBattleStage(run, node);
    var isBoss = node.type === 'boss';
    var isElite = node.type === 'elite';
    var maxHp = expedRunMaxHp(run);
    var power = expedRunPower(run);
    var gs = challengeGearScore();
    var enemyHp = Math.round(challengeMaxHp(stage) * (isBoss ? 2.0 : (isElite ? 1.45 : 1)));
    var enemyAtk = Math.round(challengeEnemyAtk(stage) * (isBoss ? 1.7 : (isElite ? 1.2 : 1)));
    var taken = Math.max(1, enemyAtk * (1 - gs.def) * (1 - Math.min(0.4, 0.08 * expedRunBuffCount(run, 'guard'))));
    var regen = maxHp * 0.01 * expedRunBuffCount(run, 'regen');
    var hp = run.hp > 0 ? Math.min(run.hp, maxHp) : maxHp;
    var rounds = 0;
    while (enemyHp > 0 && hp > 0 && rounds < 20) {
      enemyHp -= power;
      rounds++;
      if (enemyHp <= 0) break;
      hp = Math.max(0, hp - taken);
      if (regen && hp > 0) hp = Math.min(maxHp, hp + regen);
    }
    var meta = EXPED_NODE_META[node.type] || EXPED_NODE_META.battle;
    if (enemyHp <= 0) {
      run.hp = Math.max(1, Math.round(hp));
      var rw = grantExpedNodeRewards(run, node);
      run.log.push('第 ' + (run.layer + 1) + ' 层 · ' + meta.name + '：胜利，获得金币 +' + rw.coins + '、经验 +' + rw.exp + (rw.gear ? '、装备 +' + rw.gear : ''));
      if (isBoss) { settleExpedRun(run, true); return; }
      var offer = isElite || (run.layer + 1) % 2 === 0;
      advanceExpedRun(run, offer);
    } else {
      run.hp = 0;
      run.log.push('第 ' + (run.layer + 1) + ' 层 · ' + meta.name + '：队伍倒下了，只能带着部分收获撤离。');
      settleExpedRun(run, false);
    }
  }
  function pickExpedNode(idx) {
    var run = S.expedRun;
    if (!run || run.done || run.pending) return;
    var layerNodes = run.map[run.layer] || [];
    var node = layerNodes[idx];
    if (!node) return;
    if (node.type === 'battle' || node.type === 'elite' || node.type === 'boss') { resolveExpedBattle(node); return; }
    if (node.type === 'chest') {
      grantExpedNodeRewards(run, node);
      if (Math.random() < 0.35) run.rewards.gear = (run.rewards.gear || 0) + 1;
      run.log.push('第 ' + (run.layer + 1) + ' 层 · 宝箱：找到了一些补给' + (run.rewards.gear ? '和装备' : ''));
      advanceExpedRun(run, true);
      return;
    }
    if (node.type === 'camp') { run.pending = { type: 'camp' }; save(); renderExplore(); return; }
    if (node.type === 'event') {
      var ev = EXPED_RUN_EVENTS[Math.floor(Math.random() * EXPED_RUN_EVENTS.length)];
      run.pending = { type: 'event', event: ev };
      save(); renderExplore();
    }
  }
  function resolveExpedEvent(optIdx) {
    var run = S.expedRun;
    if (!run || !run.pending || run.pending.type !== 'event') return;
    var ev = run.pending.event;
    var opt = ev && ev.options ? ev.options[optIdx] : null;
    if (!opt) return;
    var msg = opt.run(run);
    run.log.push('第 ' + (run.layer + 1) + ' 层 · 事件「' + ev.title + '」：' + msg);
    run.pending = null;
    advanceExpedRun(run, false);
  }
  function resolveExpedCamp(choice) {
    var run = S.expedRun;
    if (!run || !run.pending || run.pending.type !== 'camp') return;
    run.pending = null;
    if (choice === 'bless') {
      run.log.push('第 ' + (run.layer + 1) + ' 层 · 营地：队伍整备完毕，获得一次祝福选择。');
      advanceExpedRun(run, true);
    } else {
      run.hp = Math.min(expedRunMaxHp(run), run.hp + Math.round(expedRunMaxHp(run) * 0.25));
      run.log.push('第 ' + (run.layer + 1) + ' 层 · 营地：好好休息了一会儿，体力恢复 25%。');
      advanceExpedRun(run, false);
    }
  }
  function pickExpedBlessing(id) {
    var run = S.expedRun;
    if (!run || !run.pending || run.pending.type !== 'blessing') return;
    if (run.pending.choices.indexOf(id) < 0) return;
    run.buffs.push(id);
    run.pending = null;
    var b = CHALLENGE_BLESSINGS.filter(function (x) { return x.id === id; })[0];
    run.log.push('获得祝福：' + (b ? b.name : id));
    save(); renderExplore();
  }
  function settleExpedRun(run, success) {
    if (!run || run.done) return;
    run.done = true; run.success = !!success;
    var factor = success ? 1 : 0.5;
    var coins = Math.floor((run.rewards.coins || 0) * factor);
    var exp = Math.floor((run.rewards.exp || 0) * factor);
    var fish = Math.floor((run.rewards.fish || 0) * factor);
    var dust = Math.floor((run.rewards.dust || 0) * factor);
    var gearCount = success ? (run.rewards.gear || 0) : 0;
    if (coins > 0) gainCoins(coins);
    if (exp > 0) addExp(exp);
    if (fish > 0) gainFish(fish);
    if (dust > 0) S.gearDust = (S.gearDust || 0) + dust;
    var gearMsgs = [];
    for (var i = 0; i < gearCount; i++) {
      try { gearMsgs.push(acquireGear(makeGear(0.05 + expedZoneIndex(run.zone) * 0.04))); } catch (e) {}
    }
    if (success) {
      if (!S.zoneClears || typeof S.zoneClears !== 'object') S.zoneClears = {};
      S.zoneClears[run.zone] = (S.zoneClears[run.zone] || 0) + 1;
    }
    run.rewardText = '◉' + fmtNum(coins) + ' · ✨' + fmtNum(exp) + (fish ? ' · 🐟' + fmtNum(fish) : '') + ' · 尘' + fmtNum(dust) + (gearCount ? ' · 装备 ' + gearCount + ' 件' : '');
    run.gearText = gearMsgs.join('；');
    var z = zoneById(run.zone) || { name: '区域' };
    addDiary((success ? '远征「' + z.name + '」成功了，' : '远征「' + z.name + '」提前撤离，') + (success ? '猫猫们带回了不少东西。' : '猫猫们只带回了一部分收获。'));
    trackEvent('exped_run_end', { zone: run.zone, success: success ? 1 : 0, layer: run.layer, coins: coins, gear: gearCount });
    toast((success ? '🏆 远征完成：' : '🏳️ 远征撤离：') + run.rewardText);
    if (success) burst('spark', 14);
    save(); renderExplore();
  }
  function abandonExpedRun() {
    var run = S.expedRun;
    if (!run || run.done) return;
    run.log.push('你决定提前撤离，保留一半收获。');
    settleExpedRun(run, false);
  }
  function expedRunHtml() {
    var run = S.expedRun;
    if (!run) return '';
    var z = zoneById(run.zone) || { name: '未知区域', ico: '🗺️' };
    var maxHp = expedRunMaxHp(run);
    var pct = clamp((run.hp || 0) / maxHp * 100, 0, 100).toFixed(1);
    var squadNames = (run.squad || []).map(function (id) { var c = catById(id); return c ? c.emoji + c.name : id; }).join('、');
    var buffs = (run.buffs || []).map(function (id) { var b = CHALLENGE_BLESSINGS.filter(function (x) { return x.id === id; })[0]; return b ? b.ico + b.name : id; }).join(' · ') || '无';
    var html = '<div class="exped-card"><div class="row-title">' + (z.ico || '🗺️') + ' ' + z.name + ' · 远征' + (run.done ? (run.success ? ' · 完成' : ' · 撤离') : ' · 第 ' + Math.min(run.map.length, (run.layer || 0) + 1) + '/' + run.map.length + ' 层') + '</div>';
    if (run.done) {
      html += '<div class="exped-desc">' + (run.success ? '🏆 区域首领被击败，远征成功！' : '🏳️ 队伍提前撤离，保留了部分收获。') + '</div>' +
        '<div class="mini-note">带回：' + run.rewardText + '</div>' + (run.gearText ? '<div class="mini-note">' + run.gearText + '</div>' : '') +
        '<div class="mini-note">已通关该区域：' + ((S.zoneClears && S.zoneClears[run.zone]) || 0) + ' 次 · 选择下方区域可再次出发</div>' +
        '<div class="mini-note">' + (run.log || []).slice(-4).map(function (l) { return '· ' + l; }).join('<br>') + '</div></div>';
      return html;
    }
    html += '<div class="exped-desc">队伍：' + squadNames + ' · 战力 ' + fmtNum(expedRunPower(run)) + '</div>' +
      '<div class="mini-note">体力 ' + fmtNum(run.hp || 0) + ' / ' + fmtNum(maxHp) + '</div>' +
      '<div class="task-prog"><i style="width:' + pct + '%"></i></div>' +
      '<div class="mini-note">祝福：' + buffs + ' · 已获得：' + (run.rewards ? ('◉' + fmtNum(run.rewards.coins || 0) + ' ✨' + fmtNum(run.rewards.exp || 0)) : '') + '</div>';
    if (run.pending) {
      if (run.pending.type === 'blessing') {
        html += '<div class="mini-note" style="margin-top:6px;font-weight:800">🎁 选择一个祝福（本轮远征有效）</div><div class="fun-row wrap exped-options">' + run.pending.choices.map(function (bid) {
          var b = CHALLENGE_BLESSINGS.filter(function (x) { return x.id === bid; })[0];
          return b ? '<button class="btn primary small" data-exped-bless="' + b.id + '">' + b.ico + ' ' + b.name + ' · ' + b.desc + '</button>' : '';
        }).join('') + '</div>';
      } else if (run.pending.type === 'camp') {
        html += '<div class="mini-note" style="margin-top:6px;font-weight:800">⛺ 营地：选择休整方式</div><div class="fun-row wrap exped-options"><button class="btn primary small" data-exped-camp="rest">🛌 休整（恢复 25% 体力）</button><button class="btn ghost small" data-exped-camp="bless">🎁 整备（获得祝福）</button></div>';
      } else if (run.pending.type === 'event') {
        var ev = run.pending.event;
        html += '<div class="exped-event" style="margin-top:6px"><div class="row-title">' + ev.ico + ' ' + ev.title + '</div><div class="exped-desc">' + ev.text + '</div><div class="fun-row wrap exped-options">' + ev.options.map(function (o, idx) {
          return '<button class="btn ghost small" data-exped-event="' + idx + '">' + o.text + '</button>';
        }).join('') + '</div></div>';
      }
    } else {
      var nodes = run.map[run.layer] || [];
      html += '<div class="mini-note" style="margin-top:6px;font-weight:800">选择下一段路线：</div><div class="fun-row wrap exped-options">' + nodes.map(function (node, idx) {
        var meta = EXPED_NODE_META[node.type] || EXPED_NODE_META.battle;
        return '<button class="btn ' + (node.type === 'boss' ? 'primary' : 'ghost') + ' small" data-exped-node="' + idx + '">' + meta.ico + ' ' + meta.name + ' · ' + meta.desc + '</button>';
      }).join('') + '</div>';
    }
    html += '<div class="mini-note" style="margin-top:6px">' + (run.log || []).slice(-4).map(function (l) { return '· ' + l; }).join('<br>') + '</div>' +
      '<div class="fun-row"><button class="btn ghost small" data-abandonrun="1">🏳️ 提前撤离（保留一半奖励）</button></div></div>';
    return html;
  }
  function expedCatPickerHtml() {
    var pick = expedCatPick();
    var pickCat = catById(pick);
    var route = EXPED_ROUTES[S.expedRoute] || EXPED_ROUTES.balanced;
    var squad = validExpedSquad();
    var owned = S.cats.map(function (id) { return catById(id); }).filter(Boolean);
    var head = '<div class="exped-cat-card exped-prep">' +
      '<div class="exped-prep-head"><div class="row-title">🐾 出发准备</div>' +
      '<button class="btn ghost small" data-expedprep="1">' + (expedPickerOpen ? '收起' : '更改') + '</button></div>' +
      '<div class="exped-prep-summary">' +
        '<span>队长 <b>' + (pickCat ? pickCat.emoji + ' ' + pickCat.name : '未选择') + '</b></span>' +
        '<span>路线 <b>' + route.ico + ' ' + route.name + '</b></span>' +
        '<span>小队 <b>' + squad.length + '/2</b></span>' +
      '</div>';
    if (!expedPickerOpen) {
      return head + '<div class="mini-note exped-prep-hint">选好目的地即可开始远征；点「更改」可调整队长、路线和小队。</div></div>';
    }
    return head +
      '<div class="mini-note" style="margin-top:6px">选择出发的猫咪。陪伴中的猫也可以去；派空闲猫咪出门时，主猫会留在小屋继续互动。</div>' +
      '<div class="exped-cat-row">' + owned.map(function (c) {
        var on = c.id === pick;
        return '<button class="exped-cat-btn' + (on ? ' on' : '') + '" data-expedcat="' + c.id + '"><b>' + c.emoji + ' ' + c.name + '</b><small>' + (c.id === S.activeCat ? '陪伴中' : '空闲') + '</small></button>';
      }).join('') + '</div>' +
      '<div class="mini-note" style="margin-top:6px">🧭 路线选择：稳妥更省时但收益略低，冒险路线更慢但收益更高。</div>' +
      '<div class="fun-row wrap exped-options">' + Object.keys(EXPED_ROUTES).map(function (k) {
        var r = EXPED_ROUTES[k];
        return '<button class="btn ' + (S.expedRoute === k ? 'primary' : 'ghost') + ' small" data-expedroute="' + k + '">' + r.ico + ' ' + r.name + ' · ' + r.desc + '</button>';
      }).join('') + '</div>' +
      '<div class="mini-note" style="margin-top:6px">🐾 探险小队：最多 2 只空闲猫，每只收益 +5%；与队长同职业额外 +5%。</div>' +
      '<div class="fun-row wrap">' + (owned.filter(function (c) { return c.id !== pick && c.id !== S.activeCat; }).map(function (c) {
        var on = validExpedSquad().indexOf(c.id) >= 0;
        return '<button class="btn ' + (on ? 'primary' : 'ghost') + ' small" data-expedsquad="' + c.id + '">' + c.emoji + ' ' + c.name + (on ? ' ✓' : '') + '</button>';
      }).join('') || '<span class="mini-note">暂无可加入小队的空闲猫猫</span>') + '</div>' +
      '<div class="fun-row" style="margin-top:8px"><button class="btn primary small" data-expedprep="1">✅ 完成配置</button></div></div>';
  }
  function renderAdventureTab() {
    if (activeAdvSeg === 'challenge' && !isUnlocked('challenge')) activeAdvSeg = 'explore';
    var seg = $('advSeg');
    if (seg) seg.querySelectorAll('.seg-btn').forEach(function (b) {
      var k = b.getAttribute('data-advseg');
      b.classList.toggle('active', k === activeAdvSeg);
      var locked = k === 'challenge' && !isUnlocked('challenge');
      b.classList.toggle('locked', locked);
      if (k === 'challenge') b.textContent = locked ? '🔒 Lv.' + unlockLv('challenge') + ' 挑战' : '⚔️ 挑战';
    });
    var ep = $('explorePane'), cp = $('challengePane');
    if (ep) ep.hidden = activeAdvSeg !== 'explore';
    if (cp) cp.hidden = activeAdvSeg !== 'challenge';
    var sub = $('exploreSub');
    if (sub) sub.textContent = activeAdvSeg === 'challenge' ? '与不断变强的怪物连续战斗，用你的猫猫战力看看能走多远' : '派猫咪出门冒险，收获金币、经验与小鱼干';
    if (activeAdvSeg === 'challenge') renderChallenge(); else renderExplore();
  }

  function renderExplore() {
    var box = $('expedBox');
    var list = $('zoneList');
    if (!box || !list) return;
    if (S.exped) {
      var z = zoneById(S.exped.zone);
      var exCat = catById(S.exped.cat || S.activeCat);
      ensureExpedPlan(S.exped);
      var left = S.exped.endAt - Date.now();
      var evHtml = '';
      if (S.exped.pendingEvent) {
        var pe = S.exped.pendingEvent;
        evHtml = '<div class="exped-event"><div class="row-title">' + pe.ico + ' ' + pe.title + '</div>' +
          '<div class="exped-desc">' + pe.text + '</div><div class="fun-row wrap">' +
          pe.choices.map(function (c, i) {
            var dis = (c.needFish && (S.fish || 0) < c.needFish) || (c.needCoins && S.coins < c.needCoins);
            return '<button class="btn ghost small' + (dis ? ' off' : '') + '" data-expedchoice="' + i + '"' + (dis ? ' disabled' : '') + '>' + c.text + '</button>';
          }).join('') + '</div></div>';
      }
      box.innerHTML = '<div class="exped-card"><div class="row-title">' + z.ico + ' ' + z.name + ' · 探险中' + (z.dungeon ? ' · 地牢' : '') + '</div>' +
        '<div class="exped-desc">' + z.desc + '</div>' +
        '<div class="exped-desc" style="margin-top:3px">探险猫猫：' + (exCat ? exCat.emoji + ' ' + exCat.name : '猫猫') + ((S.exped.cat || S.activeCat) === S.activeCat ? '（陪伴中）' : '（空闲）') + '</div>' +
        (S.exped.pendingEvent ? '<div class="exped-timer">事件待处理</div>' : (left <= 0 ? '<div class="exped-timer">等待结算</div>' : '<div class="exped-timer" id="expedTimer">' + fmtTime(left) + '</div>')) +
        '<div class="exped-bar"><i id="expedBar" style="width:' + clamp((1 - left / S.exped.total) * 100, 0, 100).toFixed(1) + '%"></i></div>' +
        '<div class="exped-desc" style="margin-top:6px">回来后奖励会自动发放，离线也会计时哦～</div>' +
        '<div class="exped-desc" style="margin-top:4px">也可以提前召回：奖励按已过时间比例结算，但不会遇到新猫咪。' + (z.dungeon ? '地牢完成时有机会掉落装备。' : '') + '</div>' +
        evHtml +
        '<div class="fun-row" style="margin-top:8px"><button class="btn ghost small" data-recall="1">⚡ 提前召回</button></div></div>';
    } else if (S.expedRun && !S.expedRun.done) {
      box.innerHTML = expedRunHtml();
    } else {
      box.innerHTML = expedCatPickerHtml();
    }
    var li = levelInfo(S.exp).lv;
    var html = ZONES.map(function (z) {
      var locked = li < z.minLv;
      var going = S.exped && S.exped.zone === z.id;
      var btn;
      if (locked) btn = '<span class="pill gray">Lv.' + z.minLv + ' 解锁</span>';
      else if (S.exped || (S.expedRun && !S.expedRun.done)) btn = '<span class="pill gray">' + (S.exped ? '派遣中' : '远征中') + '</span>';
      else btn = '<div style="display:flex;flex-direction:column;gap:4px"><button class="btn primary small" data-startrun="' + z.id + '">🗺️ 开始远征</button><button class="btn ghost small" data-go="' + z.id + '">⚡ 一键派遣</button></div>';
      var catTxt = (z.cats && z.cats.length ? ' · 可能遇见：' + z.cats.map(function (id) { return catById(id).name; }).join('、') : '') + (z.dungeon ? ' · 🏰 地牢 · 掉落装备' : '');
      return '<div class="zone-card' + (locked ? ' locked' : '') + '"><div class="zone-ico">' + z.ico + '</div>' +
        '<div class="row-main"><div class="zone-name">' + z.name + '<span class="pill">' + fmtMins(z.mins) + '</span>' + (going ? '<span class="pill good">进行中</span>' : '') + '</div>' +
        '<div class="zone-meta">' + z.desc + '<br>金币 ' + z.coins[0] + '-' + z.coins[1] + ' · 经验 ' + z.exp[0] + '-' + z.exp[1] + ' · 🐟' + z.fish + catTxt + '</div></div>' +
        '<div class="row-side">' + btn + '</div></div>';
    }).join('');
    if (S.log && S.log.length) {
      html += '<div class="mini-note" style="margin-top:4px">最近探险</div>' +
        S.log.slice(0, 6).map(function (l) { return '<div class="log-item">' + l.text + '</div>'; }).join('');
    }
    list.innerHTML = html;
  }

  /* ---------------- 猫猫挑战 ---------------- */
  /* ---------------- 猫猫挑战 ---------------- */
  var CHALLENGE_STANCES = {
    assault: { id: 'assault', name: '强攻', ico: '🗡️', dmg: 1.40, taken: 1.25, regen: 0, desc: '伤害 +40% · 承伤 +25%' },
    balance: { id: 'balance', name: '均衡', ico: '⚖️', dmg: 1.00, taken: 1.00, regen: 0, desc: '攻守平衡' },
    guard:   { id: 'guard',   name: '坚守', ico: '🛡️', dmg: 0.65, taken: 0.55, regen: 0.01, desc: '伤害 -35% · 承伤 -45% · 回血 1%/秒' }
  };
  var CHALLENGE_SKILLS = {
    burst: { id: 'burst', name: '猫爪猛击', ico: '🐾', cd: 12, desc: '立即造成 4 倍战力伤害' },
    heal:  { id: 'heal',  name: '呼噜疗愈', ico: '💤', cd: 25, desc: '恢复 35% 体力' },
    focus: { id: 'focus', name: '专注凝视', ico: '👀', cd: 30, desc: '8 秒内伤害 +50%、承伤 -20%' }
  };
  var BOSS_MECHS = [
    { id: 'rage', name: '狂暴', ico: '💢', desc: '生命低于 50% 时攻击力 +35%' },
    { id: 'regen', name: '再生', ico: '🌱', desc: '每秒恢复 1.5% 最大生命' },
    { id: 'shield', name: '铁甲', ico: '🛡️', desc: '受到的伤害 -25%' },
    { id: 'charge', name: '蓄力', ico: '⚡', desc: '每 4 秒发动一次 2 倍攻击' }
  ];
  function bossMechFor(stage) {
    stage = Math.max(1, Math.floor(stage || 1));
    if (stage % 10 !== 0) return null;
    return BOSS_MECHS[Math.floor(stage / 10 - 1) % BOSS_MECHS.length];
  }
  function validSupportCats() {
    if (!S || !Array.isArray(S.supportCats)) return [];
    return S.supportCats.filter(function (id, idx, arr) { return id !== S.activeCat && S.cats.indexOf(id) >= 0 && arr.indexOf(id) === idx; }).slice(0, 2);
  }
  function supportCatCount() { return validSupportCats().length; }
  function toggleSupportCat(cid) {
    if (!S || cid === S.activeCat || S.cats.indexOf(cid) < 0) return;
    var arr = validSupportCats();
    var idx = arr.indexOf(cid);
    if (idx >= 0) arr.splice(idx, 1);
    else if (arr.length >= 2) { toast('最多指派 2 只支援猫'); return; }
    else arr.push(cid);
    S.supportCats = arr;
    var cc = catById(cid) || { name: cid };
    toast(idx >= 0 ? '已取消支援：' + cc.name : '已指派支援：' + cc.name);
    save(); renderChallenge();
  }
  function challengeMob(stage) {
    var tiers = [
      { name: '灰尘团子', ico: '🐛' }, { name: '纸箱怪', ico: '📦' }, { name: '毛线怪', ico: '🧶' },
      { name: '捣蛋蝙蝠', ico: '🦇' }, { name: '影子小蛇', ico: '🐍' }, { name: '沼泽鳄鱼', ico: '🐊' },
      { name: '深海章鱼', ico: '🐙' }, { name: '迷你霸王龙', ico: '🦖' }, { name: '梦魇幼龙', ico: '🐉' }
    ];
    var i = Math.min(tiers.length - 1, Math.floor((Math.max(1, stage) - 1) / 5));
    var boss = stage % 10 === 0;
    var mech = bossMechFor(stage);
    return { name: tiers[i].name + (boss ? '·首领' : ''), ico: tiers[i].ico, boss: boss, mech: mech };
  }
  function challengeMaxHp(stage) {
    stage = Math.max(1, Math.floor(stage || 1));
    var hp = stage <= 50
      ? 140 * Math.pow(1.18, stage - 1)
      : 140 * Math.pow(1.18, 49) * Math.pow(1.15, stage - 50);
    if (stage % 10 === 0) hp *= 1.8;
    return Math.max(50, Math.round(hp));
  }
  function challengeGearScore() {
    var total = 0, n = 0;
    if (S.gear) {
      GEAR_SLOTS.forEach(function (gs) {
        var it = S.gear[gs.id];
        if (it) { total += it.value || 0; n++; }
      });
    }
    return { atk: Math.min(1.5, total * 1.5), def: Math.min(0.45, total * 0.55 + n * 0.02) };
  }
  function challengeCatHp() {
    var lv = levelInfo(S.exp).lv;
    var gs = challengeGearScore();
    var hp = 160 + lv * 55 + ((S.rebirths || 0) * 80) + ((S.starReset || 0) * 120) + ((typeof S.health === 'number' ? S.health : 100) * 3) + gs.def * 800;
    hp *= 1 + 0.12 * (((S.stardustUp && S.stardustUp.challengeHp) || 0));
    hp *= 1 + 0.04 * supportCatCount();
    hp *= 1 + professionBond('healer');
    hp *= 1 + 0.15 * challengeBlessingCount('vitality');
    if (activePolicy().id === 'challenge') hp *= 1.15;
    return Math.max(100, Math.round(hp));
  }
  function challengeEnemyAtk(stage) {
    stage = Math.max(1, Math.floor(stage || 1));
    var atk = stage <= 50
      ? 34 * Math.pow(1.06, stage - 1)
      : 34 * Math.pow(1.06, 49) * Math.pow(1.04, stage - 50);
    if (stage % 10 === 0) atk *= 1.35;
    return Math.max(1, Math.round(atk));
  }
  function combatPowerParts() {
    var ps = prodPerSec();
    var lv = levelInfo(S.exp).lv;
    var base = 12 + lv * 6 + totalWorkshopLv() * 2 + (S.rebirths || 0) * 25 + (S.starReset || 0) * 100 + trialCountOf(S) * 15;
    base *= 1 + 0.04 * supportCatCount();
    base *= 1 + professionBond('warrior');
    base *= 1 + weeklyFocusBonus('challenge');
    var fromProd = ps.coins + ps.exp * 4 + ps.fish * 80;
    var gs = challengeGearScore();
    var starAtk = 1 + 0.10 * (((S.stardustUp && S.stardustUp.challengeAtk) || 0));
    var policyMod = activePolicy().id === 'challenge' ? 1.20 : (activePolicy().id === 'trade' ? 0.90 : 1);
    return { base: base, prod: fromProd, gearAtk: gs.atk, gearDef: gs.def, starAtk: starAtk, policyMod: policyMod, total: Math.max(1, Math.floor((base + fromProd) * (1 + gs.atk) * starAtk * policyMod)) };
  }
  function combatPower() { return combatPowerParts().total; }
  function challengeWin(stage) {
    var c = S.challenge;
    c.best = Math.max(c.best || 0, stage);
    c.kills = (c.kills || 0) + 1;
    c.bossTurn = 0;
    var wkNow = weekKeyNow();
    if (S.challengeWeekKey !== wkNow) { S.challengeWeekKey = wkNow; S.challengeWeekBest = 0; }
    S.challengeWeekBest = Math.max(S.challengeWeekBest || 0, stage);
    ensureSeason();
    if (S.season) S.season.best = Math.max(S.season.best || 0, stage);
    trackOnce('first_challenge', 'first_challenge_win', { stage: stage });
    trackEvent('challenge_clear', { stage: stage, best: c.best });
    if (stage % 10 === 0) trackEvent('challenge_milestone', { stage: stage, best: c.best });
    c.stage = stage + 1;
    c.enemyHp = challengeMaxHp(c.stage);
    if (c.battle) {
      c.battle.stage = c.stage; c.battle.intent = null; c.battle.broken = 0;
      c.battle.weak = battleWeakProfession(c.stage);
      c.battle.breakMax = c.stage % 10 === 0 ? 120 + c.stage * 8 : 0;
      c.battle.breakHp = c.battle.breakMax;
    }
    var maxHp = challengeCatHp();
    if (c.hp > 0) c.hp = Math.min(maxHp, c.hp + Math.round(maxHp * 0.10));
    addMasteryXpRandom(2 + Math.floor(stage / 5));
    var extraReward = '';
    if (stage % 25 === 0) {
      var dustGain = 1 + Math.floor(stage / 50);
      S.stardust = (S.stardust || 0) + dustGain;
      extraReward = '星尘 +' + dustGain;
    }
    if (stage % 10 === 0) {
      var gearMsg = acquireGear(makeGear(stage >= 50 ? 0.20 : 0.08));
      if (!quietMode) toast('⚔️ 挑战第 ' + stage + ' 层奖励：' + gearMsg + (extraReward ? ' · ' + extraReward : ''));
    } else if (extraReward && !quietMode) {
      toast('⚔️ 挑战第 ' + stage + ' 层奖励：' + extraReward);
    }
    if (stage % 5 === 0 && (c.blessings || []).length < 12) offerChallengeBlessing();
    if (typeof currentTab !== 'undefined' && currentTab === 'explore' && activeAdvSeg === 'challenge') renderChallenge();
  }
  function challengeRecommendFloor() {
    var c = S.challenge || {};
    var best = c.best || 0;
    var start = Math.max(1, c.stage || 1);
    var maxTry = Math.min(300, Math.max(start, best) + 30);
    var p = combatPower();
    var hp = challengeCatHp();
    var gs = challengeGearScore();
    var rec = 1;
    for (var s = 1; s <= maxTry; s++) {
      var mech = bossMechFor(s);
      var ehp = challengeMaxHp(s);
      var eatk = challengeEnemyAtk(s) * (mech && mech.id === 'rage' ? 1.1 : 1) * (s % 10 === 0 ? 1.05 : 1);
      var dps = Math.max(1, p * (mech && mech.id === 'shield' ? 0.75 : 1));
      var kill = ehp / dps;
      var dmg = Math.max(1, eatk * (1 - gs.def));
      var survive = hp / dmg;
      if (kill <= survive * 0.9) rec = s;
      else if (s > best + 5) break;
    }
    return rec;
  }
  function challengeCooldownLeft(kind) {
    if (!S || !S.challenge) return 0;
    var sk = CHALLENGE_SKILLS[kind];
    if (!sk) return 0;
    var c = S.challenge;
    var last = c[kind + 'At'] || 0;
    var cd = sk.cd * (1 - professionBond('scholar')) * Math.max(0.4, 1 - 0.15 * challengeBlessingCount('haste'));
    return Math.max(0, Math.ceil(((last + cd * 1000) - Date.now()) / 1000));
  }

  function battleTeamIds() {
    if (!S || !S.cats) return [];
    var ids = [];
    if (S.activeCat && S.cats.indexOf(S.activeCat) >= 0) ids.push(S.activeCat);
    validSupportCats().forEach(function (id) { if (ids.indexOf(id) < 0) ids.push(id); });
    if (ids.length < 3) {
      S.cats.slice().sort(function (a, b) { return ((S.affinity && S.affinity[b]) || 0) - ((S.affinity && S.affinity[a]) || 0); }).forEach(function (id) {
        if (ids.length < 3 && ids.indexOf(id) < 0) ids.push(id);
      });
    }
    return ids.slice(0, 3);
  }
  function battleTeamInfo() {
    var ids = battleTeamIds();
    var arr = ids.map(function (id) {
      var prof = professionOf(id) || { id: '', name: '猫猫', ico: '🐾', activeName: '猫猫终极' };
      var cat = catById(id) || { id: id, name: id, emoji: '🐾' };
      return { id: id, cat: cat, prof: prof, speed: 30 + (prof.id === 'explorer' ? 8 : (prof.id === 'warrior' ? 4 : (prof.id === 'scholar' ? 2 : 0))) };
    });
    var order = ['warrior', 'explorer', 'healer', 'scholar', 'merchant'];
    arr.sort(function (a, b) {
      var ai = order.indexOf(a.prof.id), bi = order.indexOf(b.prof.id);
      if (ai < 0) ai = 9; if (bi < 0) bi = 9;
      return ai - bi || ids.indexOf(a.id) - ids.indexOf(b.id);
    });
    var posLabels = ['前', '中', '后'];
    arr.forEach(function (m, idx) { m.pos = posLabels[Math.min(idx, 2)]; });
    return arr;
  }
  function battleWeakProfession(stage) {
    var list = ['warrior', 'explorer', 'healer', 'scholar', 'merchant'];
    return list[Math.floor((Math.max(1, stage) - 1) / 10) % list.length];
  }
  function rollBattleIntent(stage) {
    var boss = stage % 10 === 0;
    var list = boss ? [
      { type: 'front', name: '撕咬前排', ico: '🦷', desc: '对前排造成伤害', mult: 1.05 },
      { type: 'back', name: '扑击后排', ico: '🐾', desc: '对后排造成更高伤害', mult: 1.25 },
      { type: 'all', name: '横扫', ico: '💥', desc: '对全队造成伤害', mult: 0.7 },
      { type: 'heavy', name: '蓄力重击', ico: '⚡', desc: '对全队造成高额伤害', mult: 1.45 }
    ] : [
      { type: 'front', name: '攻击前排', ico: '🦷', desc: '对前排造成伤害', mult: 1.0 },
      { type: 'back', name: '偷袭后排', ico: '🐾', desc: '对后排造成更高伤害', mult: 1.2 },
      { type: 'all', name: '范围攻击', ico: '💥', desc: '对全队造成伤害', mult: 0.7 }
    ];
    return list[Math.floor(Math.random() * list.length)];
  }
  function ensureBattleState(c, reset) {
    if (!c.battle || typeof c.battle !== 'object') c.battle = {};
    var b = c.battle;
    if (!b.energy || typeof b.energy !== 'object') b.energy = {};
    if (typeof b.auto !== 'boolean') b.auto = true;
    if (reset) { b.intent = null; b.broken = 0; b.round = 0; }
    if (!b.stage || b.stage !== c.stage) {
      b.stage = c.stage;
      b.intent = null;
      b.broken = 0;
      b.weak = battleWeakProfession(c.stage);
      b.breakMax = c.stage % 10 === 0 ? 120 + c.stage * 8 : 0;
      b.breakHp = b.breakMax;
    }
    if (c.stage % 10 !== 0) { b.breakMax = 0; b.breakHp = 0; }
    var ids = battleTeamInfo().map(function (m) { return m.id; });
    ids.forEach(function (id) {
      if (typeof b.energy[id] !== 'number' || !isFinite(b.energy[id])) b.energy[id] = 0;
      b.energy[id] = clamp(b.energy[id], 0, 100);
    });
    if (!b.intent) b.intent = rollBattleIntent(c.stage);
    c.battle = b;
    return b;
  }
  function battleCatDamage(c, member, now) {
    var team = battleTeamInfo(), n = Math.max(1, team.length);
    var stance = CHALLENGE_STANCES[c.stance] || CHALLENGE_STANCES.balance;
    var focus = now < (c.focusUntil || 0);
    var weak = c.battle && c.battle.weak === member.prof.id;
    var dmg = combatPower() * stance.dmg * (focus ? 1.5 : 1) * ((1 + 0.08 * (n - 1)) / n) * (weak ? 1.25 : 1) * (1 + 0.10 * challengeBlessingCount('power')) * (now < (c.catFuryUntil || 0) ? 1.5 : 1);
    var mob = challengeMob(c.stage), mech = mob.mech ? mob.mech.id : '';
    if (mech === 'shield') dmg *= 0.75;
    return dmg;
  }
  function battleApplyBreak(c, member) {
    var b = c.battle;
    if (!b || !b.breakMax || b.broken > 0) return;
    b.breakHp -= (b.weak === member.prof.id ? 20 : 4);
    if (b.breakHp <= 0) {
      b.broken = 2;
      b.breakHp = b.breakMax;
      if (!quietMode) toast('💢 弱点命中！首领被破韧，将眩晕 2 回合');
    }
  }
  function battleDealDamage(c, amount, now) {
    c.enemyHp -= Math.max(1, amount);
    if (c.enemyHp <= 0) { challengeWin(c.stage); return true; }
    return false;
  }
  function battleUltimate(c, member, now) {
    var prof = member.prof, maxHp = challengeCatHp();
    if (prof.id === 'warrior') {
      if (battleDealDamage(c, combatPower() * 2.0, now)) return true;
      battleApplyBreak(c, member);
    } else if (prof.id === 'healer') {
      c.hp = Math.min(maxHp, (c.hp > 0 ? c.hp : maxHp) + Math.round(maxHp * 0.22));
    } else if (prof.id === 'explorer') {
      c.catGuardUntil = now + 8000;
    } else if (prof.id === 'scholar') {
      c.catFuryUntil = now + 10000;
    } else if (prof.id === 'merchant') {
      c.hp = Math.min(maxHp, (c.hp > 0 ? c.hp : maxHp) + Math.round(maxHp * 0.15));
      var gain = Math.floor(priceAnchorRate('coins') * 20);
      addCoinsRaw(gain);
    }
    return false;
  }
  function battleEnemyAct(c, now) {
    var b = ensureBattleState(c, false);
    if (b.broken > 0) { b.broken--; b.intent = rollBattleIntent(c.stage); return; }
    var stance = CHALLENGE_STANCES[c.stance] || CHALLENGE_STANCES.balance;
    var maxHp = challengeCatHp();
    var gs = challengeGearScore();
    var focus = now < (c.focusUntil || 0);
    var mob = challengeMob(c.stage);
    var mech = mob.mech ? mob.mech.id : '';
    var maxEnemyHp = challengeMaxHp(c.stage);
    if (mech === 'charge') c.bossTurn = (c.bossTurn || 0) + 1;
    var intent = b.intent || rollBattleIntent(c.stage);
    var mult = intent.mult || 1;
    if (mech === 'rage' && c.enemyHp < maxEnemyHp * 0.5) mult *= 1.35;
    if (mech === 'charge' && (c.bossTurn || 0) % 4 === 0) mult *= 2;
    var taken = stance.taken * (1 - gs.def) * (focus ? 0.8 : 1) * (1 - Math.min(0.40, 0.08 * challengeBlessingCount('guard'))) * (now < (c.catGuardUntil || 0) ? 0.6 : 1);
    var dmgTaken = Math.max(1, Math.round(challengeEnemyAtk(c.stage) * mult * taken));
    c.hp = Math.max(0, c.hp - dmgTaken);
    if (stance.regen) c.hp = Math.min(maxHp, c.hp + maxHp * stance.regen);
    if (challengeBlessingCount('regen')) c.hp = Math.min(maxHp, c.hp + maxHp * 0.01 * challengeBlessingCount('regen'));
    if (c.hp <= 0) {
      c.hp = 0; c.defeated = true; c.active = false; c.enemyHp = challengeMaxHp(c.stage); c.bossTurn = 0;
      if (!quietMode) toast('😵 猫猫队伍累倒了，敌人恢复了状态；提升战力或调整战术后再挑战');
    }
    b.intent = rollBattleIntent(c.stage);
  }
  function toggleBattleAuto() {
    if (!S || !S.challenge) return;
    var b = ensureBattleState(S.challenge, false);
    b.auto = !b.auto;
    toast(b.auto ? '🤖 自动战斗已开启，能量满时自动释放终极技能' : '✋ 已切换为手动战斗，点击队员的终极按钮释放技能');
    save();
    if (currentTab === 'explore' && activeAdvSeg === 'challenge') updateChallengeHud();
  }
  function battleUltimateFor(cid) {
    if (!S || !S.challenge) return;
    var c = S.challenge;
    if (!c.active || c.defeated) { toast('先开始挑战再释放终极技能'); return; }
    var b = ensureBattleState(c, false);
    var member = battleTeamInfo().filter(function (m) { return m.id === cid; })[0];
    if (!member) return;
    if ((b.energy[cid] || 0) < 100) { toast(member.cat.name + ' 的能量还没满'); return; }
    b.energy[cid] = 0;
    var now = Date.now();
    var won = battleUltimate(c, member, now);
    if (!won) toast('✨ ' + member.cat.name + ' 释放了「' + member.prof.activeName + '」');
    save(); updateChallengeHud();
  }
  function battleTeamHtml() {
    var c = S.challenge;
    if (!c) return '';
    var b = ensureBattleState(c, false);
    return battleTeamInfo().map(function (m) {
      var en = Math.round(b.energy[m.id] || 0);
      var can = en >= 100 && c.active && !c.defeated;
      return '<div class="fun-card" style="flex:1 1 30%;min-width:92px;padding:8px;margin:0"><div class="row-title" style="font-size:12px">' + m.cat.emoji + ' ' + m.cat.name + ' <span class="pill">' + m.pos + '排·' + m.prof.ico + m.prof.name + '</span></div>' +
        '<div class="task-prog"><i style="width:' + en + '%"></i></div>' +
        '<div class="mini-note">能量 ' + en + '/100 · ' + m.prof.activeName + '</div>' +
        '<button class="btn ' + (can ? 'primary' : 'ghost') + ' small" data-battle-ult="' + m.id + '"' + (can ? '' : ' disabled') + '>释放终极</button></div>';
    }).join('');
  }
  function challengeTick() {
    if (!S || !isUnlocked('challenge')) return;
    var c = S.challenge;
    if (!c || !c.active || c.defeated) return;
    if (Array.isArray(c.blessingOffer) && c.blessingOffer.length) return;
    if (activeAway() || S.asleep) return;
    var now = Date.now();
    var b = ensureBattleState(c, false);
    var maxHp = challengeCatHp();
    if (!(c.hp > 0)) c.hp = maxHp;
    if (!(c.enemyHp > 0)) c.enemyHp = challengeMaxHp(c.stage);
    var team = battleTeamInfo().slice().sort(function (a, b2) { return b2.speed - a.speed; });
    var won = false;
    for (var i = 0; i < team.length; i++) {
      if (c.enemyHp <= 0) break;
      var m = team[i];
      var en = Math.min(100, (b.energy[m.id] || 0) + 25);
      b.energy[m.id] = en;
      if (b.auto && en >= 100) {
        b.energy[m.id] = 0;
        if (battleUltimate(c, m, now)) { won = true; break; }
      } else {
        var dmg = battleCatDamage(c, m, now);
        if (battleDealDamage(c, dmg, now)) { won = true; break; }
        battleApplyBreak(c, m);
      }
      if (c.enemyHp <= 0) { won = true; break; }
    }
    if (!won && c.enemyHp > 0) {
      battleEnemyAct(c, now);
      if (!c.defeated) {
        var mob = challengeMob(c.stage), mech = mob.mech ? mob.mech.id : '';
        if (c.enemyHp > 0 && mech === 'regen') c.enemyHp = Math.min(challengeMaxHp(c.stage), c.enemyHp + challengeMaxHp(c.stage) * 0.015);
      }
    }
    b.round = (b.round || 0) + 1;
    dirty = true;
  }
  function toggleChallenge() {
    if (!S || !isUnlocked('challenge')) return;
    var c = S.challenge;
    if (!c) return;
    if (Array.isArray(c.blessingOffer) && c.blessingOffer.length) { toast('先选择本层祝福再继续挑战'); return; }
    if (c.active) {
      c.active = false; toast('⏸ 已暂停挑战');
    } else {
      if (activeAway()) { toast('猫猫正在探险，归来后再挑战吧'); return; }
      var restartBattle = !!c.defeated;
      if (c.defeated) { c.defeated = false; c.enemyHp = challengeMaxHp(c.stage); }
      ensureBattleState(c, restartBattle);
      if (!(c.hp > 0)) c.hp = challengeCatHp();
      if (!(c.enemyHp > 0)) c.enemyHp = challengeMaxHp(c.stage);
      c.active = true; toast('⚔️ 开始自动挑战');
    }
    save();
    if (currentTab === 'explore' && activeAdvSeg === 'challenge') renderAdventureTab();
  }
  function setChallengeStance(kind) {
    if (!S || !S.challenge || !CHALLENGE_STANCES[kind]) return;
    S.challenge.stance = kind;
    save();
    if (currentTab === 'explore' && activeAdvSeg === 'challenge') renderAdventureTab();
  }
  function useChallengeSkill(kind) {
    if (!S || !isUnlocked('challenge')) return;
    var sk = CHALLENGE_SKILLS[kind];
    var c = S.challenge;
    if (!sk || !c) return;
    if (!c.active || c.defeated) { toast('先开始挑战再释放技能～'); return; }
    if (challengeCooldownLeft(kind) > 0) { toast(sk.name + '还在冷却中'); return; }
    var now = Date.now();
    c[kind + 'At'] = now;
    if (kind === 'burst') {
      var stance = CHALLENGE_STANCES[c.stance] || CHALLENGE_STANCES.balance;
      var focus = now < (c.focusUntil || 0);
      c.enemyHp -= combatPower() * stance.dmg * (focus ? 1.5 : 1) * 4;
      if (c.enemyHp <= 0) challengeWin(c.stage);
      if (!quietMode) toast('🐾 猫爪猛击！');
    } else if (kind === 'heal') {
      var mh = challengeCatHp();
      c.hp = Math.min(mh, (c.hp > 0 ? c.hp : mh) + Math.round(mh * 0.35));
      if (!quietMode) toast('💤 呼噜呼噜，体力恢复了');
    } else if (kind === 'focus') {
      c.focusUntil = now + 8000;
      if (!quietMode) toast('👀 专注凝视：8 秒内伤害提升');
    }
    dirty = true;
    save();
    if (currentTab === 'explore' && activeAdvSeg === 'challenge') updateChallengeHud();
  }
  function renderChallenge() {
    var box = $('challengeBox');
    if (!box) return;
    if (!isUnlocked('challenge')) {
      box.innerHTML = '<div class="fun-card"><div class="row-title">⚔️ 猫猫挑战</div><div class="mini-note">🔒 达到 Lv.' + unlockLv('challenge') + ' 解锁「猫猫挑战」</div></div>';
      return;
    }
    if (!S.challenge || typeof S.challenge !== 'object') S.challenge = { stage: 1, best: 0, enemyHp: 0, active: false, kills: 0, hp: 0, stance: 'balance', defeated: false, burstAt: 0, healAt: 0, focusAt: 0, focusUntil: 0 };
    var c = S.challenge;
    if (!c.stance || !CHALLENGE_STANCES[c.stance]) c.stance = 'balance';
    if (!(c.enemyHp > 0)) c.enemyHp = challengeMaxHp(c.stage);
    var mob = challengeMob(c.stage);
    box.innerHTML = '<div class="fun-card"><div class="row-title">⚔️ 猫猫挑战<span class="pill">最高 ' + fmtNum(c.best || 0) + ' 层</span></div>' +
      challengeBlessingCardHtml() +
      '<div class="mini-note">三猫小队会自动战斗：每只猫按速度出手、能量满 100 可释放职业终极；敌人会提前显示意图，首领每 10 层拥有弱点与韧性，破韧后眩晕。可切换自动/手动并保留原有战术与技能。击败 1 层得随机设施精通 XP，每 10 层掉一件装备，每 25 层得星尘。</div>' +
      '<div class="ch-arena">' +
        '<div class="ch-side"><div class="ch-emoji" id="chIco">' + mob.ico + '</div><div class="ch-name" id="chMobName">' + mob.name + '</div><div class="mini-note" id="chStage">第 ' + fmtNum(c.stage) + ' 层' + (mob.boss ? ' · 首领' : '') + '</div></div>' +
        '<div class="ch-vs">VS</div>' +
        '<div class="ch-side"><div class="ch-emoji">🐱</div><div class="ch-name">猫猫</div><div class="mini-note" id="chCatHpText"></div><div class="task-prog ch-bar"><i id="chCatHpFill" style="width:100%"></i></div></div>' +
      '</div>' +
      '<div class="task-prog ch-bar ch-enemy-bar"><i id="chHpFill" style="width:100%"></i></div>' +
      '<div class="mini-note" id="chHpText"></div>' +
      '<div class="mini-note" id="chIntent"></div>' +
      '<div class="task-prog ch-bar" id="chBreakWrap" style="display:none"><i id="chBreakFill" style="width:100%"></i></div>' +
      '<div class="mini-note" id="chBreakText"></div>' +
      '<div class="fun-row wrap" id="chTeamRow" style="align-items:stretch"></div>' +
      '<div class="ch-auto-row">' +
        '<button class="btn ghost small" id="chAutoBtn" data-battle-auto="1">🤖 自动战斗：开</button>' +
        autoBlessToggleHtml() +
      '</div>' +
      '<div class="ch-stats">' +
        '<div class="ch-stat"><span>⚔️ 战力</span><b id="chPower">' + fmtNum(combatPower()) + '</b></div>' +
        '<div class="ch-stat"><span>🏆 最高通过</span><b id="chBest">' + fmtNum(c.best || 0) + ' 层</b></div>' +
        '<div class="ch-stat"><span>💥 累计击败</span><b id="chKills">' + fmtNum(c.kills || 0) + '</b></div>' +
      '</div>' +
      '<div class="mini-note" id="chPowerBreak"></div>' +
      '<div class="mini-note">🐾 支援猫（最多 2 只空闲猫）：每只战力与体力 +4%，探险收益 +4%</div>' +
      '<div class="fun-row wrap" id="chSupportRow">' + (S.cats.filter(function (cid) { return cid !== S.activeCat; }).map(function (cid) {
        var cc = catById(cid); if (!cc) return '';
        var on = validSupportCats().indexOf(cid) >= 0;
        return '<button class="btn ' + (on ? 'primary' : 'ghost') + ' small" data-supportcat="' + cid + '">' + cc.emoji + ' ' + cc.name + (on ? ' ✓' : '') + '</button>';
      }).join('') || '<span class="mini-note">暂无其他猫咪可支援</span>') + '</div>' +
      '<div class="fun-row"><button class="btn ghost small" id="chCatSkill" data-catskill="1">🐾 猫猫主动技能</button></div>' +
      '<div class="mini-note" id="chForecast"></div>' +
      '<div class="ch-times"><span>⏱ 预计击杀 <b id="chTimeKill">-</b></span><span>❤️ 预计存活 <b id="chTimeSurvive">-</b></span></div>' +
      '<div class="ch-advice" id="chAdvice"></div>' +
      '<div class="ch-stance-row">' + ['assault', 'balance', 'guard'].map(function (k) { var st = CHALLENGE_STANCES[k]; return '<button class="ch-stance-btn" data-challenge-stance="' + k + '"><b>' + st.ico + ' ' + st.name + '</b><small>' + st.desc + '</small></button>'; }).join('') + '</div>' +
      '<div class="ch-skill-row">' + ['burst', 'heal', 'focus'].map(function (k) { var sk = CHALLENGE_SKILLS[k]; return '<button class="btn ghost small ch-skill-btn" id="chSkill-' + k + '" data-challenge-skill="' + k + '">' + sk.ico + ' ' + sk.name + '</button>'; }).join('') + '</div>' +
      '<div class="fun-row" style="margin-top:8px"><button class="btn primary" data-challenge="1" id="chToggle">' + (c.active ? '⏸ 暂停挑战' : (c.defeated ? '▶ 重新挑战' : '▶ 开始挑战')) + '</button></div>' +
      '<div class="mini-note" id="chNote"></div>' +
      '<div id="chBoardWrap">' + challengeBoardHtml() + '</div></div>';
    updateChallengeHud();
  }
  function updateChallengeHud() {
    if (!S || !S.challenge) return;
    var c = S.challenge;
    var now = Date.now();
    var stance = CHALLENGE_STANCES[c.stance] || CHALLENGE_STANCES.balance;
    var parts = combatPowerParts();
    var gs = challengeGearScore();
    var maxHp = challengeCatHp();
    var hp = c.defeated ? 0 : (c.hp > 0 ? Math.min(c.hp, maxHp) : maxHp);
    var maxEnemyHp = challengeMaxHp(c.stage);
    var enemyHp = c.enemyHp > 0 ? c.enemyHp : 0;
    var focus = now < (c.focusUntil || 0);
    var mob = challengeMob(c.stage);
    var el;
    el = $('chIco'); if (el) el.textContent = mob.ico;
    el = $('chMobName'); if (el) el.textContent = mob.name;
    el = $('chStage'); if (el) el.textContent = '第 ' + fmtNum(c.stage) + ' 层' + (mob.boss ? ' · 首领' : '');
    el = $('chHpFill'); if (el) el.style.width = clamp(enemyHp / maxEnemyHp * 100, 0, 100).toFixed(1) + '%';
    var enemyAtk = challengeEnemyAtk(c.stage);
    el = $('chHpText'); if (el) el.textContent = '怪物 HP ' + fmtNum(Math.max(0, Math.ceil(enemyHp))) + ' / ' + fmtNum(maxEnemyHp) + ' · 攻击力 ' + fmtNum(enemyAtk) + '/秒';
    var b = ensureBattleState(c, false);
    el = $('chIntent'); if (el) el.textContent = '👁 敌方意图：' + (b.broken > 0 ? '破韧眩晕中（剩余 ' + b.broken + ' 回合）' : (b.intent ? b.intent.ico + ' ' + b.intent.name + ' — ' + b.intent.desc : '观察中'));
    var bw = $('chBreakWrap'), bf = $('chBreakFill'), bt = $('chBreakText');
    if (bw && bf && bt) {
      if (b.breakMax) {
        bw.style.display = '';
        bf.style.width = clamp((b.breakHp || 0) / b.breakMax * 100, 0, 100).toFixed(1) + '%';
        var wp = CAT_PROFESSIONS[b.weak] || { name: b.weak, ico: '🐾' };
        bt.textContent = '弱点：' + wp.ico + ' ' + wp.name + ' · 破韧 ' + Math.max(0, Math.ceil(b.breakHp || 0)) + ' / ' + b.breakMax + (b.broken > 0 ? ' · 已破韧' : '');
      } else { bw.style.display = 'none'; bt.textContent = '首领每 10 层拥有韧性条；用对应职业的猫猫攻击可更快破韧。'; }
    }
    var tr = $('chTeamRow'); if (tr) tr.innerHTML = battleTeamHtml();
    var ab = $('chAutoBtn'); if (ab) ab.textContent = b.auto ? '🤖 自动战斗：开' : '✋ 手动战斗：关（点击终极）';
    var catFill = $('chCatHpFill'); if (catFill) catFill.style.width = clamp(hp / maxHp * 100, 0, 100).toFixed(1) + '%';
    var taken = stance.taken * (1 - gs.def) * (focus ? 0.8 : 1);
    var dmgSec = Math.max(1, Math.round(enemyAtk * taken));
    var catTxt = $('chCatHpText'); if (catTxt) catTxt.textContent = c.defeated ? '体力 0 / ' + fmtNum(maxHp) + ' · 已累倒' : '体力 ' + fmtNum(Math.ceil(hp)) + ' / ' + fmtNum(maxHp) + ' · 承伤 ' + fmtNum(dmgSec) + '/秒';
    el = $('chPower'); if (el) el.textContent = fmtNum(parts.total);
    el = $('chPowerBreak'); if (el) el.textContent = '战力构成：养成 +' + fmtNum(parts.base) + ' · 工坊 +' + fmtNum(parts.prod) + ' · 装备增伤 +' + Math.round(parts.gearAtk * 100) + '%' + (parts.starAtk > 1 ? ' · 破魔利爪 +' + Math.round((parts.starAtk - 1) * 100) + '%' : '') + ' · 装备减伤 ' + Math.round(gs.def * 100) + '%' + ' · 支援猫 ' + supportCatCount() + '/2';
    el = $('chForecast'); if (el) el.textContent = '📈 推荐层数：第 ' + fmtNum(challengeRecommendFloor()) + ' 层（按当前战力、体力与承伤估算，不包含技能与首领机制）';
    el = $('chNote'); if (el) el.textContent = activeAway() ? '猫猫正在探险，归来后继续战斗。' : (S.asleep ? '猫猫正在睡觉，醒来后继续战斗。' : (focus ? '专注凝视生效中：伤害 +50%，承伤 -20%。' : ((mob.mech ? '首领机制：' + mob.mech.ico + ' ' + mob.mech.name + '（' + mob.mech.desc + '）。 ' : '') + '每击败 1 层：随机设施精通 XP；每 10 层：装备；每 25 层：星尘。')));
    el = $('chBest'); if (el) el.textContent = fmtNum(c.best || 0) + ' 层';
    el = $('chKills'); if (el) el.textContent = fmtNum(c.kills || 0);
    var dps = Math.max(1, parts.total * stance.dmg * (focus ? 1.5 : 1));
    var killSec = Math.max(0, Math.ceil(enemyHp / dps));
    var netDmg = Math.max(0, dmgSec - (stance.regen ? maxHp * stance.regen : 0));
    var surviveSec = netDmg <= 0 ? 999 : Math.ceil(hp / netDmg);
    el = $('chTimeKill'); if (el) el.textContent = killSec + ' 秒';
    el = $('chTimeSurvive'); if (el) el.textContent = c.defeated ? '已累倒' : (surviveSec >= 999 ? '可长期站场' : surviveSec + ' 秒');
    el = $('chAdvice');
    if (el) {
      if (c.defeated) el.textContent = '😵 猫猫累倒了：点击「重新挑战」，试试坚守/均衡，或用呼噜疗愈、猫爪猛击。';
      else if (dmgSec >= maxHp) el.textContent = '☠️ 怪物攻击力 ' + fmtNum(dmgSec) + '/秒 已超过猫猫满体力 ' + fmtNum(maxHp) + '，会被一击秒杀！先升级、换减伤装备，或试试「坚守」/「专注凝视」。';
      else if (!c.active) el.textContent = '▶ 点击开始挑战：先看「预计击杀」和「预计存活」，决定用强攻抢伤害还是坚守拖时间。';
      else if (killSec <= surviveSec) el.textContent = '⚔️ 当前战术可在 ' + killSec + ' 秒内击杀（存活约 ' + (surviveSec >= 999 ? '∞' : surviveSec + ' 秒') + '），继续推进吧！' + (focus ? ' 专注凝视生效中。' : '');
      else if (killSec <= surviveSec * 1.25) el.textContent = '🛡️ 只差一点！用「呼噜疗愈」或「猫爪猛击」补伤害，或切换战术试试。';
      else el.textContent = '💪 战力不足：先提升工坊产出、转生、专精和装备，再回来挑战更高层数。';
    }
    document.querySelectorAll('#challengeBox [data-challenge-stance]').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-challenge-stance') === stance.id);
    });
    ['burst', 'heal', 'focus'].forEach(function (kind) {
      var sk = CHALLENGE_SKILLS[kind];
      var b = document.getElementById('chSkill-' + kind);
      if (!b) return;
      var left = challengeCooldownLeft(kind);
      var dis = !c.active || c.defeated || left > 0;
      b.disabled = dis;
      b.classList.toggle('off', dis);
      b.textContent = sk.ico + ' ' + sk.name + (left > 0 ? ' (' + left + 's)' : '');
    });
    var csb = $('chCatSkill');
    if (csb) {
      var csInfo = catSkillInfo(), csLeft = catSkillCooldownLeft();
      var csDis = !c.active || c.defeated || csLeft > 0 || !csInfo.unlocked;
      csb.disabled = csDis;
      csb.classList.toggle('off', csDis);
      csb.textContent = '🐾 ' + (csInfo.prof ? csInfo.prof.activeName : '猫猫主动') + (!csInfo.unlocked ? '（亲密 Lv.2 解锁）' : (csLeft > 0 ? ' (' + csLeft + 's)' : ''));
    }
    var btn = $('chToggle'); if (btn) btn.textContent = c.active ? '⏸ 暂停挑战' : (c.defeated ? '▶ 重新挑战' : (c.blessingOffer && c.blessingOffer.length ? '🎁 请先选择祝福' : '▶ 开始挑战'));
    // chNote 已在上面写入（包含首领机制说明）
  }




  function weekKeyNow() {
    var d = new Date(); d.setHours(0, 0, 0, 0);
    var off = (d.getDay() + 6) % 7;
    d.setDate(d.getDate() - off);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function focusBuff(type) {
    if (!S || !S.dailyFocus || S.dailyFocus.date !== dayKey(0)) return 0;
    return S.dailyFocus.id === type ? 0.10 : 0;
  }
  function weeklyFocusBonus(id) {
    if (!S || !S.weeklyFocus || S.weeklyFocus.key !== weekKeyNow() || S.weeklyFocus.id !== id) return 0;
    return id === 'prod' ? 0.06 : (id === 'explore' ? 0.08 : 0.05);
  }
  function professionCount(type) {
    return (S && S.cats) ? S.cats.filter(function (id) { return CAT_PROFESSION[id] === type; }).length : 0;
  }
  function professionBond(type) {
    var n = professionCount(type);
    return n >= 3 ? 0.10 : (n >= 2 ? 0.05 : 0);
  }
  function professionOf(id) {
    var p = CAT_PROFESSION[id];
    return p ? CAT_PROFESSIONS[p] : null;
  }
  function challengeBlessingCount(id) {
    var b = S && S.challenge && S.challenge.blessings;
    return Array.isArray(b) ? b.filter(function (x) { return x === id; }).length : 0;
  }
  function catSkillInfo() {
    var cid = S.activeCat || (S.cats && S.cats[0]);
    var prof = professionOf(cid);
    var aff = (S.affinity && S.affinity[cid]) || 0;
    var lv = affLevel(aff);
    return { cid: cid, prof: prof, lv: lv, unlocked: !!prof && lv >= 1 };
  }
  function catSkillCooldownLeft() {
    var c = S.challenge || {};
    var prof = professionOf(S.activeCat) || { cd: 45 };
    var cd = prof.cd || 45;
    cd *= 1 - professionBond('scholar');
    cd *= Math.max(0.4, 1 - 0.15 * challengeBlessingCount('haste'));
    return Math.max(0, Math.ceil(((c.catSkillAt || 0) + cd * 1000 - Date.now()) / 1000));
  }
  function useCatSkill() {
    if (!S.challenge || !S.challenge.active || S.challenge.defeated) { toast('先开始挑战再使用猫猫主动技能'); return; }
    var info = catSkillInfo();
    if (!info.prof) return;
    if (!info.unlocked) { toast('亲密度达到 Lv.2 后解锁「' + info.prof.activeName + '」'); return; }
    if (catSkillCooldownLeft() > 0) { toast('技能冷却中'); return; }
    var c = S.challenge, now = Date.now(), prof = info.prof, lvBoost = Math.min(3, info.lv);
    var maxHp = challengeCatHp();
    if (prof.id === 'warrior') {
      c.enemyHp -= combatPower() * (2.5 + 0.5 * lvBoost);
      if (c.enemyHp <= 0) { c.catSkillAt = now; challengeWin(c.stage); save(); renderChallenge(); return; }
    } else if (prof.id === 'healer') {
      c.hp = Math.min(maxHp, (c.hp > 0 ? c.hp : maxHp) + maxHp * (0.22 + 0.04 * lvBoost));
    } else if (prof.id === 'explorer') {
      c.catGuardUntil = now + 8000;
    } else if (prof.id === 'scholar') {
      c.catFuryUntil = now + 10000;
    } else if (prof.id === 'merchant') {
      c.hp = Math.min(maxHp, (c.hp > 0 ? c.hp : maxHp) + maxHp * 0.15);
      var gain = Math.floor(priceAnchorRate('coins') * 30);
      addCoinsRaw(gain);
      toast('🪙 幸运金币：+' + fmtNum(gain) + ' 金币');
    }
    c.catSkillAt = now;
    toast('✨ ' + prof.activeName + '！');
    burst('spark', 8);
    save(); renderChallenge();
  }
  function autoBlessOn() {
    return !!(S && S.autoBlessUnlocked && S.autoBless);
  }
  function autoBlessToggleHtml() {
    if (!S.autoBlessUnlocked) {
      return '<button class="btn ghost small ch-auto-btn" data-autobless="1">🔒 自动选祝福（商店解锁）</button>';
    }
    return '<button class="btn ' + (S.autoBless ? 'primary' : 'ghost') + ' small ch-auto-btn" data-autobless="1">🧭 自动选祝福：' + (S.autoBless ? '开' : '关') + '</button>';
  }
  function challengeBlessingCardHtml() {
    var c = S.challenge;
    if (!c || !Array.isArray(c.blessingOffer) || !c.blessingOffer.length) return '';
    var auto = autoBlessOn();
    var note = auto ? '已开启自动选择，正在为你挑选最合适的祝福…' : '每 5 层出现一次；祝福会保留到本轮转生结束，最多 12 个。' + (S.autoBlessUnlocked ? '当前可手动选择，或开启自动选择。' : '在商店购买「祝福罗盘」后可解锁自动选择开关。');
    return '<div class="fun-card ch-bless-card" id="chBlessingCard">' +
      '<div class="row-title">🎁 选择挑战祝福<span class="pill">三选一</span></div>' +
      '<div class="mini-note">' + note + ' <span id="chBlessCountdown">' + (auto ? '正在自动选择…' : '15 秒后自动随机选择') + '</span></div>' +
      '<div class="fun-row wrap exped-options ch-bless-options">' + c.blessingOffer.map(function (bid) {
        var b = CHALLENGE_BLESSINGS.filter(function (x) { return x.id === bid; })[0];
        return b ? '<button class="btn primary small" data-blessing="' + b.id + '">' + b.ico + ' ' + b.name + ' · ' + b.desc + '</button>' : '';
      }).join('') + '</div>' +
      '<div class="ch-auto-row">' + autoBlessToggleHtml() + '</div></div>';
  }
  function autoBlessingChoice(offer) {
    if (!Array.isArray(offer) || !offer.length) return '';
    var c = S.challenge || {};
    var maxHp = challengeCatHp();
    var gs = challengeGearScore();
    var stance = CHALLENGE_STANCES[c.stance] || CHALLENGE_STANCES.balance;
    var dmgSec = Math.max(1, challengeEnemyAtk(c.stage || 1)) * stance.taken * (1 - gs.def);
    var pressure = dmgSec / Math.max(1, maxHp);
    var counts = {};
    (c.blessings || []).forEach(function (id) { counts[id] = (counts[id] || 0) + 1; });
    var score = { power: 5, vitality: 5, guard: 5, haste: 4, regen: 4 };
    if (pressure >= 0.045) { score.guard += 4; score.vitality += 3; score.regen += 3; score.power -= 1; }
    else if (pressure <= 0.018) { score.power += 3; score.haste += 2; score.regen -= 1; }
    else { score.power += 1; score.vitality += 1; score.haste += 1; }
    var best = offer[0], bestScore = -999;
    offer.forEach(function (bid) {
      if (!CHALLENGE_BLESSINGS.some(function (x) { return x.id === bid; })) return;
      var sc = (score[bid] || 3) - ((counts[bid] || 0) >= 1 ? 1 : 0);
      if (sc > bestScore) { bestScore = sc; best = bid; }
    });
    return best;
  }
  function scrollToBlessingOffer() {
    setTimeout(function () {
      var el = $('chBlessingCard');
      if (el && el.scrollIntoView) {
        try { el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) { el.scrollIntoView(false); }
      }
    }, 60);
  }
  function toggleAutoBless() {
    if (!S || !S.challenge) return;
    if (!S.autoBlessUnlocked) { toast('🧭 在「经营 → 商店」购买「祝福罗盘」后解锁自动选择祝福'); return; }
    S.autoBless = !S.autoBless;
    toast(S.autoBless ? '🧭 自动选择祝福已开启' : '✋ 自动选择祝福已关闭');
    save();
    var c = S.challenge;
    if (S.autoBless && Array.isArray(c.blessingOffer) && c.blessingOffer.length) {
      chooseChallengeBlessing(autoBlessingChoice(c.blessingOffer));
      return;
    }
    renderChallenge();
  }
  function challengeBlessingPool() {
    var c = S.challenge;
    var owned = Array.isArray(c.blessings) ? c.blessings : [];
    var counts = {};
    owned.forEach(function (id) { counts[id] = (counts[id] || 0) + 1; });
    var pool = CHALLENGE_BLESSINGS.filter(function (b) { return (counts[b.id] || 0) < 3; });
    var picked = [];
    while (picked.length < 3 && pool.length) {
      var idx = Math.floor(Math.random() * pool.length);
      picked.push(pool.splice(idx, 1)[0].id);
    }
    return picked;
  }
  function offerChallengeBlessing() {
    var c = S.challenge;
    c.active = false;
    if ((c.blessings || []).length >= 12) { c.blessingOffer = []; c.blessingUntil = 0; return; }
    c.blessingOffer = challengeBlessingPool();
    c.blessingUntil = c.blessingOffer.length ? Date.now() + 15000 : 0;
    if (c.blessingOffer.length && autoBlessOn()) {
      chooseChallengeBlessing(autoBlessingChoice(c.blessingOffer));
      return;
    }
    if (c.blessingOffer.length) scrollToBlessingOffer();
  }
  function chooseChallengeBlessing(id) {
    var c = S.challenge;
    if (!c || !Array.isArray(c.blessingOffer) || c.blessingOffer.indexOf(id) < 0) return;
    if (!Array.isArray(c.blessings)) c.blessings = [];
    if (c.blessings.length >= 12) { c.blessingOffer = []; return; }
    c.blessings.push(id);
    c.blessingOffer = [];
    c.blessingUntil = 0;
    c.active = true;
    var b = CHALLENGE_BLESSINGS.filter(function (x) { return x.id === id; })[0];
    toast('🎁 获得祝福：' + (b ? b.name : id));
    save(); renderChallenge();
  }
  function challengeBlessingTick(now) {
    var c = S && S.challenge;
    if (!c || !Array.isArray(c.blessingOffer) || !c.blessingOffer.length) return;
    if (!c.blessingUntil) c.blessingUntil = now + 15000;
    var left = Math.max(0, Math.ceil((c.blessingUntil - now) / 1000));
    var cd = $('chBlessCountdown');
    if (cd) cd.textContent = autoBlessOn() ? '正在自动选择…' : left + ' 秒后自动随机选择';
    if (autoBlessOn()) { chooseChallengeBlessing(autoBlessingChoice(c.blessingOffer)); return; }
    if (now < c.blessingUntil) return;
    var pick = c.blessingOffer[Math.floor(Math.random() * c.blessingOffer.length)];
    chooseChallengeBlessing(pick);
  }
  function chapterCardHtml() {
    if (!Array.isArray(S.chaptersClaimed)) S.chaptersClaimed = [];
    var html = '<div class="fun-card"><div class="row-title">📜 主线章节</div>';
    CHAPTERS.forEach(function (ch) {
      var done = ch.steps.every(function (st) { return (st.cur(S) || 0) >= st.target; });
      var claimed = S.chaptersClaimed.indexOf(ch.id) >= 0;
      var progress = ch.steps.map(function (st) { return st.label + ' ' + Math.min(st.target, st.cur(S) || 0) + '/' + st.target; }).join(' · ');
      html += '<div class="task-card' + (done ? ' done' : '') + (claimed ? ' claimed' : '') + '" style="margin-top:6px"><div class="task-ico">' + (claimed ? '✅' : (done ? '📖' : '🔒')) + '</div><div class="task-main"><div class="task-title">' + ch.title + '</div><div class="task-desc">' + ch.story + '</div><div class="task-desc">' + progress + '</div><div class="task-desc">奖励：' + (ch.reward.coins ? '◉' + ch.reward.coins + ' ' : '') + (ch.reward.exp ? '✨' + ch.reward.exp + ' ' : '') + (ch.reward.fish ? '🐟' + ch.reward.fish + ' ' : '') + (ch.reward.dust ? '尘' + ch.reward.dust : '') + '</div></div><div class="row-side">' + (claimed ? '<span class="pill good">已完成</span>' : (done ? '<button class="btn good" data-chapterclaim="' + ch.id + '">领取</button>' : '<span class="pill">进行中</span>')) + '</div></div>';
    });
    return html + '</div>';
  }
  function claimChapter(id) {
    var ch = CHAPTERS.filter(function (x) { return x.id === id; })[0];
    if (!ch) return;
    if (!Array.isArray(S.chaptersClaimed)) S.chaptersClaimed = [];
    if (S.chaptersClaimed.indexOf(id) >= 0) { toast('这一章已经完成啦'); return; }
    if (!ch.steps.every(function (st) { return (st.cur(S) || 0) >= st.target; })) { toast('章节目标还没完成'); return; }
    S.chaptersClaimed.push(id);
    addCoinsRaw(ch.reward.coins || 0); addExpRaw(ch.reward.exp || 0);
    if (ch.reward.fish) S.fish = (S.fish || 0) + ch.reward.fish;
    if (ch.reward.dust) S.gearDust = (S.gearDust || 0) + ch.reward.dust;
    trackEvent('chapter_claim', { id: id });
    toast('📜 主线完成：' + ch.title); burst('spark', 12);
    save(); refreshCurrent();
  }
  function claimCatStory(cid) {
    var cat = catById(cid);
    if (!cat || S.cats.indexOf(cid) < 0) return;
    if (!Array.isArray(S.catStories)) S.catStories = [];
    if (S.catStories.indexOf(cid) >= 0) { toast('已经听过这个故事啦'); return; }
    var lvAff = affLevel((S.affinity && S.affinity[cid]) || 0);
    if (lvAff < 1) { toast('亲密度达到 Lv.2 后解锁故事'); return; }
    S.catStories.push(cid);
    var lv = levelInfo(S.exp).lv;
    addCoinsRaw(200 + lv * 20); addExpRaw(80 + lv * 10);
    trackEvent('cat_story', { cat: cid });
    toast('📖 ' + cat.name + ' 的故事已收录'); save(); refreshCurrent();
  }
  function addDiary(text) {
    if (!Array.isArray(S.diary)) S.diary = [];
    S.diary.push({ t: Date.now(), text: text });
    if (S.diary.length > 7) S.diary = S.diary.slice(-7);
  }
  function maybeAddDiary(awayMs) {
    if (!(awayMs >= 30 * 60 * 1000)) return;
    var now = Date.now();
    if (S.lastDiaryAt && now - S.lastDiaryAt < 3600000) return;
    S.lastDiaryAt = now;
    var cat = catById(S.activeCat) || { name: '猫猫' };
    var prof = professionOf(S.activeCat);
    var lines = [
      cat.name + (prof ? '（' + prof.name + '）' : '') + '在窗边睡了一整个下午，醒来后第一件事就是找你。',
      '你不在的时候，' + cat.name + '把玩具推到了门口，像是在等你回来。',
      cat.name + '守着小屋转了两圈，把每个角落都检查了一遍。',
      '今天的小屋很安静，' + cat.name + '在门边等了很久，最后蜷成了一团。'
    ];
    var extra = awayMs >= 86400000 ? '（你离开了 ' + Math.floor(awayMs / 86400000) + ' 天）' : '';
    addDiary(lines[Math.floor(Math.random() * lines.length)] + extra);
  }
  function diaryCardHtml() {
    if (!Array.isArray(S.diary) || !S.diary.length) return '';
    var list = S.diary.slice(-3).reverse();
    return '<div class="fun-card"><div class="row-title">📖 猫猫日记</div>' + list.map(function (e) {
      return '<div class="mini-note">· ' + escapeHtml(e.text) + '</div>';
    }).join('') + '</div>';
  }
  function dailyFocusId() {
    var date = dayKey(0);
    if (!S.dailyFocus || S.dailyFocus.date !== date) S.dailyFocus = { date: date, id: '' };
    return S.dailyFocus.id;
  }
  function chooseDailyFocus(id) {
    if (dailyFocusId()) { toast('今天已经选过专注方向了，明天再来'); return; }
    if (!DAILY_FOCUS.some(function (x) { return x.id === id; })) return;
    S.dailyFocus = { date: dayKey(0), id: id };
    var f = DAILY_FOCUS.filter(function (x) { return x.id === id; })[0];
    toast('🎯 今日专注：' + f.name);
    save(); refreshCurrent();
  }
  function weeklyFocusId() {
    var key = weekKeyNow();
    if (!S.weeklyFocus || S.weeklyFocus.key !== key) S.weeklyFocus = { key: key, id: '' };
    return S.weeklyFocus.id;
  }
  function chooseWeeklyFocus(id) {
    if (weeklyFocusId()) { toast('本周已经选过专注方向了，下周再换'); return; }
    if (!WEEKLY_FOCUS.some(function (x) { return x.id === id; })) return;
    S.weeklyFocus = { key: weekKeyNow(), id: id };
    var f = WEEKLY_FOCUS.filter(function (x) { return x.id === id; })[0];
    toast('🗓️ 本周专注：' + f.name);
    save(); refreshCurrent();
  }
  function focusCardsHtml() {
    var df = dailyFocusId(), wf = weeklyFocusId();
    var html = '<div class="fun-card"><div class="row-title">🎯 每日灵感<span class="pill">三选一</span></div><div class="mini-note">今天选择一种生产专注（10%），次日 0 点刷新；选择后不可更改。</div><div class="fun-row wrap">';
    DAILY_FOCUS.forEach(function (f) {
      var on = df === f.id;
      html += '<button class="btn ' + (on ? 'primary' : 'ghost') + ' small" data-dailypick="' + f.id + '"' + (df && !on ? ' disabled' : '') + '>' + f.ico + ' ' + f.name + (on ? ' ✓' : '') + '</button>';
    });
    html += '</div><div class="mini-note">' + (df ? (DAILY_FOCUS.filter(function (x) { return x.id === df; })[0] || {}).desc : '尚未选择') + '</div>' +
      '<div class="row-title" style="margin-top:8px">🗓️ 本周专注<span class="pill">三选一</span></div><div class="fun-row wrap">';
    WEEKLY_FOCUS.forEach(function (f) {
      var on = wf === f.id;
      html += '<button class="btn ' + (on ? 'primary' : 'ghost') + ' small" data-weeklypick="' + f.id + '"' + (wf && !on ? ' disabled' : '') + '>' + f.ico + ' ' + f.name + (on ? ' ✓' : '') + '</button>';
    });
    html += '</div><div class="mini-note">' + (wf ? (WEEKLY_FOCUS.filter(function (x) { return x.id === wf; })[0] || {}).desc : '尚未选择') + '</div></div>';
    return html;
  }
  function cafeState() {
    var date = dayKey(0);
    if (!S.cafe || S.cafe.date !== date) S.cafe = { date: date, done: false, theme: 'warm', rewardText: '' };
    return S.cafe;
  }
  function cafeRewardFor(themeId) {
    var theme = CAFE_THEMES.filter(function (x) { return x.id === themeId; })[0] || CAFE_THEMES[0];
    var lv = levelInfo(S.exp).lv;
    var deco = Math.min(0.5, 0.02 * ((S.deco || []).length));
    var prof = professionOf(S.activeCat) || { id: '' };
    var match = theme.match.indexOf(prof.id) >= 0 ? 0.20 : 0;
    var aff = Math.min(0.3, affLevel((S.affinity && S.affinity[S.activeCat]) || 0) * 0.03);
    var mult = 1 + deco + match + aff;
    var base = 180 + lv * 45;
    return { theme: theme, mult: mult, coins: Math.floor(base * 1.5 * theme.coins * mult), exp: Math.floor(base * theme.exp * mult), fish: Math.floor((0.8 + lv * 0.05) * theme.fish * mult), dust: Math.floor((4 + lv * 0.6) * theme.dust * mult) };
  }
  function claimCafe(themeId) {
    var c = cafeState();
    if (c.done) { toast('今天的猫咖已经营业结束，明天再来吧'); return; }
    var rw = cafeRewardFor(themeId);
    c.done = true; c.theme = rw.theme.id;
    c.rewardText = '◉' + fmtNum(rw.coins) + ' ✨' + fmtNum(rw.exp) + ' 🐟' + fmtNum(rw.fish) + ' 尘' + fmtNum(rw.dust);
    addCoinsRaw(rw.coins); addExpRaw(rw.exp);
    S.fish = (S.fish || 0) + rw.fish; S.gearDust = (S.gearDust || 0) + rw.dust;
    var cat = catById(S.activeCat) || { name: '猫猫' };
    addDiary('今天猫咖的主题是「' + rw.theme.name + '」，' + cat.name + '招待了客人，获得了一些小费。');
    trackEvent('cafe_claim', { theme: rw.theme.id, cats: S.cats.length });
    toast('☕ 猫咖营业完成：' + rw.theme.name + ' · ' + c.rewardText);
    burst('spark', 10);
    save(); refreshCurrent();
  }
  function cafeCardHtml() {
    var c = cafeState();
    var html = '<div class="fun-card"><div class="row-title">☕ 猫咖营业<span class="pill">每日一次</span></div><div class="mini-note">安排主猫招待客人。主猫职业与主题匹配 +20%，拥有的装饰越多收益越高（最多 +50%）。</div>';
    if (c.done) {
      var t = CAFE_THEMES.filter(function (x) { return x.id === c.theme; })[0] || CAFE_THEMES[0];
      html += '<div class="mini-note">今日已营业：' + t.ico + ' ' + t.name + ' · ' + c.rewardText + '</div>';
    } else {
      html += '<div class="fun-row wrap">';
      CAFE_THEMES.forEach(function (t) {
        html += '<button class="btn ghost small" data-cafe="' + t.id + '">' + t.ico + ' ' + t.name + ' · ' + t.desc + '</button>';
      });
      html += '</div><div class="mini-note">当前主猫：' + (catById(S.activeCat) || {}).name + ' · 装饰 ' + ((S.deco || []).length) + ' 件</div>';
    }
    return html + '</div>';
  }
  function loadFriendList() {
    try { var a = JSON.parse(localStorage.getItem('meow_house_friends_v1') || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; }
  }
  function saveFriendList(a) { try { localStorage.setItem('meow_house_friends_v1', JSON.stringify(a.slice(-20))); } catch (e) {} }
  function encodeShare(obj) {
    try { return btoa(unescape(encodeURIComponent(JSON.stringify(obj)))); } catch (e) { return ''; }
  }
  function decodeShare(str) {
    try { return JSON.parse(decodeURIComponent(escape(atob(String(str || '').trim())))); } catch (e) { return null; }
  }
  function myShareCard() {
    return { n: S.name || '咪咪', b: (S.challenge && S.challenge.best) || 0, wb: S.challengeWeekBest || 0, c: (S.cats || []).length, d: (S.deco || []).length, v: GAME_VERSION };
  }
  function copyMyShareCard() {
    var code = encodeShare(myShareCard());
    copyText('【咪咪小屋挑战名片】' + code);
    toast('📋 已复制挑战名片，发给朋友即可加入本地好友榜');
  }
  function addFriendCard() {
    if (typeof window.prompt !== 'function') return;
    var raw = window.prompt('粘贴好友的挑战名片码：');
    if (!raw) return;
    var code = raw.replace(/^[\s\S]*?【咪咪小屋挑战名片】/, '').trim();
    var obj = decodeShare(code);
    if (!obj || !obj.n) { toast('挑战名片无法识别'); return; }
    var list = loadFriendList();
    list = list.filter(function (f) { return f.n !== obj.n; });
    list.push({ n: String(obj.n).slice(0, 12), b: Math.max(0, Math.floor(obj.b || 0)), wb: Math.max(0, Math.floor(obj.wb || 0)), c: Math.max(0, Math.floor(obj.c || 0)), d: Math.max(0, Math.floor(obj.d || 0)), at: Date.now() });
    saveFriendList(list);
    toast('🏆 已加入好友榜：' + obj.n);
    renderChallenge();
  }
  function challengeBoardHtml() {
    var me = myShareCard();
    var list = loadFriendList().slice();
    list.push({ n: me.n + '（我）', b: me.b, wb: me.wb, c: me.c, d: me.d, me: true });
    list.sort(function (a, b) { return (b.wb - a.wb) || (b.b - a.b); });
    var html = '<div class="fun-card" style="margin-top:8px"><div class="row-title">🏆 挑战周榜<span class="pill">好友榜</span></div><div class="mini-note">本周最佳 / 历史最高 · 本地好友榜，无需登录服务器。</div>';
    list.forEach(function (f, i) {
      html += '<div class="task-card" style="margin-top:4px"><div class="task-ico">' + (i === 0 ? '👑' : (i + 1)) + '</div><div class="task-main"><div class="task-title">' + escapeHtml(f.n) + '</div><div class="task-desc">本周 ' + fmtNum(f.wb || 0) + ' 层 · 最高 ' + fmtNum(f.b || 0) + ' 层 · 猫咪 ' + (f.c || 0) + ' 只</div></div></div>';
    });
    html += '<div class="fun-row wrap"><button class="btn ghost small" data-sharecard="1">📋 复制挑战名片</button><button class="btn ghost small" data-addfriend="1">➕ 添加好友码</button></div></div>';
    return html;
  }
  function ensureSeason() {
    if (!S) return null;
    var key = dayKey(0).slice(0, 7);
    if (!S.season || typeof S.season !== 'object') S.season = { key: key, best: 0, claimed: [] };
    if (S.season.key !== key) { S.season.key = key; S.season.best = 0; S.season.claimed = []; }
    return S.season;
  }
  function seasonGoals() {
    var s = ensureSeason();
    return [
      { id: 'clear20', ico: '⚔️', title: '本月挑战达到第 20 层', cur: s.best || 0, target: 20, coins: 2000, exp: 500, dust: 15 },
      { id: 'clear50', ico: '💥', title: '本月挑战达到第 50 层', cur: s.best || 0, target: 50, coins: 5000, exp: 1500, dust: 30 },
      { id: 'cats10', ico: '🐾', title: '收集 10 只猫咪', cur: S.cats.length, target: 10, coins: 2000, exp: 600, fish: 3, dust: 20 },
      { id: 'mastery60', ico: '🧠', title: '设施专精总等级达到 60', cur: masteryTotalLevels(), target: 60, coins: 6000, exp: 1000, fish: 4, dust: 40 }
    ];
  }
  function seasonCardHtml() {
    var goals = seasonGoals(), claimed = (S.season && S.season.claimed) || [];
    var html = '<div class="fun-card"><div class="row-title">🏆 月度赛季<span class="pill">' + S.season.key + '</span></div><div class="mini-note">每月 1 日重置；完成目标领取奖励。</div>';
    goals.forEach(function (g) {
      var cur = Math.min(g.target, g.cur || 0), done = cur >= g.target, cl = claimed.indexOf(g.id) >= 0;
      html += '<div class="task-card' + (done ? ' done' : '') + (cl ? ' claimed' : '') + '" style="margin-top:6px"><div class="task-ico">' + g.ico + '</div><div class="task-main"><div class="task-title">' + g.title + '</div><div class="task-desc">奖励：' + (g.coins ? '◉' + g.coins + ' ' : '') + (g.exp ? '✨' + g.exp + ' ' : '') + (g.fish ? '🐟' + g.fish + ' ' : '') + (g.dust ? '尘' + g.dust : '') + '</div><div class="task-prog"><i style="width:' + (cur / g.target * 100) + '%"></i></div></div><div class="row-side">' + (cl ? '<span class="pill good">已领取</span>' : (done ? '<button class="btn good" data-seasonclaim="' + g.id + '">领取</button>' : '<span class="task-reward">' + cur + '/' + g.target + '</span>')) + '</div></div>';
    });
    return html + '</div>';
  }
  function claimSeasonGoal(id) {
    var g = seasonGoals().filter(function (x) { return x.id === id; })[0];
    if (!g) return;
    var claimed = S.season.claimed || (S.season.claimed = []);
    if (claimed.indexOf(id) >= 0) { toast('已经领取过啦'); return; }
    if ((g.cur || 0) < g.target) { toast('目标还没完成'); return; }
    claimed.push(id);
    addCoinsRaw(g.coins || 0); addExpRaw(g.exp || 0);
    if (g.fish) S.fish = (S.fish || 0) + g.fish;
    if (g.dust) S.gearDust = (S.gearDust || 0) + g.dust;
    trackEvent('season_claim', { id: id, key: S.season.key });
    toast('🏆 赛季奖励：' + g.title); burst('spark', 10);
    save(); refreshCurrent();
  }
  function renderTasks() {
    ensureDaily();
    var dl = $('dailyList');
    if (!dl) return;
    var doneCount = 0;
    var dhtml = S.daily.tasks.map(function (t, i) {
      var cur = Math.min(t.target, S.daily.counters[t.type] || 0);
      var done = cur >= t.target;
      if (t.claimed) doneCount++;
      var cls = 'task-card' + (done ? ' done' : '') + (t.claimed ? ' claimed' : '');
      var btn = t.claimed ? '<span class="pill good">已领取</span>' : (done ? '<button class="btn good" data-claimtask="' + i + '">领取</button>' : '<span class="task-reward">' + cur + '/' + t.target + '</span>');
      return '<div class="' + cls + '"><div class="task-ico">' + taskIco(t.type) + '</div><div class="task-main">' +
        '<div class="task-title">' + t.text + '</div><div class="task-desc">奖励：' + rewardText(t) + '</div>' +
        '<div class="task-prog"><i style="width:' + (cur / t.target * 100) + '%"></i></div></div>' +
        '<div class="row-side">' + btn + '</div></div>';
    }).join('');
    var qhtml = '';
    var qi = S.questIdx || 0;
    if (qi < QUESTS.length) {
      var q = QUESTS[qi];
      var qcur = Math.min(q.target, q.cur(S));
      var qdone = qcur >= q.target;
      qhtml = '<div class="mini-note">🎯 成长目标 ' + (qi + 1) + '/' + QUESTS.length + '</div>' +
        '<div class="task-card' + (qdone ? ' done' : '') + '"><div class="task-ico">🎯</div><div class="task-main">' +
        '<div class="task-title">' + q.text + '</div><div class="task-desc">奖励：' + rewardText(q) + '</div>' +
        '<div class="task-prog"><i style="width:' + (qcur / q.target * 100) + '%"></i></div></div>' +
        '<div class="row-side">' + (qdone ? '<button class="btn good" data-claimquest="1">领取</button>' : '<span class="task-reward">' + qcur + '/' + q.target + '</span>') + '</div></div>';
    } else {
      qhtml = '<div class="mini-note">🎉 全部成长目标已完成！</div>';
    }
    ensureWeekly();
    var wkDone = 0;
    var whtml = S.weekly.tasks.map(function (t, i2) {
      var cur = Math.min(t.target, (S.weekly.counters && S.weekly.counters[t.type]) || 0);
      var done = cur >= t.target;
      if (t.claimed) wkDone++;
      var btn = t.claimed ? '<span class="pill good">已领取</span>' : (done ? '<button class="btn good" data-claimweekly="' + i2 + '">领取</button>' : '<span class="task-reward">' + cur + '/' + t.target + '</span>');
      return '<div class="task-card' + (done ? ' done' : '') + (t.claimed ? ' claimed' : '') + '"><div class="task-ico">🗓️</div><div class="task-main">' +
        '<div class="task-title">' + t.text + '</div><div class="task-desc">奖励：' + rewardText(t) + '</div>' +
        '<div class="task-prog"><i style="width:' + (cur / t.target * 100) + '%"></i></div></div><div class="row-side">' + btn + '</div></div>';
    }).join('');
    var giftHtml = (S.returnGift && !S.returnGift.claimed) ? '<div class="fun-card"><div class="row-title">🎁 回归礼盒<span class="pill">离开 ' + (S.returnGift.days || 7) + ' 天</span></div><div class="mini-note">久等啦！领取 30 分钟工坊产量与装备粉尘 +20。</div><div class="fun-row"><button class="btn primary small" data-claimreturn="1">领取回归礼盒</button></div></div>' : '';
    var jc = pendingCount();
    var jumpHtml = jc > 0 ? '<div class="fun-row"><button class="btn primary small" data-jumpclaim="1">🎁 有 ' + jc + ' 项可领取 · 点击定位</button></div>' : '';
    dl.innerHTML = jumpHtml + focusCardsHtml() + chapterCardHtml() + seasonCardHtml() + giftHtml + qhtml + '<div class="fun-row"><span class="mini-note">每日 0 点刷新 · 今日已领取 ' + doneCount + '/3</span><button class="btn ghost small" data-claimalltask="1">一键领取每日/周常</button></div>' + dhtml +
      '<div class="mini-note">🗓️ 本周委托 · 周一 0 点刷新 · 已领取 ' + wkDone + '/' + S.weekly.tasks.length + '</div>' + whtml + diaryCardHtml();

    var al = $('achList');
    if (!al) return;
    var doneAch = 0, claimableAch = 0;
    var achItems = ACH.map(function (a, idx) {
      var ok = !!a.test(S);
      var claimed = !!S.achievements[a.id];
      if (claimed) doneAch++;
      if (!claimed && ok) claimableAch++;
      return { a: a, ok: ok, claimed: claimed, idx: idx };
    });
    achItems.sort(function (x, y) {
      var cx = !x.claimed && x.ok, cy = !y.claimed && y.ok;
      if (cx !== cy) return cx ? -1 : 1;
      return x.idx - y.idx;
    });
    var ahtml = achItems.map(function (it) {
      var a = it.a, ok = it.ok, claimed = it.claimed;
      var btn = claimed ? '<span class="pill good">已达成</span>' : (ok ? '<button class="btn good" data-claimach="' + a.id + '">领取</button>' : '<span class="pill gray">未达成</span>');
      return '<div class="task-card' + (claimed ? ' claimed' : (ok ? ' done' : '')) + '"><div class="task-ico">' + (claimed ? '🏆' : (ok ? '🎉' : '🔒')) + '</div>' +
        '<div class="task-main"><div class="task-title">' + a.name + '</div><div class="task-desc">' + a.desc + achProgressText(a, S) + ' · 奖励：' + rewardText(a) + '</div></div>' +
        '<div class="row-side">' + btn + '</div></div>';
    }).join('');
    al.innerHTML = '<div class="fun-row"><span class="mini-note">' + (claimableAch > 0 ? '🎁 可领取 ' + claimableAch + ' 项 · 已置顶 · ' : '') + '已达成 ' + doneAch + '/' + ACH.length + '</span>' + (claimableAch > 0 ? '<button class="btn good small" data-claimallach="1">一键领取</button>' : '') + '</div>' + ahtml;
    var achSeg = document.querySelector('#taskSeg .seg-btn[data-seg="ach"]');
    if (achSeg) achSeg.classList.toggle('has-dot', claimableAch > 0);
    updateTaskDot();
  }

  function renderShop() {
    var ul = $('shopList');
    if (!ul) return;
    ul.innerHTML = '<div class="mini-note">💡 永久道具与装饰按当前稳定产量定价，回本时间已缩短；每日/每周专注、招财羁绊和健康波动不会推高价格。转生后价格会随当前产量回落。「可重复购买」的补给保持固定价格。</div>' + UPGRADES.filter(function (u) { return u.id !== 'autopet'; }).map(function (u) {
      var owned = u.id === 'autobless' ? !!S.autoBlessUnlocked : (!!S.upgrades[u.id] && !u.repeat);
      var price = upgradePrice(u);
      var can = canAfford(u, price);
      var btn = owned ? '<span class="pill good">已拥有</span>' :
        '<button class="btn primary' + (can ? '' : ' off') + '" data-buyup="' + u.id + '"' + (can ? '' : ' disabled') + '>' + (u.cur === 'fish' ? '🐟 ' : '◉ ') + fmtNum(price) + '</button>';
      return '<div class="row-card"><div class="row-ico">' + u.ico + '</div><div class="row-main">' +
        '<div class="row-title">' + u.name + (owned ? '<span class="pill good">' + (u.id === 'autobless' ? '已解锁' : '已升级') + '</span>' : '') + '</div>' +
        '<div class="row-desc">' + u.desc + '</div></div><div class="row-side">' + btn + '</div></div>';
    }).join('');

    var dl = $('decoList');
    if (!dl) return;
    var ownedCount = S.deco.length;
    dl.innerHTML = '<div class="mini-note">💡 装饰价格按历史最高产出计价，转生后也不会重新变便宜。</div>' +
      '<div class="mini-note">已拥有 ' + ownedCount + '/' + DECOS.length + ' 件装饰 · 购买后自动摆进小屋</div>' + DECOS.map(function (d) {
      var owned = S.deco.indexOf(d.id) >= 0;
      var price = decoPrice(d);
      var can = canAfford(d, price);
      var btn = owned ? '<span class="pill good">已拥有</span>' :
        '<button class="btn primary' + (can ? '' : ' off') + '" data-buydeco="' + d.id + '"' + (can ? '' : ' disabled') + '>' + (d.cur === 'fish' ? '🐟 ' : '◉ ') + fmtNum(price) + '</button>';
      return '<div class="row-card"><div class="row-ico">' + d.ico + '</div><div class="row-main">' +
        '<div class="row-title">' + d.name + '</div><div class="row-desc">摆进小屋，点击可以互动 · 让家更温馨</div></div>' +
        '<div class="row-side">' + btn + '</div></div>';
    }).join('');
  }

  function equipPanelHtml() {
    var gb = gearBonus();
    var html = '<div class="gear-head"><b>⚔️ 猫猫装备</b><span class="mini-note">主属性 + 铭文词条 · 3 件套有套装加成</span></div><div class="gear-grid">';
    GEAR_SLOTS.forEach(function (gs) {
      var it = S.gear && S.gear[gs.id];
      var rar = it ? GEAR_RARITIES[it.rarity - 1] : null;
      var cost = it ? 8 + it.rarity * 5 : 0;
      html += '<div class="gear-slot' + (it ? '' : ' empty') + '"><div class="gear-slot-name">' + gs.ico + ' ' + gs.name + '</div>' +
        (it ? '<div class="gear-item" style="color:' + (rar ? rar.color : '#9aa0a6') + '">' + it.name + '</div><div class="gear-stat">' + gs.label + ' +' + it.value + '%</div>' +
          (it.affix ? '<div class="gear-stat">' + gearAffixLabel(it) + '</div>' : '') +
          '<button class="btn ghost small gear-reforge" data-reforge="' + gs.id + '">🔨 重铸（' + cost + '尘）</button>' :
          '<div class="gear-empty">空</div>') + '</div>';
    });
    html += '</div><div class="mini-note">装备粉尘：' + fmtNum(S.gearDust || 0) + ' · 套装加成：' + (gb.setBonus ? '+' + (gb.setBonus * 100).toFixed(0) + '% 金币/经验/鱼干' : '无（3 件稀有度均 ≥ 史诗触发）') + '</div>';
    html += '<div class="mini-note">已寻获 ' + (S.gearFound || 0) + ' 件装备' + (S.gearBest ? ' · 最高稀有度：' + (GEAR_RARITIES[S.gearBest - 1] || {}).name : '') + '</div>';
    html += '<div class="fun-row wrap" style="margin-top:6px">';
    for (var pi = 0; pi < 3; pi++) {
      var pr = (S.gearPresets || [])[pi];
      html += '<button class="btn ghost small" data-gearsave="' + pi + '">💾 保存方案' + (pi + 1) + '</button>';
      if (pr) html += '<button class="btn primary small" data-gearapply="' + pi + '">🎽 方案' + (pi + 1) + '</button>';
    }
    html += '</div><div class="mini-note">配装方案会保存当前三件装备；切换时旧装备放回背包，请留足空位。</div>';
    var ownedRelics = Array.isArray(S.relics) ? S.relics : [];
    html += '<div class="gear-head" style="margin-top:8px"><b>🏺 地区遗物</b><span class="mini-note">' + ownedRelics.length + '/' + RELICS.length + ' · 探险低概率发现</span></div><div class="relic-grid">' +
      RELICS.map(function (r) {
        var own = ownedRelics.indexOf(r.id) >= 0;
        return '<div class="relic-chip' + (own ? ' owned' : '') + '"><b>' + (own ? r.ico : '❔') + ' ' + r.name + '</b>' + (own ? '<small>' + r.desc + '</small>' : '') + '</div>';
      }).join('') + '</div>';
    return html;
  }
  function bagPanelHtml() {
    var bag = Array.isArray(S.gearBag) ? S.gearBag : [];
    var html = '<div class="gear-head"><b>🎒 装备背包</b><span class="mini-note">' + bag.length + '/18 · 可装备或分解换粉尘</span></div>';
    if (!bag.length) {
      return html + '<div class="gear-empty-state">🎒<br>背包空空的<br><span class="mini-note">探险和地牢会掉落装备；更强的会自动装备</span></div>';
    }
    html += '<div class="fun-row wrap" style="margin-bottom:4px">' +
      [['all', '全部'], ['low', '普通/精良'], ['mid', '稀有/史诗'], ['high', '传说/神话']].map(function (f) {
        return '<button class="btn ' + (gearFilter === f[0] ? 'primary' : 'ghost') + ' small" data-gearfilter="' + f[0] + '">' + f[1] + '</button>';
      }).join('') + '<button class="btn ghost small" data-shatterlow="1">♻️ 分解低稀有度</button></div>';
    var shown = 0;
    bag.forEach(function (it, i) {
      if (!gearMatchesFilter(it)) return;
      shown++;
      var rar2 = GEAR_RARITIES[it.rarity - 1] || GEAR_RARITIES[0];
      var gs0 = GEAR_SLOTS.filter(function (gs) { return gs.id === it.slot; })[0] || { ico: '🎒' };
      html += '<div class="row-card gear-bag-row"><div class="row-ico">' + gs0.ico + '</div><div class="row-main">' +
        '<div class="row-title" style="color:' + rar2.color + '">' + it.name + ' +' + it.value + '%</div>' +
        '<div class="row-desc">' + (it.affix ? gearAffixLabel(it) : '无铭文') + (it.locked ? ' · 🔒 已锁定' : '') + '</div></div><div class="row-side">' +
        '<button class="btn primary small" data-equipgear="' + i + '">装备</button> ' +
        '<button class="btn ghost small" data-gearlock="' + i + '">' + (it.locked ? '🔓 解锁' : '🔒 锁定') + '</button> ' +
        '<button class="btn ghost small" data-shattergear="' + i + '"' + (it.locked ? ' disabled' : '') + '>分解</button></div></div>';
    });
    if (!shown) html += '<div class="gear-empty-state">没有符合筛选的装备</div>';
    return html;
  }
  function gearPanelHtml() { return equipPanelHtml() + bagPanelHtml(); }
  function activeCatSeg() {
    var b = document.querySelector('#catSeg .seg-btn.active');
    return b ? b.getAttribute('data-catseg') : 'cats';
  }
  function syncCatSeg() {
    var seg = activeCatSeg();
    var cl = $('catList'), ep = $('equipPane'), bp = $('bagPane'), sub = $('catSub');
    if (cl) cl.hidden = seg !== 'cats';
    if (ep) ep.hidden = seg !== 'equip';
    if (bp) bp.hidden = seg !== 'bag';
    if (sub) {
      if (seg === 'equip') sub.textContent = '已装备 ' + GEAR_SLOTS.filter(function (s) { return S.gear && S.gear[s.id]; }).length + '/3 · 粉尘 ' + fmtNum(S.gearDust || 0) + ' · 地区遗物 ' + ((S.relics && S.relics.length) || 0) + '/' + RELICS.length;
      else if (seg === 'bag') sub.textContent = '背包 ' + ((S.gearBag && S.gearBag.length) || 0) + '/18 · 可装备或分解换粉尘';
      else sub.textContent = '已收集 ' + S.cats.length + '/' + CATS.length + ' · 每多收集一只，金币与经验 +2% · 性格会影响互动与探险';
    }
  }
  function dexCardHtml() {
    var owned = S.cats ? S.cats.length : 0;
    var claimed = S.dexClaimed || [];
    var html = '<div class="fun-card"><div class="row-title">📖 图鉴收集奖励<span class="pill">' + owned + '/13</span></div><div class="mini-note">每只猫咪都有自己的故事；收集达到数量可领取额外奖励。</div>';
    DEX_REWARDS.forEach(function (r) {
      var done = owned >= r.need, cl = claimed.indexOf(r.id) >= 0;
      html += '<div class="task-card' + (done ? ' done' : '') + (cl ? ' claimed' : '') + '" style="margin-top:6px"><div class="task-ico">🎁</div><div class="task-main"><div class="task-title">' + r.label + '</div><div class="task-desc">奖励：◉' + r.coins + ' · ✨' + r.exp + (r.fish ? ' · 🐟' + r.fish : '') + ' · 尘' + r.dust + '</div><div class="task-prog"><i style="width:' + Math.min(100, owned / r.need * 100) + '%"></i></div></div><div class="row-side">' + (cl ? '<span class="pill good">已领取</span>' : (done ? '<button class="btn good" data-dexclaim="' + r.id + '">领取</button>' : '<span class="task-reward">' + owned + '/' + r.need + '</span>')) + '</div></div>';
    });
    return html + '</div>';
  }
  function claimDexReward(id) {
    var r = DEX_REWARDS.filter(function (x) { return x.id === id; })[0];
    if (!r) return;
    if (!Array.isArray(S.dexClaimed)) S.dexClaimed = [];
    if (S.dexClaimed.indexOf(id) >= 0) { toast('已经领取过啦'); return; }
    if ((S.cats ? S.cats.length : 0) < r.need) { toast('还没有收集到足够猫咪'); return; }
    S.dexClaimed.push(id);
    addCoinsRaw(r.coins || 0); addExpRaw(r.exp || 0);
    if (r.fish) S.fish = (S.fish || 0) + r.fish;
    if (r.dust) S.gearDust = (S.gearDust || 0) + r.dust;
    trackEvent('dex_claim', { id: id, owned: S.cats ? S.cats.length : 0 });
    toast('🎁 图鉴奖励已领取：' + r.label); burst('spark', 10);
    save(); refreshCurrent();
  }
  function renderCats() {
    var cl = $('catList');
    if (!cl) return;
    var gp = $('gearPanel');
    if (gp) gp.innerHTML = equipPanelHtml();
    var bp = $('bagPanel');
    if (bp) bp.innerHTML = bagPanelHtml();
    syncCatSeg();
    var bondHtml = '<div class="fun-card"><div class="row-title">🏅 同职业羁绊<span class="pill">2 只成形 · 3 只强化</span></div><div class="mini-note">' + Object.keys(CAT_PROFESSIONS).map(function (k) {
      var p = CAT_PROFESSIONS[k], n = professionCount(k), b = professionBond(k);
      return p.ico + ' ' + p.name + ' ' + n + ' 只' + (b > 0 ? '（+' + Math.round(b * 100) + '%）' : '');
    }).join(' · ') + '</div><div class="mini-note">羁绊：招财 → 全工坊产出；战士 → 挑战伤害；治疗 → 挑战体力；探险 → 探险收益；学者 → 技能冷却。</div></div>';
    cl.innerHTML = dexCardHtml() + bondHtml + CATS.map(function (c) {
      var has = S.cats.indexOf(c.id) >= 0;
      var active = S.activeCat === c.id;
      var html = '<div class="cat-card' + (has ? ' owned' : ' locked') + (active ? ' active' : '') + '">';
      html += '<div class="cat-emoji">' + c.emoji + '</div>';
      html += '<div class="cat-name">' + c.name + ' <span style="font-size:9px;color:#f0a24d">' + new Array(c.rarity + 1).join('★') + '</span></div>';
      html += '<div class="cat-bonus">' + c.desc + '</div>';
      if (has) {
        ensurePersonalities();
        var pdef = personalityById(S.personalities[c.id]) || PERSONALITIES[0];
        var sk = catSkillOf(c.id);
        html += '<div class="cat-bonus">性格：' + pdef.ico + ' ' + pdef.name + '</div>';
        html += '<div class="cat-bonus">技能：' + sk.ico + ' ' + sk.name + ' — ' + sk.desc + '</div>';
        var aff = S.affinity[c.id] || 0;
        var lv = affLevel(aff);
        var lo = AFF_TIERS[lv];
        var hi = AFF_TIERS[Math.min(lv + 1, AFF_TIERS.length - 1)];
        var pct = lv >= AFF_TIERS.length - 1 ? 100 : ((aff - lo) / (hi - lo) * 100);
        html += '<div class="cat-aff"><i style="width:' + pct.toFixed(1) + '%"></i></div>';
        html += '<div class="cat-bonus">亲密 Lv.' + (lv + 1) + ' · ' + affStageName(aff) + ' (' + aff + ')</div>';
        var prof = professionOf(c.id);
        if (prof) html += '<div class="cat-bonus">职业：' + prof.ico + ' ' + prof.name + ' · 主动「' + prof.activeName + '」：' + prof.activeDesc + '（亲密 Lv.2 解锁）</div>';
        if (Array.isArray(S.catStories) && S.catStories.indexOf(c.id) >= 0 && CAT_STORIES[c.id]) html += '<div class="cat-bonus">📖 ' + CAT_STORIES[c.id] + '</div>';
        else if (lv >= 1) html += '<button class="btn ghost small" data-catstory="' + c.id + '">📖 听它讲故事</button>';
        else html += '<div class="cat-bonus">📖 亲密度达到 Lv.2 解锁故事</div>';
        html += '<button class="btn ' + (active ? 'ghost' : 'primary') + ' cat-btn" data-setcat="' + c.id + '">' + (active ? '陪伴中' : '设为陪伴') + '</button>';
      } else if (c.price > 0) {
        html += '<button class="btn primary cat-btn' + (canAfford(c) ? '' : ' off') + '" data-buycat="' + c.id + '"' + (canAfford(c) ? '' : ' disabled') + '>' + (c.cur === 'fish' ? '🐟 ' : '◉ ') + c.price + '</button>';
      } else {
        html += '<span class="pill gray" style="margin-top:4px">' + c.how + '</span>';
      }
      html += '</div>';
      return html;
    }).join('');
  }

  function updateTaskDot() {
    var dot = $('taskDot');
    if (dot) dot.hidden = pendingCount() <= 0;
  }

  function nextStepAdvice() {
    if (!S) return { ico: '🐾', text: '和小猫打个招呼吧', target: 'home' };
    var lv = levelInfo(S.exp).lv;
    if (S.asleep) return { ico: '🌙', text: '猫猫正在睡觉，醒着时去经营或探险吧', target: 'work' };
    if (S.tutorial && !S.tutorial.done) return { ico: '🎓', text: '完成新手引导，认识你的小猫', target: 'home' };
    if (S.returnGift && !S.returnGift.claimed) return { ico: '🎁', text: '领取回归礼盒，追上一点进度', target: 'tasks' };
    if (isUnlocked('challenge') && S.challenge && S.challenge.defeated) return { ico: '⚔️', text: '猫猫挑战累倒了，调整战术后再试一次', target: 'challenge' };
    if (isUnlocked('challenge') && (!S.challenge || !S.challenge.best)) return { ico: '⚔️', text: '去「挑战」试试身手，赢取装备和精通', target: 'challenge' };
    if (S.exped && S.exped.active) return { ico: '🧭', text: '探险正在进行，记得回来处理事件', target: 'explore' };
    if (lv >= 20 && !S.trial) return { ico: '🌟', text: '本轮成长已足够，去「转生」获得猫爪印', target: 'rebirth' };
    if (typeof pendingCount === 'function' && pendingCount() > 0) return { ico: '📋', text: '有可领取的任务或成就奖励', target: 'tasks' };
    if (S.gearBag && S.gearBag.length) return { ico: '🎒', text: '背包里有新装备，去看看是否更强', target: 'cats' };
    return { ico: '🎯', text: '积累金币、探索和挑战，让小屋变得更好', target: 'work' };
  }

  var homeSheetTab = 'care';
  function refreshHomeSheetDynamic() {
    var statusEl = $('homeStatusDetail');
    if (statusEl) {
      var cat = catById(S.activeCat) || { name: '咪咪', emoji: '🐱' };
      var prof = professionOf(S.activeCat) || { name: '猫猫', ico: '🐾', activeName: '猫猫主动' };
      var aff = (S.affinity && S.affinity[S.activeCat]) || 0;
      var li = levelInfo(S.exp), stg = stageOf(li.lv);
      var sk = catSkillInfo() || {};
      statusEl.innerHTML = '<div class="fun-card"><div class="row-title">' + escapeHtml(cat.emoji + ' ' + cat.name) + '<span class="pill">' + escapeHtml((prof.ico || '') + ' ' + (prof.name || '猫猫')) + '</span></div>' +
        '<div class="mini-note">等级 Lv.' + li.lv + ' · ' + escapeHtml(stg.name) + ' · 亲密 Lv.' + affLevel(aff) + '（' + Math.floor(aff) + '）</div>' +
        '<div class="mini-note">主动技能：' + escapeHtml(prof.activeName || '猫猫主动') + (sk.unlocked ? '（已解锁）' : '（亲密度 Lv.2 解锁）') + '</div>' +
        '<div class="mini-note">当前状态：' + (S.asleep ? '🌙 睡觉中' : '☀️ 清醒') + ' · 饱食 ' + Math.round(S.sat) + '% · 心情 ' + Math.round(S.mood) + '% · 清洁 ' + Math.round(S.clean) + '% · 精力 ' + Math.round(S.energy) + '% · 健康 ' + Math.round(S.health) + '%</div>' +
        '<div class="mini-note">💡 多陪它玩耍、抚摸和探险，亲密度会慢慢提高；亲密度越高，主动技能越强。</div></div>';
    }
    var diaryEl = $('homeDiary');
    if (diaryEl) diaryEl.innerHTML = diaryCardHtml() || '<div class="mini-note">暂时还没有日记；离线回来或完成事件后，会记录在这里。</div>';
    var decorEl = $('homeDecorInfo');
    if (decorEl) {
      var list = (S.deco || []).map(function (id) { var d = decoById(id); return d ? '<span class="pill">' + escapeHtml((d.ico || '') + ' ' + d.name) + '</span>' : ''; }).join('');
      decorEl.innerHTML = '<div class="fun-card"><div class="row-title">🖼️ 我的布置<span class="pill">' + ((S.deco && S.deco.length) || 0) + ' 件</span></div>' +
        (list ? '<div class="fun-row wrap">' + list + '</div>' : '<div class="mini-note">还没有装饰，去商店挑一件吧。</div>') +
        '<div class="mini-note">收起抽屉后，在房间里长按装饰约 0.3 秒即可拖动位置；短按仍会互动。</div>' +
        '<div class="fun-row"><button class="btn ghost small" type="button" data-closehome="1">收起并布置</button></div></div>';
    }
  }
  function openHomeSheet(pane) {
    var sh = $('homeSheet');
    if (!sh) return;
    homeSheetTab = pane || 'care';
    sh.hidden = false;
    document.querySelectorAll('#homeSheetTabs [data-homesheet]').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-homesheet') === homeSheetTab);
    });
    document.querySelectorAll('#homeSheet [data-homepane]').forEach(function (p) {
      p.hidden = p.getAttribute('data-homepane') !== homeSheetTab;
    });
    refreshHomeSheetDynamic();
  }
  function closeHomeSheet() {
    var sh = $('homeSheet');
    if (sh) sh.hidden = true;
  }
  function paint() {
    if (!S) return;
    var li = levelInfo(S.exp);
    var st = stageOf(li.lv);
    var ns = nextStepAdvice();
    var nsIco = $('nextStepIco'), nsTxt = $('nextStepText');
    if (nsIco) nsIco.textContent = ns.ico;
    if (nsTxt) nsTxt.textContent = ns.text;

    el.petName.textContent = S.name;
    el.stageTag.textContent = st.name;
    el.pet.setAttribute('data-stage', st.key);
    el.pet.setAttribute('data-mood', moodOfPet());
    el.petWrap.style.transform = 'translateX(-50%) scale(' + st.scale + ')';
    applyCatLook();
    if (el.stage) el.stage.classList.toggle('night', !!S.asleep);

    el.lvText.textContent = 'Lv.' + li.lv;
    el.lvText.title = '等级没有上限，继续累积经验升级吧';
    el.lvFill.style.width = clamp(li.cur / li.need * 100, 0, 100).toFixed(1) + '%';
    el.coinNum.textContent = fmtNum(S.coins);
    el.fishNum.textContent = fmtNum(S.fish || 0);

    var map = [['sat', 'satNum', 'satBar'], ['mood', 'moodNum', 'moodBar'],
               ['clean', 'cleanNum', 'cleanBar'], ['energy', 'energyNum', 'energyBar'],
               ['health', 'healthNum', 'healthBar']];
    map.forEach(function (m) {
      var v = S[m[0]];
      el[m[1]].textContent = Math.round(v) + '%';
      var bar = el[m[2]];
      bar.style.width = v.toFixed(1) + '%';
      bar.classList.toggle('low', v < 25);
      var card = bar.closest('.stat');
      if (card) card.classList.toggle('alert', v < 22);
    });
    var hc = $('homeCatName'); if (hc) { var ac = catById(S.activeCat); hc.textContent = ac ? (ac.emoji + ' ' + ac.name) : '🐱 咪咪'; }
    var hst = $('homeStageTag'); if (hst) hst.textContent = st.name;
    var hlv = $('homeLvText'); if (hlv) hlv.textContent = li.lv;
    var haff = $('homeAffLv'); if (haff) haff.textContent = affLevel((S.affinity && S.affinity[S.activeCat]) || 0);
    [['sat', 'homeRingSat', 'homeMiniSat'], ['mood', 'homeRingMood', 'homeMiniMood'], ['clean', 'homeRingClean', 'homeMiniClean'], ['energy', 'homeRingEnergy', 'homeMiniEnergy'], ['health', 'homeRingHealth', 'homeMiniHealth']].forEach(function (m) {
      var ring = $(m[1]); if (ring) ring.style.setProperty('--v', clamp(S[m[0]], 0, 100).toFixed(1));
      var txt = $(m[2]); if (txt) txt.textContent = Math.round(S[m[0]]) + '%';
    });
    var hsEl = $('homeSheet'); if (hsEl && !hsEl.hidden) refreshHomeSheetDynamic();

    // 装饰
    var dk = S.deco.join(',');
    if (dk !== decoKey) {
      decoKey = dk;
      el.decoLayer.innerHTML = S.deco.map(function (id) {
        var d = decoById(id);
        if (!d) return '';
        var stl = '';
        var pos = S.decoPos && S.decoPos[id];
        if (pos && typeof pos.x === 'number' && typeof pos.y === 'number') {
          stl = 'left:' + pos.x + '%;top:' + pos.y + '%;';
        } else {
          for (var k in d.style) stl += k + ':' + d.style[k] + ';';
        }
        return '<span class="deco-item" data-deco="' + d.id + '" role="button" tabindex="0" style="' + stl + '">' + d.ico + '</span>';
      }).join('');
    }

    // 探险状态：只有当前陪伴猫出门时，小屋才切换到探险状态
    var away = activeAway();
    el.stage.classList.toggle('exped', away);

    // 按钮可用性
    (el.actBtns || document.querySelectorAll('.act, .room-act')).forEach(function (b) {
      var a = b.getAttribute('data-act');
      var off = away;
      if (!off) {
        if (a === 'feed') off = S.coins < 5 || S.sat >= 96 || S.asleep;
        if (a === 'bath') off = S.coins < (S.upgrades.washer ? 1 : 2) || S.clean >= 97 || S.asleep;
        if (a === 'play') off = S.energy < 12 || S.asleep;
      }
      b.classList.toggle('off', off);
      b.classList.toggle('sleeping', a === 'sleep' && S.asleep);
      var actLabel = b.querySelector('.act-t'); if (a === 'sleep' && actLabel) actLabel.textContent = S.asleep ? '叫醒' : '睡觉';
    });

    // 睡眠恢复进度
    if (el.sleepBox) {
      if (S.asleep) {
        el.sleepBox.hidden = false;
        var sleepRate = sleepRatePerHour();
        var remain = Math.max(0, 100 - S.energy);
        var etaMs = sleepRate > 0 ? remain / sleepRate * 3600000 : 0;
        if (el.sleepPct) el.sleepPct.textContent = Math.round(S.energy) + '%';
        if (el.sleepFill) el.sleepFill.style.width = clamp(S.energy, 0, 100).toFixed(1) + '%';
        if (el.sleepEta) el.sleepEta.textContent = remain <= 0.5 ? '精力已满，马上就睡饱啦～' : '约 ' + fmtTime(etaMs) + ' 后睡饱 · 每小时 +' + Math.round(sleepRate) + '%';
      } else {
        el.sleepBox.hidden = true;
      }
    }

    // 功能解锁状态
    var miniOn = isUnlocked('mini');
    if (el.miniBtn) {
      el.miniBtn.classList.toggle('locked', !miniOn);
      el.miniBtn.innerHTML = miniOn ? '🎮 接小鱼' : '🔒 Lv.' + unlockLv('mini') + ' 解锁';
    }
    (el.tabBtns || document.querySelectorAll('.tab')).forEach(function (b) {
      var k = TAB_UNLOCK[b.getAttribute('data-tab')];
      b.classList.toggle('locked', !!(k && !isUnlocked(k)));
    });

    var today = dayKey(0);
    el.signBtn.classList.toggle('done', S.lastSign === today);
    el.signBtn.innerHTML = (S.lastSign === today ? '✓ 已签到' : '<span class="dot"></span>每日签到');

    // 提示
    var w = worst();
    var tips = {
      sat: '它饿了，点「喂食」',
      clean: '该洗澡了，点「洗澡」',
      energy: '精力不足，让它睡一会儿',
      health: '健康偏低，喂它一点营养膏吧',
      mood: '心情低落，陪它玩会儿'
    };
    if (away) {
      if (S.exped.pendingEvent) el.hint.textContent = '🧭 探险中遇到事件，去「探险」里做选择吧';
      else if (Date.now() >= S.exped.endAt) el.hint.textContent = '🧭 探险归来，正在等事件结算，去「探险」看看';
      else el.hint.textContent = '🧭 猫猫正在' + zoneById(S.exped.zone).name + '探险，' + fmtTime(S.exped.endAt - Date.now()) + '后回来';
    } else {
      el.hint.textContent = S.asleep ? '它睡着了，点「叫醒」或直接点它'
        : (w[1] < 35 ? tips[w[0]] : '点一点猫咪，它会更黏你');
    }
    var buffText = '';
    if (Date.now() < goldProdUntil) buffText += '🌟 生产×2 ' + Math.ceil((goldProdUntil - Date.now()) / 1000) + 's · ';
    if (Date.now() < goldPetUntil) buffText += '💗 互动×2 ' + Math.ceil((goldPetUntil - Date.now()) / 1000) + 's · ';
    if (buffText) el.hint.textContent = buffText + el.hint.textContent;

    updateTaskDot();
    updateFunDot();
    updateExpedTimer();
    updateFunTimers();

    // 小屋礼盒（离线也累计）
    if (el.onlineBtn) {
      var og = S.daily.onlineGifts || 0;
      var op = S.daily.onlinePending || 0;
      if (og >= 10 && op <= 0) el.onlineBtn.textContent = '🎁 今日已领完';
      else if (op > 0) el.onlineBtn.textContent = '🎁 领取礼盒 ×' + op + '（已领 ' + og + '/10）';
      else el.onlineBtn.textContent = '🎁 ' + fmtTime(Math.max(0, (S.daily.onlineAt || 0) - Date.now())) + ' 后攒够 · 已领 ' + og + '/10';
      el.onlineBtn.classList.toggle('ready', op > 0);
    }
    // 连击
    if (el.comboBadge) {
      if (comboCount >= 5) { el.comboBadge.hidden = false; el.comboNum.textContent = comboCount; }
      else el.comboBadge.hidden = true;
    }
  }

  function updateFunTimers() {
    if (currentTab !== 'fun') return;
    var g = $('gachaTimer');
    if (g) g.textContent = ((S.gachaTokens || 0) >= 3 ? '免费券已满' : '下一张免费券：' + fmtTime(Math.max(0, (S.gachaAt || 0) - Date.now()))) + ' · 保底进度 ' + ((S.gachaPulls || 0) % 10) + '/10';
    var s = $('spinTimer');
    if (s) s.textContent = ((S.spinTokens || 0) >= 2 ? '转盘券已满' : '下一张转盘券：' + fmtTime(Math.max(0, (S.spinAt || 0) - Date.now())));
    var qc = $('quarryCool');
    if (qc) {
      var qcd = quarryCooldownLeft();
      qc.textContent = (qcd > 0 ? '冷却中：' + fmtTime(qcd) : '已准备好，随时可以下矿') + ' · 已玩 ' + (S.totalQuarry || 0) + ' 局';
    }
  }

  function renderFun() {
    var box = $('funList');
    if (!box) return;
    var spinTokens = S.spinTokens || 0;
    var gachaTokens = S.gachaTokens || 0;
    var slice = 360 / WHEEL.length;
    var stops = WHEEL.map(function (w, i) {
      var c = WHEEL_COLORS[i % WHEEL_COLORS.length];
      return c + ' ' + (i * slice) + 'deg ' + ((i + 1) * slice) + 'deg';
    }).join(',');
    var html = '';
    html += '<div class="fun-card"><div class="row-title">🎡 幸运转盘<span class="pill">转盘券 x' + spinTokens + '</span></div>' +
      '<div class="wheel-wrap"><div class="wheel-pin">▼</div>' +
      '<div class="wheel-dial" id="wheelDial" style="background:conic-gradient(' + stops + ');transform:rotate(' + wheelRot + 'deg)"></div>' +
      '<div class="wheel-center">🐾</div></div>' +
      '<div class="wheel-legend">' + WHEEL.map(function (w) { return '<span>' + w.label + '</span>'; }).join('') + '</div>' +
      '<div class="fun-row"><span class="mini-note" id="spinTimer"></span>' +
      '<button class="btn primary' + (spinTokens > 0 ? '' : ' off') + '" data-spin="1"' + (spinTokens > 0 ? '' : ' disabled') + '>' + (spinTokens > 0 ? '转动转盘' : '转盘券不足') + '</button></div>' +
      '<div class="wheel-result" id="wheelResult">' + (wheelResultText || '每 20 分钟获得 1 张转盘券，最多存 2 张') + '</div></div>';

    html += '<div class="fun-card"><div class="row-title">🥚 猫猫扭蛋<span class="pill">免费券 x' + gachaTokens + '</span></div>' +
      '<div class="gacha-machine">🎰</div>' +
      '<div class="mini-note" id="gachaTimer"></div>' +
      '<div class="fun-row"><button class="btn ghost' + (gachaTokens > 0 ? '' : ' off') + '" data-gacha="token"' + (gachaTokens > 0 ? '' : ' disabled') + '>免费扭一次</button>' +
      '<button class="btn primary" data-gacha="1">◉ 120 扭一次</button>' +
      '<button class="btn primary" data-gacha="10">◉ 1100 十连</button></div>' +
      '<div class="mini-note">每 10 抽必出稀有大奖 · 十连省 100 金币 · 每 25 分钟送 1 张免费券</div>' +
      '<div class="gacha-log">' + gachaLog.map(function (g) { return '<span class="result-chip' + (g.rare ? ' rare' : '') + '">' + g.label + '</span>'; }).join('') + '</div></div>';

    var qcd = quarryCooldownLeft();
    html += '<div class="fun-card"><div class="row-title">⛏️ 魔法猫爪矿洞<span class="pill">最高分 ' + fmtNum(S.bestQuarry || 0) + '</span></div>' +
      '<div class="mini-note">15 秒内敲碎矿石与宝石，连击越高得分越多；消耗 6 精力，每 3 分钟可挖一次。</div>' +
      '<div class="fun-row"><span class="mini-note" id="quarryCool">' + (qcd > 0 ? '冷却中：' + fmtTime(qcd) : '已准备好，随时可以下矿') + ' · 已玩 ' + (S.totalQuarry || 0) + ' 局</span><button class="btn primary" data-quarry="1">进入矿洞</button></div></div>';
    box.innerHTML = html;
    updateFunTimers();
  }

  function renderFunTab() {
    if (!isUnlocked('fun') && (activeFunSeg === 'work' || activeFunSeg === 'rebirth')) activeFunSeg = isUnlocked('shop') ? 'shop' : 'work';
    if (activeFunSeg === 'games' && !isUnlocked('games')) activeFunSeg = isUnlocked('fun') ? 'work' : 'shop';
    if (activeFunSeg === 'shop' && !isUnlocked('shop')) activeFunSeg = 'work';
    var segs = document.querySelectorAll('#funSeg .seg-btn');
    segs.forEach(function (b) {
      var sg = b.getAttribute('data-funseg');
      var locked = (sg === 'games' && !isUnlocked('games')) || ((sg === 'work' || sg === 'rebirth') && !isUnlocked('fun')) || (sg === 'shop' && !isUnlocked('shop'));
      b.classList.toggle('active', sg === activeFunSeg);
      b.classList.toggle('locked', locked);
      if (sg === 'games') b.textContent = locked ? '🔒 Lv.' + unlockLv('games') + ' 乐园' : '🎡 乐园';
    });
    var w = $('workList'), rw = $('rebirthWrap'), f = $('funList'), sp = $('shopPane');
    if (w) w.hidden = activeFunSeg !== 'work';
    if (rw) rw.hidden = activeFunSeg !== 'rebirth';
    if (f) f.hidden = activeFunSeg !== 'games';
    if (sp) sp.hidden = activeFunSeg !== 'shop';
    if (activeFunSeg === 'work') renderWork();
    else if (activeFunSeg === 'rebirth') renderRebirth();
    else if (activeFunSeg === 'shop') renderShop();
    else renderFun();
  }

  function dailyOrders() {
    var lv = levelInfo(S.exp).lv;
    var tier = Math.floor(lv / 10);
    var day = dayKey(0);
    return [
      { id: day + '-coin', name: '金币订单', ico: '🪙', costType: 'coins', cost: 300 + lv * 90 + tier * 500, coins: 0, exp: 0, fish: 1 + Math.floor(lv / 8), dust: 8 + lv },
      { id: day + '-fish', name: '小鱼干订单', ico: '🐟', costType: 'fish', cost: 2 + tier, coins: 100 + lv * 40, exp: 30 + lv * 8, fish: 0, dust: 15 + lv * 2 },
      { id: day + '-dust', name: '粉尘订单', ico: '🧪', costType: 'dust', cost: 12 + lv * 3 + tier * 20, coins: 150 + lv * 50, exp: 40 + lv * 10, fish: 1 + Math.floor(lv / 10), dust: 0 }
    ];
  }
  function orderClaimed(id) { return Array.isArray(S.ordersClaimed) && S.ordersClaimed.indexOf(id) >= 0; }
  function orderCostText(o) { var unit = o.costType === 'coins' ? '◉' : (o.costType === 'fish' ? '🐟' : '尘'); return unit + fmtNum(o.cost); }
  function orderRewardText(o) { return (o.coins ? '◉' + fmtNum(o.coins) + ' ' : '') + (o.exp ? '✨' + fmtNum(o.exp) + ' ' : '') + (o.fish ? '🐟' + fmtNum(o.fish) + ' ' : '') + (o.dust ? '尘' + fmtNum(o.dust) : ''); }
  function canPayOrder(o) {
    if (o.costType === 'coins') return (S.coins || 0) >= o.cost;
    if (o.costType === 'fish') return (S.fish || 0) >= o.cost;
    return (S.gearDust || 0) >= o.cost;
  }
  function claimOrder(id) {
    var o = dailyOrders().filter(function (x) { return x.id === id; })[0];
    if (!o) return;
    if (!Array.isArray(S.ordersClaimed)) S.ordersClaimed = [];
    if (S.ordersClaimed.indexOf(id) >= 0) { toast('这份订单今天已经交付过啦'); return; }
    if (!canPayOrder(o)) { toast('资源不足，无法交付订单'); return; }
    if (o.costType === 'coins') S.coins -= o.cost;
    else if (o.costType === 'fish') S.fish -= o.cost;
    else S.gearDust -= o.cost;
    S.ordersClaimed.push(id);
    if (S.ordersClaimed.length > 120) S.ordersClaimed = S.ordersClaimed.slice(-120);
    addCoinsRaw(o.coins || 0); addExpRaw(o.exp || 0);
    if (o.fish) S.fish = (S.fish || 0) + o.fish;
    if (o.dust) S.gearDust = (S.gearDust || 0) + o.dust;
    trackEvent('order_claim', { id: id, lv: levelInfo(S.exp).lv });
    toast('📦 订单完成：' + orderRewardText(o)); save(); refreshCurrent();
  }
  function ordersCardHtml() {
    var html = '<div class="fun-card"><div class="row-title">📦 今日订单<span class="pill">每日刷新</span></div><div class="mini-note">用资源交付订单，换取鱼干、粉尘和经验；每日 0 点刷新。</div>';
    dailyOrders().forEach(function (o) {
      var cl = orderClaimed(o.id), can = canPayOrder(o);
      html += '<div class="task-card' + (cl ? ' claimed' : '') + '" style="margin-top:6px"><div class="task-ico">' + o.ico + '</div><div class="task-main"><div class="task-title">' + o.name + '</div><div class="task-desc">交付 ' + orderCostText(o) + ' → ' + orderRewardText(o) + '</div></div><div class="row-side">' + (cl ? '<span class="pill good">已交付</span>' : '<button class="btn ' + (can ? 'good' : 'ghost') + ' small" data-order="' + o.id + '"' + (can ? '' : ' disabled') + '>交付</button>') + '</div></div>';
    });
    return html + '</div>';
  }
  function updateWorkAffordability() {
    if (!S || currentTab !== 'fun' || activeFunSeg !== 'work') return;
    var box = $('workList');
    if (!box) return;
    box.querySelectorAll('[data-buyprod]').forEach(function (btn) {
      var p = producerById(btn.getAttribute('data-buyprod'));
      if (!p) return;
      var lv = (S.workshop && S.workshop[p.id]) || 0;
      var mode = btn.getAttribute('data-buymode') || '1';
      var cost = producerCost(p, lv);
      if (mode === '10') {
        cost = 0;
        for (var k = 0; k < 10; k++) cost += producerCost(p, lv + k);
      }
      var can = S.coins >= cost;
      btn.classList.toggle('off', !can);
      btn.disabled = !can;
    });
    box.querySelectorAll('[data-buyup]').forEach(function (btn) {
      var id = btn.getAttribute('data-buyup');
      var can = false;
      if (id === 'autopet') can = S.coins >= autoPetCost(autoPetLevel());
      else {
        var u = upgradeById(id);
        if (!u) return;
        var price = upgradePrice(u);
        can = u.cur === 'fish' ? S.fish >= price : S.coins >= price;
      }
      btn.classList.toggle('off', !can);
    });
  }
  function firstVisibleClaimable() {
    var nodes = document.querySelectorAll('[data-claimtask],[data-claimweekly],[data-claimrun],[data-claimquest],[data-claimach],[data-seasonclaim],[data-dexclaim],[data-chapterclaim],[data-claimreturn]');
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      if (!n.disabled && !n.closest('[hidden]') && n.getClientRects().length > 0) return n;
    }
    return null;
  }
  function jumpToClaimable() {
    if (!S) return;
    if (currentTab !== 'tasks') switchTab('tasks');
    var dailySeg = document.querySelector('#taskSeg [data-seg="daily"]');
    if (dailySeg) dailySeg.click();
    ensureDaily(); ensureWeekly(); renderTasks();
    var b = firstVisibleClaimable();
    if (!b) {
      var achSeg = document.querySelector('#taskSeg [data-seg="ach"]');
      if (achSeg) achSeg.click();
      b = firstVisibleClaimable();
    }
    if (!b) { toast('暂无可领取奖励'); return; }
    try { b.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) { b.scrollIntoView(); }
    b.classList.add('claim-flash');
    setTimeout(function () { b.classList.remove('claim-flash'); }, 1600);
    try { b.focus({ preventScroll: true }); } catch (e) {}
  }
  function renderWork() {
    var box = $('workList');
    if (!box) return;
    var keepScroll = box.scrollTop;
    var li = levelInfo(S.exp).lv;
    var m = prodMult();
    var ps = prodPerSec();
    var offH = offlineCapMs() / 3600000;
    var html = '';
    html += '<div class="fun-card work-summary"><div class="row-title">⚙️ 喵喵工坊<span class="pill">猫爪印 x' + fmtNum(S.paw || 0) + '</span></div>' +
      '<div class="work-rates">' +
      '<div class="rate"><span>◉ 金币/秒</span><b>' + (ps.coins > 0 ? fmtNum(ps.coins) : '—') + '</b></div>' +
      '<div class="rate"><span>✨ 经验/秒</span><b>' + (ps.exp > 0 ? fmtNum(ps.exp) : '—') + '</b></div>' +
      '<div class="rate"><span>🐟 小鱼干/秒</span><b>' + (ps.fish > 0 ? fmtNum(ps.fish) : '—') + '</b></div>' +
      '</div>' +
      '<div class="mini-note">生产速度 ×' + m.toFixed(2) + ' · 离线也持续产出，最多 ' + (offH % 1 === 0 ? offH : offH.toFixed(1)) + ' 小时</div>' +
      '<div class="mini-note">离线 ' + (offH % 1 === 0 ? offH : offH.toFixed(1)) + ' 小时预计：◉' + fmtNum(ps.coins * offH * 3600) + ' · ✨' + fmtNum(ps.exp * offH * 3600) + ' · 🐟' + fmtNum(ps.fish * offH * 3600) + '；超出上限按 ' + Math.round(OFFLINE_BANK_RATE * 100) + '% 进入离线银行（最多额外 ' + (OFFLINE_BANK_MAX / 86400000) + ' 天）</div>' +
      '<div class="fun-row"><span class="mini-note">⏱ 时间齿轮 Lv.' + (S.ticks || 0) + '/15（生产 +' + ((S.ticks || 0) * 12) + '%）</span>' +
      '<button class="btn primary' + ((S.ticks || 0) >= 15 || S.coins < tickCost() ? ' off' : '') + '" data-buytick="1"' + ((S.ticks || 0) >= 15 ? ' disabled' : '') + '>' + ((S.ticks || 0) >= 15 ? '已满级' : '⚡ 升级 ' + fmtNum(tickCost()) + ' ◉') + '</button></div>' +
      '<div class="mini-note">🧠 专精池总等级 ' + masteryTotalLevels() + ' · ' + masteryPoolText() + '</div>' +
      '<div class="mgr-bar"><span class="mini-note">🤖 店长自动升级</span>' +
      '<button type="button" class="switch' + (S.autoBuy && S.autoBuy.on ? ' on' : '') + '" data-autobu="1"><i></i></button>' +
      '<span class="seg small mgr-mode">' + [['steady', '稳健'], ['balanced', '均衡'], ['aggressive', '激进']].map(function (mm) {
        return '<button class="seg-btn' + ((S.autoBuy && S.autoBuy.mode || 'balanced') === mm[0] ? ' active' : '') + '" data-autobuymode="' + mm[0] + '">' + mm[1] + '</button>';
      }).join('') + '</span></div>' +
      '<div class="mini-note">店长会按策略用金币自动升级对应设施（稳健留 60% / 均衡留 35% / 激进留 15%）；已自动升级 ' + ((S.autoBuy && S.autoBuy.count) || 0) + ' 次</div>' +
      '</div>';
    var curPol = activePolicy(), polLeft = policyLeftMs();
    html += '<div class="fun-card"><div class="row-title">🧭 猫屋方针<span class="pill">' + curPol.ico + ' ' + curPol.name + '</span></div>' +
      '<div class="mini-note">选择偏重来调整经营、探险与挑战收益；切换后 5 分钟内不能再次切换。</div>' +
      '<div class="fun-row wrap">' + POLICIES.map(function (p) {
        return '<button class="btn ' + (p.id === curPol.id ? 'primary' : 'ghost') + ' small" data-policy="' + p.id + '">' + p.ico + ' ' + p.name + '</button>';
      }).join('') + '</div>' +
      '<div class="mini-note">' + curPol.desc + (polLeft > 0 ? ' · 冷却中 ' + Math.ceil(polLeft / 60000) + ' 分钟' : '') + '</div></div>';
    var apLv = autoPetLevel(), apMax = autoPetMaxLevel();
    if (apLv >= apMax) {
      html += '<div class="fun-card"><div class="row-title">🖱️ 自动猫爪<span class="pill good">Lv.' + apLv + '/' + apMax + ' · 已满级</span></div>' +
        '<div class="mini-note">每 ' + autoPetIntervalText(autoPetInterval(apLv)) + ' 秒自动抚摸一次；每次固定 ◉2 金币、✨1 经验与少量心情/亲密度（不受收益倍率影响）。</div></div>';
    } else {
      var apCur = apLv > 0 ? ('当前 Lv.' + apLv + '：每 ' + autoPetIntervalText(autoPetInterval(apLv)) + ' 秒点击一次；') : '';
      var apCost = autoPetCost(apLv);
      html += '<div class="fun-card"><div class="row-title">🖱️ 自动猫爪<span class="pill">' + (apLv > 0 ? 'Lv.' + apLv + '/' + apMax : '可解锁') + '</span></div>' +
        '<div class="mini-note">' + apCur + '下一级 Lv.' + (apLv + 1) + '：每 ' + autoPetIntervalText(autoPetInterval(apLv + 1)) + ' 秒点击一次（间隔可低于 1 秒）。</div>' +
        '<div class="mini-note">每次固定 ◉2 金币、✨1 经验与少量心情/亲密度，不受收益倍率影响；解锁后升级花费逐级增加，但不随玩家等级或工坊产出涨价，适合前期减负。</div>' +
        '<div class="fun-row"><button class="btn primary' + (S.coins < apCost ? ' off' : '') + '" data-buyup="autopet">◉ ' + fmtNum(apCost) + ' ' + (apLv > 0 ? '升级到 Lv.' + (apLv + 1) : '解锁') + '</button></div></div>';
    }
    html += cafeCardHtml();
    html += ordersCardHtml();
    PRODUCERS.forEach(function (p) {
      var lv = (S.workshop && S.workshop[p.id]) || 0;
      var unlocked = producerUnlocked(p);
      var c1 = producerCost(p, lv), c10 = 0, tmp = lv;
      for (var k = 0; k < 10; k++) { c10 += producerCost(p, tmp); tmp++; }
      var outUnit = p.out === 'coins' ? '金币' : p.out === 'exp' ? '经验' : '小鱼干';
      var outIco = p.out === 'coins' ? '◉' : p.out === 'exp' ? '✨' : '🐟';
      var rate = producerRate(p) * m * (p.out === 'coins' ? coinMult() : p.out === 'exp' ? expMult() : fishRate());
      html += '<div class="fun-card prod-card' + (unlocked ? '' : ' locked') + '">' +
        '<div class="row-title">' + p.ico + ' ' + p.name + ' <span class="pill">Lv.' + lv + '</span></div>' +
        '<div class="mini-note">' + p.desc + '</div>';
      if (!unlocked) {
        html += '<div class="mini-note">🔒 ' + (!isUnlocked('fun') ? '达到 Lv.' + unlockLv('fun') + ' 解锁「喵喵工坊」' : '达到 Lv.' + p.minLv + ' 解锁') + '</div></div>';
        return;
      }
      var mxp = (S.masteryXp && S.masteryXp[p.id]) || 0;
      var mlv = masteryLevelOf(mxp);
      var mnext = masteryNeed(mlv);
      html += '<div class="prod-rate">' + (lv > 0
          ? outIco + ' ' + fmtNum(rate) + ' ' + outUnit + '/秒 <span class="mini-note">（每 10 级产量 +50%）</span>'
          : '<span class="mini-note">尚未建造 · 建造后每秒产出' + outUnit + '</span>') + '</div>' +
        '<div class="mini-note">专精 Lv.' + mlv + ' · 精通 XP ' + Math.floor(mxp) + '/' + mnext + '（每级该设施产量 +2%）</div>' +
        '<div class="mgr-row"><span class="mini-note">店长：</span><select class="mgr-select" data-manager="' + p.id + '">' + managerOptions(p.id) + '</select></div>' +
        '<div class="prod-btns">' +
        '<button class="btn ghost' + (S.coins < c1 ? ' off' : '') + '" data-buyprod="' + p.id + '" data-buymode="1">×1<br><small>' + fmtNum(c1) + ' ◉</small></button>' +
        '<button class="btn ghost' + (S.coins < c10 ? ' off' : '') + '" data-buyprod="' + p.id + '" data-buymode="10">×10<br><small>' + fmtNum(c10) + ' ◉</small></button>' +
        '<button class="btn primary' + (S.coins < c1 ? ' off' : '') + '" data-buyprod="' + p.id + '" data-buymode="max">最大<br><small>' + fmtNum(c1) + ' ◉ 起</small></button>' +
        '</div></div>';
    });
    box.innerHTML = html;
    box.scrollTop = keepScroll;
  }

  function renderRebirth(resetScroll) {
    var box = $('rebirthList');
    if (!box) return;
    var keepScroll = resetScroll ? 0 : box.scrollTop;
    var lv = levelInfo(S.exp).lv;
    var gain = rebirthGain();
    var seg = activeRebSeg || 'main';
    var segWrap = $('rebirthSeg');
    if (segWrap) segWrap.querySelectorAll('.seg-btn').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-rebseg') === seg); });
    var html = '';
    if (seg === 'trial') {
      html = '<div class="fun-card"><div class="row-title">🧪 试炼挑战</div>' +
        ((S.rebirths || 0) < 1 ? '<div class="mini-note">🔒 完成 1 次转生后解锁。试炼会重置本轮进度，并在限制条件下冲击目标等级。</div>' : '') +
        TRIALS.map(function (tr) {
          var done = S.trials && S.trials[tr.id];
          var active = S.trial === tr.id;
          var needLineage = tr.lineage && S.lineage !== tr.lineage;
          var lgName = tr.lineage ? ((lineageById(tr.lineage) || {}).name || tr.lineage) : '';
          return '<div class="trial-card' + (done ? ' done' : '') + '">' +
            '<div class="trial-head"><b>' + (tr.ico || '🧪') + ' ' + tr.name + '</b>' +
            (done ? '<span class="pill ok">已通关</span>' : active ? '<span class="pill">Lv.' + lv + '/' + tr.target + '</span>' : (needLineage ? '<span class="pill gray">需' + lgName + '</span>' : '')) + '</div>' +
            '<div class="mini-note">' + tr.desc + ' · 奖励：' + tr.rewardText + (tr.lineage ? ' · 血统：' + lgName : '') + '</div>' +
            (!done && (S.rebirths || 0) >= 1 && !S.trial && !needLineage ? '<button class="btn ghost small" data-trial="' + tr.id + '">开始试炼</button>' : '') +
            '</div>';
        }).join('') + '</div>';
    } else if (seg === 'up') {
      var AUTO_UP_IDS = { autoFeed: 1, autoPlay: 1, autoBath: 1, autoExplore: 1, autoRebirth: 1 };
      html = '<div class="fun-card"><div class="row-title">🔮 永久强化<span class="pill">猫爪印 x' + fmtNum(S.paw || 0) + '</span></div>' +
        '<div class="mini-note">自动化强化购买后可以随时开启或关闭；关闭不会失去已购买的强化。</div>' +
        REBIRTH_UPS.map(function (up) {
          var ulv = (S.rebirthUp && S.rebirthUp[up.id]) || 0;
          var maxed = ulv >= up.max;
          var cost = maxed ? 0 : rebirthUpCost(up, ulv);
          var isAuto = !!AUTO_UP_IDS[up.id];
          var autoOn = isAuto && autoEnabled(up.id);
          var desc = up.id === 'startLv' ? '转生后从 Lv.' + (1 + ulv * 3) + ' 开始；每级 +3 起始等级（最高 Lv.' + (1 + up.max * 3) + '）' : (up.id === 'autoRebirth' ? '达到 Lv.' + autoRebirthLevel() + ' 时自动转生（需已转生 1 次）' : up.desc);
          var status = up.max > 1 ? 'Lv.' + ulv + '/' + up.max : (ulv ? (isAuto ? (autoOn ? '已开启' : '已关闭') : '已拥有') : '未拥有');
          var action = maxed ? (isAuto ? '<button class="btn ' + (autoOn ? 'ghost' : 'primary') + ' small" data-autotoggle="' + up.id + '">' + (autoOn ? '⏸ 关闭自动' : '▶ 开启自动') + '</button>' : '') :
            '<button class="btn primary small' + ((S.paw || 0) < cost ? ' off' : '') + '" data-buyrebirth="' + up.id + '">' + fmtNum(cost) + ' 🐾 升级</button>';
          return '<div class="reb-card' + (maxed ? ' done' : '') + '">' +
            '<div class="trial-head"><b>' + (up.ico || '✨') + ' ' + up.name + '</b><span class="pill">' + status + '</span></div>' +
            '<div class="mini-note">' + desc + '</div>' + action + '</div>';
        }).join('') + '</div>';
    } else if (seg === 'star') {
      var canStar = (S.rebirths || 0) >= 3 && lv >= 20;
      html = '<div class="fun-card"><div class="row-title">✨ 星尘祭坛<span class="pill">星尘 x' + fmtNum(S.stardust || 0) + '</span></div>' +
        '<div class="mini-note">第二层转生：需要完成 3 次转生并达到 Lv.20。星尘升华会重置等级、金币、工坊、探险、猫爪印与转生次数，保留猫咪、专精、装备、血统、成就与星尘升级。</div>' +
        '<div class="work-rates"><div class="rate"><span>升华可得</span><b>' + fmtNum(starGain()) + ' 星尘</b></div>' +
        '<div class="rate"><span>已升华</span><b>' + (S.starReset || 0) + ' 次</b></div></div>' +
        '<button class="btn primary' + (canStar ? '' : ' off') + '" data-star="1"' + (canStar ? '' : ' disabled') + '>' + (canStar ? '✨ 星尘升华 · 获得 ' + fmtNum(starGain()) + ' 星尘（再点确认）' : '✨ 星尘升华（需 3 次转生 + Lv.20）') + '</button>' +
        STAR_UPGRADES.map(function (up) {
          var lv2 = (S.stardustUp && S.stardustUp[up.id]) || 0;
          var maxed = lv2 >= up.max;
          var cost = maxed ? 0 : starCost(up, lv2);
          return '<div class="reb-card' + (maxed ? ' done' : '') + '"><div class="trial-head"><b>' + up.ico + ' ' + up.name + '</b><span class="pill">' +
            (maxed ? '已满级' : 'Lv.' + lv2 + '/' + up.max) + '</span></div>' +
            '<div class="mini-note">' + up.desc + '</div>' +
            (maxed ? '' : '<button class="btn primary small' + ((S.stardust || 0) < cost ? ' off' : '') + '" data-buystar="' + up.id + '">' + fmtNum(cost) + ' 星尘 升级</button>') +
            '</div>';
        }).join('') + '</div>';
    } else {
      html += '<div class="fun-card"><div class="row-title">🌟 转生<span class="pill">猫爪印 x' + fmtNum(S.paw || 0) + '</span></div>' +
        '<div class="mini-note">转生会重置等级、金币、小鱼干、道具、工坊与探险；保留猫咪、装饰、成就、亲密度、试炼奖励和猫爪印。</div>' +
        '<div class="mini-note">⚔️ 转生与永久强化会提高工坊产出，从而提升「猫猫挑战」的战力，冲击更高层数。</div>' +
        '<div class="mini-note">等级没有上限；转生后从 Lv.' + rebirthStartLevel() + ' 开始（可在「强化」中购买「轮回起点」提高起始等级）。</div>' +
        '<div class="mini-note">试炼、永久强化与星尘祭坛已拆分到上方标签，按需切换即可。</div>' +
        '<div class="work-rates"><div class="rate"><span>当前等级</span><b>Lv.' + lv + '</b></div>' +
        '<div class="rate"><span>本轮可得</span><b>' + (lv >= 20 ? fmtNum(gain) + ' 爪印' : 'Lv.20 解锁') + '</b></div>' +
        '<div class="rate"><span>已转生</span><b>' + (S.rebirths || 0) + ' 次</b></div></div>';
      if (S.trial) {
        var at = trialById(S.trial);
        html += '<div class="trial-active">进行中：' + (at.ico || '🧪') + ' ' + at.name + ' · Lv.' + lv + '/' + at.target + '</div>' +
          '<button class="btn ghost" data-abandon="1">放弃试炼</button>';
      }
      html += '</div>';

      var curLg = lineageById(S.lineage);
      var pickLg = lineageById(S.nextLineage || S.lineage) || LINEAGES[0];
      html += '<div class="fun-card"><div class="row-title">🧬 血统选择<span class="pill">当前：' + (curLg ? curLg.ico + ' ' + curLg.name : '尚未选择') + '</span></div>' +
        '<div class="mini-note">选择下一世血统，血统从下一次转生开始生效；不同血统会改变后续的成长方向。</div>' +
        '<div class="lineage-grid">' + LINEAGES.map(function (lg) {
          return '<button class="lineage-btn' + (pickLg && pickLg.id === lg.id ? ' on' : '') + '" data-picklineage="' + lg.id + '"><b>' + lg.ico + ' ' + lg.name + '</b><small>' + lg.desc + '</small></button>';
        }).join('') + '</div>' +
        (S.trial ? '' : '<button class="btn primary' + (lv < 20 ? ' off' : '') + '" data-rebirth="1"' + (lv < 20 ? ' disabled' : '') + '>' + (lv >= 20 ? '🌟 以「' + pickLg.name + '」转生' : '达到 Lv.20 后可转生') + '</button>') +
        '</div>';

      var rgs = runGoals();
      var rgDone = S.runGoalsClaimed || [];
      html += '<div class="fun-card"><div class="row-title">📜 本轮目标 <span class="pill">第 ' + ((S.runCount || 0) + 1) + ' 轮</span></div>' +
        rgs.map(function (g, gi) {
          var cur = Math.min(g.target, g.cur(S));
          var done = cur >= g.target;
          var claimed = rgDone.indexOf(gi) >= 0;
          return '<div class="task-card' + (done ? ' done' : '') + (claimed ? ' claimed' : '') + '" style="margin-top:6px"><div class="task-ico">' + g.ico + '</div><div class="task-main">' +
            '<div class="task-title">' + g.text + '</div><div class="task-desc">奖励：◉' + g.coins + ' · ✨' + g.exp + (g.fish ? ' · 🐟' + g.fish : '') + '（受收益倍率影响）</div>' +
            '<div class="task-prog"><i style="width:' + (cur / g.target * 100) + '%"></i></div></div><div class="row-side">' +
            (claimed ? '<span class="pill good">已领取</span>' : (done ? '<button class="btn good" data-claimrun="' + gi + '">领取</button>' : '<span class="task-reward">' + cur + '/' + g.target + '</span>')) + '</div></div>';
        }).join('') + '</div>';
    }
    box.innerHTML = html;
    box.scrollTop = keepScroll;
  }



  function updateExpedTimer() {
    if (currentTab !== 'explore' || !S.exped) return;
    var t = $('expedTimer');
    if (t) t.textContent = fmtTime(S.exped.endAt - Date.now());
    var bar = $('expedBar');
    if (bar) {
      var left = S.exped.endAt - Date.now();
      bar.style.width = clamp((1 - left / S.exped.total) * 100, 0, 100).toFixed(1) + '%';
    }
  }

  /* ---------------- 小游戏：接小鱼 ---------------- */
  var mg = { active: false, ended: true, raf: 0, last: 0, items: [], basketX: 160, score: 0, timeLeft: 20, spawnT: 0 };

  function mgStart() {
    if (!S) return;
    if (S.energy < 5) { toast('精力不足，先让它休息一下'); return; }
    S.energy = clamp(S.energy - 5, 0, 100);
    mg.items = []; mg.basketX = 160; mg.score = 0; mg.timeLeft = 20; mg.spawnT = 0.3;
    mg.ended = false; mg.active = true; mg.last = 0;
    var res = $('mgResult'); if (res) res.hidden = true;
    var sc = $('mgScore'); if (sc) sc.textContent = '0 分';
    var tm = $('mgTime'); if (tm) tm.textContent = '20s';
    var rs = $('mgRestart'); if (rs) rs.textContent = '重新开始';
    cancelAnimationFrame(mg.raf);
    mg.raf = requestAnimationFrame(mgLoop);
    save(); paint();
  }

  function mgSpawn() {
    var elapsed = 20 - mg.timeLeft;
    var r = Math.random();
    var it;
    if (r < 0.1) it = { type: 'bomb', emoji: '💣', val: -3 };
    else if (r < 0.24) it = { type: 'gold', emoji: '🐠', val: 3 };
    else it = { type: 'fish', emoji: '🐟', val: 1 };
    it.x = 26 + Math.random() * 268;
    it.y = -20;
    it.vy = 78 + elapsed * 3.2 + Math.random() * 40;
    it.seed = Math.random() * 100;
    it.dead = false;
    mg.items.push(it);
  }

  function mgEnd() {
    mg.ended = true; mg.active = false;
    cancelAnimationFrame(mg.raf);
    var score = mg.score;
    var bonusSec = Math.min(60, score * 0.5);
    var coins = score > 0 ? grantCoins(score * 2, bonusSec) : 0;
    var expGain = score > 0 ? grantExp(Math.round(score * 1.5), bonusSec) : 0;
    var fish = 0;
    if (score >= 25) fish = grantFish(1 + Math.floor((score - 25) / 25), 20);
    if (score >= 25) addMasteryXpRandom(Math.round(score * 0.4));
    var isBest = score > (S.bestGame || 0);
    if (isBest) S.bestGame = score;
    S.totalGames = (S.totalGames || 0) + 1;
    bump('game');
    var res = $('mgResult');
    if (res) {
      res.hidden = false;
      res.innerHTML = '本局得分 <b>' + score + '</b> 分<br>金币 +' + coins + ' · 经验 +' + expGain + (fish ? ' · 小鱼干 +' + fish : '') + (isBest && score > 0 ? '<br>🏆 新纪录！' : '');
    }
    var rs = $('mgRestart'); if (rs) rs.textContent = '再来一局';
    burst('spark', 12);
    save(); refreshCurrent();
  }

  function mgLoop(ts) {
    if (!mg.active) return;
    if (!mg.last) mg.last = ts;
    var dt = Math.min(0.05, (ts - mg.last) / 1000);
    mg.last = ts;
    if (!mg.ended) {
      mg.timeLeft -= dt;
      if (mg.timeLeft <= 0) {
        mg.timeLeft = 0;
        mgEnd();
      } else {
        mg.spawnT -= dt;
        if (mg.spawnT <= 0) {
          mg.spawnT = Math.max(0.22, 0.55 - (20 - mg.timeLeft) * 0.012);
          mgSpawn();
        }
        for (var i = mg.items.length - 1; i >= 0; i--) {
          var it = mg.items[i];
          it.y += it.vy * dt;
          it.x += Math.sin(ts / 400 + it.seed) * 15 * dt;
          if (it.y > 398 && it.y < 456 && Math.abs(it.x - mg.basketX) < 42) {
            if (it.type === 'bomb') mg.score = Math.max(0, mg.score - 3);
            else mg.score += it.val;
            mg.items.splice(i, 1);
            continue;
          }
          if (it.y > 470 || it.x < -30 || it.x > 350) mg.items.splice(i, 1);
        }
        var sc = $('mgScore'); if (sc) sc.textContent = mg.score + ' 分';
        var tm = $('mgTime'); if (tm) tm.textContent = Math.ceil(mg.timeLeft) + 's';
      }
    }
    mgDraw();
    if (mg.active && !mg.ended) mg.raf = requestAnimationFrame(mgLoop);
  }

  function mgDraw() {
    var canvas = $('mgCanvas');
    if (!canvas) return;
    var ctx = canvas.getContext('2d');
    var W = 320, H = 440;
    ctx.clearRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (var i = 0; i < mg.items.length; i++) {
      ctx.font = '27px serif';
      ctx.fillText(mg.items[i].emoji, mg.items[i].x, mg.items[i].y);
    }
    ctx.font = '36px serif';
    ctx.fillText('🧺', mg.basketX, 428);
  }

  function quarryCooldownLeft() { return Math.max(0, (S.quarryAt || 0) - Date.now()); }
  function quarryCellsInit() {
    var cells = [];
    for (var i = 0; i < 9; i++) cells.push({ type: Math.random() < 0.18 ? 'gem' : 'rock', hp: 3 });
    return cells;
  }
  function renderQuarryGrid() {
    var grid = $('quarryGrid');
    if (!grid) return;
    grid.innerHTML = quarryGame.cells.map(function (c, i) {
      var inner = c.type === 'gem' ? '💎' : (c.type === 'rock' ? '⛰️' : '');
      return '<button class="ore-cell ' + c.type + '" data-qcell="' + i + '"><span class="ore-ico">' + inner + '</span>' +
        (c.type === 'rock' ? '<span class="ore-hp">' + c.hp + '</span>' : '') + '</button>';
    }).join('');
  }
  function updateQuarryHud() {
    var t = $('quarryTime'), sc = $('quarryScore'), cb = $('quarryCombo'), btn = $('quarryStart');
    if (t) t.textContent = Math.max(0, quarryGame.timeLeft / 1000).toFixed(1);
    if (sc) sc.textContent = quarryGame.score;
    if (cb) cb.textContent = quarryGame.combo;
    if (btn && !quarryGame.active) {
      var cd = quarryCooldownLeft();
      if (cd > 0) { btn.textContent = '冷却中 ' + fmtTime(cd); btn.disabled = true; btn.classList.add('off'); }
      else if (!isUnlocked('games')) { btn.textContent = '达到 Lv.' + unlockLv('games') + ' 解锁'; btn.disabled = true; btn.classList.add('off'); }
      else if ((S.energy || 0) < 6) { btn.textContent = '精力不足（需要 6）'; btn.disabled = true; btn.classList.add('off'); }
      else { btn.textContent = '开始挖矿（-6 精力）'; btn.disabled = false; btn.classList.remove('off'); }
    }
  }
  function openQuarry() {
    if (!isUnlocked('games')) { toast('🔒 达到 Lv.' + unlockLv('games') + ' 解锁「幸运乐园」'); return; }
    quarryGame.active = false;
    clearInterval(quarryGame.timer);
    if (!quarryGame.cells || !quarryGame.cells.length) quarryGame.cells = quarryCellsInit();
    renderQuarryGrid();
    updateQuarryHud();
    var tip = $('quarryTip');
    if (tip) tip.textContent = '15 秒内敲碎矿石和宝石，连击越高得分越多；消耗 6 精力，每 3 分钟可挖一次。';
    openSheet('quarry');
  }
  function startQuarry() {
    if (!S || quarryGame.active) return;
    if (!isUnlocked('games')) { toast('达到 Lv.' + unlockLv('games') + ' 解锁'); return; }
    var cd = quarryCooldownLeft();
    if (cd > 0) { toast('矿洞冷却中，' + fmtTime(cd) + ' 后再来'); return; }
    if ((S.energy || 0) < 6) { toast('精力不足，先休息一下'); return; }
    S.energy = clamp(S.energy - 6, 0, 100);
    quarryGame.active = true;
    quarryGame.score = 0;
    quarryGame.combo = 0;
    quarryGame.lastHit = 0;
    quarryGame.lastSpawn = 0;
    quarryGame.timeLeft = 15000;
    quarryGame.cells = quarryCellsInit();
    renderQuarryGrid();
    updateQuarryHud();
    var bt = $('quarryStart'); if (bt) { bt.disabled = true; bt.classList.add('off'); bt.textContent = '挖矿中…'; }
    var tip = $('quarryTip'); if (tip) tip.textContent = '敲碎矿石和宝石，15 秒内尽量拿高分！';
    clearInterval(quarryGame.timer);
    quarryGame.timer = setInterval(function () {
      if (!quarryGame.active) return;
      quarryGame.timeLeft -= 100;
      if (quarryGame.timeLeft <= 0) { finishQuarry(); return; }
      if (Date.now() - quarryGame.lastSpawn > 400) {
        quarryGame.lastSpawn = Date.now();
        var empties = [];
        quarryGame.cells.forEach(function (c, i) { if (c.type === 'empty') empties.push(i); });
        if (empties.length) {
          var ci = pick(empties);
          quarryGame.cells[ci] = Math.random() < 0.15 ? { type: 'gem', hp: 1 } : { type: 'rock', hp: 3 };
          renderQuarryGrid();
        }
      }
      if (quarryGame.combo > 0 && Date.now() - quarryGame.lastHit > 1500) quarryGame.combo = 0;
      updateQuarryHud();
    }, 100);
  }
  function quarryHit(i) {
    if (!quarryGame.active) return;
    var c = quarryGame.cells[i];
    if (!c || c.type === 'empty') return;
    var now = Date.now();
    if (now - quarryGame.lastHit > 1500) quarryGame.combo = 0;
    quarryGame.lastHit = now;
    quarryGame.combo++;
    var base = c.type === 'gem' ? 12 : 3;
    var gain = base * (1 + Math.min(quarryGame.combo, 30) * 0.05);
    var crit = Math.random() < 0.10;
    if (crit) gain *= 2;
    gain = Math.round(gain);
    quarryGame.score += gain;
    if (c.type === 'gem') c.type = 'empty';
    else { c.hp--; if (c.hp <= 0) c.type = 'empty'; }
    renderQuarryGrid();
    updateQuarryHud();
    if (crit) floatText('暴击 +' + gain, 'up');
    sfx('click');
  }
  function finishQuarry() {
    clearInterval(quarryGame.timer);
    quarryGame.active = false;
    var base = quarryGame.score;
    if (S.upgrades.magpick) base = Math.round(base * 1.25);
    var coins = Math.max(1, Math.round(base * 0.5));
    var exp = Math.max(1, Math.round(base * 0.25));
    var bonusSec = Math.min(90, base * 0.4);
    var gotC = grantCoins(coins, bonusSec);
    var gotE = grantExp(exp, bonusSec);
    var fish = 0;
    if (quarryGame.score >= 120) fish = grantFish(1, 20);
    if (base >= 60) addMasteryXpRandom(Math.round(base * 0.25));
    S.totalQuarry = (S.totalQuarry || 0) + 1;
    if (quarryGame.score > (S.bestQuarry || 0)) S.bestQuarry = quarryGame.score;
    S.quarryAt = Date.now() + 180000;
    bump('quarry');
    var tip = $('quarryTip');
    if (tip) tip.textContent = '本次得分 ' + quarryGame.score + '：金币 +' + gotC + '，经验 +' + gotE + (fish ? '，小鱼干 +' + fish : '') + '；3 分钟后可再次挖矿。';
    toast('⛏️ 矿洞结算：得分 ' + quarryGame.score + '，金币 +' + gotC + '，经验 +' + gotE + (fish ? '，小鱼干 +' + fish : ''));
    updateQuarryHud();
    save(); refreshCurrent();
  }
  function stopQuarry() {
    clearInterval(quarryGame.timer);
    quarryGame.active = false;
  }
  function mgOpen() {
    if (!S) return;
    if (!isUnlocked('mini')) { toast('🔒 达到 Lv.' + unlockLv('mini') + ' 解锁「接小鱼」'); return; }
    if (activeAway()) { toast('猫猫探险中，回来再玩吧'); return; }
    if (S.asleep) { toast('猫咪睡着啦，先叫醒它'); return; }
    if (S.energy < 5) { toast('精力不足，先让它休息一下'); return; }
    var ov = $('minigame');
    if (ov) ov.hidden = false;
    mgStart();
  }
  function mgClose() {
    mg.active = false; mg.ended = true;
    cancelAnimationFrame(mg.raf);
    var ov = $('minigame');
    if (ov) ov.hidden = true;
    refreshCurrent(); save();
  }

  /* ---------------- 标签页 ---------------- */
  function switchTab(name) {
    if (name === 'challenge') { activeAdvSeg = 'challenge'; name = 'explore'; }
    if (name === 'shop') { activeFunSeg = 'shop'; name = 'fun'; }
    var need = TAB_UNLOCK[name];
    if (need && !isUnlocked(need)) { toast('🔒 达到 Lv.' + unlockLv(need) + ' 解锁「' + unlockDef(need).name + '」'); if (name === 'explore') activeAdvSeg = 'explore'; if (name === 'fun') activeFunSeg = 'work'; return; }
    if (name === 'explore' && activeAdvSeg === 'challenge' && !isUnlocked('challenge')) activeAdvSeg = 'explore';
    if (name === 'explore') expedPickerOpen = false;
    if (name !== 'home') closeHomeSheet();
    currentTab = name;
    document.querySelectorAll('.tab').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-tab') === name);
    });
    document.querySelectorAll('.view').forEach(function (v) {
      v.classList.toggle('active', v.id === 'view-' + name);
    });
    if (name === 'fun') renderFunTab();
    else if (name === 'explore') renderAdventureTab();
    else if (name === 'tasks') renderTasks();
    else if (name === 'cats') renderCats();
  }

  function refreshCurrent() {
    paint();
    if (currentTab === 'fun') renderFunTab();
    else if (currentTab === 'explore') renderAdventureTab();
    else if (currentTab === 'tasks') renderTasks();
    else if (currentTab === 'cats') renderCats();
  }

  /* ---------------- 主循环 ---------------- */
  function tick() {
    if (!gameStarted) return;
    var now = Date.now();
    var didCatchup = false;
    if (S && S.t && now - S.t > 120000) {
      didCatchup = true;
      var bt = { coins: S.coins, exp: S.exp, fish: S.fish, t: S.t, cats: S.cats.length, gearFound: S.gearFound || 0, autoBuys: (S.autoBuy && S.autoBuy.count) || 0, hadExped: !!S.exped, oldExpedEndAt: S.exped ? S.exped.endAt : 0 };
      quietMode = true;
      advance(now);
      var awayMsT = clamp(now - bt.t, 0, offlineCapMs());
      var repT = runOfflineAuto(bt, awayMsT, now);
      repT.awayMs = awayMsT; repT.cappedMs = now - bt.t; repT.gain = advance.lastGain || { coins: 0, exp: 0, fish: 0 }; repT.bank = advance.lastBank || null;
      var giftT = returnGiftFor(now - bt.t);
      if (giftT) { repT.gift = giftT; trackEvent('return_gift', { days: giftT.days, hours: giftT.hours, coins: giftT.coins }); }
      checkExpedEvent(now);
      var autoEvT = autoResolveExpedEvents(now);
      if (autoEvT) repT.autoEvents = autoEvT;
      checkExpedEvent(now);
      checkExped(now);
      repT.eventsPending = !!(S.exped && S.exped.pendingEvent);
      quietMode = false;
      ensureDaily();
      ensureWeekly();
      if ((!S.tutorial || S.tutorial.done) && awayMsT > 60000 && !offlineReportMuted()) setTimeout(function () { if (gameStarted) showOfflineReport(repT); }, 300);
    } else {
      advance(now);
      ensureDaily();
      ensureWeekly();
      checkExpedEvent(now);
      checkExped(now);
    }
    accrueTokens(now);
    autoManage(now);
    tickOnline();
    if (comboCount > 0 && now - comboLastAt > 2500) comboCount = 0;
    tickEvent(now);
    checkTrial();
    autoTick(now);
    autoPetTick(now);
    cloudAutoTick(now);
    challengeBlessingTick(now);
    updateWorkAffordability();
    challengeTick();
    if (currentTab === 'explore' && activeAdvSeg === 'challenge') updateChallengeHud();
    updatePricePeaks();
    paint();
    if (didCatchup) refreshCurrent();
    if (currentTab === 'fun' && activeFunSeg !== 'games' && activeFunSeg !== 'shop' && now - (tick.lastFun || 0) > 15000) {
      var ae = document.activeElement;
      if (!ae || ae.tagName !== 'SELECT') { renderFunTab(); tick.lastFun = now; }
    }
    if (currentTab === 'fun' && activeFunSeg === 'shop' && now - (tick.lastShop || 0) > 5000) { renderShop(); tick.lastShop = now; }
    if (now - (tick.lastSave || 0) > 5000) { save(); tick.lastSave = now; }
  }
  function ambient() {
    if (!gameStarted) return;
    if (Math.random() < 0.45) return;
    var line = ambientLine();
    if (line) say(line);
  }

  /* ---------------- 入口 / 存档 / 设置 / 新手引导 ---------------- */
  var THEMES = [
    { id: 'warm',  name: '暖阳', ico: '🍯' },
    { id: 'mint',  name: '薄荷', ico: '🌿' },
    { id: 'sky',   name: '晴空', ico: '☁️' },
    { id: 'peach', name: '蜜桃', ico: '🍑' }
  ];
  var DEFAULT_SET = { bgm: true, bgmVol: 45, sfx: true, sfxVol: 70, theme: 'warm', anim: 'full', autoEvents: false, autoCloud: true, offlineQuietDate: '' };
  var TUT_STEPS = [
    { ico: '🐱', title: '欢迎来到咪咪小屋', text: '这里住着一只等待你照顾的小猫，它有自己的性格和专属技能。摸一摸它、喂饱它，它会慢慢长大，陪你度过很多个悠闲的日子。', target: '' },
    { ico: '🤚', title: '摸摸猫咪', text: '点一点小屋里的猫咪就能抚摸它，不同性格会有不同反应；连续抚摸还能触发连击奖励。每只猫还有一个专属被动技能（图鉴里可查看）。', target: 'petWrap' },
    { ico: '🍚', title: '照顾五件事', text: '饱食、心情、清洁、精力会随时间下降；饿着或脏着会让健康下降，精力见底时猫猫会自己找地方睡觉。用下方按钮照顾它，健康低了就喂营养膏。', target: 'stats' },
    { ico: '🎁', title: '签到与礼盒', text: '每天签到可领 7 天循环奖励；小屋礼盒每 3 分钟攒 1 个（每天最多 10 个），离线也会累计，回来一键领取。', target: 'signBtn' },
    { ico: '🎮', title: '逐步解锁的玩法', text: '随着猫咪升级，探险、接小鱼、商店、图鉴和工坊会逐步开放；探险中的事件卡离线归来也会补发，地牢会掉落带铭文的装备。', target: '' },
    { ico: '⚙️', title: '工坊与自动化', text: '工坊可以安排店长猫自动升级、积累专精，还可以购买自动猫爪；自动喂食/陪玩/洗澡/探险和轮回法阵离线也会结算（归来时弹窗汇总）。达到 Lv.20 可转生；等级没有上限，转生后可购买「轮回起点」提高起始等级；完成 3 次转生后可开启星尘祭坛。', target: '' }
  ];

  function loadSettings() {
    var o = null;
    try { o = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null'); } catch (e) {}
    var s = {};
    for (var k in DEFAULT_SET) s[k] = (o && typeof o[k] === typeof DEFAULT_SET[k]) ? o[k] : DEFAULT_SET[k];
    return s;
  }
  function saveSettings() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(SET)); } catch (e) {}
  }
  function applySettings() {
    if (!SET) return;
    document.body.setAttribute('data-theme', SET.theme);
    document.body.classList.toggle('anim-lite', SET.anim === 'light');
    document.body.classList.toggle('anim-off', SET.anim === 'off');
    if (SET.bgm && gameStarted) startBgm(); else stopBgm();
  }

  /* 合成音效（WebAudio，无外部资源） */
  function ensureAudio() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!audioCtx) { try { audioCtx = new AC(); } catch (e) { audioCtx = null; return null; } }
    if (audioCtx.state === 'suspended') { try { audioCtx.resume(); } catch (e) {} }
    return audioCtx;
  }
  function tone(freq, dur, type, vol, delay) {
    var c = audioCtx || ensureAudio();
    if (!c || vol <= 0.0001) return;
    try {
      var t = c.currentTime + (delay || 0);
      var o = c.createOscillator(), g = c.createGain();
      o.type = type || 'sine';
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(c.destination);
      o.start(t); o.stop(t + dur + 0.04);
    } catch (e) {}
  }
  function sfx(name) {
    if (quietMode || !SET || !SET.sfx || !SET.sfxVol) return;
    if (document.hidden) return;
    var c = ensureAudio(); if (!c) return;
    var v = Math.max(0, Math.min(1, SET.sfxVol / 100)) * 0.2;
    if (name === 'pet') {
      tone(620, 0.08, 'sine', v);
      tone(820, 0.09, 'sine', v * 0.8, 0.06);
    } else if (name === 'coin') {
      tone(880, 0.07, 'sine', v);
      tone(1175, 0.11, 'sine', v * 0.8, 0.06);
    } else if (name === 'level') {
      [523.25, 659.25, 783.99, 1046.5].forEach(function (f, i) { tone(f, 0.18, 'sine', v * 0.85, i * 0.09); });
    } else if (name === 'gacha') {
      [659.25, 783.99, 987.77, 1318.5].forEach(function (f, i) { tone(f, 0.15, 'triangle', v * 0.7, i * 0.07); });
    } else {
      tone(480, 0.045, 'triangle', v * 0.6);
    }
  }
  function startBgm() {
    if (bgmTimer || !SET || !SET.bgm) return;
    var c = ensureAudio(); if (!c) return;
    var notes = [523.25, 659.25, 783.99, 659.25, 587.33, 493.88, 440, 493.88];
    bgmStep = 0;
    var step = function () {
      if (!SET || !SET.bgm || !gameStarted || document.hidden) return;
      var vol = Math.max(0, Math.min(1, SET.bgmVol / 100)) * 0.055;
      if (vol > 0.001 && audioCtx) {
        var n = notes[bgmStep % notes.length];
        tone(n, 0.46, 'sine', vol, 0);
        if (bgmStep % 4 === 0) tone(n / 2, 1.05, 'sine', vol * 0.7, 0);
      }
      bgmStep++;
    };
    bgmTimer = setInterval(step, 540);
    step();
  }
  function stopBgm() { if (bgmTimer) { clearInterval(bgmTimer); bgmTimer = null; } }

  /* 多存档 */
  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function slotSummary(i) {
    var r = readSlot(i);
    if (!r.state) return null;
    var o = r.state;
    var lv = 1;
    try { lv = levelInfo(o.exp || 0).lv; } catch (e) {}
    return {
      name: o.name || '咪咪', lv: lv, coins: o.coins || 0,
      cats: Array.isArray(o.cats) ? o.cats.length : 1,
      rebirths: o.rebirths || 0, paw: o.paw || 0, updated: o.t || 0
    };
  }
  function fmtSavedAt(ts) {
    if (!ts) return '尚未开始';
    var d = new Date(ts);
    function two(n) { return n < 10 ? '0' + n : '' + n; }
    return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + two(d.getHours()) + ':' + two(d.getMinutes());
  }
  function slotCardHtml(i) {
    var sum = slotSummary(i);
    var cur = i === activeSlot;
    if (!sum) {
      return '<div class="slot-card empty' + (cur ? ' current' : '') + '">' +
        '<div class="slot-head"><b>存档 ' + (i + 1) + '</b><span class="pill gray">空</span></div>' +
        '<div class="slot-name">✨ 开始一段新的喵生</div>' +
        '<div class="slot-meta">还没有小猫咪住进来</div>' +
        '<div class="slot-btns"><button class="btn primary small" data-enterslot="' + i + '">开始新游戏</button></div></div>';
    }
    return '<div class="slot-card' + (cur ? ' current' : '') + '">' +
      '<div class="slot-head"><b>存档 ' + (i + 1) + '</b>' + (cur ? '<span class="pill good">当前</span>' : '') + '</div>' +
      '<div class="slot-name">🐱 ' + escapeHtml(sum.name) + '<span class="pill">Lv.' + sum.lv + '</span>' +
      (sum.rebirths ? '<span class="pill">转生 ' + sum.rebirths + '</span>' : '') + '</div>' +
      '<div class="slot-meta">◉ ' + fmtNum(sum.coins) + ' · 猫咪 ' + sum.cats + '/' + CATS.length + ' · 🐾 ' + fmtNum(sum.paw) + '</div>' +
      '<div class="slot-meta">上次游玩：' + fmtSavedAt(sum.updated) + '</div>' +
      '<div class="slot-btns"><button class="btn primary small" data-enterslot="' + i + '">进入</button>' +
      '<button class="btn ghost small' + (pendingDel === i ? ' danger' : '') + '" data-delslot="' + i + '">' + (pendingDel === i ? '再点一次确认' : '删除') + '</button></div></div>';
  }
  function renderSlotLists() {
    var es = $('entrySlots');
    if (es) es.innerHTML = [0, 1, 2].map(function (i) { return slotCardHtml(i); }).join('');
    var ss = $('saveSlots');
    if (ss) ss.innerHTML = [0, 1, 2].map(function (i) { return slotCardHtml(i); }).join('');
  }
  function renderEntry() {
    document.body.classList.add('in-entry');
    var e = $('entry');
    if (e) e.hidden = false;
    renderSlotLists();
  }
  function openSheet(id) { var s = $(id); if (s) s.hidden = false; }
  function closeSheet(id) { var s = $(id); if (s) s.hidden = true; }

  function resetRuntime() {
    comboCount = 0; comboLastAt = 0; wheelResultText = ''; gachaLog = []; spinning = false;
    eventNext = 0;
    if (eventEl && eventEl.parentNode) eventEl.parentNode.removeChild(eventEl);
    eventEl = null;
    onlineSec = 0; lastPetAt = 0; lastAutoPetAt = Date.now(); lastAutoPetFxAt = 0; petCombo = 0;
    lastCloudAutoAt = 0; cloudSyncing = false; cloudNewerDetected = false; cloudConflictChecked = false; lastLocalSaveAt = 0; gearFilter = 'all';
    activeRebSeg = 'main';
    activeFunSeg = 'work';
    activeAdvSeg = 'explore';
    autoT = { feed: 0, play: 0, bath: 0, explore: 0 };
  }

  function openRenameSheet() {
    if (!S) return;
    var inp = $('renameInput');
    if (inp) inp.value = S.name;
    var hint = $('renameHint');
    if (hint) hint.textContent = '改一次名字需要花费 100 金币（当前 ◉ ' + fmtNum(S.coins) + '）。';
    openSheet('renameSheet');
  }
  function confirmRename() {
    var inp = $('renameInput');
    if (!inp) return;
    var nm = String(inp.value || '').trim().slice(0, 8);
    if (!nm) { toast('名字不能为空'); return; }
    if (nm === S.name) { toast('名字没有变化'); return; }
    var cost = 100;
    if (S.coins < cost) { toast('◉ 金币不足，改名需要 ' + cost + ' 金币'); return; }
    S.coins -= cost;
    S.name = nm;
    closeSheet('renameSheet');
    paint(); save(); say('我叫' + S.name + '！');
    toast('✏️ 改名成功，花费 ◉' + cost);
    if (!$('settings').hidden) renderSettings();
    if (currentTab === 'cats') renderCats();
  }
  var pendingStarterSlot = -1;
  var starterChoice = '';
  function openStarterPick(i) {
    pendingStarterSlot = i;
    starterChoice = '';
    var sc = $('starterConfirm'); if (sc) sc.disabled = true;
    document.querySelectorAll('#starterGrid [data-starter]').forEach(function (x) { x.classList.remove('on'); });
    openSheet('starterPick');
  }
  function createNewSlot(i, catId) {
    if (!catById(catId)) catId = 'orange';
    if (gameStarted) save();
    activeSlot = i;
    try { localStorage.setItem(ACTIVE_SLOT_KEY, String(i)); } catch (e) {}
    var st = defaultState();
    var nmEl = document.getElementById('starterName');
    var nm = nmEl ? String(nmEl.value || '').trim().slice(0, 8) : '';
    st.name = nm || '咪咪';
    st.cats = [catId];
    st.activeCat = catId;
    st.affinity = {};
    st.affinity[catId] = 0;
    st.personalities = {};
    st.personalities[catId] = pick(PERSONALITIES).id;
    st.t = Date.now();
    try { localStorage.setItem(SLOT_KEYS[i], JSON.stringify(st)); localStorage.removeItem(SLOT_BAK_KEYS[i]); } catch (e) {}
    pendingStarterSlot = -1;
    starterChoice = '';
    closeSheet('starterPick');
    enterSlot(i);
  }
  function enterSlot(i) {
    var rr = readSlot(i);
    var fresh = !rr.state;
    activeSlot = i;
    try { localStorage.setItem(ACTIVE_SLOT_KEY, String(i)); } catch (e) {}
    S = fresh ? defaultState() : rr.state;
    if (!fresh && rr.recovered) {
      try { localStorage.setItem(SLOT_KEYS[i], JSON.stringify(S)); } catch (e) {}
      setTimeout(function () { toast('🛟 主存档损坏，已从最近备份恢复'); }, 800);
    }
    resetRuntime();
    ensureDaily();
    ensureWeekly();
    applyLevelUnlocks(levelInfo(S.exp).lv, false);
    var now0 = Date.now();
    var before = {
      coins: S.coins, exp: S.exp, fish: S.fish, t: S.t,
      cats: S.cats.length, gearFound: S.gearFound || 0, autoBuys: (S.autoBuy && S.autoBuy.count) || 0,
      hadExped: !!S.exped, oldExpedEndAt: S.exped ? S.exped.endAt : 0
    };
    quietMode = true;
    var away = advance(now0);
    var awayMs = clamp(now0 - before.t, 0, offlineCapMs());
    var report = null;
    if (!fresh && away > 0) {
      report = runOfflineAuto(before, awayMs, now0);
      report.awayMs = awayMs;
      report.cappedMs = now0 - before.t;
      report.gain = advance.lastGain || { coins: 0, exp: 0, fish: 0 };
      report.bank = advance.lastBank || null;
      report.before = before;
      var gift0 = returnGiftFor(now0 - before.t);
      if (gift0) { report.gift = gift0; trackEvent('return_gift', { days: gift0.days, hours: gift0.hours, coins: gift0.coins }); }
    }
    checkExpedEvent(now0);
    var autoEv0 = autoResolveExpedEvents(now0);
    if (report && autoEv0) report.autoEvents = autoEv0;
    checkExpedEvent(now0);
    checkExped(now0);
    tickOnline();
    if (report) report.eventsPending = !!(S.exped && S.exped.pendingEvent);
    quietMode = false;
    offlineReportData = (!fresh && away > 0.02) ? report : null;
    S.t = Date.now();
    gameStarted = true;
    trackEvent('session_start', { version: GAME_VERSION, host_tap: tapHost() ? 1 : 0, policy: S.policy || 'balance' });
    var e = $('entry'); if (e) e.hidden = true;
    document.body.classList.remove('in-entry');
    stopQuarry(); closeSheet('settings'); closeSheet('ioSheet'); closeSheet('saveSheet'); closeSheet('renameSheet'); closeSheet('starterPick'); closeSheet('quarry');
    if (S.asleep) el.stage.classList.add('night'); else el.stage.classList.remove('night');
    sleeping = !!S.asleep;
    switchTab('home');
    paint();
    save();
    applySettings();
    ensureAudio();
    if (fresh || !S.tutorial || !S.tutorial.done) showTutorial(true);
    else { hideTutorial(); maybeBackupReminder(); }
    if (offlineReportData && !fresh) {
      var rpt = offlineReportData;
      offlineReportData = null;
      if (!offlineReportMuted()) setTimeout(function () { if (gameStarted && S && (!S.tutorial || S.tutorial.done)) showOfflineReport(rpt); }, 900);
    }
  }

  function backToEntry() {
    if (gameStarted) save();
    gameStarted = false;
    stopQuarry(); closeSheet('settings'); closeSheet('ioSheet'); closeSheet('saveSheet'); closeSheet('renameSheet'); closeSheet('starterPick'); closeSheet('quarry');
    hideTutorial();
    stopBgm();
    renderEntry();
  }

  function deleteSlot(i) {
    try { localStorage.removeItem(SLOT_KEYS[i]); localStorage.removeItem(SLOT_BAK_KEYS[i]); } catch (e) {}
    pendingDel = -1;
    if (i === activeSlot) {
      activeSlot = -1;
      try { localStorage.removeItem(ACTIVE_SLOT_KEY); } catch (e) {}
      gameStarted = false;
      stopBgm();
      stopQuarry(); closeSheet('settings'); closeSheet('ioSheet'); closeSheet('saveSheet'); closeSheet('renameSheet'); closeSheet('starterPick'); closeSheet('quarry');
      hideTutorial();
      S = defaultState();
      renderEntry();
    } else {
      renderSlotLists();
    }
    toast('🗑️ 已删除存档 ' + (i + 1));
  }

  /* 设置面板 */
  function renderSettings() {
    var b = $('setBody');
    if (!b || !SET) return;
    var h = '';
    var usedSlots = 0;
    for (var si = 0; si < SLOT_KEYS.length; si++) if (slotSummary(si)) usedSlots++;
    var lastBack = (gameStarted && S) ? (S.lastBackupAt || 0) : 0;
    var backTxt = !lastBack ? '尚未导出备份' : (Date.now() - lastBack < 86400000 ? '今天' : Math.floor((Date.now() - lastBack) / 86400000) + ' 天前');
    h += '<div class="set-sec"><div class="set-title">🗂️ 存档管理</div>' +
      '<div class="set-line"><span>已用 ' + usedSlots + '/' + SLOT_KEYS.length + ' 个存档位</span><button type="button" class="btn ghost small" id="setOpenSaves">打开存档管理</button></div>' +
      '<div class="fun-row wrap" style="margin-top:4px"><button type="button" class="btn ghost small" id="setSnapSave">📸 保存本地快照</button><button type="button" class="btn ghost small" id="setSnapRestore">↩️ 恢复本地快照</button></div>' +
      '<div class="mini-note">切换、删除、备份与导入导出都在单独的存档管理入口里。</div>' +
      '<div class="mini-note">上次导出备份：' + backTxt + ' · 建议每周导出一次。</div>' +
      ((gameStarted && cloudSaveAvailable()) ? '<div class="set-line"><span>自动云同步</span><button type="button" class="switch' + (SET.autoCloud !== false ? ' on' : '') + '" data-toggle="autoCloud" aria-label="自动云同步开关"><i></i></button></div>' +
        '<div class="fun-row wrap" style="margin-top:4px"><button type="button" class="btn ghost small" id="setCloudUp">☁️ 上传云存档</button><button type="button" class="btn ghost small" id="setCloudDown">☁️ 从云端恢复</button></div>' +
        '<div class="mini-note">' + (lastCloudStatusText ? '云存档状态：' + lastCloudStatusText + ' · ' : '') + '使用 TapTap 云存档（单档 ≤10MB，每分钟最多上传 1 次）；云端较新时会提示手动恢复，不会自动覆盖。</div>' : '<div class="mini-note">当前环境不支持 TapTap 云存档；普通浏览器保持本地存档。</div>') +
      '</div>';

    if (gameStarted) {
      h += '<div class="set-sec"><div class="set-title">🐱 我的猫咪</div>' +
        '<div class="set-line"><span>当前名字：' + escapeHtml(S.name) + '</span><button type="button" class="btn ghost small" id="setRename">✏️ 改名（◉ 100）</button></div>' +
        '<div class="mini-note">改名也可以在首页双击猫咪名字触发。</div></div>';
    }

    h += '<div class="set-sec"><div class="set-title">🔊 声音</div>' +
      '<div class="set-line"><span>背景音乐</span><button type="button" class="switch' + (SET.bgm ? ' on' : '') + '" data-toggle="bgm" aria-label="背景音乐开关"><i></i></button></div>' +
      '<div class="set-line sub"><span>音乐音量</span><input type="range" class="range" id="setBgmVol" min="0" max="100" value="' + SET.bgmVol + '" /></div>' +
      '<div class="set-line"><span>音效</span><button type="button" class="switch' + (SET.sfx ? ' on' : '') + '" data-toggle="sfx" aria-label="音效开关"><i></i></button></div>' +
      '<div class="set-line sub"><span>音效音量</span><input type="range" class="range" id="setSfxVol" min="0" max="100" value="' + SET.sfxVol + '" /></div></div>';

    h += '<div class="set-sec"><div class="set-title">🎨 界面样式</div><div class="theme-grid">' +
      THEMES.map(function (t) {
        return '<button class="theme-btn' + (SET.theme === t.id ? ' on' : '') + '" data-settheme="' + t.id + '"><span class="theme-dot theme-' + t.id + '"></span>' + t.ico + ' ' + t.name + '</button>';
      }).join('') + '</div></div>';

    h += '<div class="set-sec"><div class="set-title">🎞️ 动画效果</div><div class="seg small">' +
      [['full', '完整'], ['light', '精简'], ['off', '关闭']].map(function (a) {
        return '<button class="seg-btn' + (SET.anim === a[0] ? ' active' : '') + '" data-setanim="' + a[0] + '">' + a[1] + '</button>';
      }).join('') + '</div><div class="mini-note">精简：暂停小屋装饰动画；关闭：关闭粒子、漂浮与过渡特效，更省电。</div></div>';

    h += '<div class="set-sec"><div class="set-title">💬 玩家反馈</div><div class="fun-row wrap"><button class="btn ghost small" id="setFeedback">打开反馈与诊断</button></div><div class="mini-note">可复制版本、进度和最近事件，方便反馈问题。</div></div>';
    h += '<div class="set-sec"><div class="set-title">🌙 离线与探险</div>' +
      '<div class="set-line"><span>离线时自动处理探险事件</span><button type="button" class="switch' + (SET.autoEvents ? ' on' : '') + '" data-toggle="autoEvents" aria-label="自动处理探险事件开关"><i></i></button></div>' +
      '<div class="mini-note">开启后会为离线积压的事件卡自动选择稳妥选项；手动探险仍可自己选择。' + (SET.offlineQuietDate === dayKey(0) ? ' 今日离线报告已静音。' : '') + '</div></div>' +
      '<div class="set-sec"><div class="set-title">📜 版本更新日志</div>' +
      '<div class="fun-row wrap"><button class="btn ghost small" id="setVersionLog">查看版本更新日志</button></div>' +
      '<div class="mini-note">当前版本 ' + GAME_VERSION + ' · 已收录 v1.0 到 ' + GAME_VERSION + ' 的更新记录</div></div>';

    if (gameStarted) {
      h += '<div class="set-sec"><div class="set-title">📖 帮助</div><div class="fun-row wrap">' +
        '<button class="btn ghost small" id="setTut">重新观看新手指引</button></div>' +
        '<div class="mini-note">咪咪小屋 ' + GAME_VERSION + ' · 存档保存在本机浏览器并自动保留最近备份，建议定期导出</div></div>';
    }
    b.innerHTML = h;
    var bv = $('setBgmVol');
    if (bv) bv.addEventListener('input', function () { SET.bgmVol = parseInt(bv.value, 10) || 0; saveSettings(); });
    var sv = $('setSfxVol');
    if (sv) sv.addEventListener('input', function () { SET.sfxVol = parseInt(sv.value, 10) || 0; saveSettings(); });
  }
  function renderSaveSheet() {
    var list = $('saveSlots');
    if (!list) return;
    list.innerHTML = [0, 1, 2].map(function (i) { return slotCardHtml(i); }).join('');
    var exp = $('saveExport'), imp = $('saveImport'), back = $('saveBackEntry');
    if (exp) exp.hidden = !gameStarted;
    if (imp) imp.hidden = false;
    if (back) back.hidden = !gameStarted;
  }
  function openSaveSheet() {
    renderSaveSheet();
    openSheet('saveSheet');
  }
  function openSettings() {
    renderSettings();
    openSheet('settings');
  }

  /* 导入 / 导出 */
  function importTargetSlot() {
    if (activeSlot >= 0) return activeSlot;
    for (var i = 0; i < SLOT_KEYS.length; i++) if (!slotSummary(i)) return i;
    return 0;
  }
  function ensureIoControls() {
    var sheet = $('ioSheet');
    if (!sheet) return null;
    var sel = $('ioTargetSel');
    if (!sel) {
      var panel = sheet.querySelector('.sheet-panel') || sheet;
      var wrap = document.createElement('div');
      wrap.className = 'fun-row';
      wrap.style.margin = '6px 0';
      wrap.innerHTML = '<span class="mini-note">写入存档：</span>';
      sel = document.createElement('select');
      sel.id = 'ioTargetSel';
      sel.className = 'mgr-select';
      for (var i = 0; i < SLOT_KEYS.length; i++) {
        var opt = document.createElement('option');
        opt.value = String(i);
        opt.textContent = '存档 ' + (i + 1) + (slotSummary(i) ? '（已有内容）' : '（空）');
        sel.appendChild(opt);
      }
      sel.addEventListener('change', function () { ioTarget = parseInt(sel.value, 10) || 0; });
      wrap.appendChild(sel);
      var ref = $('ioText');
      if (ref && ref.parentNode) ref.parentNode.insertBefore(wrap, ref); else panel.insertBefore(wrap, panel.firstChild);
    }
    return sel;
  }
  function openIo(mode) {
    ioMode = mode;
    ioTarget = importTargetSlot();
    var t = $('ioTitle'), hint = $('ioHint'), ta = $('ioText');
    var imp = $('ioImport'), pick = $('ioPick');
    if (mode === 'export') {
      if (!gameStarted) { toast('请先进入一个存档再导出'); return; }
      save();
      if (t) t.textContent = '📤 导出存档 ' + (activeSlot + 1);
      if (hint) hint.textContent = '复制下面的存档码保存好，或下载成 JSON 文件。在新设备上导入即可恢复这段喵生。';
      if (ta) ta.value = JSON.stringify(S);
      if (imp) imp.hidden = true;
      if (pick) pick.hidden = true;
    } else {
      if (t) t.textContent = '📥 导入存档';
      if (hint) hint.textContent = '粘贴之前导出的存档码，或选择存档文件；可在下方选择写入哪个存档位，已有内容的存档位会再要求确认。';
      if (ta) ta.value = '';
      if (imp) imp.hidden = false;
      if (pick) pick.hidden = false;
    }
    var sel = ensureIoControls();
    if (sel) {
      sel.value = String(ioTarget);
      if (sel.parentNode) sel.parentNode.style.display = mode === 'import' ? '' : 'none';
    }
    openSheet('ioSheet');
  }
  function doImportText() {
    var ta = $('ioText');
    var txt = ta ? (ta.value || '').trim() : '';
    if (!txt) { toast('请先粘贴存档码'); return; }
    var o;
    try { o = JSON.parse(txt); } catch (e) { toast('❌ 存档格式不正确'); return; }
    var st = normalizeSave(o);
    if (!st) { toast('❌ 这不是有效的咪咪小屋存档'); return; }
    var target = ioTarget >= 0 ? ioTarget : 0;
    if (slotSummary(target) !== null) {
      var nowI = Date.now();
      if (nowI > pendingImportUntil) {
        pendingImportUntil = nowI + 4000;
        toast('⚠️ 存档 ' + (target + 1) + ' 已有内容，再点一次确认覆盖');
        return;
      }
      pendingImportUntil = 0;
    }
    try {
      if (gameStarted && target !== activeSlot) save();
      var oldRaw = localStorage.getItem(SLOT_KEYS[target]);
      if (oldRaw) localStorage.setItem(SLOT_BAK_KEYS[target], oldRaw);
      localStorage.setItem(SLOT_KEYS[target], JSON.stringify(st));
    } catch (e) { toast('❌ 浏览器存储不可用'); return; }
    closeSheet('ioSheet');
    closeSheet('settings');
    closeSheet('saveSheet');
    enterSlot(target);
    toast('✅ 已导入到存档 ' + (target + 1));
  }
  function handleImportFile(file) {
    if (!file) return;
    var fr = new FileReader();
    fr.onload = function () {
      var ta = $('ioText');
      var txt = String(fr.result || '');
      var hint = $('ioHint');
      if (ta) ta.value = txt;
      var preview = null;
      try { var parsed = JSON.parse(txt); var norm = normalizeSave(parsed); if (norm) preview = 'Lv.' + levelInfo(norm.exp).lv + ' · 爪印 ' + (norm.paw || 0) + ' · 猫咪 ' + norm.cats.length + '/13'; } catch (e) {}
      if (hint && preview) hint.textContent = '文件预览：' + preview + '。确认无误后点击「导入此存档」。';
      toast(preview ? '已读取文件：' + preview : '已读取文件，点击「导入此存档」确认');
    };
    fr.onerror = function () { toast('❌ 文件读取失败'); };
    fr.readAsText(file);
  }
  function copyText(txt) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(function () { toast('📋 已复制到剪贴板'); }, function () { copyFallback(txt); });
      return;
    }
    copyFallback(txt);
  }
  function copyFallback(txt) {
    var ta = $('ioText');
    if (!ta) return;
    ta.focus(); ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) {}
    toast(ok ? '📋 已复制到剪贴板' : '请长按文本框手动复制');
  }
  function downloadText(txt) {
    if (window.MiaowuNative && window.MiaowuNative.saveText) {
      try {
        window.MiaowuNative.saveText('meow-house-save-' + (ioTarget + 1) + '.json', txt);
        toast('📁 已保存到手机的文档目录');
        return;
      } catch (e) {}
    }
    try {
      var blob = new Blob([txt], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = 'meow-house-save-' + (ioTarget + 1) + '.json';
      document.body.appendChild(a); a.click();
      setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 120);
      toast('📁 已开始下载存档文件');
    } catch (e) { toast('❌ 下载失败，请改用复制'); }
  }

  /* 新手指引 */
  function showTutorial(reset) {
    if (!S) return;
    if (!S.tutorial || typeof S.tutorial !== 'object') S.tutorial = { done: false, step: 0 };
    if (reset) { S.tutorial.done = false; S.tutorial.step = 0; }
    if (S.tutorial.done) { hideTutorial(); return; }
    tutStep = clamp(parseInt(S.tutorial.step, 10) || 0, 0, TUT_STEPS.length - 1);
    if (gameStarted) switchTab('home');
    var mask = $('tutorial');
    if (mask) mask.hidden = false;
    renderTut();
  }
  function renderTut() {
    var st = TUT_STEPS[tutStep];
    if (!st) return;
    var ico = $('tutIco'), title = $('tutTitle'), text = $('tutText'), dots = $('tutDots'), next = $('tutNext');
    if (ico) ico.textContent = st.ico;
    if (title) title.textContent = st.title;
    if (text) text.textContent = st.text;
    if (dots) dots.innerHTML = TUT_STEPS.map(function (_, i) { return '<i' + (i === tutStep ? ' class="on"' : '') + '></i>'; }).join('');
    if (next) next.textContent = tutStep >= TUT_STEPS.length - 1 ? '开始游戏' : '下一步';
    highlightTut(st.target);
  }
  function highlightTut(id) {
    var sp = $('tutSpot');
    if (!sp) return;
    if (!id) { sp.hidden = true; return; }
    if (currentTab !== 'home') switchTab('home');
    var target = $(id);
    if (!target) { sp.hidden = true; return; }
    var r = target.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) { sp.hidden = true; return; }
    sp.hidden = false;
    sp.style.left = Math.max(4, r.left - 6) + 'px';
    sp.style.top = Math.max(4, r.top - 6) + 'px';
    sp.style.width = (r.width + 12) + 'px';
    sp.style.height = (r.height + 12) + 'px';
  }
  function tutGoNext() {
    if (tutStep >= TUT_STEPS.length - 1) { endTutorial(); return; }
    tutStep++;
    if (S.tutorial) { S.tutorial.step = tutStep; S.tutorial.done = false; }
    renderTut();
    save();
  }
  function endTutorial() {
    if (S && S.tutorial) S.tutorial.done = true;
    trackOnce('tutorial', 'tutorial_done', { step: (S && S.tutorial) ? S.tutorial.step : 0 });
    trackEvent('tutorial_done', { step: (S && S.tutorial) ? S.tutorial.step : 0 });
    hideTutorial();
    save();
  }
  function hideTutorial() {
    var m = $('tutorial'); if (m) m.hidden = true;
    var sp = $('tutSpot'); if (sp) sp.hidden = true;
  }

  /* ---------------- 签到日历 / 离线报告 / 引导增强 ---------------- */
  function ensureSignSheet() {
    var sheet = $('signSheet');
    if (sheet) return sheet;
    sheet = document.createElement('div');
    sheet.className = 'overlay sheet';
    sheet.id = 'signSheet';
    sheet.hidden = true;
    sheet.innerHTML = '<div class="sheet-panel"><div class="sheet-head"><b>📅 每日签到</b><button class="btn ghost small" id="signClose">关闭</button></div>' +
      '<div id="signBody" class="sign-grid"></div>' +
      '<div class="fun-row" style="margin-top:8px"><button class="btn primary" id="signClaim">签到领取</button></div>' +
      '<div class="mini-note">连续签到 7 天为一个循环，第 7 天奖励最丰厚；断签后从第 1 天开始。</div></div>';
    document.body.appendChild(sheet);
    sheet.addEventListener('click', function (e) { if (e.target === sheet) sheet.hidden = true; });
    $('signClose').addEventListener('click', function () { sheet.hidden = true; });
    $('signClaim').addEventListener('click', function () { signIn(); });
    return sheet;
  }
  function renderSignSheet() {
    var body = $('signBody');
    if (!body) return;
    var today = dayKey(0);
    var signed = S.lastSign === today;
    var idx = signed ? signRewardIndex(S.streak) : signRewardIndex((S.lastSign === dayKey(-1)) ? S.streak + 1 : 1);
    body.innerHTML = SIGN_REWARDS.map(function (rw, i) {
      var cls = 'sign-day' + (i === idx ? (signed ? ' done' : ' today') : '');
      return '<div class="' + cls + '"><b>第 ' + (i + 1) + ' 天</b><span>◉ ' + rw.coins + '</span><span>✨ ' + rw.exp + '</span>' + (rw.fish ? '<span>🐟 ' + rw.fish + '</span>' : '') + '</div>';
    }).join('');
    var btn = $('signClaim');
    if (btn) { btn.disabled = signed; btn.classList.toggle('off', signed); btn.textContent = signed ? '今天已签到' : '签到领取'; }
  }
  function openSignSheet() {
    var sh = ensureSignSheet();
    renderSignSheet();
    sh.hidden = false;
  }
  function ensureOfflineSheet() {
    var sheet = $('offlineSheet');
    if (sheet) return sheet;
    sheet = document.createElement('div');
    sheet.className = 'overlay sheet';
    sheet.id = 'offlineSheet';
    sheet.hidden = true;
    sheet.innerHTML = '<div class="sheet-panel"><div class="sheet-head"><b>🌙 欢迎回来</b><button class="btn ghost small" id="offlineClose">知道了</button></div>' +
      '<div id="offlineBody"></div><div class="fun-row wrap" style="margin-top:6px"><button class="btn ghost small" id="offlineQuiet">今天不再自动弹出</button></div></div>';
    document.body.appendChild(sheet);
    sheet.addEventListener('click', function (e) { if (e.target === sheet) sheet.hidden = true; });
    $('offlineClose').addEventListener('click', function () { sheet.hidden = true; });
    var oq = $('offlineQuiet');
    if (oq) oq.addEventListener('click', function () { SET.offlineQuietDate = dayKey(0); saveSettings(); sheet.hidden = true; toast('今天不再自动弹出离线报告'); });
    return sheet;
  }
  function showOfflineReport(r) {
    if (!r) return;
    maybeAddDiary(r.awayMs || 0);
    trackEvent('offline_report_shown', { away_min: Math.round((r.awayMs || 0) / 60000), coins: (r.gain && r.gain.coins) || 0, bank_sec: r.bank ? (r.bank.sec || 0) : 0, has_gift: r.gift ? 1 : 0, auto_events: r.autoEvents || 0 });
    var sheet = ensureOfflineSheet();
    var gain = r.gain || { coins: 0, exp: 0, fish: 0 };
    var care = r.care || { feed: 0, play: 0, bath: 0 };
    var lines = [];
    lines.push('<div class="fun-card"><div class="row-title">💤 离开 ' + fmtTime(r.awayMs || 0) + '</div>');
    if (r.cappedMs && r.cappedMs > (r.awayMs || 0) + 60000) lines.push('<div class="mini-note">⏳ 离线上限 ' + (offlineCapMs() / 3600000).toFixed(1) + ' 小时；超出时间按 ' + Math.round(OFFLINE_BANK_RATE * 100) + '% 进入离线银行（最多额外 ' + (OFFLINE_BANK_MAX / 86400000) + ' 天）</div>');
    lines.push('<div class="mini-note">工坊产出：◉' + fmtNum(gain.coins || 0) + ' · ✨' + fmtNum(gain.exp || 0) + ' · 🐟' + fmtNum(gain.fish || 0) + '</div>');
    if (r.bank && (r.bank.sec > 0 || r.bank.coins || r.bank.exp || r.bank.fish)) lines.push('<div class="mini-note">🏦 离线银行：额外 ' + fmtTime(r.bank.sec || 0) + ' 按 ' + Math.round(OFFLINE_BANK_RATE * 100) + '% 结算 → ◉' + fmtNum(r.bank.coins || 0) + ' · ✨' + fmtNum(r.bank.exp || 0) + ' · 🐟' + fmtNum(r.bank.fish || 0) + '</div>');
    if (care.feed || care.play || care.bath) lines.push('<div class="mini-note">自动照料：喂食 ' + care.feed + ' 次 · 陪玩 ' + care.play + ' 次 · 洗澡 ' + care.bath + ' 次</div>');
    if (r.autoPets) lines.push('<div class="mini-note">🤖 自动猫爪抚摸：' + r.autoPets + ' 次</div>');
    if (r.managerBuys) lines.push('<div class="mini-note">店长自动升级：' + r.managerBuys + ' 次</div>');
    if (r.autoExploreRuns) lines.push('<div class="mini-note">自动探险完成：' + r.autoExploreRuns + ' 次' + (r.catsGained ? ' · 新猫咪 +' + r.catsGained : '') + (r.gearGained ? ' · 装备 +' + r.gearGained : '') + '</div>');
    if (r.autoRebirth) lines.push('<div class="mini-note">🔄 轮回法阵已自动转生 1 次</div>');
    if (r.autoEvents) lines.push('<div class="mini-note">🧭 离线时自动处理事件卡：' + r.autoEvents + ' 次</div>');
    if (r.gift) lines.push('<div class="mini-note">🎁 回归补给：离开 ' + r.gift.days + ' 天，额外获得 ' + r.gift.hours + ' 小时产量 → ◉' + fmtNum(r.gift.coins || 0) + ' · ✨' + fmtNum(r.gift.exp || 0) + ' · 🐟' + fmtNum(r.gift.fish || 0) + '</div>');
    if (r.eventsPending || (S.exped && S.exped.pendingEvent)) lines.push('<div class="mini-note">🧭 探险有事件卡等你处理，去「探险」看看吧</div>');
    if (typeof S.asleep !== 'undefined' && S.asleep) lines.push('<div class="mini-note">💤 猫猫还在睡觉，醒来精力就满了</div>');
    var w = worst();
    lines.push('<div class="mini-note">猫猫状态：最低 ' + ({ sat: '饱食', clean: '清洁', energy: '精力', mood: '心情', health: '健康' }[w[0]] || '') + ' ' + Math.round(w[1]) + '%' + (w[1] < 30 ? '，记得照顾一下它～' : '') + '</div>');
    lines.push('</div>');
    $('offlineBody').innerHTML = lines.join('');
    sheet.hidden = false;
  }
  function ensureVersionSheet() {
    var sheet = $('versionSheet');
    if (sheet) return sheet;
    sheet = document.createElement('div');
    sheet.className = 'overlay sheet';
    sheet.id = 'versionSheet';
    sheet.hidden = true;
    sheet.innerHTML = '<div class="sheet-panel"><div class="sheet-head"><b>📜 版本更新日志</b><button class="btn ghost small" id="versionClose">关闭</button></div>' +
      '<div id="versionBody" class="sheet-body"></div></div>';
    document.body.appendChild(sheet);
    sheet.addEventListener('click', function (e) { if (e.target === sheet) sheet.hidden = true; });
    $('versionClose').addEventListener('click', function () { sheet.hidden = true; });
    return sheet;
  }
  function renderVersionLog() {
    var body = $('versionBody');
    if (!body) return;
    body.innerHTML = VERSION_LOG.map(function (v) {
      var isCur = v.version === GAME_VERSION;
      return '<div class="fun-card" style="gap:4px"><div class="row-title">' + v.version + ' <span class="pill">' + v.date + '</span>' + (isCur ? ' <span class="pill good">当前</span>' : '') + '</div>' +
        '<div class="mini-note" style="font-weight:800;color:var(--ink)">' + v.title + '</div>' +
        '<div class="mini-note" style="line-height:1.75">' + v.changes.map(function (t) { return '• ' + t; }).join('<br>') + '</div></div>';
    }).join('');
  }
  function openVersionLog() {
    ensureVersionSheet();
    renderVersionLog();
    $('versionSheet').hidden = false;
  }

  /* ---------------- 启动 ---------------- */
  function boot() {
    cacheDom();
    SET = loadSettings();
    applySettings();
    acquireTabLock(false);
    initAnalytics();
    var savedSlot = -1;
    try { savedSlot = parseInt(localStorage.getItem(ACTIVE_SLOT_KEY), 10); } catch (e) {}
    activeSlot = (savedSlot >= 0 && savedSlot < SLOT_KEYS.length) ? savedSlot : -1;
    S = load();
    ensureDaily();
    if (S.asleep) el.stage.classList.add('night');
    sleeping = !!S.asleep;

    // 事件绑定
    el.pet.addEventListener('click', pet);
    el.petWrap.addEventListener('click', function (e) { if (e.target === el.petWrap) pet(); });
    if (el.decoLayer) {
      el.decoLayer.addEventListener('click', function (e) {
        if (Date.now() < suppressDecoClickUntil) { e.preventDefault(); e.stopPropagation(); return; }
        var t = e.target.closest ? e.target.closest('[data-deco]') : null;
        if (t) { e.stopPropagation(); decoInteract(t.getAttribute('data-deco'), t); }
      });
      el.decoLayer.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        var t = e.target.closest ? e.target.closest('[data-deco]') : null;
        if (t) { e.preventDefault(); decoInteract(t.getAttribute('data-deco'), t); }
      });
      el.decoLayer.addEventListener('pointerdown', function (e) {
        var node = e.target.closest ? e.target.closest('.deco-item') : null;
        if (!node) return;
        var id = node.getAttribute('data-deco');
        var startX = e.clientX, startY = e.clientY;
        var timer = null, dragging = false, moved = false, lastX = 0, lastY = 0;
        timer = setTimeout(function () {
          // 长按后进入拖动；此时不触发点击互动
          dragging = true;
          node.classList.add('dragging');
        }, 320);
        function onMove(ev) {
          if (!dragging) {
            if (Math.abs(ev.clientX - startX) > 8 || Math.abs(ev.clientY - startY) > 8) { clearTimeout(timer); }
            return;
          }
          moved = true;
          ev.preventDefault();
          var rect = el.decoLayer.getBoundingClientRect();
          if (!rect.width || !rect.height) return;
          var x = clamp((ev.clientX - rect.left) / rect.width * 100, 2, 94);
          var y = clamp((ev.clientY - rect.top) / rect.height * 100, 2, 90);
          lastX = x; lastY = y;
          node.style.left = x + '%';
          node.style.top = y + '%';
          node.style.right = 'auto';
          node.style.bottom = 'auto';
        }
        function onUp() {
          clearTimeout(timer);
          document.removeEventListener('pointermove', onMove);
          document.removeEventListener('pointerup', onUp);
          document.removeEventListener('pointercancel', onUp);
          node.classList.remove('dragging');
          if (dragging && moved) {
            if (!S.decoPos || typeof S.decoPos !== 'object') S.decoPos = {};
            S.decoPos[id] = { x: Math.round(lastX * 10) / 10, y: Math.round(lastY * 10) / 10 };
            suppressDecoClickUntil = Date.now() + 500;
            save();
            var dd = decoById(id);
            toast('已移动装饰：' + (dd ? dd.name : id));
          }
          dragging = false;
        }
        document.addEventListener('pointermove', onMove, { passive: false });
        document.addEventListener('pointerup', onUp);
        document.addEventListener('pointercancel', onUp);
      });
    }
    el.signBtn.addEventListener('click', openSignSheet);
    el.signBtn.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openSignSheet(); } });
    el.miniBtn.addEventListener('click', mgOpen);
    el.onlineBtn.addEventListener('click', claimOnline);
    document.querySelectorAll('.act, .room-act').forEach(function (b) {
      b.addEventListener('click', function () {
        var a = b.getAttribute('data-act');
        if (ACTIONS[a]) { ACTIONS[a](); save(); refreshCurrent(); }
      });
    });
    document.querySelectorAll('#homeHud [data-homesheet], #homeDrawerBtn[data-homesheet]').forEach(function (b) {
      b.addEventListener('click', function (e) { e.preventDefault(); openHomeSheet(b.getAttribute('data-homesheet')); });
    });
    var homeSheetEl = $('homeSheet');
    if (homeSheetEl) homeSheetEl.addEventListener('click', function (e) {
      if (!e.target.closest) return;
      var closeBtn = e.target.closest('[data-closehome]');
      if (closeBtn) { closeHomeSheet(); return; }
      var tabBtn = e.target.closest('#homeSheetTabs [data-homesheet]');
      if (tabBtn) openHomeSheet(tabBtn.getAttribute('data-homesheet'));
    });

    // 标签页
    document.querySelectorAll('.tab').forEach(function (b) {
      b.addEventListener('click', function () {
        var tabName = b.getAttribute('data-tab');
        switchTab(tabName);
        if (tabName === 'tasks') setTimeout(jumpToClaimable, 0);
      });
    });
    var nsBtn = $('nextStep');
    if (nsBtn) nsBtn.addEventListener('click', function () {
      var ns = nextStepAdvice();
      closeHomeSheet();
      if (ns.target === 'rebirth') { activeFunSeg = 'rebirth'; switchTab('fun'); }
      else if (ns.target === 'work') { activeFunSeg = 'work'; switchTab('fun'); }
      else if (ns.target === 'challenge') { switchTab('challenge'); }
      else if (ns.target === 'explore') { activeAdvSeg = 'explore'; switchTab('explore'); }
      else switchTab(ns.target || 'home');
    });

    // 任务/商店分段
    var taskSeg = $('taskSeg');
    if (taskSeg) taskSeg.addEventListener('click', function (e) {
      var b = e.target.closest('.seg-btn');
      if (!b) return;
      var seg = b.getAttribute('data-seg');
      taskSeg.querySelectorAll('.seg-btn').forEach(function (x) { x.classList.toggle('active', x === b); });
      $('dailyList').hidden = seg !== 'daily';
      $('achList').hidden = seg !== 'ach';
    });
    var catSeg = $('catSeg');
    if (catSeg) catSeg.addEventListener('click', function (e) {
      var b = e.target.closest('.seg-btn');
      if (!b || !b.getAttribute('data-catseg')) return;
      catSeg.querySelectorAll('.seg-btn').forEach(function (x) { x.classList.toggle('active', x === b); });
      syncCatSeg();
    });
    var shopSeg = $('shopSeg');
    if (shopSeg) shopSeg.addEventListener('click', function (e) {
      var b = e.target.closest('.seg-btn');
      if (!b) return;
      var seg = b.getAttribute('data-seg');
      shopSeg.querySelectorAll('.seg-btn').forEach(function (x) { x.classList.toggle('active', x === b); });
      $('shopList').hidden = seg !== 'upgrade';
      $('decoList').hidden = seg !== 'deco';
    });

    var advSeg = $('advSeg');
    if (advSeg) advSeg.addEventListener('click', function (e) {
      var b = e.target.closest('.seg-btn');
      if (!b) return;
      var seg = b.getAttribute('data-advseg') || 'explore';
      if (seg === 'challenge' && !isUnlocked('challenge')) { toast('🔒 达到 Lv.' + unlockLv('challenge') + ' 解锁「猫猫挑战」'); return; }
      activeAdvSeg = seg;
      renderAdventureTab();
    });
    var funSeg = $('funSeg');
    if (funSeg) funSeg.addEventListener('click', function (e) {
      var b = e.target.closest('.seg-btn');
      if (!b) return;
      var seg = b.getAttribute('data-funseg') || 'work';
      if (seg === 'games' && !isUnlocked('games')) { toast('🔒 达到 Lv.' + unlockLv('games') + ' 解锁「幸运乐园」'); return; }
      if ((seg === 'work' || seg === 'rebirth') && !isUnlocked('fun')) { toast('🔒 达到 Lv.' + unlockLv('fun') + ' 解锁「喵喵工坊」'); return; }
      if (seg === 'shop' && !isUnlocked('shop')) { toast('🔒 达到 Lv.' + unlockLv('shop') + ' 解锁「喵喵商店」'); return; }
      activeFunSeg = seg;
      renderFunTab();
    });
    var rebirthSeg = $('rebirthSeg');
    if (rebirthSeg) rebirthSeg.addEventListener('click', function (e) {
      var b = e.target.closest('.seg-btn');
      if (!b || !b.getAttribute('data-rebseg')) return;
      activeRebSeg = b.getAttribute('data-rebseg');
      renderRebirth(true);
    });

    // 面板按钮（事件委托）
    var views = $('views');
    if (views) views.addEventListener('click', function (e) {
      var t = e.target.closest('[data-go],[data-expedcat],[data-claimtask],[data-claimach],[data-claimquest],[data-claimweekly],[data-claimrun],[data-buyup],[data-buydeco],[data-buycat],[data-setcat],[data-spin],[data-gacha],[data-buyprod],[data-buytick],[data-rebirth],[data-buyrebirth],[data-trial],[data-abandon],[data-recall],[data-autotoggle],[data-autobless],[data-expedprep],[data-autobu],[data-autobuymode],[data-buystar],[data-picklineage],[data-star],[data-expedchoice],[data-quarry],[data-reforge],[data-equipgear],[data-shattergear],[data-policy],[data-claimalltask],[data-claimallach],[data-claimreturn],[data-seasonclaim],[data-dexclaim],[data-order],[data-supportcat],[data-gearsave],[data-gearapply],[data-gearlock],[data-shatterlow],[data-gearfilter],[data-jumpclaim],[data-blessing],[data-catskill],[data-cafe],[data-chapterclaim],[data-catstory],[data-dailypick],[data-weeklypick],[data-expedroute],[data-expedsquad],[data-startrun],[data-exped-node],[data-exped-bless],[data-exped-event],[data-exped-camp],[data-abandonrun],[data-sharecard],[data-addfriend]');
      if (!t) return;
      if (t.hasAttribute('data-expedprep')) { expedPickerOpen = !expedPickerOpen; renderExplore(); return; }
      if (t.hasAttribute('data-autobless')) { toggleAutoBless(); return; }
      if (t.hasAttribute('data-policy')) { setPolicy(t.getAttribute('data-policy')); return; }
      if (t.hasAttribute('data-claimalltask')) { claimAllTasks(); return; }
      if (t.hasAttribute('data-claimallach')) { claimAllAch(); return; }
      if (t.hasAttribute('data-recall')) { recallExped(); return; }
      if (t.hasAttribute('data-autobu')) { S.autoBuy.on = !S.autoBuy.on; toast(S.autoBuy.on ? '🤖 店长自动升级已开启' : '店长自动升级已关闭'); save(); renderWork(); return; }
      if (t.hasAttribute('data-autobuymode')) { S.autoBuy.mode = t.getAttribute('data-autobuymode'); save(); renderWork(); return; }
      if (t.hasAttribute('data-star')) { tryStarReset(); return; }
      if (t.hasAttribute('data-quarry')) { openQuarry(); return; }
      var v;
      if ((v = t.getAttribute('data-autotoggle'))) {
        if (!S.autoToggles) S.autoToggles = {};
        S.autoToggles[v] = !autoEnabled(v);
        save();
        var upT = REBIRTH_UPS.filter(function (x) { return x.id === v; })[0];
        toast((autoEnabled(v) ? '▶ 已开启自动：' : '⏸ 已关闭自动：') + (upT ? upT.name : v));
        renderRebirth();
        return;
      }
      if ((v = t.getAttribute('data-buystar'))) { buyStarUp(v); return; }
      if ((v = t.getAttribute('data-picklineage'))) { S.nextLineage = v; save(); renderRebirth(); return; }
      if ((v = t.getAttribute('data-expedchoice'))) { resolveExpedChoice(parseInt(v, 10)); return; }
      if ((v = t.getAttribute('data-expedcat'))) { S.expedCat = v; save(); renderExplore(); return; }
      if ((v = t.getAttribute('data-go'))) dispatch(v);
      else if ((v = t.getAttribute('data-claimtask'))) claimTask(parseInt(v, 10));
      else if ((v = t.getAttribute('data-claimach'))) claimAch(v);
      else if ((v = t.getAttribute('data-claimquest'))) claimQuest();
      else if ((v = t.getAttribute('data-buyup'))) buyUpgrade(v);
      else if ((v = t.getAttribute('data-buydeco'))) buyDeco(v);
      else if ((v = t.getAttribute('data-buycat'))) buyCat(v);
      else if ((v = t.getAttribute('data-setcat'))) setActiveCat(v);
      else if ((v = t.getAttribute('data-spin'))) spinWheel();
      else if ((v = t.getAttribute('data-buyprod'))) buyProducer(v, t.getAttribute('data-buymode') || '1');
      else if (t.hasAttribute('data-buytick')) buyTick();
      else if (t.hasAttribute('data-rebirth')) doRebirth();
      else if ((v = t.getAttribute('data-buyrebirth'))) buyRebirthUp(v);
      else if ((v = t.getAttribute('data-trial'))) startTrial(v);
      else if (t.hasAttribute('data-abandon')) abandonTrial();
      else if ((v = t.getAttribute('data-gacha'))) {
        if (v === 'token') doGacha(1, 'token');
        else doGacha(parseInt(v, 10), 'coins');
      }
      else if ((v = t.getAttribute('data-claimweekly'))) claimWeekly(parseInt(v, 10));
      else if ((v = t.getAttribute('data-claimrun'))) claimRunGoal(parseInt(v, 10));
      else if ((v = t.getAttribute('data-reforge'))) reforgeGear(v);
      else if ((v = t.getAttribute('data-equipgear')) !== null) equipGearFromBag(parseInt(v, 10));
      else if ((v = t.getAttribute('data-shattergear')) !== null) shatterGearFromBag(parseInt(v, 10));
      else if (t.hasAttribute('data-claimreturn')) claimReturnGift();
      else if ((v = t.getAttribute('data-seasonclaim'))) claimSeasonGoal(v);
      else if ((v = t.getAttribute('data-dexclaim'))) claimDexReward(v);
      else if ((v = t.getAttribute('data-order'))) claimOrder(v);
      else if ((v = t.getAttribute('data-supportcat'))) toggleSupportCat(v);
      else if ((v = t.getAttribute('data-gearsave')) !== null) saveGearPreset(parseInt(v, 10));
      else if ((v = t.getAttribute('data-gearapply')) !== null) applyGearPreset(parseInt(v, 10));
      else if ((v = t.getAttribute('data-gearlock')) !== null) toggleGearLock(parseInt(v, 10));
      else if (t.hasAttribute('data-shatterlow')) shatterLowGear();
      else if ((v = t.getAttribute('data-gearfilter'))) { gearFilter = v; renderCats(); }
      else if (t.hasAttribute('data-jumpclaim')) jumpToClaimable();
      else if ((v = t.getAttribute('data-blessing'))) chooseChallengeBlessing(v);
      else if (t.hasAttribute('data-catskill')) useCatSkill();
      else if ((v = t.getAttribute('data-cafe'))) claimCafe(v);
      else if ((v = t.getAttribute('data-chapterclaim'))) claimChapter(v);
      else if ((v = t.getAttribute('data-catstory'))) claimCatStory(v);
      else if ((v = t.getAttribute('data-dailypick'))) chooseDailyFocus(v);
      else if ((v = t.getAttribute('data-weeklypick'))) chooseWeeklyFocus(v);
      else if ((v = t.getAttribute('data-expedroute'))) setExpedRoute(v);
      else if ((v = t.getAttribute('data-expedsquad'))) toggleExpedSquad(v);
      else if ((v = t.getAttribute('data-startrun'))) startExpedRun(v);
      else if ((v = t.getAttribute('data-exped-node')) !== null) pickExpedNode(parseInt(v, 10));
      else if ((v = t.getAttribute('data-exped-bless'))) pickExpedBlessing(v);
      else if ((v = t.getAttribute('data-exped-event')) !== null) resolveExpedEvent(parseInt(v, 10));
      else if ((v = t.getAttribute('data-exped-camp'))) resolveExpedCamp(v);
      else if (t.hasAttribute('data-abandonrun')) abandonExpedRun();
      else if (t.hasAttribute('data-sharecard')) copyMyShareCard();
      else if (t.hasAttribute('data-addfriend')) addFriendCard();
    });

    if (views) views.addEventListener('change', function (e) {
      var sel = e.target.closest('[data-manager]');
      if (!sel) return;
      var pid = sel.getAttribute('data-manager');
      var cid = sel.value || '';
      if (cid) {
        for (var mk in S.managers) if (mk !== pid && S.managers[mk] === cid) { toast('这只猫咪已经在管理别的设施了'); renderWork(); return; }
      }
      if (cid) S.managers[pid] = cid; else delete S.managers[pid];
      save(); renderWork();
    });

    var chBoxEl = $('challengeBox');
    if (chBoxEl) chBoxEl.addEventListener('click', function (e) {
      if (!e.target.closest) return;
      var cb = e.target.closest('[data-challenge]');
      if (cb) { toggleChallenge(); return; }
      var sb = e.target.closest('[data-challenge-stance]');
      if (sb) { setChallengeStance(sb.getAttribute('data-challenge-stance')); return; }
      var kb = e.target.closest('[data-challenge-skill]');
      if (kb) { useChallengeSkill(kb.getAttribute('data-challenge-skill')); return; }
      var ab = e.target.closest('[data-battle-auto]');
      if (ab) { toggleBattleAuto(); return; }
      var ub = e.target.closest('[data-battle-ult]');
      if (ub) { battleUltimateFor(ub.getAttribute('data-battle-ult')); return; }
    });
    var quarryStartBtn = $('quarryStart');
    if (quarryStartBtn) quarryStartBtn.addEventListener('click', startQuarry);
    var quarryCloseBtn = $('quarryClose');
    if (quarryCloseBtn) quarryCloseBtn.addEventListener('click', function () { stopQuarry(); closeSheet('quarry'); });
    var quarryMask = $('quarry');
    if (quarryMask) quarryMask.addEventListener('click', function (e) { if (e.target === quarryMask) { stopQuarry(); closeSheet('quarry'); } });
    var quarryGridEl = $('quarryGrid');
    if (quarryGridEl) quarryGridEl.addEventListener('click', function (e) { var qb = e.target.closest('[data-qcell]'); if (qb) quarryHit(parseInt(qb.getAttribute('data-qcell'), 10)); });

    // 小游戏事件
    var mgCloseBtn = $('mgClose');
    if (mgCloseBtn) mgCloseBtn.addEventListener('click', mgClose);
    var mgRestartBtn = $('mgRestart');
    if (mgRestartBtn) mgRestartBtn.addEventListener('click', function () { mgStart(); });
    var canvas = $('mgCanvas');
    if (canvas) {
      var moveBasket = function (e) {
        var r = canvas.getBoundingClientRect();
        var x = (e.clientX - r.left) / r.width * 320;
        mg.basketX = clamp(x, 28, 292);
      };
      canvas.addEventListener('pointermove', moveBasket);
      canvas.addEventListener('pointerdown', function (e) { e.preventDefault(); moveBasket(e); });
    }

    // 入口 / 设置 / 存档管理
    var entrySettingsBtn = $('entrySettings');
    if (entrySettingsBtn) entrySettingsBtn.addEventListener('click', openSettings);
    var setBtn = $('setBtn');
    if (setBtn) setBtn.addEventListener('click', openSettings);
    var setClose = $('setClose');
    if (setClose) setClose.addEventListener('click', function () { closeSheet('settings'); });
    var settingsMask = $('settings');
    if (settingsMask) settingsMask.addEventListener('click', function (e) { if (e.target === settingsMask) closeSheet('settings'); });
    var saveClose = $('saveClose');
    if (saveClose) saveClose.addEventListener('click', function () { closeSheet('saveSheet'); });
    var saveMask = $('saveSheet');
    if (saveMask) saveMask.addEventListener('click', function (e) { if (e.target === saveMask) closeSheet('saveSheet'); });
    var saveExport = $('saveExport');
    if (saveExport) saveExport.addEventListener('click', function () { if (gameStarted) { closeSheet('saveSheet'); openIo('export'); } });
    var saveImport = $('saveImport');
    if (saveImport) saveImport.addEventListener('click', function () { closeSheet('saveSheet'); openIo('import'); });
    var saveBackEntry = $('saveBackEntry');
    if (saveBackEntry) saveBackEntry.addEventListener('click', function () { backToEntry(); });
    var renameCancel = $('renameCancel');
    if (renameCancel) renameCancel.addEventListener('click', function () { closeSheet('renameSheet'); });
    var renameMask = $('renameSheet');
    if (renameMask) renameMask.addEventListener('click', function (e) { if (e.target === renameMask) closeSheet('renameSheet'); });
    var renameConfirm = $('renameConfirm');
    if (renameConfirm) renameConfirm.addEventListener('click', confirmRename);
    var renameInput = $('renameInput');
    if (renameInput) renameInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') confirmRename(); });
    var ioClose = $('ioClose');
    if (ioClose) ioClose.addEventListener('click', function () { closeSheet('ioSheet'); });
    var ioMask = $('ioSheet');
    if (ioMask) ioMask.addEventListener('click', function (e) { if (e.target === ioMask) closeSheet('ioSheet'); });

    var setBody = $('setBody');
    if (setBody) setBody.addEventListener('click', function (e) {
      var tg = e.target.closest('[data-toggle],[data-settheme],[data-setanim],#setOpenSaves,#setSnapSave,#setSnapRestore,#setRename,#setTut,#setVersionLog,#setFeedback,#setCloudUp,#setCloudDown');
      if (!tg) return;
      var v;
      if (tg.id === 'setFeedback') { openFeedbackSheet(); return; }
      if (tg.id === 'setCloudUp') { cloudUpload(); return; }
      if (tg.id === 'setCloudDown') { cloudRestore(); return; }
      if (tg.id === 'setOpenSaves') { openSaveSheet(); return; }
      if (tg.id === 'setSnapSave') { saveLocalSnapshot(); return; }
      if (tg.id === 'setSnapRestore') { restoreLocalSnapshot(); return; }
      if (tg.id === 'setRename') { openRenameSheet(); return; }
      if (tg.id === 'setVersionLog') { openVersionLog(); return; }
      if ((v = tg.getAttribute('data-toggle'))) {
        SET[v] = !SET[v];
        saveSettings(); applySettings(); renderSettings();
        if (v === 'sfx' && SET.sfx) sfx('click');
        return;
      }
      if ((v = tg.getAttribute('data-settheme'))) { SET.theme = v; saveSettings(); applySettings(); renderSettings(); return; }
      if ((v = tg.getAttribute('data-setanim'))) { SET.anim = v; saveSettings(); applySettings(); renderSettings(); return; }
      if (tg.id === 'setExport') { openIo('export'); return; }
      if (tg.id === 'setImport' || tg.id === 'setImportEntry') { openIo('import'); return; }
      if (tg.id === 'setBackEntry') { backToEntry(); return; }
      if (tg.id === 'setTut') { closeSheet('settings'); showTutorial(true); return; }
    });

    // 存档卡片（入口 + 设置共用事件委托）
    document.addEventListener('click', function (e) {
      var t = e.target.closest ? e.target.closest('[data-enterslot],[data-delslot]') : null;
      if (!t) return;
      var v;
      if ((v = t.getAttribute('data-enterslot')) !== null) {
        var idx = parseInt(v, 10);
        if (slotSummary(idx) === null) {
          if (gameStarted) save();
          closeSheet('saveSheet'); closeSheet('settings');
          openStarterPick(idx);
        } else {
          if (idx === activeSlot && gameStarted) { closeSheet('settings'); return; }
          if (gameStarted) save();
          enterSlot(idx);
        }
      } else if ((v = t.getAttribute('data-delslot')) !== null) {
        var di = parseInt(v, 10);
        if (pendingDel === di) { deleteSlot(di); return; }
        pendingDel = di;
        renderSlotLists();
        toast('再点一次「确认」即可删除存档 ' + (di + 1));
        clearTimeout(boot.delTimer);
        boot.delTimer = setTimeout(function () { pendingDel = -1; renderSlotLists(); }, 3500);
      }
    });

    // 初始猫咪选择
    var starterCancel = $('starterCancel');
    if (starterCancel) starterCancel.addEventListener('click', function () { closeSheet('starterPick'); });
    var starterMask = $('starterPick');
    if (starterMask) starterMask.addEventListener('click', function (e) { if (e.target === starterMask) closeSheet('starterPick'); });
    var starterGrid = $('starterGrid');
    if (starterGrid) starterGrid.addEventListener('click', function (e) {
      var sb = e.target.closest('[data-starter]');
      if (!sb) return;
      starterChoice = sb.getAttribute('data-starter');
      starterGrid.querySelectorAll('[data-starter]').forEach(function (x) { x.classList.toggle('on', x === sb); });
      var sc = $('starterConfirm'); if (sc) sc.disabled = !starterChoice;
    });
    var starterConfirm = $('starterConfirm');
    if (starterConfirm) starterConfirm.addEventListener('click', function () {
      if (!starterChoice) { toast('请先选择一只猫咪'); return; }
      createNewSlot(pendingStarterSlot, starterChoice);
    });

    // 导入导出
    var ioCopy = $('ioCopy');
    if (ioCopy) ioCopy.addEventListener('click', function () { var ta = $('ioText'); if (ta) { copyText(ta.value || ''); markBackupDone(); } });
    var ioDownload = $('ioDownload');
    if (ioDownload) ioDownload.addEventListener('click', function () { var ta = $('ioText'); if (ta) { downloadText(ta.value || ''); markBackupDone(); } });
    var ioPick = $('ioPick');
    if (ioPick) ioPick.addEventListener('click', function () { var f = $('ioFile'); if (f) f.click(); });
    var ioFile = $('ioFile');
    if (ioFile) ioFile.addEventListener('change', function () { handleImportFile(ioFile.files && ioFile.files[0]); ioFile.value = ''; });
    var ioImport = $('ioImport');
    if (ioImport) ioImport.addEventListener('click', doImportText);

    // 新手指引
    var tutNext = $('tutNext');
    if (tutNext) tutNext.addEventListener('click', tutGoNext);
    var tutSkip = $('tutSkip');
    if (tutSkip) tutSkip.addEventListener('click', endTutorial);
    window.addEventListener('resize', function () { if (S && S.tutorial && !S.tutorial.done && $('tutorial') && !$('tutorial').hidden) renderTut(); });

    // 声音：首次点击/触摸时解锁
    document.addEventListener('pointerdown', function () {
      if (!SET || (!SET.sfx && !SET.bgm)) return;
      ensureAudio();
      if (SET.bgm && gameStarted) startBgm();
    }, { passive: true });
    document.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('.btn,.act,.tab,.seg-btn,.switch,.theme-btn')) sfx('click');
    });

    renderEntry();

    setInterval(tick, TICK);
    setInterval(ambient, 22000);
    setInterval(tabLockTick, 2000);

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { if (gameStarted) save(); }
      else if (gameStarted) { tick(); }
    });
    window.addEventListener('pagehide', function () { if (gameStarted) save(); releaseTabLock(); });

    // 名字可改：双击标题
    el.petName.addEventListener('dblclick', function () { openRenameSheet(); });
  }

  if (typeof window !== 'undefined' && /[?&]debug=1/.test(String(location.search || '') + String(location.hash || ''))) {
    window.__miaowuDebug = {
      getState: function () { return S; },
      setState: function (st) { S = st; },
      save: save, advance: advance, tick: tick, load: load, enterSlot: enterSlot,
      ensureDaily: ensureDaily, ensureWeekly: ensureWeekly, runOfflineAuto: runOfflineAuto,
      checkExpedEvent: checkExpedEvent, checkExped: checkExped, finishExped: finishExped,
      levelNeed: levelNeed, levelInfo: levelInfo, newExpForLevel: newExpForLevel,
      normalizeSave: normalizeSave, slotSummary: slotSummary, readSlot: readSlot,
      claimTask: claimTask, claimWeekly: claimWeekly, claimRunGoal: claimRunGoal, claimOnline: claimOnline, claimAch: claimAch,
      grantCoins: grantCoins, grantExp: grantExp, grantFish: grantFish, producerRate: producerRate, producerUnlocked: producerUnlocked, buyProducer: buyProducer, producerById: producerById,
      priceAnchorRate: priceAnchorRate, updatePricePeaks: updatePricePeaks, upgradePrice: upgradePrice, decoPrice: decoPrice,
      upgradeById: upgradeById, decoById: decoById, buyUpgrade: buyUpgrade, buyDeco: buyDeco,
      combatPower: combatPower, challengeTick: challengeTick, toggleChallenge: toggleChallenge, renderChallenge: renderChallenge,
      dispatch: dispatch, finishExped: finishExped, expedCatPick: expedCatPick, activeAway: activeAway, autoEnabled: autoEnabled, autoTick: autoTick, autoPetTick: autoPetTick, applyAutoPets: applyAutoPets, autoPetLevel: autoPetLevel, autoPetInterval: autoPetInterval, autoPetCost: autoPetCost,
      challengeCatHp: challengeCatHp, challengeGearScore: challengeGearScore, challengeEnemyAtk: challengeEnemyAtk, useChallengeSkill: useChallengeSkill, setChallengeStance: setChallengeStance,
      battleTeamIds: battleTeamIds, battleTeamInfo: battleTeamInfo, ensureBattleState: ensureBattleState, battleUltimateFor: battleUltimateFor, toggleBattleAuto: toggleBattleAuto, rollBattleIntent: rollBattleIntent, battleWeakProfession: battleWeakProfession,
      levelCapNow: levelCapNow, levelInfo: levelInfo, addExp: addExp, challengeCooldownLeft: challengeCooldownLeft,
      signIn: signIn, openSignSheet: openSignSheet, renderTasks: renderTasks, renderRebirth: renderRebirth,
      renderCats: renderCats, gearPanelHtml: gearPanelHtml, showOfflineReport: showOfflineReport,
      makeGear: makeGear, acquireGear: acquireGear, equipGearFromBag: equipGearFromBag, shatterGearFromBag: shatterGearFromBag, reforgeGear: reforgeGear,
      doRebirth: doRebirth, startTrial: startTrial, checkTrial: checkTrial, bonus: bonus, prodPerSec: prodPerSec,
      get gear() { return gearBonus(); }, get activeSkill() { return activeSkill(); }, get relics() { return relicBonus(); },
      get offlineCapMs() { return offlineCapMs(); }, get offlineBankRate() { return OFFLINE_BANK_RATE; }, get offlineBankMax() { return OFFLINE_BANK_MAX; }, challengeMaxHp: challengeMaxHp, get quiet() { return quietMode; }, set quiet(v) { quietMode = !!v; },
      DEFAULT_SETTINGS: DEFAULT_SET, startNewRun: function () { S = defaultState(); },
      setPolicy: setPolicy, activePolicy: activePolicy, returnGiftFor: returnGiftFor, offlineReportMuted: offlineReportMuted,
      claimAllTasks: claimAllTasks, claimAllAch: claimAllAch, autoResolveExpedEvents: autoResolveExpedEvents,
      trackEvent: trackEvent, getLocalEvents: localEvents, initAnalytics: initAnalytics, cloudSaveAvailable: cloudSaveAvailable, cloudUpload: cloudUpload, cloudRestore: cloudRestore,
      claimReturnGift: claimReturnGift, seasonGoals: seasonGoals, claimSeasonGoal: claimSeasonGoal, ensureSeason: ensureSeason,
      claimDexReward: claimDexReward, dailyOrders: dailyOrders, claimOrder: claimOrder, toggleSupportCat: toggleSupportCat, supportCatCount: supportCatCount,
      saveGearPreset: saveGearPreset, applyGearPreset: applyGearPreset, toggleGearLock: toggleGearLock, shatterLowGear: shatterLowGear,
      challengeMob: challengeMob, bossMechFor: bossMechFor, challengeRecommendFloor: challengeRecommendFloor, challengeWin: challengeWin,
      nextStepAdvice: nextStepAdvice, cloudAutoTick: cloudAutoTick, cloudConflictCheck: cloudConflictCheck,
      useCatSkill: useCatSkill, catSkillInfo: catSkillInfo, professionBond: professionBond, professionCount: professionCount,
      offerChallengeBlessing: offerChallengeBlessing, chooseChallengeBlessing: chooseChallengeBlessing, challengeBlessingCount: challengeBlessingCount, challengeBlessingTick: challengeBlessingTick, autoBlessToggle: toggleAutoBless, autoBlessingChoice: autoBlessingChoice, autoBlessOn: autoBlessOn,
      updateWorkAffordability: updateWorkAffordability, jumpToClaimable: jumpToClaimable,
      claimChapter: claimChapter, claimCatStory: claimCatStory, focusBuff: focusBuff, weeklyFocusBonus: weeklyFocusBonus,
      dailyFocusId: dailyFocusId, chooseDailyFocus: chooseDailyFocus, weeklyFocusId: weeklyFocusId, chooseWeeklyFocus: chooseWeeklyFocus,
      cafeRewardFor: cafeRewardFor, claimCafe: claimCafe, maybeAddDiary: maybeAddDiary, addDiary: addDiary,
      setExpedRoute: setExpedRoute, toggleExpedSquad: toggleExpedSquad, validExpedSquad: validExpedSquad, expedSquadBonus: expedSquadBonus,
      startExpedRun: startExpedRun, pickExpedNode: pickExpedNode, resolveExpedBattle: resolveExpedBattle, pickExpedBlessing: pickExpedBlessing, resolveExpedEvent: resolveExpedEvent, resolveExpedCamp: resolveExpedCamp, abandonExpedRun: abandonExpedRun, offerExpedBlessing: offerExpedBlessing, expedRunHtml: expedRunHtml, generateExpedMap: generateExpedMap,
      encodeShare: encodeShare, decodeShare: decodeShare, myShareCard: myShareCard, challengeBoardHtml: challengeBoardHtml,
      get gearFilter() { return gearFilter; }, get lastCloudStatusText() { return lastCloudStatusText; },
      getTabLockOwner: function () { return tabLockOwner; }, acquireTabLock: acquireTabLock, getTabId: function () { return TAB_ID; }, getSettings: function () { return SET; }
    };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
