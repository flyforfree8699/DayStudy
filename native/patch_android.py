import os
import re
import shutil
import sys
from pathlib import Path
from xml.etree import ElementTree as ET

root = sys.argv[1]
manifest = os.path.join(root, "app", "src", "main", "AndroidManifest.xml")
main_java = os.path.join(root, "app", "src", "main", "java", "com", "study", "pomodoro", "MainActivity.java")
main_kt = os.path.join(root, "app", "src", "main", "java", "com", "study", "pomodoro", "MainActivity.kt")

ANDROID = "{http://schemas.android.com/apk/res/android}"
ET.register_namespace("android", ANDROID[1:-1])
PERMISSIONS = (
    "ACCESS_NETWORK_STATE",
    "ACCESS_NOTIFICATION_POLICY",
    "POST_NOTIFICATIONS",
    "PACKAGE_USAGE_STATS",
    "SYSTEM_ALERT_WINDOW",
    "FOREGROUND_SERVICE",
    "FOREGROUND_SERVICE_SPECIAL_USE",
    "SCHEDULE_EXACT_ALARM",
    "USE_EXACT_ALARM",
)


def dump(path, s):
    print("---- " + path + " ----")
    print(s)
    print("---- end ----")


# Preserve the installed 2.1/2.2 preview application ID for in-place upgrades.
build_file = Path(root, "app", "build.gradle")
build_text = build_file.read_text(encoding="utf-8")
for key, value in {
    "applicationId": '"com.study.pomodoro.preview21"',
    "versionCode": "5",
    "versionName": '"2.2.2"',
}.items():
    build_text, count = re.subn(rf"(?m)^(\s*{key}\s+)[^\n]+", lambda m: m[1] + value, build_text)
    if count != 1:
        sys.exit(f"Could not set {key} in {build_file}")
build_file.write_text(build_text, encoding="utf-8")


# A separate drawable keeps the original launcher pixels even on devices with adaptive icons.
res = Path(root, "app", "src", "main", "res")
notification_icon = res / "drawable-nodpi" / "ic_daystudy_notification.png"
notification_icon.parent.mkdir(exist_ok=True)
shutil.copyfile(res / "mipmap-xxxhdpi" / "ic_launcher.png", notification_icon)

# 1) AndroidManifest.xml
tree = ET.parse(manifest)
root_element = tree.getroot()
app = root_element.find("application")
if app is None:
    sys.exit("AndroidManifest.xml: application element missing")

app.set(ANDROID + "allowBackup", "false")
for short_name in PERMISSIONS:
    name = "android.permission." + short_name
    if not any(node.get(ANDROID + "name") == name for node in root_element.findall("uses-permission")):
        ET.SubElement(root_element, "uses-permission", {ANDROID + "name": name})

# Android 11+: resolve labels and icons of launcher apps without QUERY_ALL_PACKAGES.
queries = root_element.find("queries")
if queries is None:
    queries = ET.SubElement(root_element, "queries")
if not any(category.get(ANDROID + "name") == "android.intent.category.LAUNCHER"
           for category in queries.findall("intent/category")):
    launcher = ET.SubElement(queries, "intent")
    ET.SubElement(launcher, "action", {ANDROID + "name": "android.intent.action.MAIN"})
    ET.SubElement(launcher, "category", {ANDROID + "name": "android.intent.category.LAUNCHER"})

for tag, name in (("service", ".TimerForegroundService"), ("receiver", ".TimerSoundReceiver"), ("receiver", ".QuietSession")):
    node = next((node for node in app.findall(tag) if node.get(ANDROID + "name") == name), None)
    if node is None:
        node = ET.SubElement(app, tag, {ANDROID + "name": name})
    node.set(ANDROID + "exported", "false")
    if tag == "service":
        node.set(ANDROID + "foregroundServiceType", "specialUse")
        key = "android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE"
        if not any(item.get(ANDROID + "name") == key for item in node.findall("property")):
            ET.SubElement(node, "property", {
                ANDROID + "name": key,
                ANDROID + "value": "Displays an active study timer and its controls",
            })

if not any(node.get(ANDROID + "name") == ".StudyWidget" for node in app.findall("receiver")):
    widget = ET.SubElement(app, "receiver", {ANDROID + "name": ".StudyWidget", ANDROID + "exported": "false"})
    ET.SubElement(ET.SubElement(widget, "intent-filter"), "action",
                  {ANDROID + "name": "android.appwidget.action.APPWIDGET_UPDATE"})
    ET.SubElement(widget, "meta-data", {ANDROID + "name": "android.appwidget.provider",
                                      ANDROID + "resource": "@xml/study_widget"})

