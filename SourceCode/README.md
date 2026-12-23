# 余白博客 · 单文件构建

日常使用直接双击 ZIP 顶层的 `YuBai-v0.2.0.exe`。源码目录中的 runtime 供重新构建使用。原始运行时许可随附在 runtime 下。

## 重新构建

1. 使用 Node.js 22.12+ 执行 npm ci 和 npm run build，生成 dist/index.html 与 dist/seed.json。若只更改启动器，可直接使用附带的 dist。
2. 使用 Python 3.12 和 Go 1.24.4 运行 python build_exe.py。脚本将运行时、服务和前端打包为 Go 内嵌资源，并交叉编译为 Windows x64 GUI 应用。产物位于源码目录的 `YuBai-v0.2.0.exe`。
3. 在 Windows 上可单独复制 EXE 测试。脚本化检查可用 --headless --data 加绝对路径，跳过浏览器并指定独立空目录。--select 强制重新选择数据目录。

launcher/main.go 管理临时文件和子进程。server.py 处理本机 HTTP 服务和 Windows 原生目录选择。storage.py 管理 SQLite、图片和快照。前端位于 src。
