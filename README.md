# fnos.office

飞牛 fnOS 原生 Office 应用：在文件管理中**双击 Office 文件即可打开编辑**，基于纯前端 [VibeOffice](https://github.com/tcchen2026/VibeOffice)，本地解析、无需服务端转换。

## 特性

- **双击直达**：通过 `app/ui/config` 的 `fileTypes` 声明扩展名，飞牛自动加入「打开方式」，可设为默认
- **站内打开**：在应用窗口里直接编辑，不跳新页
- **快**：纯浏览器本地解析，实测冷启动约 1.2s（对比 OnlyOffice 服务端转换 3–10s）
- **保存回写**：编辑后保存直接写回 NAS 原文件
- **纯 CGI**：无常驻进程，飞牛网关按需调用

## 支持格式

| 类型 | 扩展名 |
| --- | --- |
| 文档 (Quire) | `docx` `docm` `dotx` `dotm` `rtf` |
| 表格 (Ledger) | `xlsx` `xlsm` `xltx` `xltm` `csv` `tsv` |
| 演示 (Lectern) | `pptx` `pptm` `ppsx` `ppsm` `potx` `potm` |
| 文本 | `md` `markdown` |

**不支持**老式二进制格式 `.doc` / `.xls` / `.ppt`（Office 97–2003 OLE2），请继续使用系统自带「Office文档」。实测 VibeOffice 对这类文件会明确报错。

## 结构

```
app/                      fnpack 打包根
├── manifest              应用元信息
├── cmd/                  生命周期钩子（纯 CGI，均为空实现）
├── config/privilege      run-as: root（需读用户目录，见下）
├── app/ui/               前端：config(fileTypes) + index.cgi + 页面 + vibeoffice
└── app/server/           后端：office_cgi.py
```

## 为什么需要 root

用户目录为 `drwx------ alick`，普通 package 用户无法进入。CGI 以 `run-as: root` 执行才能读到 `/vol1/1000/**`。这是官方 CodeEditor 应用的同款做法。

## 构建

需要 `fnpack`（NAS 上通常已装）：

```bash
# 版本与架构在 manifest 里用占位符，构建前替换
sed -i 's/__VERSION__/0.1.2/;s/@PLATFORM@/x86/' app/manifest
chmod +x app/cmd/* app/app/ui/index.cgi
fnpack build --nosign app
```

## 安装

```bash
appcenter-cli install-fpk fnos.office.fpk
appcenter-cli start fnos.office
```

首次安装后在「文件管理」右键 Office 文件 →「打开方式」即可看到「Office」，也可设为默认。

## 已知限制

- 老格式 `.doc/.xls/.ppt` 不支持（见上）
- 保存时通过拦截 Blob 下载写回，若 VibeOffice 改版保存机制需同步调整
- 首次打开需加载约 14MB 前端资源，之后走浏览器缓存

## 老格式支持（.doc / .xls / .ppt）

Office 97-2003 是 OLE2 二进制容器，VibeOffice 无法直接解析。本应用内置
[`@p10node/convert`](https://www.npmjs.com/package/@p10node/convert)（MIT，零依赖，约 1.5MB 代码）在打开时先转成 OOXML：

```
双击 .doc → 后端检测 OLE2 头 d0cf11e0 → office-convert 转 docx → VibeOffice 打开
```

- **缓存**：按「源文件大小 + mtime + 扩展名」哈希缓存在 `TRIM_PKGVAR/convert_cache/`，同一文件只转一次
- **实测速度**：`.doc` 0.27s、`.xls` 0.39s、`.ppt` 0.6s（28MB ppt 也是这个量级）
- **只读语义**：老格式是转换后的副本，保存不会写回原文件（避免把二进制 .doc 覆盖成 docx），会提示用户
- **运行时**：需要 Node.js（优先用 fnOS 的 `nodejs_v24`，其次 PATH 里的 node）

对比其他方案：`x2t`（OnlyOffice 自带）172MB、LibreOffice nogui 170MB，
`@p10node/convert` 只需约 1.5MB 代码，且转换更快、零外部依赖。
