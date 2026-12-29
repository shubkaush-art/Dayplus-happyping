const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const androidRoot = path.join(root, 'android');
const mainDir = path.join(androidRoot, 'app', 'src', 'main');
const mainRes = path.join(mainDir, 'res');
const javaPkgDir = path.join(mainDir, 'java', 'com', 'daypulse', 'reminder');
const manifestPath = path.join(mainDir, 'AndroidManifest.xml');

if (!fs.existsSync(manifestPath)) {
  console.error('Android project not found. Run "npx cap add android" first.');
  process.exit(1);
}

// 1. Copy all 6 custom WAV sounds to android/app/src/main/res/raw/
const rawDir = path.join(mainRes, 'raw');
fs.mkdirSync(rawDir, { recursive: true });
for (const sf of ['alarm_chime.wav', 'hp_chime.wav', 'hp_bowl.wav', 'hp_water.wav', 'hp_kalimba.wav', 'hp_chord.wav']) {
  const src = path.join(root, 'assets', sf);
  if (fs.existsSync(src)) fs.copyFileSync(src, path.join(rawDir, sf));
}
console.log('[OK] Copied 6 custom WAV chimes to Android res/raw/');

// 2. Monochrome status-bar vector icon
const drawableDir = path.join(mainRes, 'drawable');
fs.mkdirSync(drawableDir, { recursive: true });
fs.writeFileSync(path.join(drawableDir, 'ic_stat_daypulse.xml'), `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp"
    android:height="24dp"
    android:viewportWidth="24"
    android:viewportHeight="24">
    <path
        android:fillColor="#FFFFFF"
        android:pathData="M12,2C6.5,2 2,6.5 2,12s4.5,10 10,10 10,-4.5 10,-10S17.5,2 12,2zM12,20c-4.41,0 -8,-3.59 -8,-8s3.59,-8 8,-8 8,3.59 8,8 -3.59,8 -8,8z"/>
    <path
        android:fillColor="#FFFFFF"
        android:pathData="M12.5,7H11v6l5.2,3.2 0.8,-1.3 -4.5,-2.7z"/>
</vector>
`, 'utf8');

// 3. Translucent popup theme
const valuesDir = path.join(mainRes, 'values');
fs.mkdirSync(valuesDir, { recursive: true });
fs.writeFileSync(path.join(valuesDir, 'happyping_styles.xml'), `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="HappyPingPopupTheme" parent="android:Theme.DeviceDefault.NoActionBar">
        <item name="android:windowIsTranslucent">true</item>
        <item name="android:windowBackground">@android:color/transparent</item>
        <item name="android:backgroundDimEnabled">true</item>
        <item name="android:windowNoTitle">true</item>
        <item name="android:windowActionBar">false</item>
    </style>
</resources>
`, 'utf8');

// 4. Copy all Native Java classes
fs.mkdirSync(javaPkgDir, { recursive: true });
const nativeSrcDir = path.join(root, 'android-native');
for (const fname of fs.readdirSync(nativeSrcDir)) {
  if (fname.endsWith('.java')) {
    fs.copyFileSync(path.join(nativeSrcDir, fname), path.join(javaPkgDir, fname));
  }
}
console.log('[OK] Injected 6 native Java classes into Android project');

// 5. Update AndroidManifest.xml
let manifest = fs.readFileSync(manifestPath, 'utf8');
const requiredPermissions = [
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.SCHEDULE_EXACT_ALARM',
  'android.permission.USE_EXACT_ALARM',
  'android.permission.USE_FULL_SCREEN_INTENT',
  'android.permission.SYSTEM_ALERT_WINDOW',
  'android.permission.VIBRATE',
  'android.permission.WAKE_LOCK',
  'android.permission.RECEIVE_BOOT_COMPLETED',
  'android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS'
];

const permXml = requiredPermissions
  .filter((p) => !manifest.includes(p))
  .map((p) => `    <uses-permission android:name="${p}" />`)
  .join('\n');

if (permXml) {
  manifest = manifest.replace('<application', `${permXml}\n\n    <application`);
}

if (!manifest.includes('HappyPingPopupActivity')) {
  const nativeComponents = `
        <activity
            android:name=".HappyPingPopupActivity"
            android:exported="false"
            android:launchMode="singleTop"
            android:excludeFromRecents="true"
            android:showWhenLocked="true"
            android:turnScreenOn="true"
            android:theme="@style/HappyPingPopupTheme" />

        <receiver
            android:name=".HappyPingAlarmReceiver"
            android:exported="false" />

        <receiver
            android:name=".HappyPingBootReceiver"
            android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.BOOT_COMPLETED" />
                <action android:name="android.intent.action.TIME_SET" />
                <action android:name="android.intent.action.TIMEZONE_CHANGED" />
                <action android:name="android.intent.action.MY_PACKAGE_REPLACED" />
            </intent-filter>
        </receiver>
    </application>`;
  manifest = manifest.replace('</application>', nativeComponents);
}

fs.writeFileSync(manifestPath, manifest, 'utf8');
console.log('[OK] Configured AndroidManifest.xml cleanly');
