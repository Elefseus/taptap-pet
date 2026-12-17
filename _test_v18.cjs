const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const ROOT = __dirname;
const CHROME = process.env.CHROME_PATH || path.join(process.env.PROGRAMFILES || 'C:/Program Files', 'Google/Chrome/Application/chrome.exe');
const PORT = 8765;
const DEBUG_PORT = 9341;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png' };

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

const server = http.createServer((req, res) => {
  let p = decodeURIComponent((req.url || '/').split('?')[0]);
  if (p === '/') p = '/index.html';
  const file = path.join(ROOT, p);
  if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); res.end('nf'); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

const pageTests = `(async function () {
  var D = window.__miaowuDebug;
  var results = [];
  function ok(name, cond, extra) { results.push({ name: name, pass: !!cond, extra: extra === undefined ? '' : String(extra) }); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function fresh(mut) {
    D.startNewRun();
    var s = D.getState();
    s.tutorial = { done: true, step: 0 };
    s.t = Date.now();
    if (mut) mut(s);
    localStorage.setItem('meow_house_save_v1', JSON.stringify(s));
    D.enterSlot(0);
    return D.getState();
  }
  try {
    ok('debug hook', !!D && document.querySelectorAll('.tab').length >= 5);
    var slotBtn = document.querySelector('[data-enterslot="0"]');
    ok('entry slot button exists', !!slotBtn);
    if (slotBtn) slotBtn.click();
    var starterSheet = document.getElementById('starterPick');
    ok('starter pick opens', !!starterSheet && !starterSheet.hidden);
    var nameInput = document.getElementById('starterName'); if (nameInput) nameInput.value = '测试猫';
    var pickBtn = document.querySelector('[data-starter="shorthair"]'); if (pickBtn) pickBtn.click();
    var starterConfirmBtn = document.getElementById('starterConfirm');
    ok('starter waits for confirm before creating save', !!starterSheet && !starterSheet.hidden && !!starterConfirmBtn && !starterConfirmBtn.disabled);
    if (starterConfirmBtn) starterConfirmBtn.click();
    await sleep(120);
    var s0 = D.getState();
    ok('new game starts with chosen cat and name', !!s0 && s0.name === '测试猫' && s0.cats.length === 1 && s0.cats[0] === 'shorthair', s0 && (s0.name + ':' + s0.cats.join(',')));
    var tut = document.getElementById('tutorial');
    var skip = document.getElementById('tutSkip');
    if (skip && tut && !tut.hidden) skip.click();
    ok('tutorial skipped', !tut || tut.hidden);
    var signBtn = document.getElementById('signBtn'); if (signBtn) signBtn.click();
    await sleep(60);
    var signSh0 = document.getElementById('signSheet');
    ok('sign button opens 7-day sheet', !!signSh0 && !signSh0.hidden && signSh0.querySelectorAll('.sign-day').length === 7);
    if (signSh0) signSh0.hidden = true;
    ok('level has no cap', D.levelInfo(D.newExpForLevel(150)).lv === 150 && D.levelInfo(D.newExpForLevel(100)).lv === 100, D.levelInfo(D.newExpForLevel(150)).lv);
    var mig = D.normalizeSave({ v: 4, exp: 16548 });
    ok('v4->v5 migration preserves lv60', mig && mig.v === 5 && D.levelInfo(mig.exp).lv === 60, mig && D.levelInfo(mig.exp).lv);
    var noMig = D.normalizeSave({ v: 5, exp: 16548 });
    ok('v5 exp is not migrated again', noMig && D.levelInfo(noMig.exp).lv < 60, noMig && D.levelInfo(noMig.exp).lv);

    var st = fresh();
    ok('fresh game enters', !!D.getState() && document.querySelectorAll('.tab').length >= 5);
    var setBtn = document.getElementById('setBtn'); if (setBtn) setBtn.click();
    await sleep(50);
    var setOpen = document.getElementById('setOpenSaves'); if (setOpen) setOpen.click();
    await sleep(50);
    var saveImportBtn = document.getElementById('saveImport'); if (saveImportBtn) saveImportBtn.click();
    await sleep(50);
    var ioSel = document.getElementById('ioTargetSel');
    ok('import target selector exists with 3 slots', !!ioSel && ioSel.options.length === 3);
    var ioClose = document.getElementById('ioClose'); if (ioClose) ioClose.click();
    if (setBtn) setBtn.click();
    await sleep(30);
    var setClose = document.getElementById('setClose'); if (setClose) setClose.click();
    var setBtn2 = document.getElementById('setBtn'); if (setBtn2) setBtn2.click();
    await sleep(40);
    var vlText = (document.getElementById('setBody') || {}).textContent || '';
    ok('settings shows version log entry and v1.28', vlText.indexOf('版本更新日志') >= 0 && vlText.indexOf('v1.28') >= 0);
    var vlBtn = document.getElementById('setVersionLog'); if (vlBtn) vlBtn.click();
    await sleep(50);
    var vsh = document.getElementById('versionSheet');
    var vtxt = vsh ? vsh.textContent : '';
    ok('version sheet opens with all versions', !!vsh && !vsh.hidden && vsh.querySelectorAll('.fun-card').length >= 10 && vtxt.indexOf('v1.0') >= 0 && vtxt.indexOf('v1.28') >= 0 && vtxt.indexOf('当前') >= 0);
    ok('version log contains history entries', vtxt.indexOf('首次发布') >= 0 && vtxt.indexOf('长线体验大修') >= 0 && vtxt.indexOf('金色小鱼与放置深度') >= 0);
    if (vsh) { var vc = document.getElementById('versionClose'); if (vc) vc.click(); }
    var setClose2 = document.getElementById('setClose'); if (setClose2) setClose2.click();
    st.energy = 9; st.asleep = false; st.exped = null; st.t = Date.now();
    D.advance(Date.now() + 3600000);
    ok('auto sleep when tired', st.asleep === true, 'energy=' + st.energy);
    st = fresh();
    st.asleep = true; st.energy = 98; st.t = Date.now();
    D.advance(Date.now() + 3600000);
    ok('auto wake at full energy', st.asleep === false, 'energy=' + st.energy);

    st = fresh();
    var now = Date.now();
    st.exped = { zone: 'yard', startAt: now - 120000, endAt: now - 1000, total: 120000, eventTimes: [now - 90000, now - 60000, now - 30000], eventIdx: 0, pendingEvent: null };
    st.t = now;
    D.checkExpedEvent(now);
    ok('event generated after end', !!st.exped && !!st.exped.pendingEvent);
    D.checkExped(now);
    ok('expedition waits for pending event', !!st.exped);
    st.exped.pendingEvent = null; st.exped.eventIdx = 1;
    D.checkExpedEvent(now); D.checkExped(now);
    ok('second queued event appears', !!st.exped && !!st.exped.pendingEvent);
    st.exped.pendingEvent = null; st.exped.eventIdx = 2;
    D.checkExpedEvent(now); D.checkExped(now);
    st.exped.pendingEvent = null; st.exped.eventIdx = 3;
    D.checkExped(now);
    ok('expedition settles after events', st.exped === null);

    D.startNewRun();
    var s7 = D.getState();
    s7.tutorial = { done: true, step: 0 };
    s7.t = Date.now() - 3 * 3600000;
    s7.sat = 10; s7.clean = 10; s7.mood = 10; s7.energy = 85; s7.coins = 500000; s7.exp = 2000;
    s7.rebirths = 1;
    s7.rebirthUp = { autoFeed: 1, autoPlay: 1, autoBath: 1, autoExplore: 1 };
    s7.workshop = { scratch: 10 };
    s7.upgrades = {};
    localStorage.setItem('meow_house_save_v1', JSON.stringify(s7));
    D.enterSlot(0);
    var s8 = D.getState();
    ok('offline auto fed', (s8.totalFeeds || 0) > 2, s8.totalFeeds);
    ok('offline auto bathed', (s8.totalBaths || 0) > 0, s8.totalBaths);
    ok('offline auto explored', (s8.totalExplores || 0) > 0, s8.totalExplores);
    ok('offline production applied', s8.coins > 500000, s8.coins);
    await sleep(1300);
    var offSheet = document.getElementById('offlineSheet');
    ok('offline report sheet shown', !!offSheet && !offSheet.hidden && /欢迎回来/.test(offSheet.textContent));
    if (offSheet && !offSheet.hidden) { var oc = document.getElementById('offlineClose'); if (oc) oc.click(); }

    st = fresh();
    st.workshop = { scratch: 50 }; st.coins = 0; st.exp = 0; st.asleep = false; st.t = Date.now() - 8 * 3600 * 1000;
    D.advance(Date.now());
    var coins8 = st.coins;
    st = fresh();
    st.workshop = { scratch: 50 }; st.coins = 0; st.exp = 0; st.asleep = false; st.t = Date.now() - 12 * 3600 * 1000;
    D.advance(Date.now());
    var coins12 = st.coins;
    ok('offline bank pays partial beyond cap', coins12 > coins8 && coins12 < coins8 * 1.5, coins8 + ' -> ' + coins12);

    st = fresh(function (s) { s.exp = D.newExpForLevel(10); s.workshop = { scratch: 10 }; });
    var funTab2 = document.querySelector('.tab[data-tab="fun"]'); if (funTab2) funTab2.click();
    await sleep(20);
    ok('work view shows offline preview and bank hint', /离线银行/.test((document.getElementById('workList') || {}).textContent || ''));

    st = fresh();
    st.daily.onlineAt = Date.now() - 400000;
    st.daily.onlinePending = 0; st.daily.onlineGifts = 0; st.t = Date.now();
    D.tick();
    ok('gift accrues offline-style by timestamp', (st.daily.onlinePending || 0) >= 1, st.daily.onlinePending);
    var pend = st.daily.onlinePending || 0;
    D.claimOnline();
    ok('claim online gifts', (st.daily.onlineGifts || 0) >= 1 && st.daily.onlinePending === 0, 'pend=' + pend);

    st = fresh();
    D.ensureWeekly();
    var wt = st.weekly.tasks[0];
    st.weekly.counters[wt.type] = wt.target;
    D.claimWeekly(0);
    ok('weekly commission claim', st.weekly.tasks[0].claimed === true && (st.weeklyDone || 0) >= 1);

    st = fresh();
    D.openSignSheet();
    var signSheet = document.getElementById('signSheet');
    ok('7-day sign sheet', !!signSheet && !signSheet.hidden && signSheet.querySelectorAll('.sign-day').length === 7);
    if (signSheet) signSheet.hidden = true;
    D.signIn();
    ok('signIn works', (st.streak || 0) >= 1 && st.lastSign && st.lastSign.length > 0, st.streak);

    st = fresh(function (s) { s.gearBag = []; s.gearDust = 100; s.gear = { collar: null, hat: null, bell: null }; });
    var g = D.makeGear(0);
    ok('gear rolls affix', !!(g && g.affix && g.affix.id), g && g.affix && g.affix.id);
    st.gear.collar = g; g.slot = 'collar'; g.rarity = 4; g.value = 11; st.gear.collar = g; st.gearDust = 100;
    var dustBefore = st.gearDust;
    D.reforgeGear('collar');
    ok('reforge costs dust and rerolls affix', st.gearDust < dustBefore && !!st.gear.collar.affix, st.gearDust);
    st.gearDust = 0; st.gearBag = [];
    var g3 = D.makeGear(0);
    var mainKey = 'meow_house_save_v1', bakKey = mainKey + '_bak';
    st.coins = 11111; D.save();
    st.coins = 22222; D.save();
    ok('rolling backup created', !!localStorage.getItem(bakKey));
    localStorage.setItem(mainKey, '{broken');
    var rec = D.readSlot(0);
    ok('corrupt main recovers from backup', rec.recovered === true && rec.state && rec.state.coins === 11111, rec.state && rec.state.coins);
    D.enterSlot(0);
    ok('entering recovered save resumes game', D.getState().coins === 11111);

    st = fresh(function (s) { s.exp = 500000; s.runStats = { work: 999, explore: 999 }; s.runGoalsClaimed = []; });
    D.renderRebirth();
    var reb = document.getElementById('rebirthList');
    ok('run goals rendered', !!reb && /本轮目标/.test(reb.textContent));
    var rb = document.querySelector('[data-claimrun="0"]');
    if (rb) rb.click();
    ok('run goal claim', (D.getState().runGoalsClaimed || []).indexOf(0) >= 0);

    st = fresh(function (s) { s.rebirths = 1; s.lineage = 'merchant'; s.trial = null; s.trials = {}; s.exp = D.newExpForLevel(20) + 10; });
    D.startTrial('gourmetTrial');
    ok('lineage locks trial', D.getState().trial === null);
    D.startTrial('merchantTrial');
    ok('trial needs confirm', D.getState().trial === null);
    D.startTrial('merchantTrial');
    ok('trial starts on second click', D.getState().trial === 'merchantTrial');

    st = fresh(function (s) { s.rebirths = 1; s.exp = D.newExpForLevel(20) + 10; s.trial = null; s.lineage = 'merchant'; });
    D.doRebirth();
    ok('rebirth needs confirm', D.getState().rebirths === 1);
    D.doRebirth();
    ok('rebirth executes on second click', D.getState().rebirths === 2);

    st = fresh();
    D.renderTasks();
    var achText = document.getElementById('achList').textContent || '';
    ok('new achievements listed', /猫神降临/.test(achText) && /七试全通/.test(achText), achText.length);
    ok('achievement progress shown', achText.indexOf('（') >= 0 && achText.indexOf('/') >= 0 && achText.indexOf('）') >= 0);

    st = fresh();
    D.renderCats();
    var catsText = document.getElementById('catList').textContent || '';
    ok('cat skills rendered', /技能：/.test(catsText) && /招财/.test(catsText));
    var gearText = document.getElementById('gearPanel').textContent || '';
    ok('relics and gear panel rendered', /地区遗物/.test(gearText) && /装备粉尘/.test(gearText));

    st = fresh(function (s) { s.workshop = { scratch: 100 }; s.lastSign = '2020-01-01'; s.coins = 1000; s.exp = 0; s.fish = 0; });
    var multBefore = 1 + D.bonus().coins;
    var prodCoinsBefore = D.prodPerSec().coins;
    var c0 = st.coins;
    D.claimAch('sign1');
    var expected = Math.round(20 * multBefore);
    ok('achievement pays literal reward only', st.coins - c0 === expected, 'delta=' + (st.coins - c0) + ' expected=' + expected + ' prod/s=' + prodCoinsBefore);

    st = fresh(function (s) { s.exp = D.newExpForLevel(20) + 10; s.trial = null; });
    D.renderRebirth();
    ok('rebirth screen has single rebirth button', document.querySelectorAll('#rebirthList [data-rebirth]').length === 1, document.querySelectorAll('#rebirthList [data-rebirth]').length);

    st = fresh(function (s) { s.pets = 300; });
    D.renderTasks();
    var achSegBtn = document.querySelector('#taskSeg .seg-btn[data-seg="ach"]');
    ok('achievement segment shows red dot when claimable', !!achSegBtn && achSegBtn.classList.contains('has-dot'));
    var firstAchCard = document.querySelector('#achList .task-card');
    var firstClaim = firstAchCard ? firstAchCard.querySelector('[data-claimach]') : null;
    ok('claimable achievement sorted to top', !!firstClaim && firstClaim.getAttribute('data-claimach') === 'pet100', firstClaim && firstClaim.getAttribute('data-claimach'));
    if (firstClaim) firstClaim.click();
    await sleep(30);
    D.renderTasks();
    var achSegAfter = document.querySelector('#taskSeg .seg-btn[data-seg="ach"]');
    ok('achievement dot clears after claiming', !!achSegAfter && !achSegAfter.classList.contains('has-dot'));

    st = fresh(function (s) { s.exp = D.newExpForLevel(10); });
    var funTabShop = document.querySelector('.tab[data-tab="fun"]');
    if (funTabShop) funTabShop.click();
    await sleep(20);
    var shopSegBtn = document.querySelector('#funSeg [data-funseg="shop"]');
    if (shopSegBtn) shopSegBtn.click();
    await sleep(20);
    ok('shop has expanded upgrades and decorations', document.querySelectorAll('#shopList .row-card').length >= 24 && document.querySelectorAll('#decoList .row-card').length >= 22, document.querySelectorAll('#shopList .row-card').length + '/' + document.querySelectorAll('#decoList .row-card').length);

    st = fresh(function (s) { s.deco = ['plant2', 'ufo']; });
    var decoItems = document.querySelectorAll('#decoLayer [data-deco]');
    ok('decorations are clickable', decoItems.length === 2 && !!decoItems[0].getAttribute('data-deco'));
    if (decoItems[0]) decoItems[0].click();
    ok('decoration click gives interaction', !!decoItems[0] && (decoItems[0].classList.contains('deco-pop') || decoItems[0].classList.contains('deco-spin') || decoItems[0].classList.contains('deco-wiggle')) && document.getElementById('bubbleText').textContent.length > 0, document.getElementById('bubbleText').textContent);

    st = fresh(function (s) { s.workshop = { scratch: 50 }; s.coins = 0; s.exp = 0; });
    var prodRate = D.prodPerSec().coins;
    var got = D.grantCoins(10);
    ok('reward helper no production windfall', prodRate > 100 && got > 0 && got < 100 && st.coins === got, 'prod=' + prodRate + ' got=' + got + ' coins=' + st.coins);

    st = fresh(function (s) { s.workshop = { scratch: 20 }; });
    var rate20 = D.prodPerSec().coins;
    st = fresh(function (s) { s.workshop = { scratch: 40 }; });
    var rate40 = D.prodPerSec().coins;
    var growth = rate40 / rate20;
    ok('workshop growth slowed to 1.5x per 10 levels', growth > 4.0 && growth < 5.0, 'ratio=' + growth.toFixed(2));

    st = fresh(function (s) { s.exp = D.newExpForLevel(15); });
    var advTab = document.querySelector('.tab[data-tab="explore"]');
    ok('adventure tab unlocked at lv3', !!advTab && !advTab.classList.contains('locked'));
    if (advTab) advTab.click();
    await sleep(20);
    var chSeg = document.querySelector('#advSeg [data-advseg="challenge"]');
    ok('challenge segment unlocked at lv14', !!chSeg && !chSeg.classList.contains('locked'));
    if (chSeg) chSeg.click();
    await sleep(30);
    ok('challenge view renders strategy controls', /猫猫挑战/.test(document.getElementById('challengeBox').textContent) && /强攻/.test(document.getElementById('challengeBox').textContent) && !!document.getElementById('chToggle') && document.querySelectorAll('#challengeBox [data-challenge-stance]').length === 3 && document.querySelectorAll('#challengeBox [data-challenge-skill]').length === 3);
    var ch = D.getState().challenge;
    var hp0 = ch.enemyHp;
    D.toggleChallenge();
    D.challengeTick();
    ch = D.getState().challenge;
    ok('challenge deals damage while active', ch.active === true && (ch.stage > 1 || ch.enemyHp < hp0), hp0 + ' -> ' + ch.enemyHp + ' stage=' + ch.stage);
    var stageBefore = ch.stage;
    ch.enemyHp = 1;
    D.challengeTick();
    ch = D.getState().challenge;
    ok('challenge advances stage and best', ch.stage === stageBefore + 1 && ch.best >= stageBefore, 'stage=' + ch.stage + ' best=' + ch.best);
    D.setChallengeStance('guard');
    ch = D.getState().challenge;
    ok('challenge stance switches', ch.stance === 'guard');
    ch.enemyHp = 1000000000; ch.hp = D.challengeCatHp();
    var hpBeforeHit = ch.hp;
    D.challengeTick();
    ok('enemy attacks cat stamina', ch.hp < hpBeforeHit, hpBeforeHit + ' -> ' + ch.hp);
    ch.hp = 10;
    D.useChallengeSkill('heal');
    ok('heal skill restores stamina', ch.hp > 10, ch.hp);
    var enemyBeforeBurst = ch.enemyHp;
    D.useChallengeSkill('burst');
    ok('burst skill deals bonus damage', ch.enemyHp < enemyBeforeBurst);
    var powerBeforeGear = D.combatPower();
    st.gear = { collar: null, hat: null, bell: null };
    st.gear.collar = { slot: 'collar', rarity: 6, value: 24, name: '神话·项圈', affix: null };
    ok('equipment raises combat power', D.combatPower() > powerBeforeGear, powerBeforeGear + ' -> ' + D.combatPower());

    st = fresh(function (s) { s.exp = D.newExpForLevel(100); s.upgrades = {}; s.gear = { collar: null, hat: null, bell: null }; s.stardustUp = {}; });
    var chHpBase = D.challengeCatHp(), chPowBase = D.combatPower();
    st.stardustUp = { challengeHp: 10, challengeAtk: 10 };
    ok('challenge star upgrades raise hp and power', D.challengeCatHp() > chHpBase && D.combatPower() > chPowBase, chHpBase + '->' + D.challengeCatHp() + ' / ' + chPowBase + '->' + D.combatPower());
    var atk100 = D.challengeEnemyAtk(100);
    var expAtk100 = Math.round(34 * Math.pow(1.06, 49) * Math.pow(1.04, 50) * 1.35);
    ok('challenge enemy attack softens after 50', atk100 === expAtk100 && atk100 < 7000, 'atk100=' + atk100);
    var hp100 = D.challengeMaxHp(100);
    var expHp100 = Math.round(140 * Math.pow(1.18, 49) * Math.pow(1.15, 50) * 1.8);
    ok('challenge enemy hp softens after 50', hp100 === expHp100 && hp100 < 140 * Math.pow(1.18, 99) * 1.8, 'hp100=' + hp100);
    st = fresh(function (s) { s.exp = D.newExpForLevel(15); });
    var ch5 = st.challenge;
    ch5.stage = 25; ch5.enemyHp = 1; ch5.hp = D.challengeCatHp(); ch5.active = true; ch5.defeated = false;
    D.challengeTick();
    ok('challenge grants stardust every 25 floors', ch5.stage === 26 && (st.stardust || 0) >= 1, 'stage=' + ch5.stage + ' stardust=' + st.stardust);

    st = fresh(function (s) {
      s.exp = D.newExpForLevel(12);
      s.gear = { collar: null, hat: null, bell: null };
      for (var gi = 0; gi < 60 && (!s.gear.collar || !s.gear.hat || !s.gear.bell); gi++) { var gg = D.makeGear(0.3); if (!s.gear[gg.slot]) s.gear[gg.slot] = gg; }
      s.gearBag = [D.makeGear(0.2), D.makeGear(0.1)];
      s.relics = ['r_yard'];
    });
    var catsTab = document.querySelector('.tab[data-tab="cats"]'); if (catsTab) catsTab.click();
    await sleep(30);
    var cListEl = document.getElementById('catList'), ePaneEl = document.getElementById('equipPane'), bPaneEl = document.getElementById('bagPane');
    ok('dex defaults to cats pane', !!cListEl && !cListEl.hidden && !!ePaneEl && ePaneEl.hidden && !!bPaneEl && bPaneEl.hidden);
    var eqBtn = document.querySelector('#catSeg [data-catseg="equip"]'); if (eqBtn) eqBtn.click();
    var gPanelEl = document.getElementById('gearPanel');
    ok('equip sub-tab shows gear and relics', !!ePaneEl && !ePaneEl.hidden && !!cListEl && cListEl.hidden && /地区遗物/.test(gPanelEl.textContent) && /装备粉尘/.test(gPanelEl.textContent));
    var bagBtn = document.querySelector('#catSeg [data-catseg="bag"]'); if (bagBtn) bagBtn.click();
    var bPanelEl = document.getElementById('bagPanel');
    ok('bag sub-tab shows bag items only', !!bPaneEl && !bPaneEl.hidden && /装备背包/.test(bPanelEl.textContent) && bPanelEl.querySelectorAll('.gear-bag-row').length === 2 && !/地区遗物/.test(bPanelEl.textContent));
    var tabEls = Array.from(document.querySelectorAll('.tab'));
    ok('all five tabs stay on one row', tabEls.length === 5 && tabEls.every(function (t) { return Math.abs(t.getBoundingClientRect().top - tabEls[0].getBoundingClientRect().top) < 2; }));

    st = fresh(function (s) { s.workshop = { scratch: 50 }; s.coins = 100000000; s.exp = D.newExpForLevel(20); s.upgrades = {}; });
    D.updatePricePeaks();
    var uBowl = D.upgradeById('bowl');
    var pBowl = D.upgradePrice(uBowl);
    var cBefore = st.coins;
    D.buyUpgrade('bowl');
    ok('shop price scales with production and charges dynamic cost', pBowl > uBowl.price && st.coins === cBefore - pBowl && st.upgrades.bowl === 1, 'base=' + uBowl.price + ' price=' + pBowl + ' delta=' + (cBefore - st.coins));
    ok('decoration price scales from peak income', D.decoPrice(D.decoById('plant2')) > 200, D.decoPrice(D.decoById('plant2')));
    ok('high-value shop items exist', !!D.upgradeById('royalcrown') && !!D.upgradeById('observatory') && !!D.decoById('throne') && D.decoPrice(D.decoById('throne')) >= 320000);

    st = fresh(function (s) { s.exp = D.newExpForLevel(20) - 5; s.rebirths = 0; });
    D.addExp(99999999);
    ok('level has no cap before rebirth', D.levelInfo(st.exp).lv > 20 && D.levelCapNow() === Infinity, 'lv=' + D.levelInfo(st.exp).lv);
    st.rebirths = 1;
    D.addExp(99999999);
    ok('level has no cap after rebirth', D.levelInfo(st.exp).lv > 50, 'lv=' + D.levelInfo(st.exp).lv);

    st = fresh(function (s) { s.exp = D.newExpForLevel(120); s.rebirths = 0; });
    ok('high level save is preserved', D.levelInfo(st.exp).lv === 120, 'lv=' + D.levelInfo(st.exp).lv);

    var feedCostEl = document.querySelector('.act[data-act="feed"] .act-c');
    ok('home action shows coin symbol and tooltip', !!feedCostEl && feedCostEl.textContent.indexOf('◉') >= 0 && (document.querySelector('.act[data-act="feed"]').getAttribute('title') || '').indexOf('金币') >= 0);

    st = fresh(function (s) { s.rebirthUp = { autoFeed: 1, autoPlay: 1 }; s.autoToggles = {}; s.paw = 20; });
    D.renderRebirth();
    var rlist = document.getElementById('rebirthList');
    ok('rebirth main tab shows goals', /本轮目标/.test(rlist.textContent));
    var rt = document.querySelector('#rebirthSeg [data-rebseg="trial"]'); if (rt) rt.click();
    ok('rebirth trial tab shows trials', /试炼挑战/.test(rlist.textContent));
    var ru = document.querySelector('#rebirthSeg [data-rebseg="up"]'); if (ru) ru.click();
    ok('rebirth upgrade tab shows upgrades', /永久强化/.test(rlist.textContent) && /轮回起点/.test(rlist.textContent));
    var autoBtn = document.querySelector('[data-autotoggle="autoFeed"]');
    ok('automation toggle appears for owned upgrade', !!autoBtn && /关闭自动/.test(autoBtn.textContent));
    if (autoBtn) autoBtn.click();
    ok('automation toggle turns autoFeed off', D.autoEnabled('autoFeed') === false && D.getState().autoToggles.autoFeed === false);
    var autoBtn2 = document.querySelector('[data-autotoggle="autoFeed"]'); if (autoBtn2) autoBtn2.click();
    ok('automation toggle turns autoFeed back on', D.autoEnabled('autoFeed') === true);
    var rs = document.querySelector('#rebirthSeg [data-rebseg="star"]'); if (rs) rs.click();
    ok('rebirth star tab shows star altar', /星尘祭坛/.test(rlist.textContent));
    var rm = document.querySelector('#rebirthSeg [data-rebseg="main"]'); if (rm) rm.click();
    ok('rebirth returns to main tab', /本轮目标/.test(rlist.textContent));

    st = fresh(function (s) { s.rebirthUp = { autoFeed: 1 }; s.autoToggles = { autoFeed: false }; s.sat = 30; s.coins = 100; s.mood = 80; s.energy = 80; s.asleep = false; });
    var sat0 = st.sat;
    D.autoTick(Date.now());
    ok('disabled automation does not feed', st.sat === sat0, st.sat);
    st.autoToggles.autoFeed = true;
    D.autoTick(Date.now() + 1000);
    ok('enabled automation feeds again', st.sat > sat0, st.sat);

    st = fresh(function (s) { s.cats = ['orange', 'shorthair']; s.affinity = { orange: 0, shorthair: 0 }; s.expedCat = ''; s.exp = D.newExpForLevel(5); });
    var expTab = document.querySelector('.tab[data-tab="explore"]'); if (expTab) expTab.click();
    await sleep(20);
    var prepCollapsed = !!document.querySelector('#expedBox [data-expedprep]') && document.querySelectorAll('#expedBox [data-expedcat]').length === 0;
    var firstZoneCard = document.querySelector('#zoneList .zone-card');
    ok('explore starts with a compact departure summary', prepCollapsed && /出发准备/.test(document.getElementById('expedBox').textContent));
    ok('explore destination cards are visible above the fold', !!firstZoneCard && firstZoneCard.getBoundingClientRect().top < window.innerHeight, firstZoneCard && firstZoneCard.getBoundingClientRect().top);
    var prepBtn = document.querySelector('#expedBox [data-expedprep]'); if (prepBtn) prepBtn.click();
    await sleep(20);
    var pickBtns = document.querySelectorAll('#expedBox [data-expedcat]');
    ok('explore shows cat picker when editing departure', pickBtns.length === 2 && !!document.querySelector('#expedBox [data-expedcat="shorthair"]'));
    var idleBtn = document.querySelector('#expedBox [data-expedcat="shorthair"]'); if (idleBtn) idleBtn.click();
    await sleep(20);
    ok('idle cat can be selected for expedition', D.getState().expedCat === 'shorthair');
    var prepDone = document.querySelector('#expedBox [data-expedprep="1"]'); if (prepDone) prepDone.click();
    await sleep(20);
    ok('explore departure summary can be collapsed again', !document.querySelector('#expedBox [data-expedcat]'));
    D.dispatch('yard');
    var ex = D.getState().exped;
    ok('idle cat dispatched and active cat stays home', !!ex && ex.cat === 'shorthair' && D.activeAway() === false, ex && ex.cat);
    ok('expedition shows assigned cat', /美短/.test(document.getElementById('expedBox').textContent));

    st = fresh(function (s) {
      s.cats = ['orange', 'shorthair']; s.affinity = { orange: 0, shorthair: 0 };
      s.exped = { zone: 'yard', startAt: 0, endAt: 0, total: 1, eventTimes: [], eventIdx: 0, pendingEvent: null, cat: 'shorthair' };
    });
    var affOrange0 = st.affinity.orange || 0, affShort0 = st.affinity.shorthair || 0;
    D.finishExped(true, true);
    ok('expedition affinity goes to assigned cat', (st.affinity.shorthair || 0) > affShort0 && (st.affinity.orange || 0) === affOrange0, 'orange=' + st.affinity.orange + ' shorthair=' + st.affinity.shorthair);

    st = fresh(function (s) { s.exp = D.newExpForLevel(20); s.rebirthUp = { startLv: 3 }; s.rebirths = 1; });
    D.doRebirth(null, true);
    ok('start-level upgrade sets post-rebirth level', D.levelInfo(st.exp).lv === 10, 'lv=' + D.levelInfo(st.exp).lv);

    st = fresh(function (s) { s.exp = D.newExpForLevel(12); s.paw = 1000; });
    var funTab = document.querySelector('.tab[data-tab="fun"]'); if (funTab) funTab.click();
    await sleep(20);
    var funRb = document.querySelector('#funSeg [data-funseg="rebirth"]'); if (funRb) funRb.click();
    await sleep(20);
    var rebUp2 = document.querySelector('#rebirthSeg [data-rebseg="up"]'); if (rebUp2) rebUp2.click();
    await sleep(20);
    var rlist2 = document.getElementById('rebirthList');
    var maxScroll = rlist2.scrollHeight - rlist2.clientHeight;
    if (maxScroll > 30) {
      rlist2.scrollTop = Math.min(120, maxScroll);
      var beforeScroll = rlist2.scrollTop;
      D.renderRebirth();
      ok('rebirth upgrade rerender keeps scroll position', Math.abs(rlist2.scrollTop - beforeScroll) <= 2, beforeScroll + ' -> ' + rlist2.scrollTop);
    }

    st = fresh(function (s) { s.exp = D.newExpForLevel(15); });
    st.challenge.stage = 100; st.challenge.enemyHp = 1e9; st.challenge.active = true; st.challenge.defeated = false; st.challenge.hp = D.challengeCatHp(); st.challenge.stance = 'balance';
    st.asleep = false; st.exped = null;
    D.challengeTick();
    ok('high-level monster can one-shot low-level cat', st.challenge.defeated === true && st.challenge.hp === 0, 'hp=' + st.challenge.hp);
    ok('monster attack scales with stage', D.challengeEnemyAtk(1) < D.challengeEnemyAtk(20) && D.challengeEnemyAtk(20) < D.challengeEnemyAtk(60), D.challengeEnemyAtk(1) + ' / ' + D.challengeEnemyAtk(20) + ' / ' + D.challengeEnemyAtk(60));

    st = fresh(function (s) { s.exp = D.newExpForLevel(12); s.coins = 1000000; s.upgrades = {}; s.pets = 0; s.mood = 50; s.asleep = false; });
    D.buyUpgrade('autopet');
    ok('auto-pet upgrade is purchasable in workshop', st.upgrades.autopet === 1, st.upgrades.autopet);
    var funTab2 = document.querySelector('.tab[data-tab="fun"]'); if (funTab2) funTab2.click();
    await sleep(20);
    var funWork = document.querySelector('#funSeg [data-funseg="work"]'); if (funWork) funWork.click();
    await sleep(20);
    ok('workshop shows auto-pet upgrade', /自动猫爪/.test(document.getElementById('workList').textContent));
    var apUp2 = D.upgradeById('autopet');
    ok('auto-pet price is fixed and cheap', apUp2.fixed === true && D.upgradePrice(apUp2) === 500, D.upgradePrice(apUp2));
    st.workshop = { scratch: 50 };
    D.updatePricePeaks();
    ok('auto-pet price stays fixed at high production', D.upgradePrice(apUp2) === 500, D.upgradePrice(apUp2));
    var petsBefore = st.pets, moodBefore = st.mood, coinsBefore = st.coins, expBefore = st.exp;
    D.autoPetTick(Date.now() + 7000);
    ok('auto-pet clicks cat periodically', st.pets > petsBefore && st.mood > moodBefore, 'pets=' + st.pets + ' mood=' + st.mood);
    var autoClicks = st.pets - petsBefore;
    ok('auto-pet gives fixed small coins and exp', st.coins - coinsBefore === 2 * autoClicks && st.exp - expBefore === autoClicks, 'clicks=' + autoClicks + ' coins+' + (st.coins - coinsBefore) + ' exp+' + (st.exp - expBefore));
    var petsB2 = st.pets, coinsB2 = st.coins, expB2 = st.exp;
    D.applyAutoPets(3);
    ok('offline auto-pet grants fixed rewards', st.pets === petsB2 + 3 && st.coins - coinsB2 === 6 && st.exp - expB2 === 3, st.pets);

    ok('auto-pet levels shorten interval below 1s', D.autoPetInterval(1) === 6 && D.autoPetInterval(5) < 1 && D.autoPetInterval(10) < D.autoPetInterval(5), D.autoPetInterval(1) + ' / ' + D.autoPetInterval(5) + ' / ' + D.autoPetInterval(10));
    st = fresh(function (s) { s.exp = D.newExpForLevel(12); s.coins = 1000000; s.upgrades = {}; });
    ok('auto-pet upgrade cost increases with level', D.autoPetCost(0) === 500 && D.autoPetCost(1) > D.autoPetCost(0) && D.autoPetCost(9) > D.autoPetCost(5), D.autoPetCost(0) + ' / ' + D.autoPetCost(1) + ' / ' + D.autoPetCost(9));
    var apTotalCost = 0;
    for (var apc = 0; apc < 10; apc++) apTotalCost += D.autoPetCost(apc);
    for (var api = 0; api < 10; api++) D.buyUpgrade('autopet');
    ok('auto-pet upgrades to level 10', D.autoPetLevel() === 10 && st.upgrades.autopet === 10 && st.coins === 1000000 - apTotalCost, 'lv=' + D.autoPetLevel() + ' coins=' + st.coins + ' expected=' + (1000000 - apTotalCost));
    D.buyUpgrade('autopet');
    ok('auto-pet stops at max level', D.autoPetLevel() === 10 && st.coins === 1000000 - apTotalCost, 'coins=' + st.coins);
    var p0 = st.pets;
    D.autoPetTick(Date.now() + 1000);
    ok('max-level auto-pet clicks multiple times per second', st.pets >= p0 + 2, 'delta=' + (st.pets - p0));

    st = fresh(function (s) { s.exp = D.newExpForLevel(31); s.rebirths = 1; s.rebirthUp = { startLv: 10, autoRebirth: 1 }; s.autoToggles = {}; s.asleep = false; s.trial = null; });
    D.autoTick(Date.now());
    ok('auto-rebirth waits above boosted start level', st.rebirths === 1 && D.levelInfo(st.exp).lv === 31, 'rebirths=' + st.rebirths + ' lv=' + D.levelInfo(st.exp).lv);
    st.exp = D.newExpForLevel(42);
    D.autoTick(Date.now() + 1000);
    ok('auto-rebirth triggers at its threshold', st.rebirths === 2 && D.levelInfo(st.exp).lv === 31, 'rebirths=' + st.rebirths + ' lv=' + D.levelInfo(st.exp).lv);

    st = fresh(function (s) { s.workshop = { scratch: 50 }; s.coins = 1000000; s.policyAt = 0; });
    var coinBasePol = D.prodPerSec().coins;
    D.setPolicy('trade');
    var coinTradePol = D.prodPerSec().coins;
    ok('trade policy boosts coin output', st.policy === 'trade' && coinTradePol > coinBasePol * 1.15, coinBasePol + ' -> ' + coinTradePol);
    D.setPolicy('explore');
    ok('policy switching has cooldown', st.policy === 'trade');
    st = fresh(function (s) { s.exp = D.newExpForLevel(20); s.policyAt = 0; });
    var powBase = D.combatPower(), hpBasePolicy = D.challengeCatHp();
    D.setPolicy('challenge');
    ok('challenge policy raises combat power and hp', D.combatPower() > powBase && D.challengeCatHp() > hpBasePolicy, powBase + '->' + D.combatPower());

    st = fresh(function (s) { s.fish = 20; s.gearDust = 0; s.coins = 100000; });
    D.buyUpgrade('dust_exchange');
    ok('fish to gear dust exchange works', st.fish === 15 && st.gearDust === 25, st.fish + '/' + st.gearDust);
    var fishBeforeEx = st.fish, coinBeforeEx = st.coins;
    D.buyUpgrade('fish_exchange');
    ok('coin to fish exchange charges dynamic price', st.fish === fishBeforeEx + 1 && st.coins < coinBeforeEx, st.fish + ' coins=' + st.coins);

    st = fresh(function (s) { s.workshop = { scratch: 50 }; s.coins = 0; });
    var rg = D.returnGiftFor(8 * 86400000);
    ok('7-day return gift grants 6h production', !!rg && rg.hours === 6 && rg.coins > 0, rg && (rg.hours + 'h/' + rg.coins));
    ok('return gift only after 24h', D.returnGiftFor(3 * 3600000) === null);

    st = fresh(function (s) { s.exp = D.newExpForLevel(10); });
    st.daily.tasks.forEach(function (t) { st.daily.counters[t.type] = t.target; });
    st.weekly.tasks.forEach(function (t) { st.weekly.counters[t.type] = t.target; });
    D.claimAllTasks();
    ok('one-click daily and weekly claim', st.daily.tasks.every(function (t) { return t.claimed; }) && st.weekly.tasks.every(function (t) { return t.claimed; }));
    st = fresh(function (s) { s.lastSign = '2020-01-01'; s.pets = 300; });
    D.claimAllAch();
    ok('one-click achievement claim', st.achievements.sign1 === 1 && st.achievements.pet100 === 1);

    st = fresh(function (s) { s.exp = D.newExpForLevel(10); });
    D.showOfflineReport({ awayMs: 120000, gain: { coins: 1, exp: 1, fish: 0 } });
    var oqBtn = document.getElementById('offlineQuiet');
    if (oqBtn) oqBtn.click();
    ok('offline report can be muted for today', !!D.getSettings().offlineQuietDate && document.getElementById('offlineSheet').hidden, D.getSettings().offlineQuietDate);
    D.getSettings().offlineQuietDate = '';

    st = fresh();
    st.exped = { zone: 'yard', startAt: 0, endAt: 0, total: 0, eventTimes: [0], eventIdx: 0, pendingEvent: { id: 'stray', choices: [{ key: 'share', needFish: 1 }, { key: 'greet' }, { key: 'leave' }] }, cat: 'orange' };
    D.getSettings().autoEvents = true;
    var autoN = D.autoResolveExpedEvents(Date.now());
    ok('auto resolves offline expedition events', autoN === 1 && !st.exped.pendingEvent, autoN);
    D.getSettings().autoEvents = false;

    st = fresh();
    D.trackEvent('probe_event', { a: 1, nested: { x: 2 } });
    var evs = D.getLocalEvents();
    var lastEv = evs[evs.length - 1];
    ok('local analytics log stores flat events', lastEv && lastEv.n === 'probe_event' && lastEv.p.a === 1 && lastEv.p.nested === undefined, lastEv && JSON.stringify(lastEv));
    var tapLogs = [];
    window.tap = {
      getTapDBDataAnalysisManager: function () {
        return { initialize: function (o) { if (o.success) o.success({}); }, setUser: function () {}, logEvent: function (o) { tapLogs.push(o); } };
      }
    };
    D.initAnalytics();
    D.trackEvent('tapdb_probe', { v: 1 });
    ok('TapTap TapDB bridge logs events', tapLogs.some(function (x) { return x.eventName === 'tapdb_probe'; }), tapLogs.length);
    delete window.tap;

    st = fresh(function (s) { s.coins = 123; });
    var cloudWrites = 0, cloudCreates = 0;
    window.tap = {
      env: { USER_DATA_PATH: 'tapfile://usr' },
      getFileSystemManager: function () { return { writeFile: function (o) { cloudWrites++; if (o.success) o.success({}); } }; },
      getCloudSaveManager: function () {
        return {
          getArchiveList: function (o) { o.success({ saves: [] }); },
          createArchive: function (o) { cloudCreates++; if (o.success) o.success({}); },
          updateArchive: function (o) { cloudCreates++; if (o.success) o.success({}); }
        };
      }
    };
    var hadCloud = D.cloudSaveAvailable();
    D.cloudUpload();
    ok('TapTap cloud save upload path works with bridge', hadCloud && cloudWrites === 1 && cloudCreates === 1, cloudWrites + '/' + cloudCreates);
    delete window.tap;

    st = fresh(function (s) {
      s.coins = 5000; s.fish = 20; s.gearDust = 100; s.cats = ['orange', 'shorthair', 'cream']; s.activeCat = 'orange';
      s.supportCats = [];
      s.gearBag = [
        { slot: 'collar', rarity: 1, value: 5, name: '测试普通', affix: null },
        { slot: 'hat', rarity: 5, value: 20, name: '测试传说', affix: null }
      ];
      s.gear = { collar: { slot: 'collar', rarity: 3, value: 10, name: '测试稀有', affix: null }, hat: null, bell: null };
      s.challenge = { stage: 1, best: 0, enemyHp: 0, active: false, kills: 0, hp: 0, stance: 'balance', defeated: false, burstAt: 0, healAt: 0, focusAt: 0, focusUntil: 0 };
    });
    var beforePower = D.combatPower();
    D.toggleSupportCat('shorthair');
    ok('support cat increases combat power', D.supportCatCount() === 1 && D.combatPower() > beforePower, D.combatPower() + '/' + beforePower);
    D.toggleSupportCat('cream');
    ok('support cat cap is two', D.supportCatCount() === 2);
    D.toggleSupportCat('orange');
    ok('active cat cannot be support', D.supportCatCount() === 2);
    D.toggleSupportCat('cream'); D.toggleSupportCat('shorthair');

    ok('boss mechanics rotate', D.challengeMob(10).mech && D.challengeMob(10).mech.id === 'rage' && D.bossMechFor(20).id === 'regen' && D.bossMechFor(30).id === 'shield' && D.bossMechFor(40).id === 'charge');
    ok('challenge recommendation is positive', D.challengeRecommendFloor() >= 1);

    var nowD = new Date();
    var monthKey = nowD.getFullYear() + '-' + String(nowD.getMonth() + 1).padStart(2, '0');
    D.getState().season = { key: monthKey, best: 20, claimed: [] };
    var sg = D.seasonGoals().filter(function (g) { return g.id === 'clear20'; })[0];
    var sc0 = D.getState().coins;
    D.claimSeasonGoal('clear20');
    ok('season goal can be claimed', !!sg && D.getState().season.claimed.indexOf('clear20') >= 0 && D.getState().coins > sc0);

    var ord = D.dailyOrders()[0];
    var oc = D.getState().coins;
    D.claimOrder(ord.id);
    ok('daily order deducts cost and pays reward', D.getState().ordersClaimed.indexOf(ord.id) >= 0 && D.getState().coins !== oc);

    D.getState().returnGift = { days: 7, claimed: false };
    var rc = D.getState().coins;
    D.claimReturnGift();
    ok('return gift claim grants resources', D.getState().returnGift.claimed === true && D.getState().coins > rc);

    D.saveGearPreset(0);
    ok('gear preset saves equipped gear', !!(D.getState().gearPresets && D.getState().gearPresets[0] && D.getState().gearPresets[0].collar));
    D.toggleGearLock(0);
    ok('gear lock toggles', D.getState().gearBag[0].locked === true);
    D.shatterLowGear();
    ok('locked low gear survives bulk shatter', D.getState().gearBag.some(function (g) { return g.locked; }));
    D.toggleGearLock(0);
    D.shatterLowGear();
    ok('bulk shatter removes unlocked low gear', D.getState().gearBag.length === 1);
    D.getState().gear = { collar: null, hat: null, bell: null };
    D.applyGearPreset(0);
    ok('gear preset applies', !!(D.getState().gear && D.getState().gear.collar));

    var ns = D.nextStepAdvice();
    ok('next step advice exists', !!(ns && ns.text && ns.target));
    var dc = D.getState().coins;
    D.claimDexReward('dex3');
    ok('dex reward claims', D.getState().dexClaimed.indexOf('dex3') >= 0 && D.getState().coins > dc);

    st = fresh(function (s) {
      s.cats = ['orange', 'gold', 'qilin', 'shorthair', 'blue', 'charcoal'];
      s.activeCat = 'charcoal';
      s.affinity = { charcoal: 500, orange: 500 };
      s.coins = 1000; s.fish = 10; s.gearDust = 50;
      s.pets = 3; s.totalFeeds = 3; s.totalPlays = 3;
      s.deco = ['plant2', 'lamp'];
      s.challenge = { stage: 10, best: 10, enemyHp: 999999, active: true, kills: 0, hp: 1000, stance: 'balance', defeated: false, burstAt: 0, healAt: 0, focusAt: 0, focusUntil: 0, blessings: [], blessingOffer: [], catSkillAt: 0, catGuardUntil: 0, catFuryUntil: 0 };
      s.exped = null; s.expedCat = 'shorthair'; s.expedSquad = ['blue']; s.expedRoute = 'balanced';
    });
    ok('profession bonds detect 3 merchant cats', D.professionCount('merchant') === 3 && D.professionBond('merchant') === 0.1, D.professionBond('merchant'));
    D.chooseDailyFocus('coins');
    ok('daily focus locks and applies', D.dailyFocusId() === 'coins' && D.focusBuff('coins') === 0.1, D.focusBuff('coins'));
    D.chooseWeeklyFocus('prod');
    ok('weekly focus locks and applies', D.weeklyFocusId() === 'prod' && D.weeklyFocusBonus('prod') === 0.06, D.weeklyFocusBonus('prod'));
    D.offerChallengeBlessing();
    var offer = D.getState().challenge.blessingOffer;
    ok('challenge offers three blessings', offer.length === 3, offer.join(','));
    D.chooseChallengeBlessing(offer[0]);
    ok('challenge blessing is applied', D.getState().challenge.blessings.length === 1 && D.getState().challenge.blessingOffer.length === 0 && D.getState().challenge.active === true);
    var ehp0 = D.getState().challenge.enemyHp;
    D.useCatSkill();
    ok('cat active skill works and goes on cooldown', D.getState().challenge.enemyHp < ehp0 && D.getState().challenge.catSkillAt > 0, D.getState().challenge.enemyHp + '/' + ehp0);
    var cafeR = D.cafeRewardFor('warm');
    var c0 = D.getState().coins;
    D.claimCafe('warm');
    ok('cafe business claims once per day', D.getState().cafe.done === true && D.getState().coins > c0 && cafeR.coins > 0);
    var c1 = D.getState().coins;
    D.claimCafe('warm');
    ok('cafe cannot be claimed twice', D.getState().coins === c1);
    D.claimChapter('ch1');
    ok('chapter reward claims', D.getState().chaptersClaimed.indexOf('ch1') >= 0);
    D.claimCatStory('charcoal');
    ok('cat story unlocks with affinity', D.getState().catStories.indexOf('charcoal') >= 0);
    D.maybeAddDiary(2 * 3600 * 1000);
    ok('offline diary records an entry', Array.isArray(D.getState().diary) && D.getState().diary.length >= 1);
    ok('expedition squad and route apply', D.validExpedSquad().indexOf('blue') >= 0 && D.expedSquadBonus() > 0);
    D.setExpedRoute('risk');
    ok('expedition route selection works', D.getState().expedRoute === 'risk');
    var code = D.encodeShare({ n: '好友猫', b: 33, wb: 12, c: 5, d: 3 });
    var decoded = D.decodeShare(code);
    ok('share card code roundtrips', decoded && decoded.n === '好友猫' && decoded.b === 33);
    ok('challenge board renders', D.challengeBoardHtml().indexOf('挑战周榜') >= 0);

    st = fresh(function (s) { s.workshop = { scratch: 50 }; s.exp = D.newExpForLevel(20); s.coins = 0; s.upgrades = {}; });
    var shopBowl = D.upgradeById('bowl');
    var priceNoFocus = D.upgradePrice(shopBowl);
    st.dailyFocus = { date: new Date().getFullYear() + '-' + String(new Date().getMonth() + 1).padStart(2, '0') + '-' + String(new Date().getDate()).padStart(2, '0'), id: 'coins' };
    var priceWithFocus = D.upgradePrice(shopBowl);
    ok('daily focus does not inflate shop prices', priceWithFocus === priceNoFocus, priceNoFocus + ' -> ' + priceWithFocus);
    var plant = D.decoById('plant2');
    var plantBefore = D.decoPrice(plant);
    st.pricePeakCoins = 999999999;
    var plantAfter = D.decoPrice(plant);
    ok('decoration price ignores historical peak inflation', plantAfter === plantBefore, plantBefore + ' -> ' + plantAfter);
    ok('shop dynamic pricing remains active', priceNoFocus > shopBowl.price, priceNoFocus + ' vs base ' + shopBowl.price);

    st = fresh(function (s) {
      s.challenge = { stage: 10, best: 10, enemyHp: 999999, active: true, kills: 0, hp: 1000, stance: 'balance', defeated: false, burstAt: 0, healAt: 0, focusAt: 0, focusUntil: 0, blessings: [], blessingOffer: [], blessingUntil: 0, catSkillAt: 0, catGuardUntil: 0, catFuryUntil: 0 };
    });
    D.offerChallengeBlessing();
    ok('blessing offer sets auto-pick deadline', D.getState().challenge.blessingOffer.length === 3 && D.getState().challenge.blessingUntil > Date.now());
    D.getState().challenge.blessingUntil = Date.now() - 1;
    D.challengeBlessingTick(Date.now());
    ok('expired blessing auto-picks randomly', D.getState().challenge.blessings.length === 1 && D.getState().challenge.blessingOffer.length === 0);

    st = fresh(function (s) {
      s.exp = D.newExpForLevel(20);
      s.unlocked = { explore: true, mini: true, shop: true, cats: true, fun: true, games: true, challenge: true };
      s.coins = 1000000;
      s.challenge = { stage: 10, best: 9, enemyHp: 999999, active: true, kills: 0, hp: 0, stance: 'balance', defeated: false, burstAt: 0, healAt: 0, focusAt: 0, focusUntil: 0, blessings: [], blessingOffer: [], blessingUntil: 0, catSkillAt: 0, catGuardUntil: 0, catFuryUntil: 0 };
    });
    var abUp = D.upgradeById('autobless');
    ok('shop lists auto blessing compass upgrade', !!abUp && abUp.name === '祝福罗盘' && D.upgradePrice(abUp) > 0);
    var funTabB = document.querySelector('.tab[data-tab="fun"]'); if (funTabB) funTabB.click();
    await sleep(40);
    var shopSegB = document.querySelector('[data-funseg="shop"]'); if (shopSegB) shopSegB.click();
    await sleep(40);
    ok('shop renders auto blessing compass', /祝福罗盘/.test(document.getElementById('shopList').textContent) && !!document.querySelector('#shopList [data-buyup="autobless"]'));
    D.buyUpgrade('autobless');
    ok('buying compass unlocks and enables auto blessing', st.autoBlessUnlocked === true && st.autoBless === true);
    D.doRebirth(null, true);
    ok('auto blessing unlock survives rebirth', D.getState().autoBlessUnlocked === true && D.getState().autoBless === true);

    st = fresh(function (s) {
      s.autoBlessUnlocked = true; s.autoBless = true;
      s.challenge = { stage: 10, best: 9, enemyHp: 999999, active: true, kills: 0, hp: 0, stance: 'balance', defeated: false, burstAt: 0, healAt: 0, focusAt: 0, focusUntil: 0, blessings: [], blessingOffer: [], blessingUntil: 0, catSkillAt: 0, catGuardUntil: 0, catFuryUntil: 0 };
    });
    D.offerChallengeBlessing();
    ok('auto blessing selects immediately when enabled', st.challenge.blessings.length === 1 && st.challenge.blessingOffer.length === 0 && st.challenge.active === true, st.challenge.blessings.join(','));

    st = fresh(function (s) {
      s.autoBlessUnlocked = true; s.autoBless = false;
      s.challenge = { stage: 10, best: 9, enemyHp: 999999, active: true, kills: 0, hp: 0, stance: 'balance', defeated: false, burstAt: 0, healAt: 0, focusAt: 0, focusUntil: 0, blessings: [], blessingOffer: [], blessingUntil: 0, catSkillAt: 0, catGuardUntil: 0, catFuryUntil: 0 };
    });
    D.offerChallengeBlessing();
    ok('auto blessing off still offers manual choices', st.challenge.blessingOffer.length === 3);
    D.autoBlessToggle();
    ok('turning auto blessing on picks current offer', st.autoBless === true && st.challenge.blessings.length === 1 && st.challenge.blessingOffer.length === 0);
    D.autoBlessToggle();
    ok('auto blessing can be turned off again', st.autoBless === false);

    st = fresh(function (s) {
      s.exp = D.newExpForLevel(20);
      s.unlocked = { explore: true, mini: true, shop: true, cats: true, fun: true, games: true, challenge: true };
      s.coins = 1000000;
      s.autoBlessUnlocked = true; s.autoBless = false;
      s.cats = ['orange', 'shorthair']; s.activeCat = 'orange';
      s.challenge = { stage: 10, best: 9, enemyHp: 999999, active: true, kills: 0, hp: 0, stance: 'balance', defeated: false, burstAt: 0, healAt: 0, focusAt: 0, focusUntil: 0, blessings: [], blessingOffer: [], blessingUntil: 0, catSkillAt: 0, catGuardUntil: 0, catFuryUntil: 0 };
    });
    var exTabB = document.querySelector('.tab[data-tab="explore"]'); if (exTabB) exTabB.click();
    await sleep(30);
    var chSegB = document.querySelector('#advSeg [data-advseg="challenge"]'); if (chSegB) chSegB.click();
    await sleep(30);
    D.offerChallengeBlessing();
    D.renderChallenge();
    await sleep(30);
    var bcard = document.getElementById('chBlessingCard');
    var teamRow = document.getElementById('chTeamRow');
    ok('blessing choices are placed above battle controls', !!bcard && !!teamRow && bcard.getBoundingClientRect().top < teamRow.getBoundingClientRect().top, bcard && (bcard.getBoundingClientRect().top + '/' + (teamRow && teamRow.getBoundingClientRect().top)));
    ok('blessing card exposes auto-select toggle after purchase', !!document.querySelector('#challengeBox [data-autobless]'));

    st = fresh(function (s) { s.coins = 0; s.workshop = {}; s.exp = D.newExpForLevel(10); s.unlocked = { explore: true, mini: true, shop: true, cats: true, fun: true, games: true }; });
    var funTab = document.querySelector('.tab[data-tab="fun"]'); if (funTab) funTab.click();
    await sleep(40);
    var workSeg = document.querySelector('[data-funseg="work"]'); if (workSeg) workSeg.click();
    await sleep(40);
    var prodBtn = document.querySelector('#workList [data-buyprod]');
    var wasOff = !!prodBtn && prodBtn.classList.contains('off');
    D.getState().coins = 100000000;
    D.updateWorkAffordability();
    ok('workshop upgrade button becomes clickable without switching tabs', wasOff && !!prodBtn && !prodBtn.classList.contains('off') && !prodBtn.disabled, JSON.stringify({ wasOff: wasOff, hasBtn: !!prodBtn, cls: prodBtn && prodBtn.className, dis: prodBtn && prodBtn.disabled, view: (document.querySelector('.view.active') || {}).id, workLen: (document.getElementById('workList') || {}).innerHTML ? document.getElementById('workList').innerHTML.length : -1, unlocked: JSON.stringify(D.getState().unlocked) }));

    st = fresh(function (s) { s.pets = 300; s.achievements = {}; });
    var tasksTab = document.querySelector('.tab[data-tab="tasks"]'); if (tasksTab) tasksTab.click();
    await sleep(60);
    var achSeg = document.querySelector('#taskSeg [data-seg="ach"]');
    var achList = document.getElementById('achList');
    ok('task tab jumps to claimable achievement', !!achSeg && achSeg.classList.contains('active') && !!achList && !achList.hidden);

    st = fresh(function (s) { s.deco = ['plant2']; s.decoPos = {}; });
    var decoEl = document.querySelector('.deco-item[data-deco="plant2"]');
    if (decoEl) {
      var dr = decoEl.getBoundingClientRect();
      decoEl.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: dr.left + 2, clientY: dr.top + 2, pointerId: 1 }));
      await sleep(380);
      document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: dr.left + 40, clientY: dr.top + 50, pointerId: 1 }));
      document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: dr.left + 40, clientY: dr.top + 50, pointerId: 1 }));
      var dp = D.getState().decoPos && D.getState().decoPos.plant2;
      ok('decoration can be dragged and position persists', !!dp && typeof dp.x === 'number' && typeof dp.y === 'number', JSON.stringify(dp));
    } else {
      ok('decoration can be dragged and position persists', false, 'no deco element');
    }

    st = fresh(function (s) {
      s.exp = D.newExpForLevel(20);
      s.unlocked = { explore: true, mini: true, shop: true, cats: true, fun: true, games: true };
      s.cats = ['orange', 'shorthair', 'blue', 'charcoal']; s.activeCat = 'orange'; s.expedCat = 'shorthair'; s.expedSquad = ['blue', 'charcoal'];
      s.workshop = { scratch: 50 }; s.coins = 5000; s.exped = null; s.expedRun = null;
    });
    D.startExpedRun('yard');
    var er = D.getState().expedRun;
    ok('roguelike expedition starts with map and three-cat squad', !!er && er.map.length === 6 && er.map[5][0].type === 'boss' && er.squad.length === 3, er && (er.map.length + '/' + er.squad.length));
    D.pickExpedNode(0);
    er = D.getState().expedRun;
    ok('expedition battle node resolves', !!er && er.log.length > 0 && (er.layer > 0 || er.done), er && (er.layer + '/' + er.done));
    if (er && !er.done) {
      D.offerExpedBlessing(er);
      var rn = D.getState().expedRun;
      if (rn && rn.pending && rn.pending.type === 'blessing') {
        var bid = rn.pending.choices[0];
        D.pickExpedBlessing(bid);
        ok('expedition blessing choice applies', D.getState().expedRun.buffs.indexOf(bid) >= 0);
      } else { ok('expedition blessing choice applies', true); }
      D.abandonExpedRun();
    }
    ok('expedition settles and can be abandoned', !!(D.getState().expedRun && D.getState().expedRun.done === true && /◉/.test(D.getState().expedRun.rewardText || '')));
    ok('completed expedition card is cleared from explore box', !document.querySelector('#expedBox .exped-card'));

    st = fresh(function (s) {
      s.exp = D.newExpForLevel(20);
      s.unlocked = { explore: true, mini: true, shop: true, cats: true, fun: true, games: true, challenge: true };
      s.cats = ['orange', 'shorthair', 'blue', 'charcoal']; s.activeCat = 'orange'; s.supportCats = ['shorthair', 'blue'];
      s.challenge = { stage: 10, best: 9, enemyHp: 0, active: false, kills: 0, hp: 0, stance: 'balance', defeated: false, burstAt: 0, healAt: 0, focusAt: 0, focusUntil: 0, blessings: [], blessingOffer: [], blessingUntil: 0, catSkillAt: 0, catGuardUntil: 0, catFuryUntil: 0 };
    });
    var exTab2 = document.querySelector('.tab[data-tab="explore"]'); if (exTab2) exTab2.click();
    await sleep(30);
    var chSeg2 = document.querySelector('#advSeg [data-advseg="challenge"]'); if (chSeg2) chSeg2.click();
    await sleep(40);
    var chBox2 = document.getElementById('challengeBox');
    ok('battle renders intent, team energy and auto toggle', !!chBox2 && /敌方意图/.test(chBox2.textContent) && !!document.getElementById('chAutoBtn') && document.querySelectorAll('#chTeamRow [data-battle-ult]').length === 3);
    var btl = D.getState().challenge;
    ok('battle team fills three cats with positions and weakness', D.battleTeamIds().length === 3 && D.battleTeamInfo().length === 3 && D.battleTeamInfo()[0].pos === '前' && !!D.ensureBattleState(btl, false).weak);
    var bs = D.ensureBattleState(btl, false);
    ok('boss has a toughness break gauge', bs.breakMax > 0 && bs.breakHp === bs.breakMax, JSON.stringify({ max: bs.breakMax, hp: bs.breakHp }));
    D.toggleChallenge();
    bs = D.ensureBattleState(btl, false);
    var autoWas = bs.auto;
    D.toggleBattleAuto();
    ok('manual/auto battle can be toggled', D.ensureBattleState(D.getState().challenge, false).auto === !autoWas);
    D.toggleBattleAuto();
    var leaderId = D.battleTeamIds()[0];
    var enBefore = D.ensureBattleState(D.getState().challenge, false).energy[leaderId];
    D.getState().challenge.battle.energy[leaderId] = 100;
    D.battleUltimateFor(leaderId);
    ok('manual ultimate consumes energy', D.getState().challenge.battle.energy[leaderId] === 0 && enBefore >= 0);
    var enemyB = D.getState().challenge.enemyHp > 0 ? D.getState().challenge.enemyHp : D.challengeMaxHp(D.getState().challenge.stage);
    D.getState().challenge.enemyHp = enemyB;
    D.getState().challenge.hp = D.challengeCatHp();
    D.getState().challenge.stage = 10;
    D.getState().challenge.battle = null;
    D.ensureBattleState(D.getState().challenge, false);
    D.challengeTick();
    var after = D.getState().challenge;
    ok('three-cat round deals damage and enemy responds', after.stage > 10 || after.enemyHp < enemyB || after.hp < D.challengeCatHp(), JSON.stringify({ stage: after.stage, enemyHp: after.enemyHp, hp: after.hp }));

    st = fresh(function (s) { s.exp = D.newExpForLevel(5); s.unlocked = { explore: false, mini: false, shop: true, cats: false, fun: false, games: false }; });
    ok('workshop facilities stay locked before workshop unlock', D.producerUnlocked(D.producerById('scratch')) === false && D.producerUnlocked(D.producerById('fishshop')) === false);
    var funTab3 = document.querySelector('.tab[data-tab="fun"]'); if (funTab3) funTab3.click();
    await sleep(60);
    var workList3 = document.getElementById('workList');
    var shopPane3 = document.getElementById('shopPane');
    var wBtn3 = document.querySelector('#funSeg [data-funseg="work"]'); if (wBtn3) wBtn3.click();
    await sleep(40);
    ok('workshop sub-tab stays locked before Lv.8', !!workList3 && workList3.hidden && !!shopPane3 && !shopPane3.hidden);
    st = fresh(function (s) { s.exp = D.newExpForLevel(10); });
    ok('facilities unlock only after workshop unlock', D.producerUnlocked(D.producerById('scratch')) === true && D.producerUnlocked(D.producerById('fishshop')) === true);

    st = fresh(function (s) { s.exp = D.newExpForLevel(10); s.sat = 40; s.coins = 100; s.asleep = false; });
    ok('home HUD, rings, hotspots and drawer are present', !!document.getElementById('homeHud') && document.querySelectorAll('#homeRings .hud-ring').length === 5 && document.querySelectorAll('.room-act').length === 4 && document.getElementById('homeSheet').hidden === true);
    var hudBtn = document.querySelector('#homeHud [data-homesheet="status"]'); if (hudBtn) hudBtn.click();
    await sleep(30);
    var hsEl = document.getElementById('homeSheet');
    ok('home drawer opens on status pane', !!hsEl && !hsEl.hidden && document.querySelector('#homeSheet [data-homepane="status"]').hidden === false && /亲密/.test((document.getElementById('homeStatusDetail') || {}).textContent || ''));
    var diaryTab = document.querySelector('#homeSheetTabs [data-homesheet="diary"]'); if (diaryTab) diaryTab.click();
    await sleep(20);
    ok('home drawer tabs switch panes', document.querySelector('#homeSheet [data-homepane="diary"]').hidden === false && document.querySelector('#homeSheet [data-homepane="status"]').hidden === true);
    var decorTab = document.querySelector('#homeSheetTabs [data-homesheet="decor"]'); if (decorTab) decorTab.click();
    await sleep(20);
    ok('home decor pane renders owned decorations', /我的布置/.test((document.getElementById('homeDecorInfo') || {}).textContent || ''));
    var todayTab = document.querySelector('#homeSheetTabs [data-homesheet="today"]'); if (todayTab) todayTab.click();
    await sleep(20);
    ok('home today pane holds sign-in, gift and mini-game', document.querySelector('#homeSheet [data-homepane="today"]').hidden === false && !!document.getElementById('onlineBtn') && !!document.getElementById('signBtn') && !!document.getElementById('miniBtn'));
    var closeHomeBtn = document.querySelector('#homeSheet [data-closehome]'); if (closeHomeBtn) closeHomeBtn.click();
    await sleep(20);
    ok('home drawer closes', hsEl.hidden === true);
    var roomFeed = document.querySelector('.room-act[data-act="feed"]'); if (roomFeed) roomFeed.click();
    await sleep(30);
    ok('room hotspot feeds the cat', D.getState().sat > 40, 'sat=' + D.getState().sat);

    var setBtnP = document.getElementById('setBtn'); if (setBtnP) setBtnP.click();
    await sleep(20);
    var fbBtn = document.getElementById('setFeedback'); if (fbBtn) fbBtn.click();
    await sleep(20);
    var fbSheet = document.getElementById('feedbackSheet');
    ok('feedback sheet opens with diagnostics', !!fbSheet && !fbSheet.hidden && /版本：v/.test(fbSheet.textContent) && !!document.getElementById('feedbackCopy'));
    if (fbSheet) fbSheet.hidden = true;
    var setCloseP = document.getElementById('setClose'); if (setCloseP) setCloseP.click();

    localStorage.setItem('meow_house_tab_lock_v1', JSON.stringify({ id: 'other_tab', at: Date.now() }));
    var gotLock = D.acquireTabLock(false);
    ok('multi-tab lock blocks secondary writer', gotLock === false && document.getElementById('tabLockOverlay') && !document.getElementById('tabLockOverlay').hidden);
    D.acquireTabLock(true);
    ok('multi-tab takeover restores write permission', D.getTabLockOwner() === true && document.getElementById('tabLockOverlay').hidden);

    st = fresh();
    D.tick();
    ok('tick runs cleanly after fresh', !!D.getState());
  } catch (e) {
    results.push({ name: 'UNCAUGHT', pass: false, extra: String(e && e.stack || e) });
  }
  return results;
})()`;

async function main() {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'miaowu-test-'));
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--mute-audio', '--remote-debugging-port=' + DEBUG_PORT, '--user-data-dir=' + profile, 'about:blank'], { stdio: 'ignore' });
  const errors = [];
  let ws;
  try {
    let page = null;
    for (let i = 0; i < 80; i++) {
      await sleep(150);
      try {
        const list = await (await fetch('http://127.0.0.1:' + DEBUG_PORT + '/json/list')).json();
        page = list.find(p => p.type === 'page');
        if (page) break;
      } catch (e) {}
    }
    if (!page) throw new Error('no chrome page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
    let seq = 0;
    const pending = new Map();
    ws.addEventListener('message', ev => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); if (m.error) p.rej(new Error(JSON.stringify(m.error))); else p.res(m.result); return; }
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params.exceptionDetails;
        errors.push('EX: ' + (d.exception && (d.exception.description || d.exception.value) || d.text));
      }
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
        errors.push('CONSOLE: ' + m.params.args.map(a => a.value || a.description || '').join(' '));
      }
    });
    const send = (method, params) => new Promise((res, rej) => { const id = ++seq; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params: params || {} })); });
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?debug=1' });
    let ready = false;
    for (let i = 0; i < 80; i++) {
      await sleep(150);
      try {
        const r = await send('Runtime.evaluate', { expression: '!!(window.__miaowuDebug && document.readyState === "complete")', returnByValue: true });
        if (r && r.result && r.result.value) { ready = true; break; }
      } catch (e) {}
    }
    if (!ready) throw new Error('game did not boot');
    await sleep(300);
    const evalRes = await send('Runtime.evaluate', { expression: pageTests, awaitPromise: true, returnByValue: true });
    const results = evalRes && evalRes.result && evalRes.result.value;
    let passed = 0, failed = 0;
    const fails = [];
    if (Array.isArray(results)) {
      for (const r of results) { if (r.pass) passed++; else { failed++; fails.push(r); } }
      console.log(JSON.stringify({ passed, failed, fails, errors }, null, 2));
    } else {
      console.log(JSON.stringify({ error: 'no results', evalRes, errors }, null, 2));
    }
    process.exitCode = (failed || errors.length) ? 1 : 0;
  } catch (e) {
    console.log(JSON.stringify({ fatal: String(e && e.stack || e), errors }, null, 2));
    process.exitCode = 1;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
  }
}
main();
