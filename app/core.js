/* ============================================================
 * core.js — 核心逻辑层（浏览器 / Node 双环境加载）
 * 只含纯逻辑与状态操作，不直接操作 DOM。
 * ============================================================ */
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
    media: [],          // 书单 / 纪录片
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
    }
  };
}

// ---------- 存储层（可注入 adapter） ----------
function createStore(adapter, state) {
  const STORAGE_KEY = 'plan_app_state_v1';
  let db = state || loadInitial();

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

// 按分类分组
function groupTasksByCategory(db, tasks) {
  const list = tasks || db.tasks;
  return db.categories.map(cat => ({
    category: cat,
    items: list.filter(t => t.categoryId === cat.id)
  })).filter(g => g.items.length > 0);
}

// ---------- 励志语 ----------
const DEFAULT_QUOTES = [
  '今天的努力，是明天的底气。',
  '慢慢来，比较快。',
  '自律给我自由。',
  '把每一件小事做到位，就是不简单。',
  '今天不播种子，明天哪来收成。',
  '保持热爱，奔赴山海。',
  '行动是治愈焦虑的良药。',
  '你只管努力，时间会给答案。'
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

// ---------- 书单 / 纪录片 ----------
const MEDIA_TYPES = ['book', 'doc'];
const MEDIA_STATUS = ['todo', 'in-progress', 'done'];

function addMedia(db, input) {
  const item = {
    id: uid('media'),
    title: String(input.title || '').trim(),
    type: MEDIA_TYPES.includes(input.type) ? input.type : 'book',
    planDate: input.planDate || '',
    status: MEDIA_STATUS.includes(input.status) ? input.status : 'todo',
    rating: Number.isInteger(input.rating) ? Math.min(5, Math.max(0, input.rating)) : 0,
    review: String(input.review || '').trim()
  };
  if (!item.title) throw new Error('标题不能为空');
  db.media.push(item);
  return item;
}

function updateMedia(db, id, patch) {
  const m = db.media.find(x => x.id === id);
  if (!m) throw new Error('记录不存在');
  if (patch.title !== undefined) m.title = String(patch.title).trim();
  if (patch.type !== undefined && MEDIA_TYPES.includes(patch.type)) m.type = patch.type;
  if (patch.planDate !== undefined) m.planDate = patch.planDate;
  if (patch.status !== undefined && MEDIA_STATUS.includes(patch.status)) m.status = patch.status;
  if (patch.rating !== undefined) m.rating = Math.min(5, Math.max(0, Number(patch.rating) || 0));
  if (patch.review !== undefined) m.review = String(patch.review).trim();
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

// ---------- 资金支出 ----------
function addExpenseCategory(db, name) {
  const cat = { id: uid('ecat'), name: String(name).trim() };
  if (!cat.name) throw new Error('板块名称不能为空');
  if (db.expenseCategories.some(c => c.name === cat.name)) throw new Error('板块已存在');
  db.expenseCategories.push(cat);
  return cat;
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
  db.expenses.forEach(e => { if (e.categoryId === id) e.categoryId = ''; });
  db.expenseCategories = db.expenseCategories.filter(c => c.id !== id);
  return cat;
}

function addExpense(db, input) {
  const amount = Number(input.amount);
  if (!isFinite(amount) || amount < 0) throw new Error('金额必须为非负数字');
  const item = {
    id: uid('exp'),
    amount: Math.round(amount * 100) / 100,
    date: input.date || dayKey(new Date()),
    categoryId: input.categoryId || '',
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
  if (patch.categoryId !== undefined) e.categoryId = patch.categoryId;
  if (patch.note !== undefined) e.note = String(patch.note).trim();
  return e;
}

function removeExpense(db, id) {
  const e = db.expenses.find(x => x.id === id);
  if (!e) return null;
  db.expenses = db.expenses.filter(x => x.id !== id);
  return e;
}

// 按月统计：返回 { monthKey, total, byCategory: [{categoryId, name, amount, percent}] }
function expenseByMonth(db, now) {
  const mk = monthKey(now);
  const list = db.expenses.filter(e => monthKeyOf(e.date) === mk);
  const total = list.reduce((s, e) => s + e.amount, 0);
  const byCategory = db.expenseCategories.map(cat => {
    const amount = list.filter(e => e.categoryId === cat.id).reduce((s, e) => s + e.amount, 0);
    const percent = total === 0 ? 0 : Math.round((amount / total) * 100);
    return { categoryId: cat.id, name: cat.name, amount, percent };
  }).filter(x => x.amount > 0);
  // 未归类支出单独列
  const uncategorized = list.filter(e => !e.categoryId)
    .reduce((s, e) => s + e.amount, 0);
  if (uncategorized > 0) {
    byCategory.push({ categoryId: '', name: '未归类', amount: uncategorized, percent: total === 0 ? 0 : Math.round((uncategorized / total) * 100) });
  }
  return { monthKey: mk, total: Math.round(total * 100) / 100, byCategory };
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
  MEDIA_TYPES, MEDIA_STATUS, addMedia, updateMedia, removeMedia, mediaByType,
  GOAL_STATUS, addGoal, updateGoal, removeGoal, addSubGoal, updateSubGoal,
  removeSubGoal, syncGoalStatus, goalProgressDetail, linkSubToMonthTask,
  syncSubFromMonthTask, buildYearSummary, getYearSummary, saveYearSummary,
  addExpenseCategory, renameExpenseCategory, removeExpenseCategory,
  addExpense, updateExpense, removeExpense, expenseByMonth, expenseTotal
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = Core;
}
if (typeof window !== 'undefined') {
  window.Core = Core;
}
