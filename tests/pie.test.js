'use strict';
const C = require('../app/core.js');
const { assert, eq, runSuite } = require('./runner.js');

runSuite('问题3 · 支出饼图扇区', [
  {
    name: '空数据返回空扇区',
    fn() {
      eq(C.pieSlices([], 100).length, 0, '空数组');
      eq(C.pieSlices([{ name: 'x', amount: 0 }], 100).length, 0, '零金额空');
    }
  },
  {
    name: '各扇区占比之和为 100%',
    fn() {
      const items = [
        { name: '餐饮', amount: 60 },
        { name: '交通', amount: 30 },
        { name: '其他', amount: 10 }
      ];
      const slices = C.pieSlices(items, 100);
      eq(slices.length, 3, '三个扇区');
      const sum = slices.reduce((s, x) => s + x.percent, 0);
      eq(sum, 100, '占比合计 100%');
      eq(slices[0].percent, 60, '餐饮 60%');
    }
  },
  {
    name: '扇区角度首尾相接、覆盖整圆',
    fn() {
      const items = [{ name: 'a', amount: 40 }, { name: 'b', amount: 60 }];
      const slices = C.pieSlices(items, 100);
      assert(Math.abs(slices[0].startAngle - 0) < 1e-9, '起点为 0');
      for (let i = 1; i < slices.length; i++) {
        assert(Math.abs(slices[i].startAngle - slices[i - 1].endAngle) < 1e-9, '首尾相接');
      }
      const twoPi = Math.PI * 2;
      assert(Math.abs(slices[slices.length - 1].endAngle - twoPi) < 1e-9, '覆盖整圆');
    }
  },
  {
    name: '单一板块生成整圆路径',
    fn() {
      const slices = C.pieSlices([{ name: '唯一', amount: 100 }], 100);
      eq(slices.length, 1, '一个扇区');
      assert(slices[0].path.includes('A 100 100'), '整圆含两段圆弧');
    }
  },
  {
    name: '扇区路径非空且含圆心起点',
    fn() {
      const slices = C.pieSlices([{ name: 'a', amount: 70 }, { name: 'b', amount: 30 }], 80);
      slices.forEach(s => {
        assert(s.path.startsWith('M 0 0'), '路径从圆心出发');
        assert(s.path.length > 10, '路径完整');
      });
    }
  },
  {
    name: '占比与金额一致，未归类也可成扇区',
    fn() {
      const slices = C.pieSlices([{ name: '未归类', amount: 25 }], 100);
      eq(slices[0].amount, 25, '金额保留');
      eq(slices[0].percent, 100, '唯一扇区 100%');
    }
  }
]);

require('./runner.js').summary(false);
