#!/usr/bin/env node
/**
 * `cap add ios` / `cap sync` で作られた iOS プロジェクトに、このアプリに必要な設定を入れる。
 * 何度実行しても同じ結果になる（すでに入っていれば入れ直さない）。
 *
 *   環境変数 ADMOB_APP_ID … AdMob の「アプリID」（ca-app-pub-XXXX~YYYY）。未設定なら Google のテスト用アプリID
 *
 * ・Info.plist  : 広告の設定（アプリID・SKAdNetwork）、追跡の確認・写真への保存の文言、画面の向き、暗号化の申告、対応端末
 * ・project.pbxproj : iPhone 専用（iPad では、iPhone アプリとして動く）
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ios = path.resolve(here, '..', 'ios', 'App');
const plistPath = path.join(ios, 'App', 'Info.plist');
const pbxPath = path.join(ios, 'App.xcodeproj', 'project.pbxproj');

const TEST_APP_ID = 'ca-app-pub-3940256099942544~1458002511';   // Google 公式のテスト用アプリID
const appId = process.env.ADMOB_APP_ID || TEST_APP_ID;
if (appId === TEST_APP_ID) console.log('patch-ios: ADMOB_APP_ID が未設定なので、テスト用のアプリIDを入れます（本番ビルドでは必ず設定すること）');
if (!/^ca-app-pub-\d{16}~\d{10}$/.test(appId)) { console.error('patch-ios: ADMOB_APP_ID の形が違います: ' + appId); process.exit(1); }

/* AdMob プラグインの README に載っている Google 自身の SKAdNetwork ID。
   残りの広告会社のID（Google の「iOS セットアップ」ページの一覧）は、公式ページから取って
   ios/skadnetwork-extra.txt に1行ずつ書けば、ここで一緒に入る（docs/ios/USER-TASKS.md 参照） */
const skan = ['cstr6suwn9.skadnetwork'];
const extra = path.resolve(here, '..', 'ios', 'skadnetwork-extra.txt');
if (fs.existsSync(extra)) {
  fs.readFileSync(extra, 'utf8').split(/\r?\n/).map((s) => s.trim()).filter((s) => /^[a-z0-9]+\.skadnetwork$/.test(s)).forEach((s) => { if (!skan.includes(s)) skan.push(s); });
}

let plist = fs.readFileSync(plistPath, 'utf8');
const has = (key) => plist.includes('<key>' + key + '</key>');
const insertBeforeEnd = (xml) => { plist = plist.replace(/<\/dict>\s*<\/plist>\s*$/, xml + '</dict>\n</plist>\n'); };
const replaceKey = (key, valueXml) => {
  const re = new RegExp('(<key>' + key + '</key>\\s*)(<array>[\\s\\S]*?</array>|<string>[\\s\\S]*?</string>|<true/>|<false/>)');
  plist = plist.replace(re, '$1' + valueXml);
};

// 広告：アプリID（GADIsAdManagerApp は Ad Manager 用なので入れない）
if (has('GADApplicationIdentifier')) replaceKey('GADApplicationIdentifier', '<string>' + appId + '</string>');
else insertBeforeEnd('\t<key>GADApplicationIdentifier</key>\n\t<string>' + appId + '</string>\n');

const skanXml = '<array>\n' + skan.map((s) => '\t\t<dict>\n\t\t\t<key>SKAdNetworkIdentifier</key>\n\t\t\t<string>' + s + '</string>\n\t\t</dict>\n').join('') + '\t</array>';
if (has('SKAdNetworkItems')) replaceKey('SKAdNetworkItems', skanXml);
else insertBeforeEnd('\t<key>SKAdNetworkItems</key>\n\t' + skanXml + '\n');

// 追跡の確認（ATT）で出る文言。実際の使い方（広告の表示のため）を、そのまま書く
const att = 'お客様に合った広告を表示するために、広告用の識別子を使うことの許可をお願いします。許可しなくても、ゲームは同じように遊べます。';
if (has('NSUserTrackingUsageDescription')) replaceKey('NSUserTrackingUsageDescription', '<string>' + att + '</string>');
else insertBeforeEnd('\t<key>NSUserTrackingUsageDescription</key>\n\t<string>' + att + '</string>\n');

// 写真への保存：結果画像を共有シートの「画像を保存」で写真に入れるときに要る（無いと、その操作でアプリが落ちる）
const photoAdd = '試合結果の画像を、写真に保存するために使います。';
if (has('NSPhotoLibraryAddUsageDescription')) replaceKey('NSPhotoLibraryAddUsageDescription', '<string>' + photoAdd + '</string>');
else insertBeforeEnd('\t<key>NSPhotoLibraryAddUsageDescription</key>\n\t<string>' + photoAdd + '</string>\n');

