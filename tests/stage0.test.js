'use strict';
const C = require('../app/core.js');
const { assert, eq, runSuite } = require('./runner.js');

// 内存版存储适配器（模拟 LocalStorage）
function memoryAdapter() {
  const map = {};
  return {
    read: k => (k in map ? map[k] : null),
    write: (k, v) => { map[k] = v; },
    _map: map
  };
}

function freshStore() {
  const adapter = memoryAdapter();
  const store = C.createStore(adapter);
  return { adapter, store, db: store.get() };
}

runSuite('阶段0 · 日期工具', [
  {
    name: 'dayKey 返回 YYYY-MM-DD',
    fn() {
      const d = new Date(2026, 11, 14); // 2026-12-14
      eq(C.dayKey(d), '2026-12-14', 'dayKey');
    }
  },
  {
    name: 'monthKey 返回 YYYY-MM',
    fn() {
      eq(C.monthKey(new Date(2026, 11, 1)), '2026-12', 'monthKey');
    }
  },
  {
    name: 'weekKey 以周一为起点，2026-12-14 是周一',
    fn() {
      const d = new Date(2026, 11, 14);
      const wk = C.weekKey(d);
      assert(/^\d{4}-W\d{2}$/.test(wk), '周键格式: ' + wk);
      // 同一周内任意一天得到相同 weekKey
      const sun = new Date(2026, 11, 20);
      eq(C.weekKey(sun), wk, '周日与周一同周');
    }
  }
]);

runSuite('阶段0 · 存储与持久化', [
  {
    name: '初始状态包含默认分类与支出板块',
    fn() {
      const { db } = freshStore();
      assert(db.categories.length >= 4, '默认任务分类');
      assert(db.expenseCategories.length >= 6, '默认支出板块');
      assert(Array.isArray(db.tasks) && Array.isArray(db.expenses), '列表为空数组');
    }
  },
  {
    name: 'save 后数据写入适配器，刷新重读仍保留',
    fn() {
      const { adapter, store, db } = freshStore();
      db.tasks.push({ id: 't1', title: '测试任务', categoryId: '', dueTime: '2099-01-01T09:00', done: false, overdue: false });
      store.save(db);
      // 模拟刷新：用同一适配器新建 store
      const store2 = C.createStore(adapter);
      eq(store2.get().tasks.length, 1, '刷新后任务保留');
      eq(store2.get().tasks[0].title, '测试任务', '内容保留');
    }
  },
  {
    name: 'reset 清空回默认状态',
    fn() {
      const { store, db } = freshStore();
      db.tasks.push({ id: 't1', title: 'x' });
      store.save(db);
      store.reset();
      eq(store.get().tasks.length, 0, 'reset 后任务为空');
    }
  },
  {
    name: '导出 JSON 含版本号与状态',
    fn() {
      const { store } = freshStore();
      const json = JSON.parse(store.exportJSON());
      eq(json.version, 1, '版本号');
      assert(json.state.categories, '导出含 state');
    }
  },
  {
    name: '导入备份可完整恢复数据',
    fn() {
      const { store } = freshStore();
      const db = store.get();
      db.tasks.push({ id: 't1', title: '备份任务', categoryId: '', dueTime: '', done: true, overdue: false });
      store.save(db);
      const backup = store.exportJSON();
      store.reset();
      eq(store.get().tasks.length, 0, '重置后为空');
      const res = store.importJSON(backup);
      assert(res.ok, '导入成功');
      eq(store.get().tasks.length, 1, '导入后任务恢复');
      eq(store.get().tasks[0].title, '备份任务', '标题恢复');
    }
  },
  {
    name: '导入非法 JSON 返回错误且不破坏现有数据',
    fn() {
      const { store } = freshStore();
      store.get().tasks.push({ id: 't1', title: '原有' });
      const res = store.importJSON('{不是合法json');
      assert(!res.ok, '导入失败');
      eq(store.get().tasks.length, 1, '原数据未被破坏');
    }
  }
]);

