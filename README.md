# DayStudy 学习打卡

DayStudy 是一个本地优先的学习计时器，支持番茄钟、倒计时、正计时、每日目标和打卡日历。

- 专注结束时立即保存。番茄钟可设置短休、长休与长休间隔，专注后可以开始休息或直接跳过。计时页可开启雨声、钟表滴答或白噪音，暂停、结束与休息时自动停播。
- 暂停、继续、结束保存与放弃分别操作。刷新页面后可以恢复活动计时。支持 Web Locks 的浏览器会协调同一设备、同一站点的多个标签页。
- 今日进度显示时长、记录数与目标完成数。日历会保留选中日期，统计用饼图和任务明细展示当日、本周、本月、累计及自定义日期的学习时间分布。
- JSON 备份支持预览和按记录 ID 合并。相同 ID 保留本机版本。Android 通过系统文件选择器保存备份。
- 浏览器完成首次缓存后支持离线打开。Android 通过系统通知提醒，计时历史由页面恢复后结算。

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