// 暗号化の申告：標準の暗号化（HTTPS）しか使わない
if (!has('ITSAppUsesNonExemptEncryption')) insertBeforeEnd('\t<key>ITSAppUsesNonExemptEncryption</key>\n\t<false/>\n');

// 対応端末：arm64（Capacitor の既定は古い armv7）
plist = plist.replace('<string>armv7</string>', '<string>arm64</string>');

// 画面の向き：縦のみ（iPhone・iPad とも）
const portrait = '<array>\n\t\t<string>UIInterfaceOrientationPortrait</string>\n\t</array>';
replaceKey('UISupportedInterfaceOrientations', portrait);
replaceKey('UISupportedInterfaceOrientations~ipad', portrait);

// 言語：日本語のアプリとして申告する（既定の en のままだと、App Store の「言語」が英語と表示される）
replaceKey('CFBundleDevelopmentRegion', '<string>ja</string>');
if (has('CFBundleLocalizations')) replaceKey('CFBundleLocalizations', '<array>\n\t\t<string>ja</string>\n\t</array>');
else insertBeforeEnd('\t<key>CFBundleLocalizations</key>\n\t<array>\n\t\t<string>ja</string>\n\t</array>\n');

fs.writeFileSync(plistPath, plist);

// iPhone 専用
let pbx = fs.readFileSync(pbxPath, 'utf8');
pbx = pbx.replace(/TARGETED_DEVICE_FAMILY = "1,2";/g, 'TARGETED_DEVICE_FAMILY = 1;');
pbx = pbx.replace('developmentRegion = en;', 'developmentRegion = ja;');
if (!/knownRegions = \([^)]*\bja,/.test(pbx)) pbx = pbx.replace(/knownRegions = \(\n(\s*)en,/, 'knownRegions = (\n$1en,\n$1ja,');

// プライバシーマニフェスト（PrivacyInfo.xcprivacy）。保存の控えをファイルに書く部品（@capacitor/filesystem）が
// ファイルの日時を扱う API を使うので、その理由（C617.1＝アプリの中のファイルを扱うため）を申告する。
// 広告（AdMob）や Capacitor 本体は、それぞれ自分のマニフェストを持っている
const privacyPath = path.join(ios, 'App', 'PrivacyInfo.xcprivacy');
fs.writeFileSync(privacyPath, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>NSPrivacyAccessedAPITypes</key>
	<array>
		<dict>
			<key>NSPrivacyAccessedAPIType</key>
			<string>NSPrivacyAccessedAPICategoryFileTimestamp</string>
			<key>NSPrivacyAccessedAPITypeReasons</key>
			<array>
				<string>C617.1</string>
			</array>
		</dict>
	</array>
</dict>
</plist>
`);
if (!pbx.includes('PrivacyInfo.xcprivacy')) {
  const REF = 'A1B2C3D4E5F6071829304A51', BLD = 'A1B2C3D4E5F6071829304A52';
  pbx = pbx.replace('/* End PBXBuildFile section */',
    '\t\t' + BLD + ' /* PrivacyInfo.xcprivacy in Resources */ = {isa = PBXBuildFile; fileRef = ' + REF + ' /* PrivacyInfo.xcprivacy */; };\n/* End PBXBuildFile section */');
  pbx = pbx.replace('/* End PBXFileReference section */',
    '\t\t' + REF + ' /* PrivacyInfo.xcprivacy */ = {isa = PBXFileReference; lastKnownFileType = text.xml; path = PrivacyInfo.xcprivacy; sourceTree = "<group>"; };\n/* End PBXFileReference section */');
  pbx = pbx.replace(/(\/\* App \*\/ = \{\s*isa = PBXGroup;\s*children = \(\n)/, '$1\t\t\t\t' + REF + ' /* PrivacyInfo.xcprivacy */,\n');
  pbx = pbx.replace(/(isa = PBXResourcesBuildPhase;\s*buildActionMask = \d+;\s*files = \(\n)/, '$1\t\t\t\t' + BLD + ' /* PrivacyInfo.xcprivacy in Resources */,\n');
  if ((pbx.match(/PrivacyInfo\.xcprivacy/g) || []).length < 4) { console.error('patch-ios: PrivacyInfo.xcprivacy を project.pbxproj に入れられませんでした'); process.exit(1); }
}
fs.writeFileSync(pbxPath, pbx);

console.log('patch-ios: Info.plist と project.pbxproj を整えました（AdMob アプリID: ' + appId + '）');
