'use strict';
const C = require('../app/core.js');
const { assert, eq, runSuite } = require('./runner.js');

function fresh() {
  return C.defaultState();
}

runSuite('支出板块兜底匹配', [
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
      eq(C.expenseCategoryName(db, orphan), cat.name, '明细显示餐饮，而非未归类');
      const stat = C.expenseByMonth(db, new Date(2026, 11, 14));
      eq(stat.byCategory[0].name, cat.name, '饼图统计归到餐饮');
      eq(stat.byCategory[0].amount, 40, '金额计入');
    }
  },
  {
    name: '既无 id 也无名称的记录显示未归类',
    fn() {
      const db = fresh();
      const e = { id: 'x', amount: 10, date: '2026-12-14', categoryId: '', categoryName: '' };
      db.expenses.push(e);
      eq(C.expenseCategoryName(db, e), '未归类', '空记录未归类');
      const stat = C.expenseByMonth(db, new Date(2026, 11, 14));
      eq(stat.byCategory.find(x => x.name === '未归类').amount, 10, '统计列为未归类');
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
  }
]);

require('./runner.js').summary(false);
