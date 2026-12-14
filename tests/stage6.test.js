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

runSuite('阶段6 · 大目标与子目标 CRUD', [
  {
    name: '新增大目标，空标题被拒',
    fn() {
      const { db } = freshStore();
      const g = C.addGoal(db, { title: '考研上岸', criteria: '初试过线', deadline: '2026-12' });
      eq(g.status, 'todo', '默认未开始');
      eq(g.subs.length, 0, '无子目标');
      let threw = false;
      try { C.addGoal(db, { title: '  ' }); } catch (e) { threw = true; }
      assert(threw, '空标题被拒');
    }
  },
  {
    name: '大目标下新增子目标',
    fn() {
      const { db } = freshStore();
      const g = C.addGoal(db, { title: '保研' });
      const s = C.addSubGoal(db, g.id, { title: '提升绩点' });
      eq(g.subs.length, 1, '子目标已挂');
      eq(s.status, 'todo', '子目标默认 todo');
    }
  },
  {
    name: '更新子目标标题与状态',
    fn() {
      const { db } = freshStore();
      const g = C.addGoal(db, { title: 'x' });
      const s = C.addSubGoal(db, g.id, { title: '旧' });
      C.updateSubGoal(db, g.id, s.id, { title: '新', status: 'done' });
      eq(g.subs[0].title, '新', '标题更新');
      eq(g.subs[0].status, 'done', '状态更新');
    }
  },
  {
    name: '删除子目标，月任务引用解除',
    fn() {
      const { db } = freshStore();
      const g = C.addGoal(db, { title: 'x' });
      const s = C.addSubGoal(db, g.id, { title: '子' });
      const mt = C.addMonthTask(db, { title: '月任务', goalSubId: s.id }, NOW);
      C.removeSubGoal(db, g.id, s.id);
      eq(g.subs.length, 0, '子目标已删');
      eq(db.monthTasks[0].goalSubId, '', '月任务引用解除');
    }
  },
  {
    name: '删除大目标级联解除月任务引用',
    fn() {
      const { db } = freshStore();
      const g = C.addGoal(db, { title: 'x' });
      const s = C.addSubGoal(db, g.id, { title: '子' });
      C.addMonthTask(db, { title: '月任务', goalSubId: s.id }, NOW);
      C.removeGoal(db, g.id);
      eq(db.goals.length, 0, '大目标已删');
      eq(db.monthTasks[0].goalSubId, '', '引用解除');
    }
  }
]);

runSuite('阶段6 · 进度汇总与双向联动', [
  {
    name: '父目标状态随子目标完成情况汇总',
    fn() {
      const { db } = freshStore();
      const g = C.addGoal(db, { title: '总目标' });
      C.addSubGoal(db, g.id, { title: '子1', status: 'done' });
      C.addSubGoal(db, g.id, { title: '子2', status: 'todo' });
      eq(g.status, 'in-progress', '部分完成→进行中');
      C.updateSubGoal(db, g.id, g.subs[1].id, { status: 'done' });
      eq(g.status, 'done', '全部完成→完成');
    }
  },
  {
    name: '子目标细分到月任务，双向绑定',
    fn() {
      const { db } = freshStore();
      const g = C.addGoal(db, { title: '总目标' });
      const s = C.addSubGoal(db, g.id, { title: '子1' });
      const mt = C.addMonthTask(db, { title: '12月任务' }, NOW);
      C.linkSubToMonthTask(db, g.id, s.id, mt.id);
      eq(s.monthTaskId, mt.id, '子目标绑定月任务');
      eq(mt.goalSubId, s.id, '月任务绑定子目标');
    }
  },
  {
    name: '月任务勾选完成联动子目标与父目标状态',
    fn() {
      const { db } = freshStore();
      const g = C.addGoal(db, { title: '总目标' });
      const s = C.addSubGoal(db, g.id, { title: '子1' });
      const mt = C.addMonthTask(db, { title: '任务' }, NOW);
      C.linkSubToMonthTask(db, g.id, s.id, mt.id);
      C.updateMonthTask(db, mt.id, { done: true }, NOW);
      eq(s.status, 'done', '子目标联动完成');
      eq(g.status, 'done', '父目标联动完成');
      // 取消勾选
      C.updateMonthTask(db, mt.id, { done: false }, NOW);
      eq(s.status, 'in-progress', '子目标回退进行中');
      eq(g.status, 'in-progress', '父目标回退进行中');
    }
  },
  {
    name: '进度明细统计子目标完成率',
    fn() {
      const { db } = freshStore();
      const g = C.addGoal(db, { title: '总' });
      C.addSubGoal(db, g.id, { title: 'a', status: 'done' });
      C.addSubGoal(db, g.id, { title: 'b', status: 'done' });
      C.addSubGoal(db, g.id, { title: 'c', status: 'todo' });
      const d = C.goalProgressDetail(db)[0];
      eq(d.total, 3, '3 子目标');
      eq(d.done, 2, '完成 2');
      eq(d.rate, 67, '67%');
    }
  }
]);

runSuite('阶段6 · 年总结自动生成与改写', [
  {
    name: '自动总结含目标、观影、支出、月度要点',
    fn() {
      const { db } = freshStore();
      const g = C.addGoal(db, { title: '总目标' });
      C.addSubGoal(db, g.id, { title: 'a', status: 'done' });
      db.media.push({ id: 'm1', title: '书', status: 'done' });
      db.expenses.push({ id: 'e1', amount: 200, date: '2026-12-01', categoryId: '' });
      C.saveMonthSummary(db, NOW, '本月稳扎稳打');
      const text = C.buildYearSummary(db, NOW);
      assert(text.includes('子目标共 1 项，完成 1 项'), '目标: ' + text);
      assert(text.includes('已看完 1 部'), '观影: ' + text);
      assert(text.includes('全年支出合计 ¥200.00'), '支出: ' + text);
      assert(text.includes('本月稳扎稳打'), '月度要点: ' + text);
    }
  },
  {
    name: '未保存 saved=false；手动保存后不被覆盖',
    fn() {
      const { db } = freshStore();
      let s = C.getYearSummary(db, NOW);
      eq(s.saved, false, '未保存');
      C.saveYearSummary(db, NOW, '今年收获很大，明年继续。');
      s = C.getYearSummary(db, NOW);
      eq(s.saved, true, '已保存');
      eq(s.customText, '今年收获很大，明年继续。', '手动保留');
      const s2 = C.getYearSummary(db, NOW);
      eq(s2.customText, '今年收获很大，明年继续。', '不被自动覆盖');
    }
  }
]);

require('./runner.js').summary(false);

