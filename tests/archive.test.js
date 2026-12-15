'use strict';
const C = require('../app/core.js');
const { assert, eq, runSuite } = require('./runner.js');

const NOW = new Date(2026, 11, 15, 12, 0, 0); // 2026-12-15 周二

function fresh() {
  return C.defaultState();
}

runSuite('今日计划 · 跨天整批归档到日概览', [
  {
    name: '昨天到期的任务归档到昨天并移出今日计划',
    fn() {
      const db = fresh();
      C.addTask(db, { title: '写实验报告', dueTime: '2026-12-14T20:00' });
      const n = C.archiveTasksToDayLogs(db, NOW);
      eq(n, 1, '归档 1 条');
      eq(db.tasks.length, 0, '今日计划已清空');
      const log = db.dayLogs['2026-12-14'];
      assert(log && log.items.length === 1, '昨天事项已建档');
      eq(log.items[0].title, '写实验报告', '标题保留');
      eq(log.items[0].done, false, '完成状态跟随（未完成）');
    }
  },
  {
    name: '已完成的过期任务归档时完成状态跟随',
    fn() {
      const db = fresh();
      const t = C.addTask(db, { title: '背单词', dueTime: '2026-12-13T08:00' });
      C.updateTask(db, t.id, { done: true });
      C.archiveTasksToDayLogs(db, NOW);
      const log = db.dayLogs['2026-12-13'];
      eq(log.items[0].done, true, '归档事项为已完成');
      eq(db.tasks.length, 0, '今日计划已移除');
    }
  },
  {
    name: '未来到期的任务保留在今日计划',
    fn() {
      const db = fresh();
      C.addTask(db, { title: '明天的事', dueTime: '2026-12-16T09:00' });
      const n = C.archiveTasksToDayLogs(db, NOW);
      eq(n, 0, '未归档');
      eq(db.tasks.length, 1, '未来任务保留');
      eq(Object.keys(db.dayLogs).length, 0, '没有产生日日志');
    }
  },
  {
    name: '今天到期的任务归档到今天',
    fn() {
      const db = fresh();
      C.addTask(db, { title: '今天的事', dueTime: '2026-12-15T18:00' });
      C.archiveTasksToDayLogs(db, NOW);
      eq(db.tasks.length, 0, '今日计划移除');
      assert(db.dayLogs['2026-12-15'], '归档到今天');
      eq(db.dayLogs['2026-12-15'].items[0].title, '今天的事', '事项标题正确');
    }
  },
  {
    name: '未填截止日期的任务归档到今天',
    fn() {
      const db = fresh();
      C.addTask(db, { title: '随手记一件事' });
      C.archiveTasksToDayLogs(db, NOW);
      eq(db.tasks.length, 0, '今日计划移除');
      eq(db.dayLogs['2026-12-15'].items[0].title, '随手记一件事', '归到今天');
    }
  },
  {
    name: '同日同名事项不重复归档',
    fn() {
      const db = fresh();
      C.addDayItem(db, '2026-12-14', '跑步');
      C.addTask(db, { title: '跑步', dueTime: '2026-12-14T07:00' });
      C.archiveTasksToDayLogs(db, NOW);
      const items = db.dayLogs['2026-12-14'].items;
      eq(items.length, 1, '同名只保留一条');
      eq(db.tasks.length, 0, '重复任务仍移出今日计划');
    }
  },
  {
    name: '归档后事项出现在总结概览时间轴中',
    fn() {
      const db = fresh();
      C.addTask(db, { title: '整理笔记', dueTime: '2026-12-14T22:00' });
      C.archiveTasksToDayLogs(db, NOW);
      const r = C.dayReview(db, NOW);
      const y = r.find(x => x.dayKey === '2026-12-14');
      assert(y, '昨天日期进入时间轴');
      eq(y.items[0].title, '整理笔记', '概览事项标题正确');
    }
  },
  {
    name: '旧数据缺少 dayLogs 时归档自动补建',
    fn() {
      const db = C.mergeDefaults(C.defaultState(), { tasks: [] });
      delete db.dayLogs;
      C.addTask(db, { title: '旧存档任务', dueTime: '2026-12-10T10:00' });
      C.archiveTasksToDayLogs(db, NOW);
      assert(db.dayLogs && db.dayLogs['2026-12-10'], '自动补建 dayLogs 与当日日志');
      eq(db.tasks.length, 0, '任务已移出');
    }
  },
  {
    name: 'createStore 初始化即自动归档过期与当日任务',
    fn() {
      const state = C.defaultState();
      C.addTask(state, { title: '启动即归档', dueTime: '2026-12-12T10:00' });
      C.addTask(state, { title: '未来保留', dueTime: '2026-12-20T10:00' });
      const store = C.createStore({ read: () => null, persist: () => {} }, state);
      const db = store.get();
      eq(db.tasks.length, 1, '只剩未来任务');
      assert(db.dayLogs['2026-12-12'], '当日事项已生成');
    }
  }
]);

require('./runner.js').summary(false);
