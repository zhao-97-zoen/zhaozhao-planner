'use strict';
const C = require('../app/core.js');
const { assert, eq, runSuite } = require('./runner.js');

function freshStore() {
  const map = {};
  const adapter = { read: k => (k in map ? map[k] : null), write: (k, v) => { map[k] = v; } };
  const store = C.createStore(adapter);
  return { store, db: store.get() };
}

runSuite('问题2 · 计划分类自定义', [
  {
    name: '可新增自定义分类并被任务选用',
    fn() {
      const { db } = freshStore();
      const c = C.addCategory(db, '科研实验');
      C.addTask(db, { title: '记录实验数据', categoryId: c.id });
      const groups = C.groupTasksByCategory(db);
      eq(groups.length, 1, '新分类成组');
      eq(groups[0].category.name, '科研实验', '组名正确');
    }
  },
  {
    name: '分类可改名，新名称生效',
    fn() {
      const { db } = freshStore();
      const c = C.addCategory(db, '旧名');
      C.renameCategory(db, c.id, '专注科研');
      eq(db.categories.find(x => x.id === c.id).name, '专注科研', '改名成功');
    }
  },
  {
    name: '新增/改名重名被拒，空名被拒',
    fn() {
      const { db } = freshStore();
      C.addCategory(db, '重复');
      let threw = false;
      try { C.addCategory(db, '重复'); } catch (e) { threw = true; }
      assert(threw, '新增重名被拒');
      threw = false;
      try { C.addCategory(db, '  '); } catch (e) { threw = true; }
      assert(threw, '空名被拒');
      threw = false;
      const c = C.addCategory(db, '另一');
      try { C.renameCategory(db, c.id, '重复'); } catch (e) { threw = true; }
      assert(threw, '改名重名被拒');
    }
  },
  {
    name: '删除分类后任务保留并归为未归类',
    fn() {
      const { db } = freshStore();
      const c = C.addCategory(db, '待删');
      C.addTask(db, { title: '依附任务', categoryId: c.id });
      C.removeCategory(db, c.id);
      eq(db.tasks.length, 1, '任务保留');
      eq(db.tasks[0].categoryId, '', '分类置空');
      eq(db.categories.some(x => x.id === c.id), false, '分类已删');
    }
  },
  {
    name: '月计划任务同样随分类删除而解除引用',
    fn() {
      const { db } = freshStore();
      const c = C.addCategory(db, '待删');
      C.addMonthTask(db, { title: '月任务', categoryId: c.id }, new Date());
      C.removeCategory(db, c.id);
      eq(db.monthTasks[0].categoryId, '', '月任务引用解除');
    }
  },
  {
    name: '默认分类存在且可被自定义分类扩展',
    fn() {
      const { db } = freshStore();
      assert(db.categories.length >= 4, '默认分类不少于 4 个');
      C.addCategory(db, '新增1'); C.addCategory(db, '新增2');
      eq(db.categories.length, 6, '可持续新增');
    }
  }
]);

require('./runner.js').summary(false);
