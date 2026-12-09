# Tavern Toolbox v1.0.0

这是一次完全重写。

当前只保留一个功能：
- 魔法棒管理：选择性隐藏/显示 `#extensionsMenu` 中的入口，不停用或删除对应扩展。

设计原则：
- 只加载一个 `index.js`。
- 不使用模板文件。
- 不使用单独 CSS 文件。
- 不依赖 SillyTavern 的扩展设置存储，隐藏状态保存在浏览器 `localStorage`。
- 设置页只显示一个简洁入口；点击后打开独立弹窗管理魔法棒。
- 所有 UI 由 JS 直接生成，尽量避开主题对折叠、按钮和宽度的干扰。

安装 / 更新：
在 SillyTavern 的扩展管理器中使用：
https://github.com/diyigeddz/Tavern-Toolbox
