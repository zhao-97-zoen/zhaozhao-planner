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

runSuite('阶段7 · 支出板块管理', [
  {
    name: '新增板块，重名/空名被拒',
    fn() {
      const { db } = freshStore();
      const c = C.addExpenseCategory(db, '医疗');
      assert(db.expenseCategories.some(x => x.id === c.id), '已加入');
      let threw = false;
      try { C.addExpenseCategory(db, '医疗'); } catch (e) { threw = true; }
      assert(threw, '重名被拒');
      threw = false;
      try { C.addExpenseCategory(db, ' '); } catch (e) { threw = true; }
      assert(threw, '空名被拒');
    }
  },
  {
    name: '重命名板块',
    fn() {
      const { db } = freshStore();
      const c = C.addExpenseCategory(db, '旧名');
      C.renameExpenseCategory(db, c.id, '新名');
      eq(db.expenseCategories.find(x => x.id === c.id).name, '新名', '改名成功');
    }
  },
  {
    name: '删除板块时其下支出归类置空，记录不删',
    fn() {
      const { db } = freshStore();
      const c = C.addExpenseCategory(db, '待删');
      C.addExpense(db, { amount: 20, date: '2026-12-10', categoryId: c.id });
      C.removeExpenseCategory(db, c.id);
      eq(db.expenses.length, 1, '支出保留');
      eq(db.expenses[0].categoryId, '', '板块置空');
    }
  }
]);

runSuite('阶段7 · 支出记录 CRUD', [
  {
    name: '记账含金额、日期、板块、备注；负金额被拒',
    fn() {
      const { db } = freshStore();
      const e = C.addExpense(db, { amount: 35.5, date: '2026-12-12', categoryId: db.expenseCategories[0].id, note: '午饭' });
      eq(e.amount, 35.5, '金额');
      eq(e.note, '午饭', '备注');
      let threw = false;
      try { C.addExpense(db, { amount: -10 }); } catch (e2) { threw = true; }
      assert(threw, '负金额被拒');
    }
  },
  {
    name: '更新支出',
    fn() {
      const { db } = freshStore();
      const e = C.addExpense(db, { amount: 10 });
      C.updateExpense(db, e.id, { amount: 25, note: '车费' });
      eq(db.expenses[0].amount, 25, '金额更新');
      eq(db.expenses[0].note, '车费', '备注更新');
    }
  },
  {
    name: '删除支出',
    fn() {
      const { db } = freshStore();
      const e = C.addExpense(db, { amount: 10 });
      C.removeExpense(db, e.id);
      eq(db.expenses.length, 0, '已删');
    }
  },
  {
    name: '金额保留两位小数',
    fn() {
      const { db } = freshStore();
      const e = C.addExpense(db, { amount: 10.005 });
      eq(e.amount, 10.01, '四舍五入两位');
    }
  }
]);

runSuite('阶段7 · 支出统计', [
  {
    name: '按月统计总额，跨月不计入',
    fn() {
      const { db } = freshStore();
      db.expenses.push(
        { id: 'e1', amount: 30, date: '2026-12-10', categoryId: '' },
        { id: 'e2', amount: 70, date: '2026-12-12', categoryId: '' },
        { id: 'e3', amount: 500, date: '2026-11-30', categoryId: '' }
      );
      const r = C.expenseByMonth(db, NOW);
      eq(r.total, 100, '当月合计 100');
    }
  },
  {
    name: '按板块统计金额与占比',
    fn() {
      const { db } = freshStore();
      const food = db.expenseCategories.find(c => c.name === '餐饮');
      const trans = db.expenseCategories.find(c => c.name === '交通');
      db.expenses.push(
        { id: 'e1', amount: 60, date: '2026-12-10', categoryId: food.id },
        { id: 'e2', amount: 40, date: '2026-12-11', categoryId: trans.id }
      );
      const r = C.expenseByMonth(db, NOW);
      eq(r.total, 100, '总额 100');
      const f = r.byCategory.find(x => x.categoryId === food.id);
      const t = r.byCategory.find(x => x.categoryId === trans.id);
      eq(f.amount, 60, '餐饮 60');
      eq(f.percent, 60, '餐饮 60%');
      eq(t.amount, 40, '交通 40');
      eq(t.percent, 40, '交通 40%');
    }
  },
  {
    name: '未归类支出单独列出并计入占比',
    fn() {
      const { db } = freshStore();
      db.expenses.push(
        { id: 'e1', amount: 30, date: '2026-12-10', categoryId: '' },
        { id: 'e2', amount: 70, date: '2026-12-11', categoryId: '' }
      );
      const r = C.expenseByMonth(db, NOW);
      const u = r.byCategory.find(x => x.categoryId === '');
      assert(u, '有未归类项');
      eq(u.amount, 100, '未归类 100');
      eq(u.percent, 100, '占比 100%');
    }
  },
  {
    name: '全年支出总额',
    fn() {
      const { db } = freshStore();
      db.expenses.push(
        { id: 'e1', amount: 100, date: '2026-03-01', categoryId: '' },
        { id: 'e2', amount: 200, date: '2026-12-01', categoryId: '' },
        { id: 'e3', amount: 999, date: '2025-12-01', categoryId: '' }
      );
      eq(C.expenseTotal(db, 2026), 300, '2026 年 300');
    }
  }
]);

require('./runner.js').summary(false);

