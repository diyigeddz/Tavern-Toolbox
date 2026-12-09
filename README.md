# Tavern Toolbox v2.0.0

彻底重写版。

当前只有一个功能：魔法棒管理。

- 不再向“扩展设置”页面注入任何复杂 UI。
- 不使用 settings.html。
- 不使用额外 CSS 文件。
- 不依赖安装目录名称。
- 直接按 SillyTavern 自己的魔法棒菜单结构，在魔法棒顶部加入「魔法棒管理」。
- 点击「魔法棒管理」后，使用 SillyTavern 自带 Popup 打开管理窗口。
- 勾选 = 显示，取消勾选 = 隐藏。
- 隐藏只影响入口显示，不会停用或删除对应功能。
- 隐藏状态保存在浏览器 localStorage，并兼容读取 v1 的历史隐藏记录。

安装 / 更新：
https://github.com/diyigeddz/Tavern-Toolbox
