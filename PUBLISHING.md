# 发布到 NPM 指南

本文档说明如何将 `openclaw-stratix-plugin` 发布到 npm。

## 前置要求

1. 拥有 npm 账号（如果没有，请先注册：https://www.npmjs.com/signup）
2. 安装了 npm CLI

## 发布步骤

### 1. 登录 npm

```bash
npm login
```

输入你的 npm 用户名、密码和邮箱。

### 2. 验证登录状态

```bash
npm whoami
```

应该显示你的 npm 用户名。

### 3. 检查包名是否可用

```bash
npm search openclaw-stratix-plugin
```

如果已存在，需要修改 `package.json` 中的 `name` 字段。

### 4. 构建

```bash
npm run build
```

### 5. 测试构建产物

```bash
# 查看将要发布的文件
npm pack --dry-run

# 检查输出是否包含：
# - dist/
# - openclaw.plugin.json
# - README.md
# - LICENSE
```

### 6. 发布

#### 6.1 发布稳定版本

```bash
npm publish
```

#### 6.2 发布测试版本

```bash
# 更新版本号为测试版本
npm version 1.0.1-beta.1

# 发布到 beta tag
npm publish --tag beta
```

### 7. 验证发布

```bash
# 查看已发布的包信息
npm info openclaw-stratix-plugin

# 或访问
# https://www.npmjs.com/package/openclaw-stratix-plugin
```

## 版本管理

### 语义化版本

遵循 [SemVer](https://semver.org/) 规范：

- `MAJOR.MINOR.PATCH`
  - `MAJOR`: 不兼容的 API 变化
  - `MINOR`: 向后兼容的新功能
  - `PATCH`: 向后兼容的 bug 修复

### 版本更新命令

```bash
# 更新补丁版本 (1.0.0 -> 1.0.1)
npm version patch

# 更新次要版本 (1.0.0 -> 1.1.0)
npm version minor

# 更新主要版本 (1.0.0 -> 2.0.0)
npm version major
```

## 发布检查清单

- [ ] 更新 `CHANGELOG.md`（如果有）
- [ ] 更新 `README.md` 中的版本说明
- [ ] 确保所有测试通过
- [ ] 运行 `npm run build` 确保构建成功
- [ ] 运行 `npm pack --dry-run` 检查发布内容
- [ ] 更新版本号 `npm version <major|minor|patch>`
- [ ] 推送 git tag: `git push --tags`
- [ ] 运行 `npm publish`
- [ ] 验证发布成功

## 回滚发布

如果发布的版本有严重问题：

```bash
# 弃用某个版本
npm deprecate @openclaw/stratix@1.0.1 "This version has a critical bug"

# 注意：无法删除已发布的版本，只能弃用
```

## CI/CD 自动发布（可选）

可以设置 GitHub Actions 自动发布：

```yaml
# .github/workflows/publish.yml
name: Publish to npm

on:
  release:
    types: [created]

jobs:
  publish:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v3
        with:
          node-version: '18'
          registry-url: 'https://registry.npmjs.org'
      
      - run: npm ci
      - run: npm run build
      - run: npm publish
        env:
          NODE_AUTH_TOKEN: ${{secrets.NPM_TOKEN}}
```

需要在 GitHub 仓库设置中添加 `NPM_TOKEN` secret。

## 常见问题

### 1. 权限不足

```
npm ERR! 403 Forbidden - PUT https://registry.npmjs.org/@openclaw%2Fstratix
```

解决：确保你是 `@openclaw` 组织的成员，或联系组织管理员。

### 2. 版本已存在

```
npm ERR! 403 Forbidden - PUT https://registry.npmjs.org/@openclaw%2Fstratix/-/1.0.0
```

解决：更新版本号后重新发布。

### 3. 双重认证

如果 npm 账号启用了双重认证：

```bash
npm publish --otp=<your-otp-code>
```

## 相关链接

- npm 文档：https://docs.npmjs.com/
- 语义化版本：https://semver.org/
- package.json 规范：https://docs.npmjs.com/cli/v8/configuring-npm/package-json
