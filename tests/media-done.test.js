'use strict';
// 影音阅读：记录完成日期，并自动归入对应日期的「总结概览」
const fs = require('fs');
const path = require('path');
const C = require('../app/core.js');
const { assert, eq, runSuite } = require('./runner.js');

const NOW = new Date(2026, 11, 24, 12, 0, 0); // 2026-12-24 周四
function fresh() { return C.defaultState(); }

runSuite('影音阅读完成日期 · 核心记录规则', [
  {
    name: '新增记录时直接选「已完成」自动填入今天为完成日期',
    fn() {
      const db = fresh();
      const m = C.addMedia(db, { title: '活着', status: 'done' }, NOW);
      eq(m.doneDate, '2026-12-24', '完成日期默认为当天');
      eq(m.status, 'done', '状态为已看完');
      const m2 = C.addMedia(db, { title: '许三观卖血记' }, NOW);
      eq(m2.doneDate, '', '未完成时默认无完成日期');
    }
  },
  {
    name: '新增已看完且指定完成日期时按指定日期保存',
    fn() {
      const db = fresh();
      const m = C.addMedia(db, { title: '地球脉动', type: 'doc', status: 'done', doneDate: '2026-12-21' }, NOW);
      eq(m.doneDate, '2026-12-21', '保留指定完成日期');
    }
  },
  {
    name: '填写完成日期会同步把状态置为已看完',
    fn() {
      const db = fresh();
      const m = C.addMedia(db, { title: '三体', status: 'in-progress' });
      eq(m.doneDate, '', '未完成时默认无完成日期');
      C.setMediaDoneDate(db, m.id, '2026-12-22');
      eq(m.doneDate, '2026-12-22', '完成日期已写入');
      eq(m.status, 'done', '状态同步为已看完');
    }
  },
  {
    name: '状态从未完成改为已看完时自动补今天，指定日期则优先',
    fn() {
      const db = fresh();
      const a = C.addMedia(db, { title: 'A 书' });
      C.updateMedia(db, a.id, { status: 'done' }, NOW);
      eq(a.doneDate, '2026-12-24', '自动补今天');
      const b = C.addMedia(db, { title: 'B 书' });
      C.updateMedia(db, b.id, { status: 'done', doneDate: '2026-12-20' }, NOW);
      eq(b.doneDate, '2026-12-20', '显式日期优先');
    }
  },
  {
    name: '改回进行中会清除完成日期；清空完成日期移出概览',
    fn() {
      const db = fresh();
      const a = C.addMedia(db, { title: 'A 书', status: 'done', doneDate: '2026-12-20' });
      C.updateMedia(db, a.id, { status: 'in-progress' }, NOW);
      eq(a.doneDate, '', '取消完成后完成日期清空');
      const b = C.addMedia(db, { title: 'B 书', status: 'done', doneDate: '2026-12-20' });
      C.setMediaDoneDate(db, b.id, '');
      eq(b.doneDate, '', '清空后 doneDate 为空');
      eq(C.dayReview(db, NOW).filter(e => e.mediaItems && e.mediaItems.length).length, 0, '概览中无该日期影音项');
    }
  },
  {
    name: '非法完成日期被拒且不破坏原日期',
    fn() {
      const db = fresh();
      const m = C.addMedia(db, { title: '三体', doneDate: '2026-12-20' });
      let threw = false;
      try { C.setMediaDoneDate(db, m.id, '2026-02-30'); } catch (e) { threw = true; }
      assert(threw, '2月30日应判为非法日期');
      eq(m.doneDate, '2026-12-20', '原日期不变');
      threw = false;
      try { C.setMediaDoneDate(db, m.id, 'not-a-date'); } catch (e) { threw = true; }
      assert(threw, '乱写字符串被拒');
    }
  },
  {
    name: '删除影音记录后从概览同步消失；持久化后日期保留',
    fn() {
      const map = {};
      const adapter = { read: k => map[k] || null, write: (k, v) => { map[k] = v; } };
      const s1 = C.createStore(adapter, fresh());
      const m = C.addMedia(s1.get(), { title: '百年孤独', doneDate: '2026-12-23' });
      s1.persist();
      const s2 = C.createStore(adapter);
      eq(s2.get().media[0].doneDate, '2026-12-23', '刷新重开后完成日期保留');
      C.removeMedia(s2.get(), m.id);
      eq(C.dayReview(s2.get(), NOW).filter(e => e.mediaItems && e.mediaItems.length).length, 0, '删除后概览不再出现');
    }
  }
]);

