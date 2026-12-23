"""Build the Windows x64 GUI executable from the prebuilt frontend and embedded runtime."""
import os
import subprocess
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parent
folder = root/'launcher'
payload = folder/'app.zip'
with ZipFile(payload, 'w', ZIP_DEFLATED) as package:
    for name in ['server.py','storage.py','dist/index.html','dist/seed.json','public/wallpaper.png']:
        package.write(root/name,name)
    for path in sorted((root/'runtime').rglob('*')):
        if path.is_file() and '__pycache__' not in path.parts:
            package.write(path,path.relative_to(root))
try:
    subprocess.run(['go','build','-trimpath','-ldflags=-H=windowsgui',
                    '-o',str(root/'YuBai-v0.2.0.exe'),'main.go'],
                   cwd=folder,check=True,env=dict(os.environ,GOOS='windows',GOARCH='amd64',CGO_ENABLED='0'))
finally:
    payload.unlink()
