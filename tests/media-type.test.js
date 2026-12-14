'use strict';
const C = require('../app/core.js');
const { assert, eq, runSuite } = require('./runner.js');

function fresh() {
  const db = C.defaultState();
  return db;
}

runSuite('问题4 · 影音阅读类型自定义', [
  {
    name: '内置书籍 / 纪录片两个类型',
    fn() {
      const db = fresh();
      const types = C.mediaTypesOf(db);
      eq(types.length, 2, '默认两个类型');
      eq(types.map(t => t.id).join(','), 'book,doc', '内置 id');
      eq(C.mediaTypeName(db, 'book'), '书籍', '书籍名称');
      eq(C.mediaTypeName(db, 'doc'), '纪录片', '纪录片名称');
    }
  },
  {
    name: '新增自定义类型，记录可选用',
    fn() {
      const db = fresh();
      const t = C.addMediaType(db, '播客');
      assert(t.id, '生成类型 id');
      eq(C.mediaTypesOf(db).length, 3, '新增后三类');
      const m = C.addMedia(db, { title: '播客一期', type: t.id });
      eq(m.type, t.id, '记录选用新类型');
      eq(C.mediaByType(db, t.id).length, 1, '按新类型筛选到');
    }
  },
  {
    name: '重名 / 空类型名被拒',
    fn() {
      const db = fresh();
      C.addMediaType(db, '电影');
      let dup = false, empty = false;
      try { C.addMediaType(db, '电影'); } catch (e) { dup = true; }
      try { C.addMediaType(db, '   '); } catch (e) { empty = true; }
      assert(dup, '重名被拒');
      assert(empty, '空名被拒');
    }
  },
  {
    name: '重命名类型，名称随之更新',
    fn() {
      const db = fresh();
      const t = C.addMediaType(db, '漫画');
      C.renameMediaType(db, t.id, '图像小说');
      eq(C.mediaTypeName(db, t.id), '图像小说', '改名生效');
      let dup = false;
      try { C.renameMediaType(db, t.id, '书籍'); } catch (e) { dup = true; }
      assert(dup, '改成重名被拒');
    }
  },
  {
    name: '删除类型后其下记录归为未分类',
    fn() {
      const db = fresh();
      const t = C.addMediaType(db, '短剧');
      const m = C.addMedia(db, { title: '剧集一', type: t.id });
      C.removeMediaType(db, t.id);
      eq(C.mediaTypesOf(db).length, 2, '类型已删');
      eq(m.type, '', '记录归未分类');
      eq(C.mediaTypeName(db, ''), '未分类', '空类型显示未分类');
    }
  },
  {
    name: '非法类型兜底为书籍',
    fn() {
      const db = fresh();
      const m = C.addMedia(db, { title: 'x', type: 'unknown' });
      eq(m.type, 'book', '兜底 book');
    }
  },
  {
    name: '旧数据缺省类型时回退到内置类型',
    fn() {
      const db = { media: [], mediaTypes: undefined };
      const types = C.mediaTypesOf(db);
      eq(types.length, 2, '回退内置两类');
    }
  }
]);

require('./runner.js').summary(false);
