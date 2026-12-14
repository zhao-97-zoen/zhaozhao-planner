'use strict';
const C = require('../app/core.js');
const { assert, eq, runSuite } = require('./runner.js');

function memoryAdapter() {
  const map = {};
  return { read: k => (k in map ? map[k] : null), write: (k, v) => { map[k] = v; } };
}
function freshStore() {
  const adapter = memoryAdapter();
  const store = C.createStore(adapter);
  return { adapter, store, db: store.get() };
}
const NOW = new Date(2026, 11, 14, 12, 0, 0);

runSuite('阶段8 · 跨模块数据贯通', [
  {
    name: '今日完成率进入周总结',
    fn() {
      const { db } = freshStore();
      C.addTask(db, { title: '任务1' });
      C.addTask(db, { title: '任务2' });
      C.updateTask(db, db.tasks[0].id, { done: true });
      const text = C.buildWeekSummary(db, NOW);
      assert(text.includes('完成 1 项，完成率 50%'), '今日完成率: ' + text);
    }
  },
  {
    name: '本月支出进入月总结与首页摘要',
    fn() {
      const { db } = freshStore();
      C.addExpense(db, { amount: 88, date: '2026-12-13' });
      const mText = C.buildMonthSummary(db, NOW);
      assert(mText.includes('¥88.00'), '月总结支出: ' + mText);
      const home = C.homeSummary(db, NOW);
      eq(home.monthExpense, 88, '首页摘要支出一致');
    }
  },
  {
    name: '观影进度进入月总结与首页摘要',
    fn() {
      const { db } = freshStore();
      db.media.push({ id: 'b1', title: '书', status: 'done' });
      db.media.push({ id: 'b2', title: '纪录片', status: 'in-progress' });
      const mText = C.buildMonthSummary(db, NOW);
      assert(mText.includes('已看完 1 部 / 共 2 部'), '月总结观影: ' + mText);
      const home = C.homeSummary(db, NOW);
      eq(home.media.done, 1, '首页观影完成数');
      eq(home.media.total, 2, '首页观影总数');
    }
  },
  {
    name: '逾期事项同时出现在首页近期逾期',
    fn() {
      const { db } = freshStore();
      C.addTask(db, { title: '今日过期', dueTime: '2026-12-14T09:00:00' });
      C.addMonthTask(db, { title: '本月过期', dueTime: '2026-12-13T10:00:00' }, NOW);
      const home = C.homeSummary(db, NOW);
      eq(home.overdue.length, 2, '合并今日与本月逾期');
    }
  },
  {
    name: '年目标进度进入首页摘要',
    fn() {
      const { db } = freshStore();
      const g = C.addGoal(db, { title: '总目标' });
      C.addSubGoal(db, g.id, { title: '子1', status: 'done' });
      C.addSubGoal(db, g.id, { title: '子2', status: 'todo' });
      const home = C.homeSummary(db, NOW);
      eq(home.goal.done, 1, '完成 1');
      eq(home.goal.total, 2, '共 2');
    }
  },
  {
    name: '备份导出包含全部模块数据，导入后贯通',
    fn() {
      const { adapter, store, db } = freshStore();
      C.addTask(db, { title: '今日任务' });
      C.addExpense(db, { amount: 50, date: '2026-12-12' });
      db.media.push({ id: 'b1', title: '书', status: 'done', rating: 4 });
      const backup = store.exportJSON();
      store.reset();
      eq(store.get().tasks.length, 0, '重置后空');
      const res = store.importJSON(backup);
      assert(res.ok, '导入成功');
      const r = store.get();
      eq(r.tasks.length, 1, '任务恢复');
      eq(r.expenses.length, 1, '支出恢复');
      eq(r.media[0].rating, 4, '评分恢复');
    }
  },
  {
    name: '无登录/云同步/手机端入口（数据模型不含相关字段）',
    fn() {
      const { db } = freshStore();
      assert(!('user' in db), '无用户字段');
      assert(!('cloudSync' in db), '无云同步字段');
      assert(!('mobile' in db), '无手机端字段');
    }
  }
]);

require('./runner.js').summary(false);