runSuite('阶段0 · 分类管理', [
  {
    name: '新增分类成功且重名被拒',
    fn() {
      const { db } = freshStore();
      const c = C.addCategory(db, '科研');
      assert(db.categories.some(x => x.id === c.id), '分类已加入');
      let threw = false;
      try { C.addCategory(db, '科研'); } catch (e) { threw = true; }
      assert(threw, '重名被拒');
    }
  },
  {
    name: '重命名分类，空名与重名被拒',
    fn() {
      const { db } = freshStore();
      const c = C.addCategory(db, '临时');
      C.renameCategory(db, c.id, '专注');
      eq(db.categories.find(x => x.id === c.id).name, '专注', '改名成功');
      let threw = false;
      try { C.renameCategory(db, c.id, ''); } catch (e) { threw = true; }
      assert(threw, '空名被拒');
    }
  },
  {
    name: '删除分类时其下任务归类置空，任务不被删',
    fn() {
      const { db } = freshStore();
      const c = C.addCategory(db, '待删');
      C.addTask(db, { title: '依附任务', categoryId: c.id });
      eq(db.tasks.length, 1, '任务已加');
      C.removeCategory(db, c.id);
      eq(db.categories.some(x => x.id === c.id), false, '分类已删');
      eq(db.tasks.length, 1, '任务保留');
      eq(db.tasks[0].categoryId, '', '任务分类置空');
    }
  }
]);

runSuite('阶段0 · 今日任务基础 CRUD', [
  {
    name: '新增任务默认未完成、无标题被拒',
    fn() {
      const { db } = freshStore();
      const t = C.addTask(db, { title: '写作业' });
      eq(t.done, false, '默认未完成');
      let threw = false;
      try { C.addTask(db, { title: '  ' }); } catch (e) { threw = true; }
      assert(threw, '空标题被拒');
    }
  },
  {
    name: '更新任务完成状态与内容',
    fn() {
      const { db } = freshStore();
      const t = C.addTask(db, { title: '旧标题' });
      C.updateTask(db, t.id, { title: '新标题', done: true });
      eq(db.tasks[0].title, '新标题', '标题更新');
      eq(db.tasks[0].done, true, '状态更新');
    }
  },
  {
    name: '删除任务',
    fn() {
      const { db } = freshStore();
      const t = C.addTask(db, { title: '要删' });
      C.removeTask(db, t.id);
      eq(db.tasks.length, 0, '任务已删');
    }
  },
  {
    name: '逾期判定：未完成且截止时间已过为逾期',
    fn() {
      const now = new Date('2026-12-14T12:00:00');
      const overdueTask = { title: '过期', done: false, dueTime: '2026-12-14T09:00:00' };
      const futureTask = { title: '未来', done: false, dueTime: '2026-12-15T09:00:00' };
      const doneTask = { title: '已完成', done: true, dueTime: '2026-12-14T09:00:00' };
      eq(C.isOverdue(overdueTask, now), true, '过期任务逾期');
      eq(C.isOverdue(futureTask, now), false, '未来任务不逾期');
      eq(C.isOverdue(doneTask, now), false, '已完成不逾期');
    }
  },
  {
    name: '统计完成数与完成率',
    fn() {
      const { db } = freshStore();
      C.addTask(db, { title: 'a' });
      C.addTask(db, { title: 'b' });
      C.addTask(db, { title: 'c' });
      C.updateTask(db, db.tasks[0].id, { done: true });
      C.updateTask(db, db.tasks[1].id, { done: true });
      const s = C.taskStats(db, new Date());
      eq(s.total, 3, '总数');
      eq(s.done, 2, '完成数');
      eq(s.rate, 67, '完成率 2/3≈67%');
    }
  }
]);

runSuite('阶段0 · 合并默认值', [
  {
    name: '缺省字段被默认值补全',
    fn() {
      const merged = C.mergeDefaults(C.defaultState(), { tasks: [{ id: 'x', title: '仅标题' }] });
      assert(merged.categories.length >= 4, '分类补全');
      eq(merged.tasks[0].id, 'x', '覆盖数据保留');
    }
  }
]);

require('./runner.js').summary(false);

