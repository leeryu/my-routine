# My Routine

헬스장에서 한 손으로 기록할 수 있게 만든 정적 PWA입니다. 오늘 운동, 설정의 2개 탭으로 구성됩니다.

- 오늘 운동: 요일 일정(`WEEK_PLAN`)에 따라 헬스 A/B 또는 수영·홈코어·휴식 카드를 보여줍니다. 세트는 한 줄 입력, 마지막 세트 RIR로 더블 프로그레션 증량을 판정합니다. 종목마다 `＋ 세트 추가`로 그날만 세트를 늘릴 수 있고(최대 +6, 앞 세트 중량 이어받기), 추가 세트는 요약·볼륨·주간 직접세트·AI 복사엔 들어가지만 증량 판정은 루틴 계획 세트만 봅니다. 오늘 컨디션·헬스 A 전 회복 체크·하체 재도입 세션·몸/영양 입력은 화면에서 뺐습니다(예전에 입력한 데이터는 남아 있고 AI 복사에도 그대로 들어갑니다). 루틴·그 외 날·설정 상단은 추가 종목과 같은 다크 히어로 카드, 종목 카드는 부위 색 띠로 통일했습니다.
- 추가 종목(`extraLogs`): 루틴 칸에 없는 종목을 요일 상관없이 기록합니다. '내가 하는 종목'(Notion 운동로그 기준 + 기기 최근 90일 횟수), 이번 주 직접세트가 모자란 부위 추천, 기기에 기록이 없으면 Notion 마지막 세트로 미리 채우기. 루틴 진행·PR에는 섞지 않고 AI 복사·최근 기록에만 들어갑니다.
- 설정: 테마·소리, 최근 기록(날짜별 AI 복사), 백업·복원, Notion 연동.

## 구조

```text
index.html
css/style.css
js/app.js
js/completion-sync.js
js/progression.js
js/storage-migration.js
integrations/notion-webhook.gs
```

## 배포

1. 저장소 루트에 위 파일/폴더를 그대로 업로드합니다.
2. GitHub Settings > Pages에서 Branch를 main, Folder를 /root로 설정합니다.
3. 생성된 GitHub Pages URL로 접속합니다.

## 보안

- 브라우저 코드에는 API 키가 없습니다.
- 운동 기록은 먼저 브라우저 `localStorage`에 저장됩니다.
- Notion 연동을 켜면 설정한 HTTPS 중계 웹훅으로 루틴 완료 요약 1건을 전송합니다. 중계기의 `WEBHOOK_SECRET`은 설정 탭에 입력하면 `?secret=`으로 붙여 보냅니다(기기에만 저장).
- Notion 토큰은 Google Apps Script의 스크립트 속성에만 저장합니다.

Notion 연결 방법은 [integrations/README.md](integrations/README.md)를 참고하세요.
```
