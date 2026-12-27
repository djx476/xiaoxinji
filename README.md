# 部署网页说明
main 分支：项目源码，可修改开发。
gh-pages 分支：已经打包好的静态文件，用于直接部署 GitHub Pages。

## 部署到 GitHub Pages
1. Fork / 复制本仓库到你自己的 GitHub 账号
2. 打开仓库 → Settings → Pages
3. Source 选择 `Deploy from a branch`
4. 分支选择 `gh-pages`，文件夹选 `/ (root)`
5. 保存，等待几分钟，GitHub 会生成网页链接

⚠️ 注意
- 如果页面资源 404：Vite 打包 base 需要设置为仓库名，例如仓库名叫 `xiaoxinji-source`，vite.config.js 里面写 `base: '/xiaoxinji-source/'`
- 如果页面没有 `Deploy from a branch` 选项，是新版 GitHub 默认跳转 Actions，需要手动切换部署方式
- gh-pages 分支不需要再执行 npm 打包

  
=======
# xiaoxinji-source
本项目开放二传、二改，严禁用于任何商业用途。二次转发、修改再发布时，请保留原作者署名。
>>>>>>> ebeffc88a85a8e6da0d8e2c50066e896c92114d9
