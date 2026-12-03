<p align="center">
  <img src="build/icon.png" width="120" alt="desktop-pet 图标">
</p>

<div align="center">
  <h1>desktop-pet</h1>
  <p><b>把自己做成一个桌面小人，送给重要的人。</b></p>
  <p><a href="README.md">English</a> | 中文</p>
  <a href="https://github.com/anning777/desktop-pet/actions/workflows/check.yml"><img src="https://github.com/anning777/desktop-pet/actions/workflows/check.yml/badge.svg" alt="check"></a>
  <img src="https://img.shields.io/badge/platform-Windows%2010%20%7C%2011-blue?style=flat-square" alt="Platform">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-green?style=flat-square" alt="License"></a>
</div>

<p align="center">
  <img src="docs/images/hero.gif" alt="占位小人眨眼、挥手、走路、比心、欢呼、坐下、睡着">
</p>

一个当礼物做的 Windows 桌面宠物。小人的样子就是你自己的 Q 版，住在对方屏幕底部的任务栏上：走来走去，被点会说话，被拎起来会挣扎，你提前写好的纸条会一天天解锁；生日、纪念日和节日当天还会说专属的话、撒彩纸。全程离线，不收集任何数据。

仓库里有完整的程序、出图流程和分步说明。仓库里的小人是脚本生成的占位形象，文字都是示例；换上你自己的形象、文字和录音，就是一份独一无二的礼物。

## 功能

- **第一次见面**：第一次打开时，小人从屏幕顶上掉下来，落地挥手，弹出你写的信，看完问要不要每次开机都出现。
- **住在任务栏上**：走路、发呆、坐下、伸懒腰、偶尔自言自语，会朝鼠标那边转身。
- **对人有反应**：点一下会弹一下、说一句话（可以带你的录音）；连着戳很多下会委屈瘪嘴。
- **真实的物理**：拎起来会挣扎，松手会顺着你甩的方向飞出去，落地压扁再弹回。关掉重力后，放在哪儿就待在哪儿，也能贴着屏幕边。
- **按天解锁的纸条**：双击打开纸条本。每张纸条在你定的那天解锁（第 N 天，第一次打开当天算第 1 天；或某个固定日期）；有已解锁还没看的纸条时，小人会举着纸条提醒。
- **知道时间和日子**：早、中、下午、晚、深夜各有问候，深夜会催睡；生日、纪念日（支持农历）、在一起第 N 天、10 个节日都有专属台词，还可以各配一套当天的装扮；有冬装的话 12–2 月自动换上。
- **贴心提醒**：按间隔提醒喝水、起身活动，只在设定的时段、而且对方正在用电脑时提醒。
- **不打扰**：全屏看视频、打游戏、演示时自动藏起来；托盘里可以选"安静一小时"；离开电脑一阵会睡着，回来时醒来打招呼。
- **多显示器**：在哪块屏幕就站在哪块屏幕的任务栏上，左右双屏之间能走过去、也能被扔过去。

## 快速开始

需要 Windows 10 或 11，以及 [Node.js](https://nodejs.org) 24 LTS。

```bash
git clone https://github.com/anning777/desktop-pet.git
cd desktop-pet
npm install
npm start          # 运行桌宠（第一次会下载 Electron）
npm run check      # 类型检查 + 全部测试
npm run dist       # 打成一键安装包，输出在 release/
```

`npm start` 运行的是开发版；开机自启只在用 `npm run dist` 打出的安装版里生效。

## 做成你自己的

一共五步，每一步都有对应的脚本和检查，不用改代码：

1. **定形象**：用几张自己的照片，让图像模型出一个 Q 版风格，再按姿势逐张出白底图。
2. **处理图片**：运行 `node tools/process-sprites.js`，自动去白底、对齐脚底、生成走路动画，并把走路图的颜色对齐到站姿。
3. **写内容**：信、每日纸条、16 个场合的台词、生日、纪念日和节日，都写在 `content/content.json` 里。
4. **录音**（可选）：先退出正在运行的小人，再用 `npm run recorder` 打开录音台逐条录，`npm run voices` 统一音量。
5. **打包**：`npm run dist`。

完整步骤（包括姿势清单和出图要求）见 **[docs/make-your-own.zh-CN.md](docs/make-your-own.zh-CN.md)**。请在你自己的副本里做、不要公开：照片、录音和信属于你的礼物，不该出现在公开仓库里。

<p align="center">
  <img src="docs/images/poses.png" alt="占位小人的 12 个姿势">
</p>

## 实现方式

```
src/main/       主进程：小人窗口、纸条本窗口、托盘、行为状态机和物理、提醒与特殊日子调度、存档、全屏检测
src/renderer/   页面：小人（姿势图、动效、气泡、透明处点击穿透）、纸条本（信、纸条、设置）、录音台
src/shared/     纯逻辑：内容引擎（校验、解锁纸条、特殊日子含农历、挑台词、提醒时机）、点击判定、屏幕摆放
tools/          图片处理、走路帧、校色、录音响度、占位图生成
tests/          单元测试和守卫测试
content/        信、纸条、台词、日期；录音放在 content/voices/
art/sprites/    程序用的透明底姿势图
```

用 Electron 和 TypeScript 写成，esbuild 打包，Vitest 测试，electron-builder 出安装包；农历用 `lunar-typescript`，全屏检测通过 `koffi` 调用 Windows 接口。设计说明见 [docs/design.zh-CN.md](docs/design.zh-CN.md)。

## 测试

礼物装到别人电脑上之后就很难再修，所以每个发现过的问题都写成了自动检查。`npm run check` 包括：

- **内容**：`content.json` 的每一项都会校验，报错写清是哪一项、该怎么改；纸条解锁、农历日期和节日判断都有测试。
- **美术**：两张走路图必须换腿；脸和衣服的颜色要和站姿一致；身体比例要和摆放参数一致。
- **录音**：用到的每条录音都要处理过，而且音量够响。
- **行为**：连戳只反应一次；双击和连戳分得清；贴屏幕边时气泡放得下；高低不齐的双屏扔不出屏幕。
- **代码守卫**：写文件一律原子写入；开机自启只在一处修改；每个窗口都禁止跳转；卸载时清掉的自启项和程序写入的一致。
- **文档**：文档里提到的每个 `npm run` 命令和 `tools/` 脚本都真实存在，每个相对链接和图片都指向存在的文件。

运行 `git config core.hooksPath .githooks` 后，每次提交前都会自动跑这些检查。推送到 `main` 和每个合并请求也会在 CI 上跑一遍。

## 常见问题

**能在 macOS 或 Linux 上用吗？** 暂时不能，全屏检测和读取鼠标按键用的是 Windows 接口。

**会联网发送数据吗？** 不会。内容、录音和存档都留在本机，存档在 `%APPDATA%\<应用名>\state.json`。

**怎么改应用名和安装包名？** 改 `package.json` 里的 `productName` 和 `build` 部分，以及 `content/content.json` 里的 `petName`。

## 参与贡献

欢迎在 [issues](https://github.com/anning777/desktop-pet/issues) 里反馈问题和想法，也欢迎提合并请求；提交前请先跑一遍 `npm run check`。

## 许可

[MIT](LICENSE)
