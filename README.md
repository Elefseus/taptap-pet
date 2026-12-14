# 咪咪小屋（Meow House）

打开就能玩的治愈系猫咪养成放置 H5 小游戏：给猫咪起名，喂饭、陪玩、洗澡、哄睡；经营喵喵工坊、派猫出门探险、挑战越来越强的怪物，再一起转生、选择血统、冲向星尘。你忙的时候，它也会在小屋里好好吃饭、睡觉、等你回来。纯前端、零依赖、零构建，离线也能陪它长大。

- **当前版本**：v1.11.1（2026-12-15）
- **TapTap**：已上架 H5 版本（搜索《咪咪小屋》）
- **Android 包名**：com.elef.miaowu
- **游戏入口**：[index.html](index.html)
- **GitHub Pages 在线游玩**：https://elefseus.github.io/taptap-pet/

![游戏截图](art/screenshot-2.png)

## 玩法概览

- **猫咪照料**：饱食、心情、清洁、精力、健康五项状态；喂食、陪玩、洗澡、睡觉、抚摸。
- **性格与技能**：13 只猫咪各有专属被动技能，随机性格影响互动、生产与探险。
- **放置工坊**：7 种设施、店长猫、自动升级策略、设施专精与专精池。
- **探险与装备**：9 个区域、事件卡、地牢装备（六档稀有度 + 铭文）、地区遗物与遇猫保底。
- **长线循环**：转生、血统、四大血统试炼、星尘祭坛、每周委托、7 天签到、本轮目标。
- **无尽挑战**：Lv.10 解锁「猫猫挑战」，自动对抗越来越强的怪物；工坊产出、转生、装备与遗物都会转化为战力，每 10 层掉一件装备。
- **轻松玩法**：幸运轮盘、猫猫扭蛋、接小鱼、魔法猫爪矿洞、随机惊喜与金色小鱼。
- **离线体验**：自动睡觉、离线生产、自动照料、自动探险/转生、离线事件补发与归来报告。

## 目录结构

```
index.html          游戏页面
style.css           界面样式
game.js             全部游戏逻辑（单 IIFE，无依赖）
art/                TapTap 商店素材与截图
android/            Android WebView 内测工程
  AndroidManifest.xml
  build_apk.py      无 Gradle 构建脚本（aapt2 + javac + d8 + zipalign + apksigner）
  src/ res/         Android 源码与资源
_assets_*           商店截图/宣传图生成脚本
_test_v18.cjs       无头 Chrome 回归测试（47 项）
发布记录.md          TapTap 发布流程、后台对象与版本记录
```

## 本地运行

直接用浏览器打开 `index.html` 即可；也可以启动本地静态服务器：

```bash
python -m http.server 8000
# 打开 http://127.0.0.1:8000/
```

存档保存在浏览器 localStorage；在游戏「设置」中可导出/导入存档，并查看版本更新日志。

## 版本与更新日志

- 当前版本为 **v1.11.1**。
- 游戏内「设置 → 版本更新日志」可查看 v1.0 到 v1.11.1 的更新历程。
- 版本日志数据位于 `game.js` 的 `VERSION_LOG` 常量，发布新版本时在此追加条目并更新 `GAME_VERSION`。
- Git 标签按版本号管理，例如 `v1.11.1`。

## Android 内测包

```bash
python android/build_apk.py
```

构建需要本机 Android SDK（可用环境变量 `ANDROID_SDK` 指定；默认使用项目上级目录的 `_android_sdk/`），并需要把签名密钥放到 `android/keystore/` 下（`miaowu-key.pk8` 与 `miaowu-cert.pem`）。**签名密钥不包含在本仓库中**，更新内测包时必须沿用同一密钥。

## 回归测试

`_test_v18.cjs` 使用本机 Chrome 无头模式 + CDP 运行，覆盖核心数值、离线托管、存档恢复、周常/签到/装备/版本日志 UI 等；可用环境变量 `CHROME_PATH` 指定 Chrome 路径（默认使用 Windows 标准安装路径）。请在仓库根目录运行。

```bash
node _test_v18.cjs
```

## 发布记录

版本历史、素材与通用发布流程见 [发布记录.md](发布记录.md)。TapTap 后台账号、应用 ID 与审核信息只保存在本地私有配置中，不写入仓库。
