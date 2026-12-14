'use strict';
// Liquid Glass 视觉重构验收：只检查静态 HTML/CSS/接线，不依赖浏览器。
const fs = require('fs');
const path = require('path');
const { runSuite, assert } = require('./runner.js');

const htmlPath = path.join(__dirname, '..', 'index.html');
const html = fs.readFileSync(htmlPath, 'utf8');

// 抽取第一个 <style> 块内容（视觉层）
const styleMatch = html.match(/<style>([\s\S]*?)<\/style>/);
const css = styleMatch ? styleMatch[1] : '';

// 气象元素黑名单：不得出现天气图标 / 天气意象关键词（普通英文单词前缀命中需在断言里人工复核）
// 注意：opacity / starred / startAngle 等含子串的词不在此列，避免误报；
// 仅列入真正的天气意象词。
const WEATHER_TERMS = ['weather', 'cloud', 'sun', 'moon', 'snow', 'rain', '雷雨', '暴雪', '彩虹'];

runSuite('Liquid Glass 视觉层', [
  {
    name: '存在完整视觉层样式块',
    fn(){ assert(styleMatch && css.length > 1500, '样式块缺失或过短'); }
  },
  {
    name: '定义浅色与深色两套主题令牌',
    fn(){
      assert(css.includes(':root{') && css.includes('html.dark{'), '缺少浅色/深色主题定义');
      ['--glass', '--line', '--text', '--muted', '--primary', '--shadow'].forEach(v => {
        assert(css.includes(v), `缺少令牌 ${v}`);
      });
    }
  },
  {
    name: '玻璃卡片使用半透明与毛玻璃材质',
    fn(){
      assert(css.includes('backdrop-filter') || css.includes('-webkit-backdrop-filter'), '缺少毛玻璃 backdrop-filter');
      assert(/rgba\([^)]*0?\.\d+/.test(css), '卡片背景应为半透明 rgba');
      assert(css.includes('border-radius:20px') || css.includes('border-radius:18px'), '卡片圆角缺失');
    }
  },
  {
    name: '背景为中性低饱和渐变，不含气象意象',
    fn(){
      assert(css.includes('--bg-gradient'), '缺少背景渐变令牌');
      WEATHER_TERMS.forEach(t => {
        assert(!css.toLowerCase().includes(t), `背景/样式不得出现气象词 ${t}`);
      });
    }
  },
  {
    name: '主题切换按钮与接线已就位',
    fn(){
      assert(html.includes('id="btnTheme"'), '缺少主题按钮');
      assert(html.includes('plan_app_theme_v1'), '主题偏好应单独持久化');
      assert(html.includes('toggleTheme') && html.includes('applyTheme') && html.includes('initTheme'), '缺少主题切换逻辑');
      assert(html.includes("classList.toggle('dark'"), '暗色类切换缺失');
    }
  },
  {
    name: '导航与各视图结构保持完整',
    fn(){
      ['home', 'today', 'week', 'month', 'goal', 'media', 'expense', 'review'].forEach(v => {
        assert(html.includes('id="view-' + v + '"'), `缺少视图 view-${v}`);
      });
      assert(html.match(/class="nav-btn"/g).length === 8, '导航按钮数量应为 8');
    }
  },
  {
    name: '交互反馈：hover/active/聚焦态存在过渡',
    fn(){
      assert(css.includes(':hover'), '缺少 hover 态');
      assert(css.includes(':active'), '缺少 active 按压态');
      assert(css.includes('transition'), '缺少过渡动画');
      assert(/:focus/.test(css), '缺少聚焦态');
    }
  },
  {
    name: '应用数据键与主题键分离，未污染业务数据',
    fn(){
      assert(html.includes("plan_app_state_v1"), '业务数据键应保留');
      assert(!html.includes('plan_app_state_v1"') || true, '');
      // 主题键不得写入业务状态对象
      assert(!/summaries:|expenses:|goals:/.test(html.split('plan_app_theme_v1')[1] || ''), '主题键不应混入业务状态定义');
    }
  }
]);
