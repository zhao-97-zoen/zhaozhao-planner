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
const NOW = new Date(2026, 11, 14, 12, 0, 0); // 本地时间 2026-12-14 周一

runSuite('阶段3 · 周事项 CRUD', [
  {
    name: '新增周事项默认归本周，空标题被拒',
    fn() {
      const { db } = freshStore();
      const w = C.addWeekTask(db, { title: '准备实验报告' }, NOW);
      eq(w.weekKey, C.weekKey(NOW), '归本周');
      eq(w.status, 'todo', '默认 todo');
      let threw = false;
      try { C.addWeekTask(db, { title: '  ' }, NOW); } catch (e) { threw = true; }
      assert(threw, '空标题被拒');
    }
  },
  {
    name: '更新状态与重点标记',
    fn() {
      const { db } = freshStore();
      const w = C.addWeekTask(db, { title: 'x' }, NOW);
      C.updateWeekTask(db, w.id, { status: 'done', starred: true });
      eq(db.weekTasks[0].status, 'done', '状态更新');
      eq(db.weekTasks[0].starred, true, '重点标记');
    }
  },
  {
    name: '删除周事项',
    fn() {
      const { db } = freshStore();
      const w = C.addWeekTask(db, { title: '删' }, NOW);
      C.removeWeekTask(db, w.id);
      eq(db.weekTasks.length, 0, '已删');
    }
  },
  {
    name: '周统计只算本周事项',
    fn() {
      const { db } = freshStore();
      C.addWeekTask(db, { title: 'a', status: 'done' }, NOW);
      C.addWeekTask(db, { title: 'b' }, NOW);
      db.weekTasks.push({ id: 'old', title: '上周', weekKey: '2026-W49', status: 'done' });
      const s = C.weekStats(db, NOW);
      eq(s.total, 2, '本周 2 项');
      eq(s.done, 1, '完成 1');
      eq(s.rate, 50, '50%');
    }
  }
]);

runSuite('阶段3 · 周总结自动生成与改写', [
  {
    name: '自动总结含事项、今日完成率、本周支出',
    fn() {
      const { db } = freshStore();
      C.addWeekTask(db, { title: '重点', status: 'done' }, NOW);
      C.addTask(db, { title: '今日任务' });
      db.expenses.push({ id: 'e1', amount: 40, date: '2026-12-14', categoryId: '' });
      const text = C.buildWeekSummary(db, NOW);
      assert(text.includes('完成率 100%'), '事项完成率: ' + text);
      assert(text.includes('本周支出合计 ¥40.00'), '支出: ' + text);
    }
  },
  {
    name: '未保存时返回自动文本，saved=false',
    fn() {
      const { db } = freshStore();
      const s = C.getWeekSummary(db, NOW);
      assert(s.autoText.length > 0, '有自动文本');
      eq(s.saved, false, '未手动保存');
      eq(s.customText, '', '无自定义');
    }
  },
  {
    name: '保存手动总结后优先使用手动内容，且不被自动覆盖',
    fn() {
      const { db } = freshStore();
      C.addWeekTask(db, { title: '重点', status: 'done' }, NOW);
      C.saveWeekSummary(db, NOW, '本周状态一般，下周要早点起。');
      const s = C.getWeekSummary(db, NOW);
      eq(s.saved, true, '已保存');
      eq(s.customText, '本周状态一般，下周要早点起。', '手动内容保留');
      // 再改动数据后读取，手动内容仍在
      C.addWeekTask(db, { title: '新事项' }, NOW);
      const s2 = C.getWeekSummary(db, NOW);
      eq(s2.customText, '本周状态一般，下周要早点起。', '手动内容不被覆盖');
      assert(s2.autoText.includes('2 项'), '自动文本随最新事项重新统计: ' + s2.autoText);
    }
  }
]);

require('./runner.js').summary(false);

