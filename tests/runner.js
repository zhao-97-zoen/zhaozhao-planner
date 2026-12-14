// 轻量测试运行器（无外部依赖）
// 用法: node tests/runner.js  或通过 run-all.js 串联
'use strict';

let passed = 0;
let failed = 0;
const failures = [];

function assert(cond, msg) {
  if (cond) {
    passed++;
  } else {
    failed++;
    failures.push(msg);
    throw new Error('断言失败: ' + msg);
  }
}

function eq(actual, expected, msg) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  assert(a === b, `${msg} | 期望 ${b}, 实际 ${a}`);
}

function test(name, fn) {
  try {
    fn();
    console.log(`  ✓ ${name}`);
  } catch (e) {
    console.log(`  ✗ ${name} — ${e.message}`);
  }
}

function runSuite(suiteName, tests) {
  console.log(`\n[${suiteName}]`);
  tests.forEach(t => test(t.name, t.fn));
}

function summary(forceExit) {
  console.log(`\n========================================`);
  console.log(`通过 ${passed} 项, 失败 ${failed} 项`);
  if (failed > 0) {
    console.log('失败明细:');
    failures.forEach(f => console.log('  - ' + f));
  } else {
    console.log('全部测试通过');
  }
  if (forceExit) process.exit(failed > 0 ? 1 : 0);
  return { passed, failed };
}

module.exports = { assert, eq, test, runSuite, summary, get stats() { return { passed, failed }; } };
