'use strict';
const C = require('../app/core.js');
const { assert, eq, runSuite } = require('./runner.js');

runSuite('问题1 · 励志语库', [
  {
    name: '励志语不少于 100 句',
    fn() {
      assert(C.DEFAULT_QUOTES.length >= 100, '当前数量: ' + C.DEFAULT_QUOTES.length);
    }
  },
  {
    name: '无重复句子',
    fn() {
      const set = new Set(C.DEFAULT_QUOTES);
      eq(set.size, C.DEFAULT_QUOTES.length, '去重后数量一致');
    }
  },
  {
    name: '每句非空且首尾无多余空格',
    fn() {
      const bad = C.DEFAULT_QUOTES.filter(q => !q || q.trim() !== q);
      eq(bad.length, 0, '无空句/无首尾空格');
    }
  },
  {
    name: '随机切换不与当前句相同',
    fn() {
      const current = C.DEFAULT_QUOTES[0];
      for (let i = 0; i < 20; i++) {
        const next = C.randomQuote(current);
        assert(next && next !== current, '切换后不同');
      }
    }
  },
  {
    name: '句子数量充足时随机不会返回空',
    fn() {
      const q = C.randomQuote('');
      assert(q.length > 0, '返回非空');
    }
  }
]);

require('./runner.js').summary(false);