runSuite('影音阅读完成日期 · 归入当日总结概览', [
  {
    name: '无任务无支出的日期也会因完成影音而出现在时间轴',
    fn() {
      const db = fresh();
      C.addMedia(db, { title: '万历十五年', type: 'book', doneDate: '2026-12-22', rating: 5 });
      const r = C.dayReview(db, NOW);
      eq(r.length, 1, '时间轴新增该日期');
      eq(r[0].dayKey, '2026-12-22', '日期正确');
      eq(r[0].mediaItems.length, 1, '当日影音项 1 条');
      eq(r[0].mediaItems[0].title, '万历十五年', '标题正确');
      eq(r[0].mediaItems[0].typeName, '书籍', '带类型名称');
      eq(r[0].mediaItems[0].rating, 5, '带评分');
    }
  },
  {
    name: '多条记录分别归到各自完成日，修改日期后自动换天且不重复',
    fn() {
      const db = fresh();
      const m1 = C.addMedia(db, { title: '三体', type: 'book', doneDate: '2026-12-20' });
      const m2 = C.addMedia(db, { title: '蓝色星球', type: 'doc', doneDate: '2026-12-21' });
      C.addDayItem(db, '2026-12-20', '背六级单词');
      C.setMediaDoneDate(db, m1.id, '2026-12-21');
      const r = C.dayReview(db, NOW);
      eq(r.map(e => e.dayKey).join(','), '2026-12-21,2026-12-20', '日期按倒序');
      const d21 = r.find(e => e.dayKey === '2026-12-21');
      const ids = d21.mediaItems.map(x => x.id).sort();
      eq(ids, [m1.id, m2.id].sort(), '12-21 包含这两部完成的影音');
      const d20 = r.find(e => e.dayKey === '2026-12-20');
      eq(d20.mediaItems.length, 0, '12-20 不再含已改期的三体');
      eq(d20.items[0].title, '背六级单词', '当天原有任务不受影响');
    }
  },
  {
    name: '自动小结包含影音阅读完成信息，与任务和支出并存',
    fn() {
      const db = fresh();
      const t = C.addDayItem(db, '2026-12-24', '高数作业');
      C.toggleDayItem(db, '2026-12-24', t.id);
      C.addMedia(db, { title: '活着', doneDate: '2026-12-24' });
      db.expenses.push({ id: 'e1', amount: 25, date: '2026-12-24', categoryId: '', categoryName: '餐饮' });
      const e = C.dayReview(db, NOW)[0];
      assert(e.autoText.includes('记录 1 项，完成 1 项'), '保留任务统计');
      assert(e.autoText.includes('影音阅读'), '自动小结提到影音阅读');
      assert(e.autoText.includes('活着'), '自动小结含完成影音名称');
      assert(e.autoText.includes('¥25.00'), '保留支出统计');
    }
  },
  {
    name: '媒体项不混入可移回今日计划的任务项，移回操作不影响媒体',
    fn() {
      const db = fresh();
      C.addDayItem(db, '2026-12-24', '手动事项');
      C.addMedia(db, { title: '流浪地球', doneDate: '2026-12-24' });
      eq(db.dayLogs['2026-12-24'].items.length, 1, 'dayLogs.items 不被媒体副本污染');
      C.restoreAllDayItems(db);
      const entry = C.dayReview(db, NOW).find(e => e.dayKey === '2026-12-24');
      assert(entry, '当天仍有媒体完成记录');
      eq(entry.mediaItems.length, 1, '媒体仍在概览');
      eq(db.tasks.length, 1, '只移回真正的任务事项，不把媒体变成待办');
      eq(db.tasks[0].title, '手动事项', '移回的是手动事项');
    }
  },
  {
    name: '旧数据已完成但无 doneDate 的记录安全兼容，不乱塞进今天',
    fn() {
      const legacy = C.mergeDefaults(C.defaultState(), {
        media: [{ id: 'old1', title: '旧书', type: 'book', status: 'done', rating: 4, review: '' }],
        dayLogs: {}
      });
      const r = C.dayReview(legacy, NOW);
      eq(r.length, 0, '未补日期的旧记录不硬塞进今天概览');
      C.updateMedia(legacy, 'old1', { review: '重读一遍' }, NOW);
      eq(legacy.media[0].doneDate || '', '', '仅改短评不强加完成日期');
    }
  }
]);

runSuite('影音阅读完成日期 · 前端接线检查', [
  {
    name: 'index.html 内联核心层与 app/core.js 完全同步',
    fn() {
      const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
      const core = fs.readFileSync(path.join(__dirname, '..', 'app', 'core.js'), 'utf8');
      const m = html.match(/<script>([\s\S]*?)<\/script>/);
      assert(m && m[1].trim() === core.trim(), '内联核心层未同步');
    }
  },
  {
    name: '影音列表/弹窗有完成日期录入与保存逻辑，总结概览渲染媒体项',
    fn() {
      const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
      assert(html.includes('id="mdDoneDate"'), '弹窗缺少完成日期输入框');
      assert(html.includes('md-done-date'), '表格缺少内联完成日期输入');
      assert(html.includes('setMediaDoneDate'), '内联日期修改未接入核心方法');
      assert(html.includes('e.mediaItems'), '总结概览未渲染媒体完成项');
      assert(html.includes('rl-media-edit'), '总结概览媒体项缺少编辑入口');
    }
  }
]);

require('./runner.js').summary(false);