ET.indent(tree, space="    ")
tree.write(manifest, encoding="utf-8", xml_declaration=True)
print("OK manifest")


# 2) MainActivity：注册插件。
# Capacitor 要求 registerPlugin 在 super.onCreate 之前调用。
# 兼容两种模板：
#   - 旧模板：已有 onCreate 方法，直接插到 super.onCreate(savedInstanceState) 前
#   - Capacitor 7/8 新模板：空类体 public class MainActivity extends BridgeActivity {}
def patch_java(path):
    with open(path, encoding="utf-8") as f:
        s = f.read()
    marker = "registerPlugin(TimerNotifierPlugin.class);"
    if marker in s:
        print("OK MainActivity.java (already patched)")
        return
    if "class MainActivity" not in s:
        print("FAIL MainActivity.java: MainActivity class not found")
        dump(path, s)
        sys.exit(1)

    m = re.search(r"([ \t]*)super\.onCreate\(savedInstanceState\)", s)
    if m:
        s = s.replace(m.group(0), m.group(1) + marker + "\n" + m.group(0), 1)
    else:
        cls = re.search(r"\bclass\s+MainActivity\b[^{]*\{", s, re.S)
        if not cls:
            print("FAIL MainActivity.java: class body brace not found")
            dump(path, s)
            sys.exit(1)
        onCreate = (
            "\n\n    @Override\n"
            "    public void onCreate(Bundle savedInstanceState) {\n"
            "        " + marker + "\n"
            "        super.onCreate(savedInstanceState);\n"
            "    }\n"
        )
        s = s[:cls.end()] + onCreate + s[cls.end():]

    if "import android.os.Bundle;" not in s:
        if "import com.getcapacitor.BridgeActivity;" in s:
            s = s.replace(
                "import com.getcapacitor.BridgeActivity;",
                "import android.os.Bundle;\nimport com.getcapacitor.BridgeActivity;",
                1,
            )
        else:
            s = re.sub(r"(?m)^package [^\n]+\n", r"\g<0>\nimport android.os.Bundle;\n", s, count=1)
    with open(path, "w", encoding="utf-8") as f:
        f.write(s)
    print("OK MainActivity.java")


def patch_kt(path):
    with open(path, encoding="utf-8") as f:
        s = f.read()
    marker = "registerPlugin(TimerNotifierPlugin::class.java)"
    if marker in s:
        print("OK MainActivity.kt (already patched)")
        return
    if "class MainActivity" not in s:
        print("FAIL MainActivity.kt: MainActivity class not found")
        dump(path, s)
        sys.exit(1)

    m = re.search(r"([ \t]*)super\.onCreate\(savedInstanceState\)", s)
    if m:
        s = s.replace(m.group(0), m.group(1) + marker + "\n" + m.group(0), 1)
    else:
        cls = re.search(r"\bclass\s+MainActivity\b[^{]*\{", s, re.S)
        if cls:
            onCreate = (
                "\n\n    override fun onCreate(savedInstanceState: Bundle?) {\n"
                "        " + marker + "\n"
                "        super.onCreate(savedInstanceState)\n"
                "    }\n"
            )
            s = s[:cls.end()] + onCreate + s[cls.end():]
        else:
            cls = re.search(r"\bclass\s+MainActivity\b[^\n]*", s)
            if not cls:
                print("FAIL MainActivity.kt: class declaration not found")
                dump(path, s)
                sys.exit(1)
            onCreate = (
                " {\n"
                "    override fun onCreate(savedInstanceState: Bundle?) {\n"
                "        " + marker + "\n"
                "        super.onCreate(savedInstanceState)\n"
                "    }\n"
                "}\n"
            )
            s = s[:cls.end()] + onCreate + s[cls.end():]

    if "import android.os.Bundle" not in s:
        s = re.sub(r"(?m)^package [^\n]+\n", r"\g<0>\nimport android.os.Bundle\n", s, count=1)
    with open(path, "w", encoding="utf-8") as f:
        f.write(s)
    print("OK MainActivity.kt")


if os.path.exists(main_java):
    patch_java(main_java)
elif os.path.exists(main_kt):
    patch_kt(main_kt)
else:
    print("FAIL: MainActivity not found in:")
    print("  " + main_java)
    print("  " + main_kt)
    sys.exit(1)

print("patch done")
