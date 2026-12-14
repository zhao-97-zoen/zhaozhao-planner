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

runSuite('阶段5 · 媒体记录 CRUD', [
  {
    name: '新增记录默认书 / 未开始，空标题被拒',
    fn() {
      const { db } = freshStore();
      const m = C.addMedia(db, { title: '三体' });
      eq(m.type, 'book', '默认书');
      eq(m.status, 'todo', '默认未开始');
      eq(m.rating, 0, '默认无评分');
      let threw = false;
      try { C.addMedia(db, { title: '  ' }); } catch (e) { threw = true; }
      assert(threw, '空标题被拒');
    }
  },
  {
    name: '新增纪录片可指定类型与状态',
    fn() {
      const { db } = freshStore();
      const d = C.addMedia(db, { title: '地球脉动', type: 'doc', status: 'in-progress' });
      eq(d.type, 'doc', '纪录片');
      eq(d.status, 'in-progress', '进行中');
    }
  },
  {
    name: '更新标题、状态、评分与短评',
    fn() {
      const { db } = freshStore();
      const m = C.addMedia(db, { title: '旧' });
      C.updateMedia(db, m.id, { title: '沉默的大多数', status: 'done', rating: 5, review: '值得重读' });
      const row = db.media[0];
      eq(row.title, '沉默的大多数', '标题');
      eq(row.status, 'done', '状态');
      eq(row.rating, 5, '评分');
      eq(row.review, '值得重读', '短评');
    }
  },
  {
    name: '评分限制在 0-5 之间',
    fn() {
      const { db } = freshStore();
      const m = C.addMedia(db, { title: 'x' });
      C.updateMedia(db, m.id, { rating: 9 });
      eq(db.media[0].rating, 5, '上限 5');
      C.updateMedia(db, m.id, { rating: -3 });
      eq(db.media[0].rating, 0, '下限 0');
    }
  },
  {
    name: '删除记录',
    fn() {
      const { db } = freshStore();
      const m = C.addMedia(db, { title: '删' });
      C.removeMedia(db, m.id);
      eq(db.media.length, 0, '已删');
    }
  },
  {
    name: '按类型分组筛选',
    fn() {
      const { db } = freshStore();
      C.addMedia(db, { title: '书1', type: 'book' });
      C.addMedia(db, { title: '书2', type: 'book' });
      C.addMedia(db, { title: '纪录1', type: 'doc' });
      eq(C.mediaByType(db, 'book').length, 2, '书 2 本');
      eq(C.mediaByType(db, 'doc').length, 1, '纪录片 1 部');
    }
  },
  {
    name: '非法类型 / 状态被兜底为合法值',
    fn() {
      const { db } = freshStore();
      const m = C.addMedia(db, { title: 'x', type: 'video', status: 'unknown' });
      eq(m.type, 'book', '类型兜底');
      eq(m.status, 'todo', '状态兜底');
    }
  },
  {
    name: '回显：刷新后评分短评保留',
    fn() {
      const { adapter, store } = freshStore();
      const db = store.get();
      C.addMedia(db, { title: '活着', status: 'done', rating: 4, review: '苦难中的韧性' });
      store.save(db);
      const store2 = C.createStore(adapter);
      const row = store2.get().media[0];
      eq(row.rating, 4, '评分保留');
      eq(row.review, '苦难中的韧性', '短评保留');
    }
  }
]);

require('./runner.js').summary(false);

