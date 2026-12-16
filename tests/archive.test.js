'use strict';
const C = require('../app/core.js');
const { assert, eq, runSuite } = require('./runner.js');

const NOW = new Date(2026, 11, 15, 12, 0, 0); // 2026-12-15 周二

function fresh() {
  return C.defaultState();
}

runSuite('今日计划 · 完成即归档，未完成保留提醒', [
  {
    name: '未完成的过期任务仍留在今日计划，不进总结',
    fn() {
      const db = fresh();
      C.addTask(db, { title: '昨天没做完', dueTime: '2026-12-14T20:00' });
      const n = C.archiveTasksToDayLogs(db, NOW);
      eq(n, 0, '未归档任何条');
      eq(db.tasks.length, 1, '未完成过期任务保留');
      eq(Object.keys(db.dayLogs).length, 0, '没有产生日日志');
    }
  },
  {
    name: '未完成的今天 / 未来 / 无日期任务全部保留',
    fn() {
      const db = fresh();
      C.addTask(db, { title: '今天的事', dueTime: '2026-12-15T18:00' });
      C.addTask(db, { title: '明天的事', dueTime: '2026-12-16T09:00' });
      C.addTask(db, { title: '随手记' });
      C.archiveTasksToDayLogs(db, NOW);
      eq(db.tasks.length, 3, '三条未完成任务全部保留');
    }
  },
  {
    name: '已完成的过期任务归档到日期那天',
    fn() {
      const db = fresh();
      const t = C.addTask(db, { title: '背单词', dueTime: '2026-12-13T08:00' });
      C.updateTask(db, t.id, { done: true });
      C.archiveTasksToDayLogs(db, NOW);
      eq(db.tasks.length, 0, '今日计划移除');
      const log = db.dayLogs['2026-12-13'];
      eq(log.items[0].title, '背单词', '归到截止日期那天');
      eq(log.items[0].done, true, '归档事项为已完成');
    }
  },
  {
    name: '已完成的无日期任务归档到今天',
    fn() {
      const db = fresh();
      const t = C.addTask(db, { title: '收拾桌面' });
      C.updateTask(db, t.id, { done: true });
      C.archiveTasksToDayLogs(db, NOW);
      eq(db.tasks.length, 0, '今日计划移除');
      eq(db.dayLogs['2026-12-15'].items[0].title, '收拾桌面', '归到今天');
    }
  },
  {
    name: '同日同名事项不重复归档',
    fn() {
      const db = fresh();
      C.addDayItem(db, '2026-12-14', '跑步');
      const t = C.addTask(db, { title: '跑步', dueTime: '2026-12-14T07:00' });
      C.updateTask(db, t.id, { done: true });
      C.archiveTasksToDayLogs(db, NOW);
      eq(db.dayLogs['2026-12-14'].items.length, 1, '同名只保留一条');
      eq(db.tasks.length, 0, '已完成任务仍移出今日计划');
    }
  },
  {
    name: '归档后事项出现在总结概览时间轴中',
    fn() {
      const db = fresh();
      const t = C.addTask(db, { title: '整理笔记', dueTime: '2026-12-14T22:00' });
      C.updateTask(db, t.id, { done: true });
      C.archiveTasksToDayLogs(db, NOW);
      const r = C.dayReview(db, NOW);
      const y = r.find(x => x.dayKey === '2026-12-14');
      assert(y, '那天日期进入时间轴');
      eq(y.items[0].title, '整理笔记', '概览事项标题正确');
    }
  },
  {
    name: '旧数据缺少 dayLogs 时归档自动补建',
    fn() {
      const db = C.mergeDefaults(C.defaultState(), { tasks: [] });
      delete db.dayLogs;
      const t = C.addTask(db, { title: '旧存档任务', dueTime: '2026-12-10T10:00' });
      C.updateTask(db, t.id, { done: true });
      C.archiveTasksToDayLogs(db, NOW);
      assert(db.dayLogs && db.dayLogs['2026-12-10'], '自动补建 dayLogs 与当日日志');
      eq(db.tasks.length, 0, '已完成任务移出');
    }
  },
  {
    name: 'createStore 初始化：归档已完成，保留未完成',
    fn() {
      const state = C.defaultState();
      const doneT = C.addTask(state, { title: '已完成项', dueTime: '2026-12-12T10:00' });
      C.updateTask(state, doneT.id, { done: true });
      C.addTask(state, { title: '未完成项', dueTime: '2026-12-12T10:00' });
      const store = C.createStore({ read: () => null, persist: () => {} }, state);
      const db = store.get();
      eq(db.tasks.length, 1, '只剩未完成项');
      assert(db.dayLogs['2026-12-12'], '已完成事项已生成');
    }
  }
]);

require('./runner.js').summary(false);
