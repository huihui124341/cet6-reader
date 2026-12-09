# 六级点读 · CET-6 Reader

做完六级阅读后，把英文文章、题目或选项粘贴进来。点单词查释义，划选一段英文看中文。可以朗读英文，再把需要复习的内容加入生词本并导出 CSV。

[试用六级点读网页版](https://cet6-dian-du.suppleglobe128.chatgpt.site/)

## 使用

1. 点「粘贴原文」，把要复习的英文放进去。
2. 点单词查看释义和音标。拖过几个词翻译所选内容，或切到「划句」后点句中任意一个词翻译整句。
3. 点「加入生词本」保存。材料和生词本保存在当前浏览器，可在「生词本」里导出。

网页免登录。首次需要翻译新句子时，页面会从同一站点加载约 39 MB 的模型。译文在设备上生成，英文原文只在当前浏览器处理。设备有可用的英文语音时可以朗读。

## 本地运行

把仓库下载到电脑后，在项目根目录执行：

```bash
python -m http.server 8000 --bind 127.0.0.1 --directory docs
```

用 Chrome 或 Edge 打开 [http://127.0.0.1:8000](http://127.0.0.1:8000)。网页、词典和翻译资源都已包含在这个项目里。

## 打包离线版

```bash
python scripts/build_offline.py cet6-reader-offline.html
```

生成的 HTML 约 53 MB，包含词典、翻译模型和网页代码。用浏览器打开该文件即可断网查词、译句。安卓可以在文件管理器里选择用 Chrome 打开。

## 部署到 GitHub Pages

在仓库的 **Settings → Pages** 选择 **Deploy from a branch**，分支选 `main`，目录选 `/docs`，保存后等待部署完成。各地网络对 GitHub Pages 的连通性可能不同，日常复习可先把离线文件存到设备。

## 项目结构

| 路径 | 用途 |
| --- | --- |
| `docs/` | 可直接托管的静态网页、词典和翻译资源 |
| `docs/engine/` | 英译简中模型分片和 Web Worker |
| `scripts/build_offline.py` | 将页面、词典和模型打包进单个 HTML |
| `scripts/make_translation_assets.py` | 用本地模型和运行时重新生成翻译资源 |
| `docs/licenses/` | 词典、模型与运行时的来源及授权说明 |

词典使用 ECDICT，句子翻译使用 Firefox Translations 的英译简中模型和 Bergamot WASM 运行时。复建模型资源时，先按 [授权说明](docs/licenses/translation.txt) 中的固定版本取得模型和运行时文件，再向 `make_translation_assets.py` 提供两处目录。
