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

runSuite('阶段1 · 分类分组展示', [
  {
    name: '任务按分类分组，空分类不显示',
    fn() {
      const { db } = freshStore();
      const study = db.categories.find(c => c.name === '学习');
      const life = db.categories.find(c => c.name === '生活');
      C.addTask(db, { title: '高数题', categoryId: study.id });
      C.addTask(db, { title: '英语', categoryId: study.id });
      C.addTask(db, { title: '洗衣', categoryId: life.id });
      const groups = C.groupTasksByCategory(db);
      eq(groups.length, 2, '两个非空分组');
      const gStudy = groups.find(g => g.category.id === study.id);
      eq(gStudy.items.length, 2, '学习组 2 项');
      const gLife = groups.find(g => g.category.id === life.id);
      eq(gLife.items.length, 1, '生活组 1 项');
    }
  },
  {
    name: '未归类任务归入未归类分组显示',
    fn() {
      const { db } = freshStore();
      C.addTask(db, { title: '散落任务' });
      const groups = C.groupTasksByCategory(db);
      eq(groups.length, 1, '一个未归类分组');
      eq(groups[0].category.name, '未归类', '分组名为未归类');
      eq(groups[0].items.length, 1, '含散落任务');
    }
  }
]);

runSuite('阶段1 · 逾期与统计追踪', [
  {
    name: '逾期任务被标红并计入逾期统计',
    fn() {
      const now = new Date('2026-12-14T12:00:00');
      const { db } = freshStore();
      C.addTask(db, { title: '过期1', dueTime: '2026-12-14T09:00:00' });
      C.addTask(db, { title: '过期2', dueTime: '2026-12-14T08:00:00' });
      C.addTask(db, { title: '未来', dueTime: '2026-12-15T09:00:00' });
      const s = C.taskStats(db, now);
      eq(s.overdue, 2, '2 项逾期');
      const overdueList = db.tasks.filter(t => t.overdue);
      eq(overdueList.length, 2, '逾期标记数量一致');
    }
  },
  {
    name: '完成后不再算逾期',
    fn() {
      const now = new Date('2026-12-14T12:00:00');
      const { db } = freshStore();
      const t = C.addTask(db, { title: '曾过期', dueTime: '2026-12-14T09:00:00' });
      C.taskStats(db, now);
      eq(t.overdue, true, '先逾期');
      C.updateTask(db, t.id, { done: true });
      const s = C.taskStats(db, now);
      eq(s.overdue, 0, '完成后逾期清零');
      eq(t.overdue, false, '标记已更新');
    }
  },
  {
    name: '完成率随勾选正确变化',
    fn() {
      const { db } = freshStore();
      C.addTask(db, { title: 'a' });
      C.addTask(db, { title: 'b' });
      let s = C.taskStats(db, new Date());
      eq(s.rate, 0, '初始 0%');
      C.updateTask(db, db.tasks[0].id, { done: true });
      s = C.taskStats(db, new Date());
      eq(s.done, 1, '1 项完成');
      eq(s.rate, 50, '50%');
    }
  }
]);

runSuite('阶段1 · 分类增改删联动', [
  {
    name: '新增分类可被任务选用并出现在分组中',
    fn() {
      const { db } = freshStore();
      const c = C.addCategory(db, '科研');
      C.addTask(db, { title: '实验记录', categoryId: c.id });
      const groups = C.groupTasksByCategory(db);
      eq(groups.length, 1, '新分类成组');
      eq(groups[0].category.name, '科研', '组名正确');
    }
  },
  {
    name: '删除分类后任务保留且不悬空引用',
    fn() {
      const { db } = freshStore();
      const c = C.addCategory(db, '临时类');
      C.addTask(db, { title: 't', categoryId: c.id });
      C.removeCategory(db, c.id);
      const t = db.tasks[0];
      assert(t.categoryId === '', '引用已清空');
      assert(!db.categories.some(x => x.id === c.id), '分类不存在');
    }
  }
]);

require('./runner.js').summary(false);

