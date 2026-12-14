'use strict';
const C = require('../app/core.js');
const { assert, eq, runSuite } = require('./runner.js');

function fresh() {
  return C.defaultState();
}

runSuite('支出板块归属与统计', [
  {
    name: '正常记录按 id 命中板块',
    fn() {
      const db = fresh();
      const cat = db.expenseCategories[0];
      const e = C.addExpense(db, { amount: 25, date: '2026-12-14', categoryId: cat.id });
      eq(C.expenseCategoryName(db, e), cat.name, '回显板块名');
      const stat = C.expenseByMonth(db, new Date(2026, 11, 14));
      eq(stat.byCategory[0].name, cat.name, '统计归到该板块');
      eq(stat.byCategory[0].amount, 25, '金额保留');
    }
  },
  {
    name: 'id 悬空但留存名称时，按名称兜底匹配',
    fn() {
      const db = fresh();
      const cat = db.expenseCategories[0]; // 餐饮
      // 模拟历史记录：id 已对不上，但留存了板块名称
      const orphan = {
        id: 'exp_old', amount: 40, date: '2026-12-14',
        categoryId: 'stale_id', categoryName: cat.name, note: '午饭'
      };
      db.expenses.push(orphan);
      const resolved = C.resolveExpenseCategory(db, orphan);
      assert(resolved && resolved.id === cat.id, '按名称匹配到餐饮');
      eq(C.expenseCategoryName(db, orphan), cat.name, '明细显示餐饮');
      const stat = C.expenseByMonth(db, new Date(2026, 11, 14));
      eq(stat.byCategory[0].name, cat.name, '饼图统计归到餐饮');
      eq(stat.byCategory[0].amount, 40, '金额计入');
    }
  },
  {
    name: '既无 id 也无名称的悬空记录不进饼图，回显为空',
    fn() {
      const db = fresh();
      const e = { id: 'x', amount: 10, date: '2026-12-14', categoryId: '', categoryName: '' };
      db.expenses.push(e);
      eq(C.expenseCategoryName(db, e), '', '回显为空串，不再出现未归类');
      const stat = C.expenseByMonth(db, new Date(2026, 11, 14));
      eq(stat.byCategory.length, 0, '饼图不含悬空记录');
      eq(stat.classified, 0, '已归类金额为 0');
      eq(stat.total, 10, '总支出仍含该笔记录');
    }
  },
  {
    name: '饼图只含真实板块，占比按已归类金额归一到 100%',
    fn() {
      const db = fresh();
      const a = db.expenseCategories[0];
      const b = db.expenseCategories[1];
      C.addExpense(db, { amount: 60, date: '2026-12-14', categoryId: a.id });
      C.addExpense(db, { amount: 30, date: '2026-12-14', categoryId: b.id });
      // 一笔悬空记录：不计入饼图，但计入总支出
      db.expenses.push({ id: 'orphan', amount: 10, date: '2026-12-14', categoryId: '', categoryName: '' });
      const stat = C.expenseByMonth(db, new Date(2026, 11, 14));
      eq(stat.total, 100, '总支出含悬空记录');
      eq(stat.classified, 90, '已归类金额合计');
      eq(stat.byCategory.length, 2, '饼图只有两个真实板块');
      const names = stat.byCategory.map(x => x.name);
      assert(!names.includes('未归类'), '不存在未归类扇区');
      const sum = stat.byCategory.reduce((s, x) => s + x.percent, 0);
      eq(sum, 100, '占比合计 100%');
    }
  },
  {
    name: '新增支出同时留存板块名称',
    fn() {
      const db = fresh();
      const cat = db.expenseCategories[1];
      const e = C.addExpense(db, { amount: 60, date: '2026-12-14', categoryId: cat.id });
      eq(e.categoryName, cat.name, '记录写入板块名称');
      // 把分类 id 全部换掉（模拟状态重建），名称兜底仍生效
      db.expenseCategories.forEach(c => c.id = 'new_' + c.id);
      eq(C.expenseCategoryName(db, e), cat.name, '重建后仍按名称回显');
    }
  },
  {
    name: '更新支出后板块名称同步刷新',
    fn() {
      const db = fresh();
      const a = db.expenseCategories[0];
      const b = db.expenseCategories[1];
      const e = C.addExpense(db, { amount: 10, date: '2026-12-14', categoryId: a.id });
      C.updateExpense(db, e.id, { categoryId: b.id });
      eq(e.categoryName, b.name, '改名后留存新板块名称');
      eq(C.expenseCategoryName(db, e), b.name, '回显新板块');
    }
  },
  {
    name: 'ensureExpenseCategory 同名复用、新名建档、空名报错',
    fn() {
      const db = fresh();
      const first = db.expenseCategories[0];
      const same = C.ensureExpenseCategory(db, first.name);
      eq(same.id, first.id, '同名板块复用，不重复创建');
      const created = C.ensureExpenseCategory(db, '  健身  ');
      eq(created.name, '健身', '去除首尾空格后建档');
      assert(db.expenseCategories.some(c => c.name === '健身'), '新板块已加入列表');
      let threw = false;
      try { C.ensureExpenseCategory(db, '   '); } catch (e) { threw = true; }
      assert(threw, '空名称抛出错误');
    }
  }
]);

require('./runner.js').summary(false);
