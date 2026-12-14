'use strict';
const C = require('../app/core.js');
const { assert, eq, runSuite } = require('./runner.js');

const NOW = new Date(2026, 11, 15, 12, 0, 0); // 2026-12-15 周二

function fresh() {
  return C.defaultState();
}

runSuite('每日概览 · 数据兼容与事项 CRUD', [
  {
    name: '旧数据缺少 dayLogs 时合并补为空对象',
    fn() {
      const merged = C.mergeDefaults(C.defaultState(), { expenses: [], tasks: [] });
      assert(merged.dayLogs && typeof merged.dayLogs === 'object', 'dayLogs 被补全');
      eq(Object.keys(merged.dayLogs).length, 0, '初始为空');
    }
  },
  {
    name: '新增日事项，空标题被拒',
    fn() {
      const db = fresh();
      const it = C.addDayItem(db, '2026-12-15', '  背单词  ');
      eq(it.title, '背单词', '去除首尾空格后保存');
      eq(it.done, false, '默认未完成');
      let threw = false;
      try { C.addDayItem(db, '2026-12-15', '   '); } catch (e) { threw = true; }
      assert(threw, '空标题抛出错误');
    }
  },
  {
    name: '勾选切换完成状态，删除事项',
    fn() {
      const db = fresh();
      const it = C.addDayItem(db, '2026-12-15', '跑步');
      C.toggleDayItem(db, '2026-12-15', it.id);
      eq(it.done, true, '勾选后完成');
      C.toggleDayItem(db, '2026-12-15', it.id);
      eq(it.done, false, '再次勾选取消');
      const removed = C.removeDayItem(db, '2026-12-15', it.id);
      assert(removed, '删除成功');
      eq(db.dayLogs['2026-12-15'].items.length, 0, '事项已清空');
    }
  },
  {
    name: '保存当日小结，优先保留手动内容',
    fn() {
      const db = fresh();
      C.addDayItem(db, '2026-12-15', '看书');
      C.saveDayNote(db, '2026-12-15', '  今天状态不错  ');
      const r = C.dayReview(db, NOW);
      const today = r.find(x => x.dayKey === '2026-12-15');
      eq(today.note, '今天状态不错', '小结去空格保存');
      eq(today.saved, true, '标记为已保存');
    }
  }
]);

runSuite('每日概览 · 时间轴聚合', [
  {
    name: '无任何记录时返回空时间轴',
    fn() {
      const db = fresh();
      eq(C.dayReview(db, NOW).length, 0, '空数组');
    }
  },
  {
    name: '自动聚合当日支出，金额计入对应日期',
    fn() {
      const db = fresh();
      db.expenses.push(
        { id: 'e1', amount: 18.5, date: '2026-12-15', categoryId: '', categoryName: '餐饮' },
        { id: 'e2', amount: 30, date: '2026-12-14', categoryId: '', categoryName: '交通' }
      );
      const r = C.dayReview(db, NOW);
      eq(r.length, 2, '出现两个有支出的日期');
      const today = r.find(x => x.dayKey === '2026-12-15');
      eq(today.expenseTotal, 18.5, '当天支出合计');
      eq(today.rel, '今天', '相对标签为今天');
      eq(C.weekdayOf('2026-12-15'), '周二', '星期标签正确');
    }
  },
  {
    name: '时间轴按日期倒序，新的在前',
    fn() {
      const db = fresh();
      C.addDayItem(db, '2026-12-13', '前天事项');
      C.addDayItem(db, '2026-12-15', '今天事项');
      C.addDayItem(db, '2026-12-14', '昨天事项');
      const r = C.dayReview(db, NOW);
      eq(r.map(x => x.dayKey).join(','), '2026-12-15,2026-12-14,2026-12-13', '倒序排列');
      eq(r[1].rel, '昨天', '12-14 标为昨天');
      eq(r[2].rel, '前天', '12-13 标为前天');
    }
  },
  {
    name: '自动小结含事项完成数与当日支出',
    fn() {
      const db = fresh();
      C.addDayItem(db, '2026-12-15', '任务一');
      const it2 = C.addDayItem(db, '2026-12-15', '任务二');
      C.toggleDayItem(db, '2026-12-15', it2.id);
      db.expenses.push({ id: 'e1', amount: 42, date: '2026-12-15', categoryId: '', categoryName: '' });
      const r = C.dayReview(db, NOW);
      const today = r.find(x => x.dayKey === '2026-12-15');
      eq(today.total, 2, '事项总数 2');
      eq(today.done, 1, '完成 1');
      assert(today.autoText.includes('记录 2 项，完成 1 项'), '自动文本含完成情况');
      assert(today.autoText.includes('¥42.00'), '自动文本含当日支出');
    }
  }
]);

require('./runner.js').summary(false);
