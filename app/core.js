/* ============================================================
 * core.js — 核心逻辑层（浏览器 / Node 双环境加载）
 * 只含纯逻辑与状态操作，不直接操作 DOM。
 * ============================================================ */
(function (root) {
'use strict';

// ---------- ID 生成 ----------
function uid(prefix) {
  return (prefix || 'id') + '_' + Date.now().toString(36) + '_' +
    Math.random().toString(36).slice(2, 8);
}

// ---------- 日期工具 ----------
function pad(n) { return String(n).padStart(2, '0'); }

// YYYY-MM-DD（本地时区）
function dayKey(d) {
  d = d || new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// YYYY-MM（月份键）
function monthKey(d) {
  d = d || new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

// 自然周键：周一为一周起点。返回 YYYY-Www
function weekKey(d) {
  d = d || new Date();
  const date = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = date.getDay(); // 0=周日
  const diff = (day === 0 ? 6 : day - 1); // 距周一的天数
  const monday = new Date(date);
  monday.setDate(date.getDate() - diff);
  const y = monday.getFullYear();
  // ISO 周号：以本周周四所在年份为准
  const thursday = new Date(monday);
  thursday.setDate(monday.getDate() + 3);
  const isoYear = thursday.getFullYear();
  const firstThursday = new Date(isoYear, 0, 1);
  const firstThursdayDay = firstThursday.getDay();
  const firstMonday = new Date(firstThursday);
  firstMonday.setDate(firstThursday.getDate() - ((firstThursdayDay + 6) % 7));
  const week = Math.round((thursday - firstMonday) / 604800000) + 1;
  return `${isoYear}-W${pad(week)}`;
}

// 判断任务是否逾期：未完成 且 截止时间早于当前时间
function isOverdue(task, now) {
  now = now || new Date();
  if (task.done) return false;
  if (!task.dueTime) return false;
  const due = new Date(task.dueTime);
  return !isNaN(due) && due.getTime() < now.getTime();
}

// ---------- 默认初始状态 ----------
function defaultState() {
  return {
    categories: [
      { id: uid('cat'), name: '学习' },
      { id: uid('cat'), name: '生活' },
      { id: uid('cat'), name: '健身' },
      { id: uid('cat'), name: '阅读' }
    ],
    tasks: [],          // 今日任务
    weekTasks: [],      // 周重点
    monthTasks: [],     // 月任务
    goals: [],          // 年目标（含子目标）
    media: [],          // 影音阅读记录
    mediaTypes: [
      { id: 'book', name: '书籍' },
      { id: 'doc', name: '纪录片' }
    ],
    expenseCategories: [
      { id: uid('ecat'), name: '餐饮' },
      { id: uid('ecat'), name: '学习' },
      { id: uid('ecat'), name: '交通' },
      { id: uid('ecat'), name: '日用品' },
      { id: uid('ecat'), name: '娱乐' },
      { id: uid('ecat'), name: '其他' }
    ],
    expenses: [],
    quotes: {
      current: '今天的努力，是明天的底气。',
      custom: ''
    },
    summaries: {
      week: {},   // weekKey -> { autoText, customText, saved }
      month: {},  // monthKey -> { autoText, customText, saved }
      year: {}    // year -> { autoText, customText, saved }
    },
    dayLogs: {}   // dayKey -> { items:[{id,title,done}], note, saved }
  };
}

// ---------- 存储层（可注入 adapter） ----------
function createStore(adapter, state) {
  const STORAGE_KEY = 'plan_app_state_v1';
  let db = state || loadInitial();
  archiveTasksToDayLogs(db, new Date());

  function loadInitial() {
    if (adapter && adapter.read) {
      try {
        const raw = adapter.read(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          return mergeDefaults(defaultState(), parsed);
        }
      } catch (e) {
        console.warn('读取本地数据失败，使用初始数据', e);
      }
    }
    return defaultState();
  }

  function persist() {
    if (adapter && adapter.write) {
      adapter.write(STORAGE_KEY, JSON.stringify(db));
    }
  }

  function get() { return db; }

  function save(next) {
    db = next;
    persist();
    return db;
  }

  function reset() {
    db = defaultState();
    persist();
    return db;
  }

  // 导出整份数据
  function exportJSON() {
    return JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), state: db }, null, 2);
  }

  // 导入数据（覆盖）。返回 { ok, error }
  function importJSON(text) {
    try {
      const parsed = JSON.parse(text);
      const incoming = parsed.state || parsed;
      db = mergeDefaults(defaultState(), incoming);
      persist();
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  }

  return { get, save, reset, persist, exportJSON, importJSON, key: STORAGE_KEY };
}

// 深度合并：以 defaults 为骨架，补全缺失字段
function mergeDefaults(base, override) {
  if (!override || typeof override !== 'object') return base;
  const out = Array.isArray(base) ? base.slice() : Object.assign({}, base);
  for (const k of Object.keys(base)) {
    if (override[k] === undefined) continue;
    if (Array.isArray(base[k])) {
      out[k] = Array.isArray(override[k]) ? override[k] : base[k];
    } else if (base[k] && typeof base[k] === 'object') {
      out[k] = mergeDefaults(base[k], override[k]);
    } else {
      out[k] = override[k];
    }
  }
  // 保留 override 中额外的键（如 summaries 历史键）
  for (const k of Object.keys(override)) {
    if (!(k in out)) out[k] = override[k];
  }
  return out;
}

// ---------- 通用 CRUD 帮助 ----------
function addItem(list, item) {
  list.push(item);
  return item;
}

function updateItem(list, id, patch) {
  const idx = list.findIndex(x => x.id === id);
  if (idx >= 0) Object.assign(list[idx], patch);
  return idx >= 0 ? list[idx] : null;
}

function removeItem(list, id) {
  const idx = list.findIndex(x => x.id === id);
  if (idx >= 0) return list.splice(idx, 1)[0];
  return null;
}

// ---------- 分类 ----------
function addCategory(db, name) {
  const cat = { id: uid('cat'), name: String(name).trim() };
  if (!cat.name) throw new Error('分类名称不能为空');
  if (db.categories.some(c => c.name === cat.name)) throw new Error('分类已存在');
  db.categories.push(cat);
  return cat;
}

function renameCategory(db, id, name) {
  name = String(name).trim();
  if (!name) throw new Error('分类名称不能为空');
  const cat = db.categories.find(c => c.id === id);
  if (!cat) throw new Error('分类不存在');
  if (db.categories.some(c => c.name === name && c.id !== id)) throw new Error('分类已存在');
  cat.name = name;
  return cat;
}

function removeCategory(db, id) {
  const cat = db.categories.find(c => c.id === id);
  if (!cat) return null;
  // 该分类下任务的 categoryId 置空，不删除任务
  [...db.tasks, ...db.monthTasks].forEach(t => {
    if (t.categoryId === id) t.categoryId = '';
  });
  db.categories = db.categories.filter(c => c.id !== id);
  return cat;
}

// ---------- 今日任务 ----------
function addTask(db, input) {
  const task = {
    id: uid('task'),
    title: String(input.title || '').trim(),
    categoryId: input.categoryId || '',
    dueTime: input.dueTime || '',
    done: false,
    overdue: false
  };
  if (!task.title) throw new Error('任务内容不能为空');
  db.tasks.push(task);
  refreshTaskFlags(db);
  return task;
}

function updateTask(db, id, patch) {
  const t = db.tasks.find(x => x.id === id);
  if (!t) throw new Error('任务不存在');
  if (patch.title !== undefined) t.title = String(patch.title).trim();
  if (patch.categoryId !== undefined) t.categoryId = patch.categoryId;
  if (patch.dueTime !== undefined) t.dueTime = patch.dueTime;
  if (patch.done !== undefined) t.done = !!patch.done;
  refreshTaskFlags(db);
  return t;
}

function removeTask(db, id) {
  const t = db.tasks.find(x => x.id === id);
  if (!t) return null;
  db.tasks = db.tasks.filter(x => x.id !== id);
  return t;
}

// 重新计算所有今日任务逾期标记
function refreshTaskFlags(db, now) {
  db.tasks.forEach(t => { t.overdue = isOverdue(t, now); });
}

// 今日统计
function taskStats(db, now) {
  refreshTaskFlags(db, now);
  const total = db.tasks.length;
  const done = db.tasks.filter(t => t.done).length;
  const overdue = db.tasks.filter(t => t.overdue).length;
  const rate = total === 0 ? 0 : Math.round((done / total) * 100);
  return { total, done, overdue, rate };
}

// 按分类分组；未归类任务兜底归入「未归类」分组
function groupTasksByCategory(db, tasks) {
  const list = tasks || db.tasks;
  const groups = db.categories.map(cat => ({
    category: cat,
    items: list.filter(t => t.categoryId === cat.id)
  })).filter(g => g.items.length > 0);
  const uncategorized = list.filter(t => !t.categoryId);
  if (uncategorized.length > 0) {
    groups.push({ category: { id: '', name: '未归类' }, items: uncategorized });
  }
  return groups;
}

// ---------- 励志语（高能量，100+ 句） ----------
const DEFAULT_QUOTES = [
  '今天的努力，是明天的底气。',
  '慢慢来，比较快。',
  '自律给我自由。',
  '把每一件小事做到位，就是不简单。',
  '今天不播种子，明天哪来收成。',
  '保持热爱，奔赴山海。',
  '行动是治愈焦虑的良药。',
  '你只管努力，时间会给答案。',
  '乾坤未定，你我皆是黑马。',
  '所有的不甘，都是不肯认输的证明。',
  '你现在的努力，是为了以后有更多选择。',
  '星光不问赶路人，时光不负有心人。',
  '山再高，往上攀总能登顶；路再长，走下去定能到达。',
  '别在最好的年纪，选择安逸。',
  '咬牙坚持住，低谷之后就是上坡。',
  '今天多学一分，明天少求一分。',
  '把压力熬成底气，把焦虑变成行动。',
  '你比想象中更坚韧，也更值得被期待。',
  '想是问题，做是答案，路在脚下。',
  '前路浩浩荡荡，万事尽可期待。',
  '不怕慢，就怕站；只要不停，就会靠近。',
  '把该读的书读完，把该走的路走完。',
  '自律的苦轻如鸿毛，后悔的痛重如泰山。',
  '每一个不曾起舞的日子，都是对生命的辜负。',
  '与其仰望别人，不如点亮自己。',
  '熬过无人问津的日子，才有诗和远方。',
  '把平凡的日子，过成不普通的人生。',
  '今天的汗水，是明天的勋章。',
  '你想要的生活，要自己伸手去拿。',
  '稳住心态，一步一步来，结果不会辜负你。',
  '别让今天的懒惰，成为明天的借口。',
  '越努力，越幸运；越坚持，越接近。',
  '心里有光，脚下有路，未来可期。',
  '把遗憾埋在心底，把希望握在手中。',
  '成长本就是一场孤军奋战的马拉松。',
  '现在吃的苦，都是在为将来铺路。',
  '不要等万事俱备，先出发再调整方向。',
  '你流过的汗，从不会骗你。',
  '向上走的路都不好走，但风景值得。',
  '把目标拆小，把每一天过扎实。',
  '平庸还是出众，往往只隔一个坚持。',
  '愿你历尽千帆，归来仍是少年。',
  '努力不是为了感动谁，而是为了不辜负自己。',
  '机会总是留给有准备、肯坚持的人。',
  '别怕起点低，怕的是你不肯往上走。',
  '把每一次练习，都当成最后一次机会。',
  '沉下心来，你想要的都会慢慢来。',
  '今天不肯翻的山，明天会挡住你所有的路。',
  '你可以沮丧，但不能放弃。',
  '越踏实，越从容；越积累，越自信。',
  '把当下的事做好，就是对未来最大的负责。',
  '不甘心就去拼，不喜欢就去改。',
  '所有闪闪发光的背后，都是默默扎根的日子。',
  '别和别人比进度，和昨天的自己比成长。',
  '坚持很难，但放弃更容易，而你不必选容易的那条。',
  '稳住，我们能赢。',
  '把日子过成自己想要的样子，从今天开始。',
  '你的潜力，远比目前展现的更大。',
  '把焦虑写下来，把行动做出来。',
  '一次只走一步，但每一步都算数。',
  '逆境不是终点，是你重新出发的起点。',
  '今天背的单词、算的题，都在替你铺路。',
  '不驰于空想，不骛于虚声。',
  '愿你既有软肋，也有铠甲。',
  '把身体照顾好，把情绪稳住，把事情做完。',
  '真正的强者，是在低谷里也能沉住气的人。',
  '你要悄悄拔尖，然后惊艳所有人。',
  '所有横空出世，其实都是蓄谋已久。',
  '别停下，哪怕走得慢一点。',
  '努力的意义，是让自己有底气说“我可以”。',
  '把热爱变成日常，把坚持变成习惯。',
  '现在的每一份积累，都是未来的复利。',
  '不怕失败，怕的是连尝试都不敢。',
  '你若盛开，清风自来。',
  '把今天的任务完成，就是对今天最好的交代。',
  '心若向阳，无畏悲伤。',
  '往前走，别回头，答案在前方。',
  '把短板一点点补齐，把长处一点点拉长。',
  '今天比昨天好一点，就是进步。',
  '稳住节奏，别被别人的节奏打乱。',
  '你所付出的时间，终会变成你身上的光。',
  '没有白走的路，每一步都作数。',
  '把焦虑换成专注，把纠结换成行动。',
  '想要更好的生活，就要配得上这份野心。',
  '长期主义，慢慢积累，时间会站在你这边。',
  '今天的坚持，是明天的选择权。',
  '别在该拼搏的年纪，选择躺平。',
  '把目标刻在心上，把行动落在脚下。',
  '所有的逆袭，都是有备而来。',
  '你可以慢慢来，但不要停止成长。',
  '把每一次跌倒，都变成重新站起的理由。',
  '保持热爱，保持好奇，保持努力。',
  '今天的付出，会在未来某个时刻还给你。',
  '相信自己，你已经走了很远的路。',
  '把复杂的事拆成小事，一件一件完成。',
  '越自律，越自由；越专注，越强大。',
  '路虽远，行则将至；事虽难，做则必成。',
  '别怀疑自己，你比自己以为的更勇敢。',
  '把今天过好，就是给未来最好的礼物。',
  '厚积薄发，静水流深。',
  '行动是打败拖延最狠的武器。',
  '你值得更好的结果，也配得上所有努力。',
  '星光不问赶路人，你只管向前跑。',
  '把不满化成向上的动力，把不甘变成坚持。',
  '今天多一分踏实，明天少一分慌张。',
  '愿你眼里有光，心中有梦，脚下有路。',
  '不要因为走得太远，就忘记为什么出发。',
  '把每一个当下，都活成不后悔的样子。',
  '持续行动，持续复盘，持续进步。',
  '今天的努力，是你将来回看时最不后悔的选择。'
];

function randomQuote(current) {
  const pool = DEFAULT_QUOTES.filter(q => q !== current);
  return pool[Math.floor(Math.random() * pool.length)];
}

function setCustomQuote(db, text) {
  db.quotes.custom = String(text || '').trim();
  db.quotes.current = db.quotes.custom || db.quotes.current;
  return db.quotes;
}

function currentQuote(db) {
  return db.quotes.custom || db.quotes.current;
}

// ---------- 摘要聚合（首页） ----------
// 年目标进度：已完成子目标 / 全部子目标；无子目标时按大目标状态
function goalProgress(db) {
  const subs = db.goals.flatMap(g => g.subs || []);
  if (subs.length > 0) {
    const done = subs.filter(s => s.status === 'done').length;
    return { total: subs.length, done, rate: Math.round((done / subs.length) * 100) };
  }
  const total = db.goals.length;
  const done = db.goals.filter(g => g.status === 'done').length;
  return { total, done, rate: total === 0 ? 0 : Math.round((done / total) * 100) };
}

// 本月待办完成率（月计划）
function monthProgress(db, now) {
  const mk = monthKey(now);
  const list = db.monthTasks.filter(t => (t.monthKey || monthKeyOf(t.dueTime)) === mk);
  const total = list.length;
  const done = list.filter(t => t.done).length;
  return { total, done, rate: total === 0 ? 0 : Math.round((done / total) * 100) };
}

function monthKeyOf(dueTime) {
  if (!dueTime) return '';
  const d = new Date(dueTime);
  if (isNaN(d)) return '';
  return monthKey(d);
}

// 本月支出总额
function monthExpenseTotal(db, now) {
  const mk = monthKey(now);
  return db.expenses
    .filter(e => monthKeyOf(e.date) === mk)
    .reduce((sum, e) => sum + Number(e.amount || 0), 0);
}

// 本周重点事项（未完成）
function weekHighlights(db, now) {
  const wk = weekKey(now);
  return db.weekTasks.filter(t => t.weekKey === wk && t.status !== 'done');
}

// 书单/纪录片进度：已看完数量 / 总数
function mediaProgress(db) {
  const total = db.media.length;
  const done = db.media.filter(m => m.status === 'done').length;
  return { total, done, rate: total === 0 ? 0 : Math.round((done / total) * 100) };
}

// 近期逾期：今日 + 本月任务中逾期未完成
function recentOverdue(db, now) {
  const dayOverdue = db.tasks.filter(t => isOverdue(t, now));
  const monthOverdue = db.monthTasks.filter(t => isOverdue(t, now));
  return [...dayOverdue, ...monthOverdue];
}

// 首页摘要聚合
function homeSummary(db, now) {
  now = now || new Date();
  return {
    goal: goalProgress(db),
    month: monthProgress(db, now),
    monthExpense: monthExpenseTotal(db, now),
    weekHighlights: weekHighlights(db, now),
    media: mediaProgress(db),
    overdue: recentOverdue(db, now)
  };
}

// ---------- 周计划 ----------
function addWeekTask(db, input, now) {
  now = now || new Date();
  const wk = input.weekKey || weekKey(now);
  const item = {
    id: uid('week'),
    title: String(input.title || '').trim(),
    weekKey: wk,
    status: input.status || 'todo', // todo / in-progress / done
    starred: !!input.starred
  };
  if (!item.title) throw new Error('事项内容不能为空');
  db.weekTasks.push(item);
  return item;
}

function updateWeekTask(db, id, patch) {
  const t = db.weekTasks.find(x => x.id === id);
  if (!t) throw new Error('事项不存在');
  if (patch.title !== undefined) t.title = String(patch.title).trim();
  if (patch.status !== undefined) t.status = patch.status;
  if (patch.starred !== undefined) t.starred = !!patch.starred;
  return t;
}

function removeWeekTask(db, id) {
  const t = db.weekTasks.find(x => x.id === id);
  if (!t) return null;
  db.weekTasks = db.weekTasks.filter(x => x.id !== id);
  return t;
}

function weekTasksOf(db, now) {
  const wk = weekKey(now);
  return db.weekTasks.filter(t => t.weekKey === wk);
}

function weekStats(db, now) {
  const list = weekTasksOf(db, now);
  const total = list.length;
  const done = list.filter(t => t.status === 'done').length;
  const rate = total === 0 ? 0 : Math.round((done / total) * 100);
  return { total, done, rate };
}

// 周总结自动生成文本
function buildWeekSummary(db, now) {
  now = now || new Date();
  const ws = weekStats(db, now);
  const day = taskStats(db, now);
  const wk = weekKey(now);
  // 本周支出：本周一至今天的支出
  const weekExpense = db.expenses
    .filter(e => weekKey(new Date(e.date)) === wk)
    .reduce((s, e) => s + Number(e.amount || 0), 0);
  const lines = [
    `本周重点事项共 ${ws.total} 项，已完成 ${ws.done} 项，完成率 ${ws.rate}%。`,
    `本周每日计划累计 ${day.total} 项，完成 ${day.done} 项，完成率 ${day.rate}%，逾期 ${day.overdue} 项。`,
    `本周支出合计 ¥${weekExpense.toFixed(2)}。`
  ];
  return lines.join('\n');
}

// 获取周总结：有手动保存则用手动，否则返回自动文本
function getWeekSummary(db, now) {
  const wk = weekKey(now);
  const rec = db.summaries.week[wk];
  const autoText = buildWeekSummary(db, now);
  if (rec && rec.saved) {
    return { autoText, customText: rec.customText || '', saved: true };
  }
  return { autoText, customText: '', saved: false };
}

function saveWeekSummary(db, now, customText) {
  const wk = weekKey(now);
  db.summaries.week[wk] = {
    customText: String(customText || ''),
    saved: true
  };
  return db.summaries.week[wk];
}

// ---------- 月计划 ----------
function addMonthTask(db, input, now) {
  now = now || new Date();
  const task = {
    id: uid('mtask'),
    title: String(input.title || '').trim(),
    categoryId: input.categoryId || '',
    goalSubId: input.goalSubId || '',
    dueTime: input.dueTime || '',
    monthKey: input.monthKey || monthKey(now),
    done: false,
    overdue: false
  };
  if (!task.title) throw new Error('任务内容不能为空');
  db.monthTasks.push(task);
  refreshMonthFlags(db, now);
  return task;
}

function updateMonthTask(db, id, patch, now) {
  const t = db.monthTasks.find(x => x.id === id);
  if (!t) throw new Error('任务不存在');
  if (patch.title !== undefined) t.title = String(patch.title).trim();
  if (patch.categoryId !== undefined) t.categoryId = patch.categoryId;
  if (patch.goalSubId !== undefined) t.goalSubId = patch.goalSubId;
  if (patch.dueTime !== undefined) {
    t.dueTime = patch.dueTime;
    t.monthKey = monthKeyOf(patch.dueTime) || t.monthKey;
  }
  if (patch.done !== undefined) t.done = !!patch.done;
  refreshMonthFlags(db, now);
  if (patch.done !== undefined) syncSubFromMonthTask(db, t.id);
  return t;
}

function removeMonthTask(db, id) {
  const t = db.monthTasks.find(x => x.id === id);
  if (!t) return null;
  db.monthTasks = db.monthTasks.filter(x => x.id !== id);
  return t;
}

function refreshMonthFlags(db, now) {
  db.monthTasks.forEach(t => { t.overdue = isOverdue(t, now); });
}

function monthTasksOf(db, now) {
  const mk = monthKey(now);
  return db.monthTasks.filter(t => t.monthKey === mk);
}

function monthTaskStats(db, now) {
  const list = monthTasksOf(db, now);
  const total = list.length;
  const done = list.filter(t => t.done).length;
  const overdue = list.filter(t => t.overdue).length;
  const rate = total === 0 ? 0 : Math.round((done / total) * 100);
  return { total, done, overdue, rate };
}

// 月计划按分类分组
function groupMonthTasksByCategory(db, now) {
  const list = monthTasksOf(db, now);
  return db.categories.map(cat => ({
    category: cat,
    items: list.filter(t => t.categoryId === cat.id)
  })).filter(g => g.items.length > 0);
}

// 月总结自动生成
function buildMonthSummary(db, now) {
  now = now || new Date();
  const mk = monthKey(now);
  const ms = monthTaskStats(db, now);
  const week = weekStats(db, now);
  const media = mediaProgress(db);
  const expense = monthExpenseTotal(db, now);
  const lines = [
    `本月计划任务共 ${ms.total} 项，已完成 ${ms.done} 项，完成率 ${ms.rate}%，逾期 ${ms.overdue} 项。`,
    `本周重点事项 ${week.total} 项，完成率 ${week.rate}%。`,
    `读书 / 纪录片已看完 ${media.done} 部 / 共 ${media.total} 部。`,
    `本月支出合计 ¥${expense.toFixed(2)}。`
  ];
  return lines.join('\n');
}

function getMonthSummary(db, now) {
  const mk = monthKey(now);
  const rec = db.summaries.month[mk];
  const autoText = buildMonthSummary(db, now);
  if (rec && rec.saved) return { autoText, customText: rec.customText || '', saved: true };
  return { autoText, customText: '', saved: false };
}

function saveMonthSummary(db, now, customText) {
  const mk = monthKey(now);
  db.summaries.month[mk] = { customText: String(customText || ''), saved: true };
  return db.summaries.month[mk];
}

// ---------- 影音阅读 ----------
const MEDIA_STATUS = ['todo', 'in-progress', 'done'];

// 内置默认类型（书籍 / 纪录片），用户可在其上增删改
function defaultMediaTypes() {
  return [
    { id: 'book', name: '书籍' },
    { id: 'doc', name: '纪录片' }
  ];
}

// 当前可用类型列表：兼容旧数据（缺省回退到内置类型）
function mediaTypesOf(db) {
  return Array.isArray(db.mediaTypes) && db.mediaTypes.length ? db.mediaTypes : defaultMediaTypes();
}

// 类型 id -> 名称
function mediaTypeName(db, typeId) {
  const t = mediaTypesOf(db).find(x => x.id === typeId);
  return t ? t.name : (typeId || '未分类');
}

// 新增自定义类型；重名、空名被拒
function addMediaType(db, name) {
  name = String(name || '').trim();
  if (!name) throw new Error('类型名称不能为空');
  if (mediaTypesOf(db).some(t => t.name === name)) throw new Error('类型已存在');
  const type = { id: uid('mtype'), name };
  db.mediaTypes = mediaTypesOf(db).concat(type);
  return type;
}

// 重命名类型；重名、空名被拒；记录引用的类型名随名称更新
function renameMediaType(db, id, name) {
  name = String(name || '').trim();
  if (!name) throw new Error('类型名称不能为空');
  const list = mediaTypesOf(db);
  const t = list.find(x => x.id === id);
  if (!t) throw new Error('类型不存在');
  if (list.some(x => x.name === name && x.id !== id)) throw new Error('类型已存在');
  t.name = name;
  db.mediaTypes = list;
  return t;
}

// 删除类型：其下记录保留并归为未分类；内置类型也允许删除
function removeMediaType(db, id) {
  const list = mediaTypesOf(db);
  const t = list.find(x => x.id === id);
  if (!t) return null;
  db.media.forEach(m => { if (m.type === id) m.type = ''; });
  db.mediaTypes = list.filter(x => x.id !== id);
  return t;
}

// 校验并规范化完成日期（YYYY-MM-DD）：空输入返回 ''，非法日期返回 null
function normalizeMediaDate(v) {
  if (v === undefined || v === null) return '';
  const s = String(v).trim();
  if (!s) return '';
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return s;
}

function addMedia(db, input, now) {
  let status = MEDIA_STATUS.includes(input.status) ? input.status : 'todo';
  let doneDate = normalizeMediaDate(input.doneDate) || '';
  if (doneDate) status = 'done';
  else if (status === 'done') doneDate = dayKey(now || new Date());
  const item = {
    id: uid('media'),
    title: String(input.title || '').trim(),
    type: mediaTypesOf(db).some(t => t.id === input.type) ? input.type : 'book',
    planDate: input.planDate || '',
    status,
    doneDate,
    rating: Number.isInteger(input.rating) ? Math.min(5, Math.max(0, input.rating)) : 0,
    review: String(input.review || '').trim()
  };
  if (!item.title) throw new Error('标题不能为空');
  db.media.push(item);
  return item;
}

function updateMedia(db, id, patch, now) {
  const m = db.media.find(x => x.id === id);
  if (!m) throw new Error('记录不存在');
  if (patch.title !== undefined) m.title = String(patch.title).trim();
  if (patch.type !== undefined && mediaTypesOf(db).some(t => t.id === patch.type)) m.type = patch.type;
  if (patch.planDate !== undefined) m.planDate = patch.planDate;
  if (patch.rating !== undefined) m.rating = Math.min(5, Math.max(0, Number(patch.rating) || 0));
  if (patch.review !== undefined) m.review = String(patch.review).trim();
  const prevStatus = m.status;
  if (patch.status !== undefined && MEDIA_STATUS.includes(patch.status)) m.status = patch.status;
  if (patch.doneDate !== undefined) {
    const d = normalizeMediaDate(patch.doneDate);
    m.doneDate = d || '';
    if (m.doneDate) m.status = 'done';
    else if (m.status === 'done' && prevStatus !== 'done') m.doneDate = dayKey(now || new Date());
  } else if (m.status === 'done' && prevStatus !== 'done') {
    m.doneDate = dayKey(now || new Date());
  } else if (m.status !== 'done') {
    m.doneDate = '';
  }
  return m;
}

// 单独记录 / 修改 / 清空某条影音的完成日期；填日期即视为已完成并归入该日总结概览
function setMediaDoneDate(db, id, dateStr, now) {
  const m = db.media.find(x => x.id === id);
  if (!m) throw new Error('记录不存在');
  const d = normalizeMediaDate(dateStr);
  if (d === null && String(dateStr || '').trim() !== '') throw new Error('完成日期格式不正确');
  m.doneDate = d || '';
  if (m.doneDate) m.status = 'done';
  return m;
}

function removeMedia(db, id) {
  const m = db.media.find(x => x.id === id);
  if (!m) return null;
  db.media = db.media.filter(x => x.id !== id);
  return m;
}

function mediaByType(db, type) {
  return db.media.filter(m => m.type === type);
}

// ---------- 年目标 ----------
const GOAL_STATUS = ['todo', 'in-progress', 'done'];

function addGoal(db, input) {
  const goal = {
    id: uid('goal'),
    title: String(input.title || '').trim(),
    criteria: String(input.criteria || '').trim(),
    deadline: input.deadline || '',
    status: GOAL_STATUS.includes(input.status) ? input.status : 'todo',
    subs: []
  };
  if (!goal.title) throw new Error('目标内容不能为空');
  db.goals.push(goal);
  return goal;
}

function updateGoal(db, id, patch) {
  const g = db.goals.find(x => x.id === id);
  if (!g) throw new Error('目标不存在');
  if (patch.title !== undefined) g.title = String(patch.title).trim();
  if (patch.criteria !== undefined) g.criteria = String(patch.criteria).trim();
  if (patch.deadline !== undefined) g.deadline = patch.deadline;
  if (patch.status !== undefined && GOAL_STATUS.includes(patch.status)) g.status = patch.status;
  syncGoalStatus(g);
  return g;
}

function removeGoal(db, id) {
  const g = db.goals.find(x => x.id === id);
  if (!g) return null;
  // 解除月计划中关联到该目标子目标的引用
  const subIds = (g.subs || []).map(s => s.id);
  db.monthTasks.forEach(t => { if (subIds.includes(t.goalSubId)) t.goalSubId = ''; });
  db.goals = db.goals.filter(x => x.id !== id);
  return g;
}

function addSubGoal(db, goalId, input) {
  const g = db.goals.find(x => x.id === goalId);
  if (!g) throw new Error('目标不存在');
  const sub = {
    id: uid('sub'),
    title: String(input.title || '').trim(),
    status: GOAL_STATUS.includes(input.status) ? input.status : 'todo',
    monthTaskId: input.monthTaskId || ''
  };
  if (!sub.title) throw new Error('子目标内容不能为空');
  g.subs.push(sub);
  syncGoalStatus(g);
  return sub;
}

function updateSubGoal(db, goalId, subId, patch) {
  const g = db.goals.find(x => x.id === goalId);
  if (!g) throw new Error('目标不存在');
  const s = g.subs.find(x => x.id === subId);
  if (!s) throw new Error('子目标不存在');
  if (patch.title !== undefined) s.title = String(patch.title).trim();
  if (patch.status !== undefined && GOAL_STATUS.includes(patch.status)) s.status = patch.status;
  if (patch.monthTaskId !== undefined) s.monthTaskId = patch.monthTaskId;
  syncGoalStatus(g);
  return s;
}

function removeSubGoal(db, goalId, subId) {
  const g = db.goals.find(x => x.id === goalId);
  if (!g) return null;
  const s = g.subs.find(x => x.id === subId);
  if (!s) return null;
  db.monthTasks.forEach(t => { if (t.goalSubId === subId) t.goalSubId = ''; });
  g.subs = g.subs.filter(x => x.id !== subId);
  syncGoalStatus(g);
  return s;
}

// 子目标完成情况汇总到父目标状态
function syncGoalStatus(g) {
  const subs = g.subs || [];
  if (subs.length === 0) return; // 无子目标时保留手动状态
  const done = subs.filter(s => s.status === 'done').length;
  const active = subs.filter(s => s.status !== 'todo').length;
  if (done === subs.length) g.status = 'done';
  else if (done > 0 || active > 0) g.status = 'in-progress';
  else g.status = 'todo';
}

// 目标整体进度（子目标完成率）
function goalProgressDetail(db) {
  return db.goals.map(g => {
    const subs = g.subs || [];
    const total = subs.length;
    const done = subs.filter(s => s.status === 'done').length;
    const rate = total === 0 ? (g.status === 'done' ? 100 : 0) : Math.round((done / total) * 100);
    return { goal: g, total, done, rate };
  });
}

// 把月任务与子目标双向绑定：子目标细分到该月任务
function linkSubToMonthTask(db, goalId, subId, monthTaskId) {
  const g = db.goals.find(x => x.id === goalId);
  if (!g) throw new Error('目标不存在');
  const s = g.subs.find(x => x.id === subId);
  if (!s) throw new Error('子目标不存在');
  const mt = db.monthTasks.find(x => x.id === monthTaskId);
  if (!mt) throw new Error('月任务不存在');
  // 解除该子目标原有绑定
  db.monthTasks.forEach(t => { if (t.goalSubId === subId) t.goalSubId = ''; });
  s.monthTaskId = monthTaskId;
  mt.goalSubId = subId;
  return { sub: s, monthTask: mt };
}

// 月任务勾选完成 → 联动对应子目标状态
function syncSubFromMonthTask(db, monthTaskId) {
  const mt = db.monthTasks.find(x => x.id === monthTaskId);
  if (!mt || !mt.goalSubId) return;
  for (const g of db.goals) {
    const s = g.subs.find(x => x.id === mt.goalSubId);
    if (s) {
      s.status = mt.done ? 'done' : 'in-progress';
      syncGoalStatus(g);
      break;
    }
  }
}

// 年总结自动生成
function buildYearSummary(db, now) {
  now = now || new Date();
  const year = now.getFullYear();
  const detail = goalProgressDetail(db);
  const goalTotal = detail.length;
  const goalDone = detail.filter(d => d.goal.status === 'done').length;
  const subsTotal = detail.reduce((n, d) => n + d.total, 0);
  const subsDone = detail.reduce((n, d) => n + d.done, 0);
  const media = mediaProgress(db);
  const yearExpense = db.expenses
    .filter(e => new Date(e.date).getFullYear() === year)
    .reduce((s, e) => s + Number(e.amount || 0), 0);
  const monthSummaries = Object.entries(db.summaries.month || {})
    .map(([mk, rec]) => `${mk}：${rec.saved ? rec.customText : '（自动统计）'}`);
  const lines = [
    `全年目标共 ${goalTotal} 个，已完成 ${goalDone} 个；子目标共 ${subsTotal} 项，完成 ${subsDone} 项。`,
    `读书 / 纪录片共 ${media.total} 部，已看完 ${media.done} 部。`,
    `全年支出合计 ¥${yearExpense.toFixed(2)}。`
  ];
  if (monthSummaries.length > 0) lines.push('各月要点：\n' + monthSummaries.join('\n'));
  return lines.join('\n');
}

function getYearSummary(db, now) {
  const year = String((now || new Date()).getFullYear());
  const rec = db.summaries.year[year];
  const autoText = buildYearSummary(db, now);
  if (rec && rec.saved) return { autoText, customText: rec.customText || '', saved: true };
  return { autoText, customText: '', saved: false };
}

function saveYearSummary(db, now, customText) {
  const year = String((now || new Date()).getFullYear());
  db.summaries.year[year] = { customText: String(customText || ''), saved: true };
  return db.summaries.year[year];
}

// ---------- 每日概览（时间轴复盘） ----------
function ensureDayLog(db, dayKey) {
  if (!db.dayLogs) db.dayLogs = {};
  if (!db.dayLogs[dayKey]) db.dayLogs[dayKey] = { items: [], note: '', saved: false };
  return db.dayLogs[dayKey];
}

function addDayItem(db, dayKey, title) {
  const t = String(title || '').trim();
  if (!t) throw new Error('事项内容不能为空');
  const log = ensureDayLog(db, dayKey);
  const item = { id: uid('ditem'), title: t, done: false };
  log.items.push(item);
  return item;
}

function toggleDayItem(db, dayKey, itemId) {
  const log = db.dayLogs && db.dayLogs[dayKey];
  if (!log) return null;
  const it = log.items.find(x => x.id === itemId);
  if (!it) return null;
  it.done = !it.done;
  return it;
}

function removeDayItem(db, dayKey, itemId) {
  const log = db.dayLogs && db.dayLogs[dayKey];
  if (!log) return false;
  const before = log.items.length;
  log.items = log.items.filter(x => x.id !== itemId);
  return log.items.length < before;
}

// 把概览事项反向还原回今日计划：作为未完成待办、不设截止日期；从当日日志移除。返回新建任务。
function restoreDayItem(db, dayKey, itemId) {
  const log = db.dayLogs && db.dayLogs[dayKey];
  if (!log) return null;
  const idx = log.items.findIndex(x => x.id === itemId);
  if (idx < 0) return null;
  const item = log.items[idx];
  const task = {
    id: uid('task'),
    title: String(item.title || '').trim(),
    categoryId: '',
    dueTime: '',
    done: false,
    overdue: false
  };
  db.tasks.push(task);
  log.items.splice(idx, 1);
  return task;
}

// 批量还原某一天的全部事项回今日计划，返回还原条数。
function restoreDayItems(db, dayKey) {
  const log = db.dayLogs && db.dayLogs[dayKey];
  if (!log) return 0;
  let n = 0;
  [...log.items].forEach(it => {
    if (restoreDayItem(db, dayKey, it.id)) n++;
  });
  return n;
}

// 批量还原所有日期的事项回今日计划，返回还原条数。
function restoreAllDayItems(db) {
  let n = 0;
  Object.keys(db.dayLogs || {}).forEach(dk => { n += restoreDayItems(db, dk); });
  return n;
}

function saveDayNote(db, dayKey, note) {
  const log = ensureDayLog(db, dayKey);
  log.note = String(note || '').trim();
  log.saved = true;
  return log;
}

// 完成即归档：只有勾选完成的任务归入总结概览；未完成任务无论日期是否过期都留在今日计划继续提醒。
// 已完成任务按截止日期归到那天，未填日期归到今天；同日同名去重。返回归档条数。
function archiveTasksToDayLogs(db, now) {
  now = now || new Date();
  if (!db.dayLogs) db.dayLogs = {};
  const today = dayKey(now);
  const kept = [];
  let archived = 0;
  (db.tasks || []).forEach(t => {
    if (!t.done) { kept.push(t); return; }
    const dk = t.dueTime ? String(t.dueTime).slice(0, 10) : '';
    const target = dk || today;
    const log = ensureDayLog(db, target);
    const title = String(t.title || '').trim();
    const dup = log.items.some(x => (x.title || '').trim() === title);
    if (!dup) {
      log.items.push({ id: uid('ditem'), title, done: true });
    }
    archived++;
  });
  db.tasks = kept;
  return archived;
}

function weekdayOf(dayKey) {
  const d = new Date(dayKey + 'T00:00:00');
  if (isNaN(d.getTime())) return '';
  return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()];
}

function relDayLabel(dk, now) {
  now = now || new Date();
  const today = dayKey(now);
  if (dk === today) return '今天';
  const one = 86400000;
  const da = new Date(dk + 'T00:00:00').getTime();
  const tb = new Date(today + 'T00:00:00').getTime();
  const diff = Math.round((tb - da) / one);
  if (diff === 1) return '昨天';
  if (diff === 2) return '前天';
  return '';
}

function buildDayAutoText(entry) {
  const parts = [];
  if (entry.total > 0) parts.push(`记录 ${entry.total} 项，完成 ${entry.done} 项`);
  if (entry.mediaCount > 0) {
    const names = entry.mediaItems.map(m => m.title).slice(0, 4).join('、');
    const more = entry.mediaCount > 4 ? ' 等' : '';
    parts.push(`影音阅读完成 ${entry.mediaCount} 项（${names}${more}）`);
  }
  if (entry.expenseTotal > 0) parts.push(`当日支出 ¥${entry.expenseTotal.toFixed(2)}`);
  return parts.length ? parts.join('；') + '。' : '这一天还没有记录，补记一点吧。';
}

// 时间轴聚合：合并日日志、当日完成的影音阅读与当日有支出的日期，按日期倒序（新的在前）
function dayReview(db, now) {
  now = now || new Date();
  if (!db.dayLogs) db.dayLogs = {};
  const keys = new Set(Object.keys(db.dayLogs));
  (db.expenses || []).forEach(e => { if (e.date) keys.add(e.date); });
  (db.media || []).forEach(m => { if (m.doneDate) keys.add(m.doneDate); });
  const entries = Array.from(keys).map(dk => {
    const log = db.dayLogs[dk] || { items: [], note: '', saved: false };
    const items = (log.items || []).map(x => ({ id: x.id, title: x.title, done: !!x.done }));
    const done = items.filter(x => x.done).length;
    const mediaItems = (db.media || [])
      .filter(m => m.doneDate === dk)
      .map(m => ({
        id: m.id,
        title: m.title,
        typeName: mediaTypeName(db, m.type),
        rating: Number(m.rating) || 0,
        review: m.review || ''
      }));
    const expenseTotal = (db.expenses || [])
      .filter(e => e.date === dk)
      .reduce((s, e) => s + Number(e.amount || 0), 0);
    const entry = {
      dayKey: dk,
      weekday: weekdayOf(dk),
      rel: relDayLabel(dk, now),
      items,
      mediaItems,
      mediaCount: mediaItems.length,
      total: items.length,
      done,
      expenseTotal: Math.round(expenseTotal * 100) / 100,
      note: log.note || '',
      saved: !!log.saved
    };
    entry.autoText = buildDayAutoText(entry);
    return entry;
  });
  entries.sort((a, b) => (a.dayKey < b.dayKey ? 1 : a.dayKey > b.dayKey ? -1 : 0));
  return entries;
}

// ---------- 资金支出 ----------
// 解析一笔支出所属板块：先按 id，id 悬空时按记录里留存的名称兜底；找不到返回 null
function resolveExpenseCategory(db, expense) {
  const cats = db.expenseCategories || [];
  if (!expense) return null;
  if (expense.categoryId && expense.categoryId !== '') {
    const byId = cats.find(c => c.id === expense.categoryId);
    if (byId) return byId;
  }
  if (expense.categoryName && expense.categoryName !== '') {
    const byName = cats.find(c => c.name === expense.categoryName);
    if (byName) return byName;
  }
  return null;
}

// 取支出板块显示名：优先 id 命中，其次名称兜底；未命中时回显记录留存名称，仍为空则返回空串
function expenseCategoryName(db, expense) {
  const cat = resolveExpenseCategory(db, expense);
  if (cat) return cat.name;
  return expense.categoryName || '';
}

function addExpenseCategory(db, name) {
  const cat = { id: uid('ecat'), name: String(name).trim() };
  if (!cat.name) throw new Error('板块名称不能为空');
  if (db.expenseCategories.some(c => c.name === cat.name)) throw new Error('板块已存在');
  db.expenseCategories.push(cat);
  return cat;
}

// 按名称取已有板块，不存在则新建；空名抛错。便于记账时直接输入新板块名自动建档
function ensureExpenseCategory(db, name) {
  const trimmed = String(name == null ? '' : name).trim();
  if (!trimmed) throw new Error('板块名称不能为空');
  const existing = db.expenseCategories.find(c => c.name === trimmed);
  if (existing) return existing;
  return addExpenseCategory(db, trimmed);
}

function renameExpenseCategory(db, id, name) {
  name = String(name).trim();
  if (!name) throw new Error('板块名称不能为空');
  const cat = db.expenseCategories.find(c => c.id === id);
  if (!cat) throw new Error('板块不存在');
  if (db.expenseCategories.some(c => c.name === name && c.id !== id)) throw new Error('板块已存在');
  cat.name = name;
  return cat;
}

function removeExpenseCategory(db, id) {
  const cat = db.expenseCategories.find(c => c.id === id);
  if (!cat) return null;
  db.expenses.forEach(e => {
    if (e.categoryId === id) { e.categoryId = ''; e.categoryName = ''; }
  });
  db.expenseCategories = db.expenseCategories.filter(c => c.id !== id);
  return cat;
}

function categoryNameById(db, categoryId) {
  const cat = (db.expenseCategories || []).find(c => c.id === categoryId);
  return cat ? cat.name : '';
}

function addExpense(db, input) {
  const amount = Number(input.amount);
  if (!isFinite(amount) || amount < 0) throw new Error('金额必须为非负数字');
  const categoryId = input.categoryId || '';
  const item = {
    id: uid('exp'),
    amount: Math.round(amount * 100) / 100,
    date: input.date || dayKey(new Date()),
    categoryId,
    categoryName: categoryNameById(db, categoryId),
    note: String(input.note || '').trim()
  };
  db.expenses.push(item);
  return item;
}

function updateExpense(db, id, patch) {
  const e = db.expenses.find(x => x.id === id);
  if (!e) throw new Error('记录不存在');
  if (patch.amount !== undefined) {
    const amount = Number(patch.amount);
    if (!isFinite(amount) || amount < 0) throw new Error('金额必须为非负数字');
    e.amount = Math.round(amount * 100) / 100;
  }
  if (patch.date !== undefined) e.date = patch.date;
  if (patch.categoryId !== undefined) {
    e.categoryId = patch.categoryId;
    e.categoryName = categoryNameById(db, patch.categoryId);
  }
  if (patch.note !== undefined) e.note = String(patch.note).trim();
  return e;
}

function removeExpense(db, id) {
  const e = db.expenses.find(x => x.id === id);
  if (!e) return null;
  db.expenses = db.expenses.filter(x => x.id !== id);
  return e;
}

// 按月统计：返回 { monthKey, total, classified, byCategory: [{categoryId, name, amount, percent}] }
// 只统计能归属到真实板块的记录；板块解析先按 id，id 悬空时按记录留存的名称兜底匹配同名板块。
// 未归属板块的记录不计入饼图；占比分母为已归类金额合计，保证饼图各扇区占比合计 100%。
function expenseByMonth(db, now) {
  const mk = monthKey(now);
  const list = db.expenses.filter(e => monthKeyOf(e.date) === mk);
  const total = list.reduce((s, e) => s + Number(e.amount || 0), 0);
  const groups = new Map();
  let classified = 0;
  list.forEach(e => {
    const cat = resolveExpenseCategory(db, e);
    if (cat) {
      const g = groups.get(cat.id) || { categoryId: cat.id, name: cat.name, amount: 0 };
      g.amount += Number(e.amount || 0);
      groups.set(cat.id, g);
      classified += Number(e.amount || 0);
    }
  });
  const byCategory = Array.from(groups.values()).map(g => ({
    categoryId: g.categoryId,
    name: g.name,
    amount: Math.round(g.amount * 100) / 100,
    percent: classified === 0 ? 0 : Math.round((g.amount / classified) * 100)
  })).sort((a, b) => b.amount - a.amount);
  return { monthKey: mk, total: Math.round(total * 100) / 100, classified: Math.round(classified * 100) / 100, byCategory };
}

// 饼图扇区几何：输入板块占比数据，返回每个扇区的角度区间与 SVG 路径（圆心 0,0，半径 r）
// items: [{ name, amount, percent }]；输出含 startAngle/endAngle（弧度，0 为正上方，顺时针）
function pieSlices(items, r) {
  const total = items.reduce((s, x) => s + Number(x.amount || 0), 0);
  if (total <= 0) return [];
  let angle = 0;
  return items.map(it => {
    const frac = Number(it.amount) / total;
    const start = angle;
    const end = angle + frac * Math.PI * 2;
    angle = end;
    return {
      name: it.name,
      amount: Number(it.amount),
      percent: Math.round(frac * 100),
      startAngle: start,
      endAngle: end,
      path: pieSlicePath(start, end, r)
    };
  });
}

// 单个饼图扇区 SVG 路径（圆心 0,0，半径 r）
function pieSlicePath(start, end, r) {
  if (end - start >= Math.PI * 2 - 1e-6) {
    // 整圆
    return `M 0 0 L 0 ${-r} A ${r} ${r} 0 1 1 0 ${r} A ${r} ${r} 0 1 1 0 ${-r} Z`;
  }
  const p1 = polar(start, r);
  const p2 = polar(end, r);
  const large = (end - start) > Math.PI ? 1 : 0;
  return `M 0 0 L ${p1.x} ${p1.y} A ${r} ${r} 0 ${large} 1 ${p2.x} ${p2.y} Z`;
}

// 极坐标转直角坐标（角度 0 指向正上方，顺时针）
function polar(angle, r) {
  const a = angle - Math.PI / 2;
  return { x: r * Math.cos(a), y: r * Math.sin(a) };
}

// ---------- 背景配置（展示偏好，不进业务数据） ----------
// 内置精选背景：本地 assets/bg 目录，离线可用
const BUILTIN_BG = [
  { id: 'bg01', src: 'assets/bg/bg01.jpg', name: '青山湖泊' },
  { id: 'bg02', src: 'assets/bg/bg02.jpg', name: '静谧湖面' },
  { id: 'bg03', src: 'assets/bg/bg03.jpg', name: '高山碧湖' },
  { id: 'bg04', src: 'assets/bg/bg04.jpg', name: '林麓水色' },
  { id: 'bg05', src: 'assets/bg/bg05.jpg', name: '秋林倒影' },
  { id: 'bg06', src: 'assets/bg/bg06.jpg', name: '湖山倒影' },
  { id: 'bg07', src: 'assets/bg/bg07.jpg', name: '翠谷碧湖' },
  { id: 'bg08', src: 'assets/bg/bg08.jpg', name: '松林山湖' },
  { id: 'bg09', src: 'assets/bg/bg09.jpg', name: '林海湖面' },
  { id: 'bg10', src: 'assets/bg/bg10.jpg', name: '雾山倒影' }
];

// 归一化单套背景：{ type: 'gradient'|'image'|'custom', image: string, mask: 0~1 }
// 非法值回退默认渐变；mask 夹到 0~1；image 为空时回退渐变
function normalizeBgConfig(input) {
  const cfg = input && typeof input === 'object' ? input : {};
  let type = cfg.type === 'image' || cfg.type === 'custom' ? cfg.type : 'gradient';
  let image = typeof cfg.image === 'string' ? cfg.image : '';
  if (type !== 'gradient' && !image) type = 'gradient';
  if (type === 'gradient') image = '';
  let mask = Number(cfg.mask);
  if (!isFinite(mask)) mask = 0.55;
  mask = Math.min(1, Math.max(0, mask));
  return { type, image, mask };
}

// 归一化整套背景：{ light: slot, dark: slot }，每套独立。
// 兼容旧版单套配置 { type, image, mask }：旧数据同时填到 light / dark。
function normalizeBgSet(input) {
  const raw = input && typeof input === 'object' ? input : {};
  if (raw.light && typeof raw.light === 'object') {
    return { light: normalizeBgConfig(raw.light), dark: normalizeBgConfig(raw.dark) };
  }
  const slot = normalizeBgConfig(raw);
  return { light: slot, dark: slot };
}

// 取某主题对应的背景套：theme 为 'dark' 取 dark，其余取 light
function bgSlotOf(set, theme) {
  const s = set && typeof set === 'object' ? set : { light: {}, dark: {} };
  return normalizeBgConfig(theme === 'dark' ? s.dark : s.light);
}

// 校验一张内置背景 id 是否存在；返回其 src，否则 null
function builtinBgById(id) {
  const hit = BUILTIN_BG.find(b => b.id === id);
  return hit ? hit.src : null;
}

// 全年 / 指定范围支出总额
function expenseTotal(db, year) {
  return db.expenses
    .filter(e => year === undefined || new Date(e.date).getFullYear() === year)
    .reduce((s, e) => s + e.amount, 0);
}

// ---------- 导出 ----------
const Core = {
  uid, pad, dayKey, monthKey, weekKey, isOverdue,
  defaultState, createStore, mergeDefaults,
  addItem, updateItem, removeItem,
  addCategory, renameCategory, removeCategory,
  addTask, updateTask, removeTask, refreshTaskFlags, taskStats, groupTasksByCategory,
  DEFAULT_QUOTES, randomQuote, setCustomQuote, currentQuote,
  goalProgress, monthProgress, monthExpenseTotal, weekHighlights, mediaProgress,
  recentOverdue, homeSummary, monthKeyOf,
  addWeekTask, updateWeekTask, removeWeekTask, weekTasksOf, weekStats,
  buildWeekSummary, getWeekSummary, saveWeekSummary,
  addMonthTask, updateMonthTask, removeMonthTask, refreshMonthFlags,
  monthTasksOf, monthTaskStats, groupMonthTasksByCategory,
  buildMonthSummary, getMonthSummary, saveMonthSummary,
  MEDIA_STATUS, mediaTypesOf, mediaTypeName, addMediaType, renameMediaType, removeMediaType,
  addMedia, updateMedia, removeMedia, mediaByType, setMediaDoneDate, normalizeMediaDate,
  GOAL_STATUS, addGoal, updateGoal, removeGoal, addSubGoal, updateSubGoal,
  removeSubGoal, syncGoalStatus, goalProgressDetail, linkSubToMonthTask,
  syncSubFromMonthTask, buildYearSummary, getYearSummary, saveYearSummary,
  ensureDayLog, addDayItem, toggleDayItem, removeDayItem, restoreDayItem, restoreDayItems, restoreAllDayItems, saveDayNote, archiveTasksToDayLogs, dayReview, weekdayOf, relDayLabel,
  addExpenseCategory, renameExpenseCategory, removeExpenseCategory, ensureExpenseCategory,
  resolveExpenseCategory, expenseCategoryName,
  addExpense, updateExpense, removeExpense, expenseByMonth, expenseTotal,
  pieSlices, pieSlicePath, polar,
  BUILTIN_BG, normalizeBgConfig, normalizeBgSet, bgSlotOf, builtinBgById
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = Core;
} else if (root) {
  root.Core = Core;
}
})(typeof window !== 'undefined' ? window : globalThis);
