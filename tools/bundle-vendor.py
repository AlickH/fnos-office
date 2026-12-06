#!/usr/bin/env python3
"""把 VibeOffice 子应用里 50+ 个串行 <script> 合并成一个 _bundle.js。

保留不合并的 4 个脚本：
- ../common/look.js, ../common/lang.js：需在 <head> 首屏前执行
- ../common/suite.js, ../common/i18n.js：依赖 document.currentScript.src 推导 common/i18n/<lang>.json 路径

注意：ledger/index.html 与 lectern/index.html 没有 </head> 与 </body> 标签，
因此必须将合并后的 _bundle.js 插在 </body> 或 </html> 之前，确保 DOM 已解析就绪。
"""
import os
import re
import sys

ROOT = sys.argv[1] if len(sys.argv) > 1 else "app/app/server/public/vendor/vibeoffice"
APPS = ["quire", "ledger", "lectern"]
KEEP_SEPARATE = {
    "../common/look.js",
    "../common/lang.js",
    "../common/suite.js",
    "../common/core.js",
    "../common/i18n.js",
}


def bundle(app):
    idx = os.path.join(ROOT, app, "index.html")
    if not os.path.isfile(idx):
        print("跳过（无 index.html）:", app)
        return
    html = open(idx, encoding="utf-8").read()

    out_name = "_bundle.js"
    out_path = os.path.join(ROOT, app, out_name)

    if '_bundle.js' in html:
        if not os.path.isfile(out_path):
            print("跳过（已合并但缺失 _bundle.js）:", app)
            return
        # 从已有 _bundle.js 的 /* ==== <src> ==== */ 标记中还原精确顺序并重新打包
        existing = open(out_path, encoding="utf-8").read()
        merge_srcs = re.findall(r'^/\* ==== ([^\s]+) ==== \*/$', existing, re.M)
        if not merge_srcs:
            print("跳过（无法解析已合并脚本列表）:", app)
            return
        parts = []
        for src in merge_srcs:
            p = os.path.normpath(os.path.join(ROOT, app, src))
            if not os.path.isfile(p):
                print("  缺失:", src)
                continue
            parts.append("/* ==== %s ==== */\n%s" % (src, open(p, encoding="utf-8").read()))
        with open(out_path, "w", encoding="utf-8") as f:
            f.write("/* VibeOffice %s: %d 个脚本合并 */\n" % (app, len(parts)))
            f.write("\n;\n".join(parts))
        print("%-8s %2d 个脚本重打 → %s (%.0f KB)" % (app, len(parts), out_name, os.path.getsize(out_path) / 1024))
        return

    pattern = re.compile(r'[ \t]*<script\s+src="([^"]+)"\s*>\s*</script>[ \t]*\n?')
    srcs = pattern.findall(html)
    merge_srcs = [s for s in srcs if s not in KEEP_SEPARATE]
    if not merge_srcs:
        print("跳过（无待合并脚本）:", app)
        return

    parts = []
    for src in merge_srcs:
        p = os.path.normpath(os.path.join(ROOT, app, src))
        if not os.path.isfile(p):
            print("  缺失:", src)
            continue
        parts.append("/* ==== %s ==== */\n%s" % (src, open(p, encoding="utf-8").read()))
    with open(out_path, "w", encoding="utf-8") as f:
        f.write("/* VibeOffice %s: %d 个脚本合并 */\n" % (app, len(parts)))
        f.write("\n;\n".join(parts))

    # 仅移除被合并的 script 标签，保留 KEEP_SEPARATE 中的脚本原位不动
    def repl(m):
        return m.group(0) if m.group(1) in KEEP_SEPARATE else ""

    merged_html = pattern.sub(repl, html)
    tag = '<script src="%s"></script>\n' % out_name
    if "</body>" in merged_html:
        merged_html = merged_html.replace("</body>", tag + "</body>", 1)
    elif "</html>" in merged_html:
        merged_html = merged_html.replace("</html>", tag + "</html>", 1)
    else:
        merged_html += "\n" + tag

    open(idx, "w", encoding="utf-8").write(merged_html)
    print("%-8s %2d 个脚本 → %s (%.0f KB)" % (app, len(parts), out_name, os.path.getsize(out_path) / 1024))


for a in APPS:
    bundle(a)
