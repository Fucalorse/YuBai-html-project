# YuBai-html-project
# by-Fucalorse Fu

## 当前项目版本

**v0.1.0**

余白博客的完整源码位于 `SourceCode/`，独立网页为 `YuBai-v0.1.0.html`，玻璃配置为 `glass-config.json`。

- [工程构建说明](SourceCode/README.md)
- [使用说明](User-Guide.md)
- [测试与验收记录](Test-Report.md)
- [开发与版本管理规范](AGENTS.md)

使用说明与验收记录采用英文文件名。仓库发布版本为 v0.1.0，历史文档及内部包版本标识保留其原始内容。

## 从 Git 仓库重建

1. 安装 Node.js 22.12+、Python 3.12 和 Go 1.24.4。在 `SourceCode/` 中运行 `npm ci` 与 `npm run build`，重新生成 `dist/index.html` 和 `dist/seed.json`。
2. 在 `SourceCode/runtime/` 解压官方 Windows x64 Python 3.12.10 嵌入式发行包（`python-3.12.10-embed-amd64.zip`），保留发行包自带的许可证。确保 `python312._pth` 包含 `python312.zip` 和 `.` 两行。
3. 在 `SourceCode/` 使用带 pip 的 Windows x64 CPython 3.12 环境执行 `python -m pip install --target runtime --only-binary=:all: Pillow==13.0.0`，安装打包所需的 Pillow 运行时。
4. 执行 `python build_exe.py`，生成单文件 Windows x64 EXE。完整工程 ZIP 和 EXE 由 Release 单独分发。

仓库全局维护文件的提交采用 `global-` 前缀，版本相关提交采用版本号前缀。
