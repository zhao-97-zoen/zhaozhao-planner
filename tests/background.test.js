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
    name: '内置背景清单共 10 张且路径真实存在',
    fn(){
      eq(C.BUILTIN_BG.length, 10, '内置数量');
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
  },
  {
    name: '双主题归一化：浅色/深色各自独立',
    fn(){
      const set = C.normalizeBgSet({
        light: { type: 'image', image: 'assets/bg/bg01.jpg', mask: 0.4 },
        dark: { type: 'gradient', image: '', mask: 0.6 }
      });
      eq(set.light.image, 'assets/bg/bg01.jpg', '浅色套图片');
      eq(set.dark.type, 'gradient', '深色套渐变');
      eq(C.bgSlotOf(set, 'light').mask, 0.4, '取浅色套蒙版');
      eq(C.bgSlotOf(set, 'dark').mask, 0.6, '取深色套蒙版');
    }
  },
  {
    name: '旧版单套配置兼容：同时填入浅色/深色',
    fn(){
      const set = C.normalizeBgSet({ type: 'image', image: 'assets/bg/bg07.jpg', mask: 0.5 });
      eq(set.light.image, 'assets/bg/bg07.jpg', '旧配置浅色保留');
      eq(set.dark.image, 'assets/bg/bg07.jpg', '旧配置深色保留');
      eq(C.bgSlotOf(set, 'dark').image, 'assets/bg/bg07.jpg', '深色兜底同图');
    }
  },
  {
    name: '空配置两套均为默认渐变',
    fn(){
      const set = C.normalizeBgSet(null);
      eq(set.light.type, 'gradient', '浅色默认渐变');
      eq(set.dark.type, 'gradient', '深色默认渐变');
    }
  }
]);
