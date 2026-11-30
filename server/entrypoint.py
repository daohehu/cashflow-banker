"""Initialize a newly mounted persistent disk, then run without root privileges."""
import os
from pathlib import Path
path=Path(os.environ.get('DATA_DIR','/data'));path.mkdir(parents=True,exist_ok=True)
if os.geteuid()==0:
    import pwd
    user=pwd.getpwnam('game')
    os.chown(path,user.pw_uid,user.pw_gid)
    for name in ('saves.sqlite3','saves.sqlite3-wal','saves.sqlite3-shm','speech-filter-cache.json'):
        file=path/name
        if file.exists():os.chown(file,user.pw_uid,user.pw_gid)
    os.setgroups([]);os.setgid(user.pw_gid);os.setuid(user.pw_uid)
os.execvp('python',['python','server/app.py'])
