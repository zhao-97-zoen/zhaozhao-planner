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

runSuite('阶段4 · 月任务 CRUD 与分组', [
  {
    name: '新增月任务归当月，空标题被拒',
    fn() {
      const { db } = freshStore();
      const t = C.addMonthTask(db, { title: '期末复习' }, NOW);
      eq(t.monthKey, C.monthKey(NOW), '归当月');
      eq(t.done, false, '默认未完成');
      let threw = false;
      try { C.addMonthTask(db, { title: '  ' }, NOW); } catch (e) { threw = true; }
      assert(threw, '空标题被拒');
    }
  },
  {
    name: '更新任务内容、完成状态与关联子目标',
    fn() {
      const { db } = freshStore();
      const t = C.addMonthTask(db, { title: '旧' }, NOW);
      C.updateMonthTask(db, t.id, { title: '新', done: true, goalSubId: 'sub1' }, NOW);
      eq(db.monthTasks[0].title, '新', '标题更新');
      eq(db.monthTasks[0].done, true, '完成');
      eq(db.monthTasks[0].goalSubId, 'sub1', '关联子目标');
    }
  },
  {
    name: '删除月任务',
    fn() {
      const { db } = freshStore();
      const t = C.addMonthTask(db, { title: '删' }, NOW);
      C.removeMonthTask(db, t.id);
      eq(db.monthTasks.length, 0, '已删');
    }
  },
  {
    name: '月计划按分类分组，空分类不显示',
    fn() {
      const { db } = freshStore();
      const study = db.categories.find(c => c.name === '学习');
      const life = db.categories.find(c => c.name === '生活');
      C.addMonthTask(db, { title: '高数', categoryId: study.id }, NOW);
      C.addMonthTask(db, { title: '英语', categoryId: study.id }, NOW);
      C.addMonthTask(db, { title: '购物', categoryId: life.id }, NOW);
      const groups = C.groupMonthTasksByCategory(db, NOW);
      eq(groups.length, 2, '两个分组');
      eq(groups.find(g => g.category.id === study.id).items.length, 2, '学习组 2');
    }
  },
  {
    name: '只统计当月任务，跨月不计入',
    fn() {
      const { db } = freshStore();
      C.addMonthTask(db, { title: '当月a' }, NOW);
      C.addMonthTask(db, { title: '当月b' }, NOW);
      db.monthTasks.push({ id: 'old', title: '上月', monthKey: '2026-11', done: true, overdue: false });
      const s = C.monthTaskStats(db, NOW);
      eq(s.total, 2, '当月 2 项');
    }
  }
]);

runSuite('阶段4 · 月计划统计与逾期', [
  {
    name: '完成率与逾期统计正确',
    fn() {
      const { db } = freshStore();
      C.addMonthTask(db, { title: 'a', dueTime: '2026-12-10T09:00:00' }, NOW);
      C.addMonthTask(db, { title: 'b', dueTime: '2026-12-20T09:00:00' }, NOW);
      C.updateMonthTask(db, db.monthTasks[1].id, { done: true }, NOW);
      const s = C.monthTaskStats(db, NOW);
      eq(s.done, 1, '完成 1');
      eq(s.rate, 50, '50%');
      eq(s.overdue, 1, '过期 1');
    }
  }
]);

runSuite('阶段4 · 月总结自动生成与改写', [
  {
    name: '自动总结含月任务、周事项、观影、支出',
    fn() {
      const { db } = freshStore();
      C.addMonthTask(db, { title: '任务a' }, NOW);
      C.addWeekTask(db, { title: '周重点' }, NOW);
      db.media.push({ id: 'm1', title: '书', status: 'done' });
      db.expenses.push({ id: 'e1', amount: 60, date: '2026-12-12', categoryId: '' });
      const text = C.buildMonthSummary(db, NOW);
      assert(text.includes('本月计划任务共 1 项'), '月任务: ' + text);
      assert(text.includes('本周重点事项 1 项'), '周事项: ' + text);
      assert(text.includes('已看完 1 部'), '观影: ' + text);
      assert(text.includes('本月支出合计 ¥60.00'), '支出: ' + text);
    }
  },
  {
    name: '未保存返回自动文本，saved=false',
    fn() {
      const { db } = freshStore();
      const s = C.getMonthSummary(db, NOW);
      eq(s.saved, false, '未保存');
      assert(s.autoText.length > 0, '有自动文本');
    }
  },
  {
    name: '手动总结保存后不被自动覆盖',
    fn() {
      const { db } = freshStore();
      C.addMonthTask(db, { title: '任务a' }, NOW);
      C.saveMonthSummary(db, NOW, '本月节奏偏慢，下月提前规划。');
      const s = C.getMonthSummary(db, NOW);
      eq(s.saved, true, '已保存');
      eq(s.customText, '本月节奏偏慢，下月提前规划。', '手动内容保留');
      C.addMonthTask(db, { title: '任务b' }, NOW);
      const s2 = C.getMonthSummary(db, NOW);
      eq(s2.customText, '本月节奏偏慢，下月提前规划。', '手动不被覆盖');
      assert(s2.autoText.includes('2 项'), '自动文本更新: ' + s2.autoText);
    }
  }
]);

require('./runner.js').summary(false);

