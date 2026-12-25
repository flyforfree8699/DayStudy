# DayStudy 学习打卡

DayStudy 是本地优先的 Android 和网页专注工具。新版默认显示「待办、待办集、锁机、统计数据、我的」。新装时待办为空，所有学习记录都来自实际计时。已有用户沿用本机数据。

- 点击待办左侧打开详情，可编辑、移动、合并、查看周热力图和专注历史，右侧开始。倒计时、正计时、不计时打卡、每日目标和习惯可分别设置。待办集支持折叠、添加子任务、连续执行和独立统计。
- 暂停默认最多 3 分钟，到时自动继续，暂停期间不计时。计时不足 5 秒及休息均不记入专注。页面关闭或被冻结时，下次打开会从暂停截止时刻补算。番茄钟支持提前完成、长短休息及心得。
- 点击计时文字可调整大小、显示风格和自动沉浸。顶部工具提供横竖屏、计算器、动态背景、打卡分享与海报保存。可选离线实录环境音，默认关闭。
- 统计支持饼图、月度分时柱图、趋势、周总结、月度与年度热力图。图表可左右滑动。旧记录只包含开始时间和总时长，分时段图以开始时间起算，不还原暂停分段。
- 本地姓名、头像、个人页头图、待办卡片及专注背景可自行设置。默认背景为纯色，无需账号和服务器。建议从「我的 → 备份」导出 JSON。图片和个人配置不随学习记录导出。导入按 ID 合并，定时锁机默认暂停。

打卡菜单可记录早起与睡眠时间，也可以打开今日专注海报。睡眠打卡时段为 18:00 至次日 08:00。海报可使用纯色、本地照片或内置的 AI 重绘晚霞雪林。保存或分享图片时不包含操作栏。

## Android 权限说明

学霸模式可以请求系统屏幕固定。系统解锁方式始终保留。白名单用于返回时判断本次离开是否计入打断。未授权使用情况访问或未能识别应用时，按打断记录。Android 10 及以上可单独授权 DayStudy 的勿扰规则。桌面小组件仅显示今日专注时长和记录数。待办定时提醒需要应用在前台运行。

只有用户主动请求后才会进入系统授权界面。通知权限用于后台计时，跨应用悬浮窗仅在本次计时中按需开启。查看其他应用前台使用时长需额外授权，结果来自系统统计，仅在本机显示。

快速锁机可请求 Android 屏幕固定，需要系统允许并确认。可按系统提示退出，未固定时仅在应用内限制操作。定时锁机在应用打开期间生效，回到应用时检查剩余时长。具体权限入口与后台行为取决于设备。网页没有跨应用悬浮窗或屏幕固定能力。

## 网页开发

使用 Node.js 22+。网页本身无运行时 npm 依赖，使用 HTTP 服务打开。

```sh
npm test
python3 -m http.server 8000
```

打开 [本地 DayStudy](http://localhost:8000/)。更新离线缓存的资源时，同步修改 `sw.js` 中的缓存版本。如果页面仍在使用旧缓存，关闭该站点的全部页面后再打开。

## Android 测试构建

需要 Node.js 22+、Java 21、Python 3.9+ 与 Android SDK。首次生成 Android 工程：

```sh
npm ci
npm run prepare:web
npx cap init DayStudy com.study.pomodoro --web-dir=www
npx cap add android
cp native/*.java android/app/src/main/java/com/study/pomodoro/
mkdir -p android/app/src/main/res/drawable
cp native/ic_notification.xml android/app/src/main/res/drawable/
cp -R native/android-res/. android/app/src/main/res/
python3 native/patch_android.py android
npx cap sync android
cd android
./gradlew assembleDebug
```

APK 在 `android/app/build/outputs/apk/debug/`。GitHub Actions 在拉取请求、推送到主分支或手动触发时生成带提交编号的测试 APK，保存在 Actions 产物中。正式发布和覆盖升级需要独立验证签名与版本号。安装测试 APK 前先在旧版内验证 JSON 备份可用。

### 离线实录素材

- [Tick 2](https://commons.wikimedia.org/wiki/File:Tick2.ogg) · CC0，剪辑 12 秒并调整增益。
- [雨声](https://commons.wikimedia.org/wiki/File:Rain.ogg) · ジダネ，公有领域，剪辑 9 秒。
- 两段均转换为单声道 Vorbis 并交叉淡化循环接缝。播放时只读取安装包。

### 自习室与本地记录

在「我的 → 自习室」建房或输入房主复制的邀请码。仅支持 Android 同一可信 Wi-Fi 的私有 IPv4 网段，不使用服务器或公网发现。建房后在当前 Wi-Fi 地址的 TCP 40917 端口监听，成员每 8 秒更新一次，超过 35 秒无更新从列表移除。房主需保持应用运行，访客网络隔离、VPN、系统休眠可能中断同步。局域网传输为明文，邀请码和可选房间密码只用于入房校验，勿复用个人密码。不会传输头像、愿望或待办内容。

「我的 → 专注历史记录」可补录、编辑心得、查看周时间表和总结。「我的 → 自定义底栏模块」可添加快捷入口。
