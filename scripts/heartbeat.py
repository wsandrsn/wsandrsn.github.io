"""Keep the automatic 6-hour refresh from switching itself off.

GitHub turns off scheduled workflows in public repos after 60 days with no
activity. If nothing has been committed for 50 days, this writes a tiny file,
which gives the workflow something to commit and keeps the schedule alive.

If the refresh ever stops anyway, open the repo's Actions tab, pick
"Build and deploy" and click "Enable workflow".
"""

from __future__ import annotations

import subprocess
import time

from common import DATA_DIR, now_iso

IDLE_DAYS = 50


def days_since_last_commit() -> float:
    """How many days ago the newest commit was made."""
    output = subprocess.check_output(["git", "log", "-1", "--format=%ct"], text=True).strip()
    return (time.time() - int(output)) / 86400


def main() -> None:
    idle = days_since_last_commit()
    if idle >= IDLE_DAYS:
        (DATA_DIR / "heartbeat.txt").write_text(f"Last heartbeat: {now_iso()}\n", encoding="utf-8")
        print(f"Heartbeat written ({idle:.0f} days without a commit).")
    else:
        print(f"No heartbeat needed ({idle:.0f} days since the last commit).")


if __name__ == "__main__":
    main()
