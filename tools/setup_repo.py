#!/usr/bin/env python3
"""把仓库里的占位符替换成你的 GitHub 用户名。

用法：
    python tools/setup_repo.py <github-username> [repo-name]

默认 repo 名为 linkbox。会改写 LICENSE、README.md、linkbox.user.js 里
所有 YOUR_GITHUB_NAME / YOUR_REPO 出现的位置。
"""

import sys
import pathlib

TARGETS = ["LICENSE", "README.md", "linkbox.user.js"]


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(1)

    user = sys.argv[1].strip()
    repo = sys.argv[2].strip() if len(sys.argv) > 2 else "linkbox"
    root = pathlib.Path(__file__).resolve().parent.parent

    changed = 0
    for name in TARGETS:
        path = root / name
        if not path.exists():
            print(f"  skip {name}（不存在）")
            continue
        text = path.read_text(encoding="utf-8")
        new = text.replace("YOUR_GITHUB_NAME", user).replace("YOUR_REPO", repo)
        if new != text:
            path.write_text(new, encoding="utf-8")
            print(f"  updated {name}")
            changed += 1

    print(f"\n完成，共修改 {changed} 个文件。")
    if changed:
        print("建议再确认一次：https://github.com/%s/%s" % (user, repo))


if __name__ == "__main__":
    main()
