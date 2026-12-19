// 公正性基準 自己評価ツール：「保存する」で送られた記録を受け取り、GitHubの投稿（Issues）にする中継。
// 投稿のあとは、リポジトリの自動処理（.github/workflows/share.yml）が形式を確かめて dataブランチに保存する。
// Google Apps Script に貼り付けて使う。鍵（トークン）はこのファイルに書かず、
// 「プロジェクトの設定」→「スクリプト プロパティ」の GITHUB_TOKEN に入れる。
// HPH自己評価ツールの意見の中継（hph-self-assessment の relay/Code.gs）と同じ作り。
var REPO = 'FumihiroSaitoh/hph-equity-self-assessment';
var MAX_BYTES = 200000;   // アプリ側の上限（share-core.js の LIMITS.payloadBytes）と同じ
var MAX_RECORDS = 10;
var PER_HOUR = 60;
var PER_DAY = 300;

function reply(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function github(path, options) {
  var token = PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN');
  if (!token) throw new Error('no token');
  options = options || {};
  options.headers = { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json' };
  options.muteHttpExceptions = true;
  return UrlFetchApp.fetch('https://api.github.com/repos/' + REPO + path, options);
}

// 受け付けた回数を数える。送り主は記録しない。
function overLimit(now) {
  var props = PropertiesService.getScriptProperties();
  var hour = now.toISOString().slice(0, 13), day = now.toISOString().slice(0, 10);
  var c = JSON.parse(props.getProperty('COUNT') || '{}');
  if (c.hour !== hour) { c.hour = hour; c.h = 0; }
  if (c.day !== day) { c.day = day; c.d = 0; }
  if (c.h >= PER_HOUR || c.d >= PER_DAY) return true;
  c.h++; c.d++;
  props.setProperty('COUNT', JSON.stringify(c));
  return false;
}

function doPost(e) {
  var raw, data;
  try {
    raw = e.postData.contents;
    if (Utilities.newBlob(raw).getBytes().length > MAX_BYTES) return reply({ ok: false, error: 'toolong' });
    data = JSON.parse(raw);
  } catch (err) {
    return reply({ ok: false, error: 'format' });
  }
  // 細かな形式の確認は、投稿のあとの自動処理で行う。ここでは決まった形かだけを見る
  if (!data || data.app !== 'hph-equity-share' || data.format !== 1 || typeof data.member !== 'string' || !/^\d{4}-\d{4}$/.test(data.member) ||
      !Array.isArray(data.records) || data.records.length < 1 || data.records.length > MAX_RECORDS) {
    return reply({ ok: false, error: 'format' });
  }
  var first = data.records[0] || {}, f = first.f || {};
  var sid = typeof f.sid === 'string' && /^\d{4}-\d{4}-\d{2}$/.test(f.sid) ? f.sid : data.member;
  var fy = typeof f.fy === 'number' && f.fy >= 2000 && f.fy <= 2100 ? f.fy : '';

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return reply({ ok: false, error: 'busy' });
  try {
    if (overLimit(new Date())) return reply({ ok: false, error: 'limit' });
    var packed = Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(raw, 'application/json')).getBytes());
    var body = '公正性基準 自己評価の保存データです（アプリの「保存する」から送信）。\n\n```\nHPH-EQ-SHARE-1:Z:' + packed + ':END\n```\n';
    if (body.length > 60000) return reply({ ok: false, error: 'toolong' });
    var res = github('/issues', {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({ title: '[保存] ' + sid + ' ' + fy + '年度', body: body })
    });
    if (res.getResponseCode() !== 201) return reply({ ok: false, error: 'github' });
    return reply({ ok: true, issue: JSON.parse(res.getContentText()).number });
  } catch (err) {
    return reply({ ok: false, error: 'server' });
  } finally {
    lock.releaseLock();
  }
}

// ブラウザでウェブアプリのURLを開くと、中継が公開されているかを確認できる
function doGet() {
  return reply({ ok: true, service: 'hph-equity-relay' });
}

// 設定の確認用。エディタでこの関数を選んで「実行」する（最初の実行で、利用の許可を求められる）
function testSetup() {
  var res = github('');
  Logger.log(res.getResponseCode() === 200 ? 'OK：リポジトリを読めました（書き込みは、アプリから試験の保存をして確認します）' : '確認できません。応答コード：' + res.getResponseCode());
}
