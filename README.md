# Tavern Toolbox v2.0.1

彻底重写版。

当前只有一个功能：魔法棒管理。

- 不再向“扩展设置”页面注入任何 UI。
- 不使用 settings.html。
- 不使用额外 CSS 文件。
- 不依赖安装目录名称。
- 直接按 SillyTavern 官方魔法棒结构，在魔法棒顶部加入「魔法棒管理」。
- 点击后使用 SillyTavern 自带 Popup 打开管理窗口。
- 勾选 = 显示，取消勾选 = 隐藏。
- 隐藏只影响入口显示，不会停用或删除对应功能。
- 隐藏状态使用全新的 v2 localStorage，不继承前面测试版的脏状态。
- 管理窗口每次打开都会重新读取当前魔法棒，不再提供多余的“重新扫描”。

安装 / 更新：
https://github.com/diyigeddz/Tavern-Toolbox
