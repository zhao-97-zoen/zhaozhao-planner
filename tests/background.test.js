'use strict';
// 背景配置验收：纯逻辑归一化、内置背景清单、本地资源存在性。
const fs = require('fs');
const path = require('path');
const C = require('../app/core.js');
const { runSuite, eq, assert } = require('./runner.js');

runSuite('背景配置', [
  {
    name: '默认配置为渐变、蒙版 0.55',
    fn(){
      const c = C.normalizeBgConfig(null);
      eq(c.type, 'gradient', '类型应为渐变');
      eq(c.image, '', '渐变类型无图片');
      eq(c.mask, 0.55, '默认蒙版');
    }
  },
  {
    name: '图片类型与 dataURL 正常保留',
    fn(){
      const c = C.normalizeBgConfig({ type: 'custom', image: 'data:image/jpeg;base64,abc', mask: 0.3 });
      eq(c.type, 'custom', '自定义类型保留');
      eq(c.image, 'data:image/jpeg;base64,abc', '图片保留');
      eq(c.mask, 0.3, '蒙版保留');
    }
  },
  {
    name: '非法类型回退渐变，蒙版夹到 0~1',
    fn(){
      const c = C.normalizeBgConfig({ type: 'weird', image: 'x', mask: 2 });
      eq(c.type, 'gradient', '非法类型回退渐变');
      eq(c.mask, 1, '蒙版上限');
      const c2 = C.normalizeBgConfig({ type: 'image', image: '', mask: -3 });
      eq(c2.type, 'gradient', '缺图回退渐变');
      eq(c2.mask, 0, '蒙版下限');
    }
  },
  {
    name: '蒙版非数字时回退默认',
    fn(){
      const c = C.normalizeBgConfig({ type: 'gradient', mask: 'abc' });
      eq(c.mask, 0.55, '非数字蒙版回退');
    }
  },
  {
    name: '内置背景清单共 6 张且路径真实存在',
    fn(){
      eq(C.BUILTIN_BG.length, 6, '内置数量');
      C.BUILTIN_BG.forEach(b => {
        const p = path.join(__dirname, '..', b.src);
        assert(fs.existsSync(p), `背景图 ${b.src} 不存在`);
      });
    }
  },
  {
    name: 'builtinBgById 命中与未命中',
    fn(){
      eq(C.builtinBgById('bg03'), C.BUILTIN_BG[2].src, '按 id 命中');
      assert(C.builtinBgById('nope') === null, '未命中返回 null');
    }
  }
]);
