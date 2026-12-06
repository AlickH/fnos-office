# 第三方组件

本仓库在 `app/app/server/public/vendor/vibeoffice/` 与 `vendor/p10node-convert/`
下包含第三方代码，它们由各自作者开发，遵循各自许可证。本项目的 MIT 许可
**不覆盖**这些代码。

## VibeOffice

- 用途：浏览器端 Office 文档解析与编辑（Quire 文档 / Ledger 表格 / Lectern 演示）
- 来源：https://github.com/tcchen2026/VibeOffice
- 许可证：见 `app/app/server/public/vendor/vibeoffice/oss-licenses.html`
  （该页面由上游项目生成，列明其使用的各开源组件与许可证）
- 说明：本仓库内为构建产物，`quire/` `ledger/` `lectern/` 下的 `_bundle.js`
  是把上游多个脚本按原顺序合并后的单文件，除此之外未修改上游逻辑。

## @p10node/convert

- 用途：把 .doc / .xls / .ppt（Office 97-2003 二进制）转成 OOXML
- 来源：https://github.com/p10node/office-engine
- 许可证：MIT

## 字体

VibeOffice 内置的字体位于 `vendor/vibeoffice/fonts/`，许可证见同目录
`LICENSES.txt`。

## 飞牛 fnOS

本应用是第三方应用，与飞牛官方无隶属关系。fnOS 是飞牛的商标。
