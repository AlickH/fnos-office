# fnos-office

飞牛 fnOS 原生 Office 应用：在「文件管理」里**双击 Office 文件即可打开编辑**。

前端用纯 JS 的 [VibeOffice](https://github.com/tcchen2026/VibeOffice) 在浏览器里解析文档，
不依赖 OnlyOffice、不需要服务端转换。老格式 `.doc/.xls/.ppt`（Office 97-2003 二进制）
由内置的 [@p10node/convert](https://www.npmjs.com/package/@p10node/convert) 在服务端转成
OOXML 后再交给前端。

## 特性

- **双击直达**：在 `app/ui/config` 的 `fileTypes` 里声明扩展名，飞牛自动加入「打开方式」
- **站内打开**：在应用窗口内编辑，不跳新页面
- **保存回写**：编辑后保存直接写回 NAS 原文件
- **老格式兼容**：`.doc/.xls/.ppt` 自动转换（只读预览，不覆盖原文件）
- **本地解析**：文档内容不上传任何第三方服务

## 支持格式

| 类型 | 扩展名 |
| --- | --- |
| 文档 (Quire) | `docx` `docm` `dotx` `dotm` `doc` `rtf` `htm` `html` `txt` `md` `markdown` `zip` |
| 表格 (Ledger) | `xlsx` `xlsm` `xltx` `xltm` `xls` `csv` `tsv` `xml` |
| 演示 (Lectern) | `pptx` `pptm` `ppsx` `ppsm` `potx` `potm` `ppt` |

超过 20MB 的文件会提示改用系统自带「Office文档」打开（纯前端渲染大文件会拖慢浏览器）。

## 架构

```
app/
├── manifest                 应用元信息（appname=fnosoffice）
├── cmd/main                 生命周期：启动/停止常驻 Node 服务
├── config/privilege         run-as: root（需读用户目录，见下）
├── ui/                      只放 config 与图标（飞牛读这里）
│   ├── config               入口配置：gatewayPrefix / gatewaySocket / fileTypes
│   └── images/              入口图标
└── server/
    ├── office_server.mjs    HTTP 服务，监听 app.sock
    ├── converter/           @p10node/convert（老格式转换）
    └── public/              网页资源
        ├── index.html
        ├── office-app.js    前端逻辑
        └── vendor/vibeoffice/   VibeOffice 静态资源（含合并后的 _bundle.js）
```

**访问路径**：统一网关 `/app/fnosoffice` → `app.sock`

### 几个关键约束

- **应用名不能带 `.`**：`gatewayPrefix` 格式是 `/app/{appname}`，含点会导致网关
  静默拒绝注册（entry 表 `gateway_socket` 为空），访问返回 Not Found。
  所以包名是 `fnosoffice` 而不是 `fnos.office`。
- **`app/ui/` 只放 config 与图标**：网页资源在 `app/server/public/`。
- **前端资源用绝对路径**：网关可能把页面加载在 `/app/` 而非 `/app/fnosoffice/`，
  相对路径会解析成 `/app/xxx` 而 404。
- **`run-as: root`**：用户目录是 `drwx------ <user>`，package 用户进不去。
  若改用其他方式授权目录，可以降权。

## 构建

需要 `fnpack`（fnOS 设备上通常已装）：

```bash
# manifest 里的 version / platform 是占位符，构建前替换
sed -i 's/__VERSION__/0.10.3/;s/@PLATFORM@/x86/' app/manifest
chmod +x app/cmd/main
fnpack build --nosign app
```

产物 `fnosoffice.fpk`。

## 安装

```bash
appcenter-cli install-fpk fnosoffice.fpk
appcenter-cli start fnosoffice
```

安装后在「文件管理」右键 Office 文件 →「打开方式」即可看到「Office」，
选一次之后系统会记住。

## 实现说明

### 文件传输

前端通过 `/api/raw` 拿**原始字节**（`application/octet-stream`），
不用 JSON + base64——后者会让体积膨胀 33%，且前端要 `atob` 加逐字节循环，
几 MB 的文件就会阻塞主线程导致整个 fnOS 桌面卡住。

### 老格式转换

```
双击 .doc → 检测 OLE2 头 d0cf11e0 → convert(bytes) 转 docx → 打开
```

- 纯内存转换，不产生中间文件
- 结果按「路径 + 大小 + mtime」哈希缓存在 `TRIM_PKGVAR/convert_cache/`
- 老格式是转换后的副本，保存**不会**写回原文件，会提示用户

### 性能

- 静态资源走 gzip + ETag（二次请求 304）
- `quire/ledger/lectern` 各自的脚本已按原顺序合并为单个 `_bundle.js`
  （58 个请求 → 1 个）
- 纯前端解析的固有开销仍在：2.4MB JS（gzip 后约 700KB），
  首次打开需要下载解析，之后走浏览器缓存

## 第三方代码

本仓库包含 VibeOffice 与 @p10node/convert 的构建产物，
许可证见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。本项目自身的 MIT 许可不覆盖它们。

## 许可

[MIT](LICENSE)
