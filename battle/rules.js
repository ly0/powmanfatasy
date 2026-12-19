'use strict';
// The browser and server run the same fixed-step simulation. All durations
// below are seconds of active play. Level choices never pause the party.
globalThis.Bell = {};
(() => {
  const STEP = 1 / 30,
    FINALE = 20 * 60,
    LIMIT = 22 * 60,
    W = 3456,
    H = 2304;
  // W and H describe the minimap window, not the world. A numeric guard well
  // beyond one round's travel keeps coordinates stable even for bogus input.
  const edge = 2 ** 24;
  const bounds = { x: -edge, y: -edge, right: edge, bottom: edge };
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const locate = (x, y) => ({ x: clamp(x, bounds.x, bounds.right), y: clamp(y, bounds.y, bounds.bottom) });
  const ray = (a, b, limit) => {
    const dx = b.x - a.x,
      dy = b.y - a.y,
      k = Math.min(1, limit / (Math.hypot(dx, dy) || 1));
    return locate(a.x + dx * k, a.y + dy * k);
  };
  const segment = (p, a, b) => {
    const x = b.x - a.x,
      y = b.y - a.y,
      f = clamp(((p.x - a.x) * x + (p.y - a.y) * y) / (x * x + y * y || 1), 0, 1);
    return Math.hypot(p.x - a.x - x * f, p.y - a.y - y * f);
  };
  function closest(origin, targets, range = Infinity, check = () => true) {
    let pick = null;
    for (const p of targets) {
      if (p.hp <= 0 || Math.abs(p.x - origin.x) > range || Math.abs(p.y - origin.y) > range || !check(p))
        continue;
      const d = distance(origin, p);
      if (d <= range) {
        range = d;
        pick = p;
      }
    }
    return pick;
  }
  const factions = [
    { name: '修仙', color: '#6df6c5', icon: 'blades' },
    { name: '魔法', color: '#dfabff', icon: 'gem' },
    { name: '科技', color: '#ffc26c', icon: 'gear' },
  ];
  const roster = {};
  const skill = (name, icon, cd, reach, r, desc, mode = 'area') => ({ name, icon, cd, reach, r, desc, mode });
  function hero(id, name, title, role, hp, speed, damage, rate, range, skills) {
    const index = Object.keys(roster).length,
      faction = Math.floor(index / 4);
    roster[id] = {
      id,
      name,
      title,
      role,
      hp,
      speed,
      damage,
      rate,
      range,
      skills,
      index,
      faction,
      color: factions[faction].color,
    };
  }
  hero('poet', '醉风', '诗剑仙', '突击', 325, 258, 38, 0.47, 205, [
    skill('流光剑', 'blades', 2.6, 500, 72, '斩出穿透剑气，击退沿途魔物', 'line'),
    skill('踏月行', 'slash', 6, 320, 138, '化为剑光突进，落点回旋斩并短暂无敌', 'line'),
    skill('万剑归潮', 'swords', 0, 395, 275, '剑阵落下，连续追斩并回复生命'),
  ]);
  hero('sage', '玄青', '御器散修', '输出', 278, 228, 33, 0.54, 445, [
    skill('青锋轮', 'blades', 3, 490, 95, '飞轮穿过敌群，折返再斩一次', 'line'),
    skill('镇魂鼎', 'lotus', 7.5, 410, 152, '掷鼎镇住魔物，毒雾持续侵蚀'),
    skill('九霄御宝', 'star', 0, 480, 380, '召出多件法宝，追击附近的魔物', 'self'),
  ]);
  hero('lotus', '映荷', '莲华医修', '治疗', 290, 236, 32, 0.54, 416, [
    skill('缚灵藤', 'lotus', 3, 430, 138, '花藤缠住敌人，造成伤害并定身'),
    skill('回春阵', 'heart', 7, 430, 184, '展开莲阵，持续治疗并伤害阵内魔物', 'ally'),
    skill('净世莲华', 'sun', 0, 0, 520, '全队回春并获得护盾，净化身边敌人', 'self'),
  ]);
  hero('monk', '抱岳', '金身武僧', '守护', 440, 220, 66, 0.72, 143, [
    skill('震山拳', 'burst', 2.9, 340, 88, '拳风贯穿并震晕前方敌人', 'line'),
    skill('不动如山', 'shield', 7.5, 0, 255, '嘲讽附近魔物，自身获得护盾并反伤', 'self'),
    skill('金刚降魔', 'sun', 0, 0, 305, '唤出金身，持续震击，减免队友伤害', 'self'),
  ]);
  hero('mage', '星烬', '星火法师', '输出', 260, 235, 38, 0.61, 440, [
    skill('爆炎弹', 'fire', 2.7, 505, 140, '在落点引爆火球，造成范围伤害'),
    skill('霜星', 'ice', 6.8, 430, 188, '冰封范围内的魔物，阻止其进攻'),
    skill('流星火雨', 'star', 0, 490, 260, '连续坠落流星，轰炸大片区域'),
  ]);
  hero('angel', '祈羽', '鸣铃天使', '治疗', 270, 253, 30, 0.53, 440, [
    skill('圣光铃', 'heart', 3.6, 690, 145, '远程连结队友持续治疗，满血转护盾，圣光伤敌', 'ally'),
    skill('羽光环', 'sun', 6, 460, 178, '振翼升空，向目标投下圣光并击退魔物'),
    skill('破晓颂歌', 'bell', 0, 0, 490, '唤醒倒地队友，治疗全队并降下圣光', 'self'),
  ]);
  hero('ice', '凛珀', '冰晶卫士', '守护', 425, 211, 58, 0.69, 171, [
    skill('寒锋阵', 'ice', 3.1, 355, 100, '冰锥穿刺，冻结路径上的敌人', 'line'),
    skill('镜冰盾', 'shield', 7.5, 425, 198, '为附近队友加盾，守护圈拦截敌方飞弹', 'ally'),
    skill('凛冬王座', 'crown', 0, 0, 365, '大范围暴风雪冰封敌军并反复造成伤害', 'self'),
  ]);
  hero('storm', '夜弦', '雷咒术士', '输出', 268, 242, 29, 0.47, 441, [
    skill('连锁闪电', 'burst', 2.5, 505, 95, '从落点向多名敌人连锁放电'),
    skill('暗星引力', 'gem', 6.5, 445, 196, '用暗星将魔物牵引至中心并持续伤害'),
    skill('天雷万钧', 'star', 0, 0, 560, '唤来多次落雷，追踪身边的敌人', 'self'),
  ]);
  hero('rifle', '铜雀', '机巧枪手', '输出', 285, 237, 25, 0.31, 484, [
    skill('磁轨射击', 'rifle', 2.6, 630, 61, '磁轨弹穿透前方整条路径', 'line'),
    skill('哨兵机枭', 'gear', 8, 410, 325, '布置会自动射击的机械哨兵'),
    skill('火力全开', 'aim', 0, 0, 550, '高速倾泻弹幕，自动锁定附近敌人', 'self'),
  ]);
  hero('walker', '苔甲', '四足机兵', '守护', 432, 205, 15, 0.19, 375, [
    skill('破阵钉', 'burst', 3, 465, 75, '发射贯穿钉，击退并眩晕目标', 'line'),
    skill('旋磁力场', 'gear', 7.5, 0, 184, '旋转磁环，挡下飞弹并推开周围魔物', 'self'),
    skill('地心脉冲', 'shell', 0, 0, 330, '吸附四周魔物，随后爆发强力冲击', 'self'),
  ]);
  hero('smith', '焰砧', '重锤铁卫', '守护', 470, 208, 79, 0.83, 150, [
    skill('熔铁重击', 'hammer', 3, 295, 116, '重锤撕裂大地，震晕前方的魔物', 'line'),
    skill('炉心壁垒', 'shield', 7, 0, 210, '举盾挡住前方飞弹，为身边队友提供护甲', 'facing'),
    skill('裂地轰鸣', 'fire', 0, 0, 365, '连砸地面，眩晕大片敌人并恢复护甲', 'self'),
  ]);
  hero('pilot', '赤隼', '火箭飞兵', '突击', 287, 250, 54, 0.79, 430, [
    skill('蜂群火箭', 'shell', 2.9, 520, 154, '齐射多枚火箭，轰击并击退敌群'),
    skill('喷射跃升', 'gear', 6.6, 300, 147, '向前腾空，躲开伤害并引爆落点', 'line'),
    skill('空袭指令', 'aim', 0, 490, 265, '腾空发射密集弹雨并轰炸目标区域'),
  ]);
  const guests = [
    ['fox', '绯璃', '狐火巫女', '狐火在魔物间传递，灼烧整群敌人', 'fire'],
    ['elf', '青芽', '林地游侠', '连发穿透箭，清理前方敌群', 'burst'],
    ['panda', '竹隐', '竹林武师', '横扫身边魔物，震晕近身敌人', 'hammer'],
    ['medic', '小葵', '游方机医', '为受伤的队友送来急救，发射电弧弹', 'heart'],
    ['cloud', '听雷', '云游真君', '在敌群中降下落雷', 'star'],
    ['bard', '弦歌', '星海乐师', '演奏战歌，为全队加盾并恢复生命', 'bell'],
  ].map(([id, name, title, desc, icon]) => ({ id, name, title, desc, icon }));
  const beasts = [
    ['slime', '角团', 58, 65, 13, 22],
    ['bat', '夜蝠', 43, 128, 10, 18],
    ['cap', '赤菇', 86, 80, 17, 23],
    ['bow', '骸骨弓手', 80, 74, 18, 22],
    ['shade', '暗咒师', 115, 72, 24, 23],
    ['boar', '铁角', 148, 96, 23, 27],
    ['rock', '晶岩巨像', 255, 59, 29, 34],
    ['wolf', '霜狼', 122, 137, 19, 24],
    ['king', '绯冠菇王', 1, 65, 32, 52],
    ['darkKnight', '黑焰骑士', 1, 81, 36, 54],
    ['dragon', '寒霜翼龙', 1, 92, 39, 58],
    ['eclipse', '蚀月魔龙', 1, 81, 43, 72],
  ].map(([id, name, hp, speed, damage, r]) => ({ id, name, hp, speed, damage, r }));
  Object.assign(Bell, {
    STEP,
    FINALE,
    LIMIT,
    W,
    H,
    bounds,
    clamp,
    distance,
    locate,
    ray,
    segment,
    closest,
    factions,
    roster,
    guests,
    beasts,
  });
})();
