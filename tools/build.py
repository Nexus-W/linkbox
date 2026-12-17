#!/usr/bin/env python3
"""把 src/ 里的共用内核拼成两个入口文件。

    python tools/build.py

输出：
    linkbox.user.js             用户脚本（Tampermonkey）
    edge-extension/content.js   扩展内容脚本

不要直接手改这两个产物——改 src/core.js，然后重新 build。
"""

from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "src"

OPEN = "(function () {\n  'use strict';\n\n"
CLOSE = "\n})();\n"


def read(name: str) -> str:
    return (SRC / name).read_text(encoding="utf-8").rstrip("\n") + "\n"


def main() -> None:
    core = read("core.js")

    user = (
        read("head-userscript.txt")
        + "\n"
        + OPEN
        + read("shim-userscript.js")
        + "\n"
        + core
        + CLOSE
    )
    ext = (
        read("head-extension.txt")
        + "\n"
        + OPEN
        + read("shim-extension.js")
        + "\n"
        + core
        + CLOSE
    )

    (ROOT / "linkbox.user.js").write_text(user, encoding="utf-8")
    (ROOT / "edge-extension" / "content.js").write_text(ext, encoding="utf-8")

    print("  linkbox.user.js            %4d 行" % user.count("\n"))
    print("  edge-extension/content.js  %4d 行" % ext.count("\n"))


if __name__ == "__main__":
    main()
