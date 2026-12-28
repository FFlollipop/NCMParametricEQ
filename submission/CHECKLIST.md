# NCMParametricEQ 上架检查清单

参考规则：<https://github.com/std-microblock/chromatic/wiki/%E6%8F%92%E4%BB%B6%E5%95%86%E5%BA%97%E4%B8%8A%E6%9E%B6%E6%8F%92%E4%BB%B6%E6%96%B9%E5%BC%8F%E5%8F%8A%E5%87%86%E5%88%99#%E4%B8%8A%E6%9E%B6%E6%96%B9%E5%BC%8F>

> 本项目是一个 vibecoding 项目（由用户与 AI 编程助手协作完成）。

## 一、本地验证结果

本仓库是独立发布仓库，前端运行文件在仓库根目录，`subpath` 为 `/`。**与 FrontendPlay3 分开发布**，但运行依赖 FrontendPlay3 1.1.0。

- [x] 运行文件位于根目录：9 个 JS + `manifest.json` + `preview.jpg`
- [x] `manifest.json`：`name` / `slug` / `version` 1.1.0 / `ncm3-compatible: true` / `injects.Main` 顺序正确
- [x] `preview.jpg` 1200×675，97,529 字节
- [x] `LICENSE`（GPL-3.0-or-later）存在
- [x] `.betterncm-ignore` 已忽略 `README.md`、`LICENSE`、`.gitignore`、`.betterncm-ignore`、`tests/`、`tools/`、`submission/`、`dist/`
- [x] `.gitignore` 存在
- [x] 自动化测试：**206 通过 / 0 失败**（在仓库根运行 `node tests\run.js`；集成测试使用内置的最小 FP3 兼容 host，不引用另一仓库源码）
- [x] 打包与校验通过（`tools\package-plugins.ps1 -OutDir dist -Force`、`tools\verify-bundle.ps1 -Path dist`）
- [x] 当前预构建：`dist/NCMParametricEQ-1.1.0.plugin`，191,022 字节，SHA-256 `5CE4BB8494142558B166280B97C7BDF4EB3F01A016673E0999A7B01A5F20BFD0`

- [x] 本地浏览器回归通过，包内运行文件与源码逐项一致。本次修订尚未在用户客户端替换安装。

## 二、发布检查（等待授权）

- [x] 仓库地址与作者已配置为 `FFlollipop`（`peq-ui.js`、`manifest.json`、`README.md`、`submission/`）
- [x] 已按最终源码重新运行测试与打包，新哈希已记录并覆盖 `dist/NCMParametricEQ-1.1.0.plugin`
- [ ] 收到维护者明确指令后，再提交和推送当前版本。
- [ ] 创建 Release `v1.1.0`，上传 `dist/NCMParametricEQ-1.1.0.plugin` 与预览图
- [ ] 确认 FrontendPlay3 仓库已先行发布（本插件依赖其 Web Audio 图）
- [ ] 向 BetterNCM-Plugins 单独提交 PR：新增 `plugins-list/NCMParametricEQ.json`（内容见 `submission/plugins-list/NCMParametricEQ.json` 与 `submission/PR.md`）
- [ ] 安装真机验证：先安装 FrontendPlay3，再安装本插件，确认商店中显示名称、描述与预览图

## 三、上架规则对照

- [ ] 发布时确认线上源码与本地包一致
- [x] 可直接安装：打包脚本只产出插件文件（9 JS + manifest + preview），并强制校验入口、契约与 `node --check`
- [x] 元数据完整：`manifest.json`、`preview.jpg`、`README.md`
- [x] 插件设置页包含仓库与反馈入口（`peq-ui.js` 页脚，指向 <https://github.com/FFlollipop/NCMParametricEQ>）
- [x] 预览图：JPG，1200px 宽
- [x] 本地仓库根目录存在 `LICENSE`
- [x] 依赖说明：README、描述与 PR 文案均注明需要 FrontendPlay3 1.1.0
- [ ] 完成发布检查

## 四、相关仓库

- NCMParametricEQ：<https://github.com/FFlollipop/NCMParametricEQ>
- 依赖 FrontendPlay3（独立仓库，分开发布）：<https://github.com/FFlollipop/FrontendPlay3>
