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

const NOW = new Date('2026-12-14T12:00:00');

runSuite('阶段2 · 励志语', [
  {
    name: '默认励志语存在，随机切换不与当前相同',
    fn() {
      const { db } = freshStore();
      assert(C.currentQuote(db).length > 0, '有默认语');
      const next = C.randomQuote(C.currentQuote(db));
      assert(next && next !== C.currentQuote(db), '切换后不同');
    }
  },
  {
    name: '自定义励志语保存并优先展示',
    fn() {
      const { db } = freshStore();
      C.setCustomQuote(db, '  坚持就是胜利  ');
      eq(C.currentQuote(db), '坚持就是胜利', '自定义生效');
    }
  }
]);

runSuite('阶段2 · 首页摘要聚合', [
  {
    name: '空状态下各项摘要为 0 / 空',
    fn() {
      const { db } = freshStore();
      const s = C.homeSummary(db, NOW);
      eq(s.goal.total, 0, '目标 0');
      eq(s.month.total, 0, '月任务 0');
      eq(s.monthExpense, 0, '支出 0');
      eq(s.weekHighlights.length, 0, '周重点空');
      eq(s.media.total, 0, '媒体 0');
      eq(s.overdue.length, 0, '逾期空');
    }
  },
  {
    name: '年目标进度按子目标完成数统计',
    fn() {
      const { db } = freshStore();
      db.goals.push({ id: 'g1', title: '保研', status: 'in-progress', subs: [
        { id: 's1', title: '绩点', status: 'done' },
        { id: 's2', title: '竞赛', status: 'in-progress' },
        { id: 's3', title: '英语', status: 'todo' }
      ]});
      const p = C.goalProgress(db);
      eq(p.total, 3, '3 子目标');
      eq(p.done, 1, '完成 1');
      eq(p.rate, 33, '33%');
    }
  },
  {
    name: '本月待办完成率只统计当月任务',
    fn() {
      const { db } = freshStore();
      C.addTask(db, { title: '今日' }); // 今日任务不计入月计划进度
      db.monthTasks.push(
        { id: 'm1', title: '当月a', dueTime: '2026-12-10T10:00:00', done: true },
        { id: 'm2', title: '当月b', dueTime: '2026-12-20T10:00:00', done: false },
        { id: 'm3', title: '上月', dueTime: '2026-11-20T10:00:00', done: true }
      );
      const p = C.monthProgress(db, NOW);
      eq(p.total, 2, '只算 12 月两条');
      eq(p.done, 1, '完成 1');
      eq(p.rate, 50, '50%');
    }
  },
  {
    name: '本月支出只汇总当月金额',
    fn() {
      const { db } = freshStore();
      db.expenses.push(
        { id: 'e1', amount: 30, date: '2026-12-10', categoryId: '' },
        { id: 'e2', amount: 70, date: '2026-12-12', categoryId: '' },
        { id: 'e3', amount: 500, date: '2026-11-30', categoryId: '' }
      );
      eq(C.monthExpenseTotal(db, NOW), 100, '当月合计 100');
    }
  },
  {
    name: '本周重点只取本周且未完成事项',
    fn() {
      const { db } = freshStore();
      db.weekTasks.push(
        { id: 'w1', title: '本周重点', weekKey: C.weekKey(NOW), status: 'in-progress' },
        { id: 'w2', title: '本周已完成', weekKey: C.weekKey(NOW), status: 'done' },
        { id: 'w3', title: '上周', weekKey: '2026-W49', status: 'in-progress' }
      );
      const list = C.weekHighlights(db, NOW);
      eq(list.length, 1, '仅 1 条');
      eq(list[0].id, 'w1', '正确条目');
    }
  },
  {
    name: '媒体进度按已看完统计',
    fn() {
      const { db } = freshStore();
      db.media.push(
        { id: 'b1', title: '书', status: 'done' },
        { id: 'b2', title: '纪录片', status: 'in-progress' },
        { id: 'b3', title: '书2', status: 'todo' }
      );
      const p = C.mediaProgress(db);
      eq(p.total, 3); eq(p.done, 1); eq(p.rate, 33);
    }
  },
  {
    name: '近期逾期合并今日与本月逾期任务',
    fn() {
      const { db } = freshStore();
      C.addTask(db, { title: '今日过期', dueTime: '2026-12-14T09:00:00' });
      db.monthTasks.push(
        { id: 'mm1', title: '月过期', dueTime: '2026-12-13T10:00:00', done: false },
        { id: 'mm2', title: '月未来', dueTime: '2026-12-20T10:00:00', done: false }
      );
      const list = C.recentOverdue(db, NOW);
      eq(list.length, 2, '今日1 + 月1');
    }
  },
  {
    name: '首页摘要与各模块同源数据一致',
    fn() {
      const { db } = freshStore();
      C.addTask(db, { title: '同源任务' });
      const s = C.homeSummary(db, NOW);
      // 首页今日清单直接引用 db.tasks，摘要逾期来自同源
      assert(db.tasks.some(t => t.title === '同源任务'), '今日数据同源');
      eq(s.overdue.length, 0, '未过期不计逾期');
    }
  }
]);

require('./runner.js').summary(false);

