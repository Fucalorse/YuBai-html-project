# AGENTS.md

## 项目与开发规范

- 余白博客使用 `SourceCode/` 保存原始工程源码。React 前端位于 `src/`，静态资源位于 `public/`，本机服务与存储分别由 `server.py`、`storage.py` 负责，Go 启动器位于 `launcher/`。
- 保留既有目录结构、功能、视觉设计和本地数据兼容性。按需求修改源码，并同步维护使用说明、测试与验收记录及必要构建文件。
- 构建前按 `SourceCode/README.md` 安装依赖，执行 `npm ci` 和 `npm run build`。Windows EXE 按该说明准备运行时后由 `build_exe.py` 构建。测试参考 `Test-Report.md`，如实记录验证范围与结果。

## Git 与版本管理

- `main` 为主分支，保留远程已有提交历史、README 和作者信息。提交前检查变更与暂存文件，推送使用普通 fast-forward，禁止强制推送 main；发现远程新增提交时先获取并正确整合。
- 版本相关提交的 Commit message 采用 `版本号 - 本次修改内容` 格式，例如 `v0.1.0 - Initial project source code`。确保 GitHub Code 文件列表可直接查看各文件最后更新所对应的项目版本。
- 根目录 `.gitignore`、`AGENTS.md` 和 `README.md` 的全局维护提交采用 `global- 本次修改内容` 格式，单独提交，以便 Code 文件列表显示全局维护记录。
- README 标注明确的当前项目版本；只有在明确进行新版本开发或发布时，才更新对应版本信息。避免将包内部版本标识误作发布版本。
- Code 区域提交完整源代码、必要构建脚本、锁文件、配置、独立 HTML、静态资源、使用说明及测试与验收记录。排除 EXE、完整工程 ZIP、可重新安装的依赖、生成的构建目录、缓存、用户数据和敏感信息。
- 每个版本的 GitHub Release 单独上传 EXE 和完整工程 ZIP 两个手动附件，并核对其与对应源代码提交及版本 Tag 的关系。
- 不擅自覆盖、移动或删除已有 Tag；若发现 Tag 与源代码或发行产物不一致，先报告差异并获得用户确认。Release 的创建或修改须按用户明确要求执行。
