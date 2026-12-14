'use strict';
// 全量测试入口：依次运行所有阶段测试
require('./stage0.test.js');
require('./stage1.test.js');
require('./stage2.test.js');
require('./stage3.test.js');
require('./stage4.test.js');
require('./stage5.test.js');
require('./stage6.test.js');
require('./stage7.test.js');
require('./stage8.test.js');
require('./quote.test.js');
require('./category.test.js');
require('./pie.test.js');
require('./media-type.test.js');
require('./expense-cat.test.js');
require('./visual-glass.test.js');
require('./background.test.js');
require('./runner.js').summary(true);
