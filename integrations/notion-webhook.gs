/**
 * Google Apps Script → Notion 중계기
 *
 * Script Properties에 아래 값을 저장한다.
 * - NOTION_TOKEN: Notion Personal Access Token (필수)
 * - WEBHOOK_SECRET: 임의의 긴 문자열 (권장)
 * - WORKOUT_DATA_SOURCE_ID: 운동로그 데이터소스 ID (생략 시 기본값 사용)
 *
 * Notion 통합(토큰)을 '운동로그' 데이터베이스에 연결(공유)해야 한다.
 * 운동 완료 요약은 운동로그 DB에 한 행(날짜·종류·요약·세부내용·통증구분·회복상태)으로 들어간다.
 *
 * 웹 앱으로 배포한 뒤 URL 끝에 ?secret=WEBHOOK_SECRET 을 붙여
 * 내 루틴 앱의 Notion 중계 웹훅 URL에 입력한다.
 */
var NOTION_VERSION = '2026-03-11';
var DEFAULT_WORKOUT_DATA_SOURCE_ID = '157481b6-6595-4704-95ff-adf4eeda482b';
var PAIN_RANK = { muscle: 1, joint: 2, nerve: 3 };
var PAIN_LABEL = { muscle: '근육자극', joint: '관절통증', nerve: '신경뻐근함' };

/* 운동 완료 이벤트 → 운동로그 DB 한 행. 순수 함수라 노드 테스트에서도 그대로 돌린다 */
function buildWorkoutPage_(event, dataSourceId) {
  var w = event.workout || {};
  var exercises = w.exercises || [];
  var done = exercises.filter(function (x) { return x.summary && !x.skipped; });
  var worst = '';
  exercises.forEach(function (x) {
    if (PAIN_RANK[x.pain] && (!worst || PAIN_RANK[x.pain] > PAIN_RANK[worst])) worst = x.pain;
  });
  var label = String(w.routineLabel || '').replace(/\s+/g, '');
  var summary = (w.routineLabel || '운동') + ' ' + done.length + '/' + exercises.length + '종목 ' +
    (w.totalSets || 0) + '세트 총볼륨 ' + Number(w.volumeKg || 0).toLocaleString('en-US') + 'kg (앱 자동)';
  var detail = exercises.map(function (x) {
    return x.name + ' ' + (x.summary || (x.skipped ? '건너뜀' : '미실시')) +
      (x.lastRir !== undefined && x.lastRir !== '' && x.lastRir !== '?' ? '(RIR' + x.lastRir + ')' : '');
  }).join(' | ');
  var score = w.readiness && w.readiness.score;
  var properties = {
    '요약': { title: [{ text: { content: summary.slice(0, 200) } }] },
    '날짜': { date: { start: w.date } },
    '세부내용': { rich_text: [{ text: { content: detail.slice(0, 1900) } }] },
    '통증구분': { select: { name: worst ? PAIN_LABEL[worst] : '없음' } },
  };
  if (label === '헬스A' || label === '헬스B') properties['종류'] = { select: { name: label } };
  if (typeof score === 'number')
    properties['회복상태'] = { select: { name: score >= 75 ? '좋음' : score >= 55 ? '주의' : '경고' } };
  return {
    parent: { type: 'data_source_id', data_source_id: dataSourceId },
    icon: { emoji: '🏋️' },
    properties: properties,
    markdown: event.notion.markdown,
  };
}

function doPost(e) {
  try {
    var props = PropertiesService.getScriptProperties();
    var token = props.getProperty('NOTION_TOKEN');
    var expectedSecret = props.getProperty('WEBHOOK_SECRET');
    if (!token) throw new Error('NOTION_TOKEN is not configured');
    if (expectedSecret && (!e || !e.parameter || e.parameter.secret !== expectedSecret))
      throw new Error('invalid webhook secret');

    var event = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var dataSourceId = props.getProperty('WORKOUT_DATA_SOURCE_ID') || DEFAULT_WORKOUT_DATA_SOURCE_ID;
    /* 시험 전송: 페이지를 만들지 않고 토큰이 운동로그 DB를 읽을 수 있는지만 확인한다 */
    if (event.event === 'webhook.test') {
      var probe = fetchNotionWithRetry_('https://api.notion.com/v1/data_sources/' + dataSourceId + '/query', {
        method: 'post', contentType: 'application/json', muteHttpExceptions: true,
        headers: { Authorization: 'Bearer ' + token, 'Notion-Version': NOTION_VERSION },
        payload: JSON.stringify({ page_size: 1 }),
      });
      var probeStatus = probe.getResponseCode();
      if (probeStatus < 200 || probeStatus >= 300)
        throw new Error('Notion ' + probeStatus + ': 운동로그 DB 접근 실패 — 통합을 DB에 연결했는지 확인');
      return jsonResponse_({ ok: true, test: true });
    }
    if (!event.eventId || !event.notion || !event.notion.markdown || !event.workout)
      throw new Error('invalid workout payload');

    var lock = LockService.getScriptLock();
    lock.waitLock(5000);
    try {
      var delivered = JSON.parse(props.getProperty('DELIVERED_EVENT_IDS') || '[]');
      if (delivered.indexOf(event.eventId) >= 0)
        return jsonResponse_({ ok: true, duplicate: true, eventId: event.eventId });

      var request = {
        method: 'post',
        contentType: 'application/json',
        headers: {
          Authorization: 'Bearer ' + token,
          'Notion-Version': NOTION_VERSION,
        },
        muteHttpExceptions: true,
        payload: JSON.stringify(buildWorkoutPage_(event, dataSourceId)),
      };
      var response = fetchNotionWithRetry_('https://api.notion.com/v1/pages', request);
      var status = response.getResponseCode();
      var body = JSON.parse(response.getContentText() || '{}');
      if (status < 200 || status >= 300)
        throw new Error('Notion ' + status + ': ' + (body.message || response.getContentText()));

      delivered.push(event.eventId);
      props.setProperty('DELIVERED_EVENT_IDS', JSON.stringify(delivered.slice(-100)));
      return jsonResponse_({ ok: true, eventId: event.eventId, notionUrl: body.url || null });
    } finally {
      lock.releaseLock();
    }
  } catch (error) {
    console.error(error);
    return jsonResponse_({ ok: false, error: String(error.message || error) });
  }
}

function fetchNotionWithRetry_(url, request) {
  var response;
  for (var attempt = 0; attempt < 4; attempt++) {
    response = UrlFetchApp.fetch(url, request);
    var status = response.getResponseCode();
    if (status !== 429 && status !== 529) return response;
    var headers = response.getAllHeaders();
    var retryAfter = Number(headers['Retry-After'] || headers['retry-after']);
    var seconds = retryAfter > 0 ? retryAfter : Math.min(Math.pow(2, attempt), 30);
    Utilities.sleep(seconds * 1000 + Math.floor(Math.random() * 250));
  }
  return response;
}

function jsonResponse_(value) {
  return ContentService.createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}
