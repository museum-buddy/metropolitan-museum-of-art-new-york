# metropolitan-museum-of-art-new-york — 가윤이의 성경·명화 탐험

The Metropolitan Museum of Art (New York)의 콘텐츠 모듈과 모바일 가족 가이드 앱. `data/guide.json`을 단일 원본으로 사용하며 iframe 없이 공용 화면으로 표시한다. 기존 이야기·작품·사진·권리·일정은 유지하고, 성구에 검증된 WOL 링크와 짧은 발췌를 추가했다.

## GitHub Pages 운영

서비스 주소: <https://museum-buddy.github.io/metropolitan-museum-of-art-new-york/>

가이드 바로가기: <https://museum-buddy.github.io/metropolitan-museum-of-art-new-york/#/guides/metropolitan-museum-of-art-new-york>

`.github/workflows/pages.yml`이 `main`에 push될 때마다 콘텐츠 검증·테스트·정적 빌드를 실행하고, 통과한 `dist/`만 GitHub Pages에 배포한다. Actions 화면의 **Deploy guide to GitHub Pages → Run workflow**로 다시 실행할 수도 있다. 저장소의 **Settings → Pages → Source**는 **GitHub Actions**로 설정한다.

원본 콘텐츠·권리 정보는 저장소에서 관리하고, 빌드 생성물은 커밋하지 않는다. 상대 경로와 해시 라우트를 사용하므로 GitHub Pages의 저장소 하위 경로에서도 동일하게 동작한다. 새 콘텐츠를 커밋·푸시하면 자동 배포된다. 진행 기록은 접속한 사이트의 브라우저에 저장되므로 기존 IP 주소에서 저장한 기록은 새 Pages 주소로 자동 이전되지 않는다.

GitHub Pages 운영에는 기존 서버의 3002 포트나 방화벽 설정이 필요 없다. 로컬 개발 방법은 아래와 같다.

## 로컬 앱 실행

현재 제공된 작업 공간에는 기존 서버·인증·DB·프레임워크·배포 설정이 없었다. 따라서 브라우저 표준 ES 모듈과 정적 파일만으로 구현했다. 런타임 외부 패키지나 유료 API는 필요 없다. Python 3.10 이상이 필요하며, 스키마 검증용 개발 의존성은 `requirements-dev.txt`에 있다.

```bash
python3 -m pip install -r requirements-dev.txt  # jsonschema가 없는 환경에서만
python3 scripts/build.py
python3 -m http.server 3002 --bind 0.0.0.0 --directory dist
```

목록: <http://127.0.0.1:3002/>  
첫 가이드: <http://127.0.0.1:3002/#/guides/metropolitan-museum-of-art-new-york>

Node.js가 있으면 `npm run build`, `npm test`, `npm run dev`도 사용할 수 있다. `npm run dev`는 3002 포트에서 다른 기기의 접속도 받는다. npm 패키지 설치 단계는 없다. 파일을 수정하면 다시 빌드한다. `index.html`을 file://로 여는 대신 HTTP 서버로 `dist/`를 제공한다.

## 공용 엔진과 새 장소 추가

- `app/engine.js`: 공용 데이터 로더, 경로·외부 링크 검증, 코스·검색·진행률 계산.
- `app/main.js`: 목록, 상세, 3부, 일정·동선, 현장 관람, 갤러리·작품별 심화 해설, 로컬 저장.
- `app/style.css`: 모바일·데스크톱·인쇄 화면. 인쇄 시 접힌 정답·권리·일정도 펼친다.
- `scripts/build.py`: manifest 검색, JSON Schema·코스·사진 해시 검증 후 정적 앱 생성. `guides.json`은 빌드 산출물이며 수동으로 편집하지 않는다.

새 장소는 `content/guides/another-museum-city/`에 `manifest.json`, `data/guide.json`, `schema/guide.schema.json`, `assets/attribution.json`, 이미지 파일을 추가한 후 다시 빌드한다. manifest의 slug·guideId·폴더명은 같아야 한다. 데이터는 기존 공용 스키마를 따른다. 추천·전체 코스는 각 장소 데이터의 배열 순서대로 표시한다. 부의 이름도 데이터에서 읽는다. `catalog-entry.json`은 선택 메타데이터이며 장소별로 병합한다. 다른 가이드 항목은 그대로 함께 등록한다. 중복 slug나 잘못된 경로는 빌드를 중단한다.

현재 원본 모듈은 루트 manifest로 검색한다. 빌드 결과에서만 `dist/content/guides/metropolitan-museum-of-art-new-york/` 아래에 배치하며, 원본 위치는 옮기지 않는다. 새 모듈과 기존 모듈은 동일한 로더·컴포넌트를 사용한다. 외부 비교 작품은 실제 작품·경로·진행률에서 제외되며 별도 라벨로 표시된다.

진행 키는 `museum-buddy:{guideId}:{stop.stableId}`다. 관람 모드와 마지막 지점도 가이드별로 저장한다. 코스 변경 시 완료 기록을 유지하고 선택 코스에 속한 지점만 진행률에 합산한다. 저장이 차단되면 완료 시 안내한다. 서버 동기화·TTS·오디오·오프라인 서비스 워커는 포함하지 않는다. 첫 로딩과 외부 링크에는 네트워크가 필요하다.

실제 기존 서버와 통합할 때는 생성된 `dist/`를 기존 정적 자원 경계 안에서 제공하고 인증 경계를 그대로 적용해야 한다. 3002 포트에서 가족 기기 접속을 제공한다. 방화벽 규칙은 변경하지 않았다. 해시 라우트이므로 서버 URL 재작성은 필요 없다. 하위 경로에 마운트하는 경우 `/museum/`처럼 끝의 슬래시를 유지한다. 사용자의 포트 변경 요청에 따라 http://117.16.152.123:3002/ 에서 테스트 앱을 제공하며, 사용자가 제공한 UFW 허용 목록에서 3002/tcp 허용과 미사용 상태를 확인해 실행했다. 서버 HTTP 응답도 확인했다. 운영 배포 설정은 추가하지 않았다.

## 어린이 관람 화면과 성구

가이드 첫 화면은 다음에 볼 작품 한 점과 ‘탐험 시작!/이어서 탐험하기’로 시작하고, 아래에 선택한 코스가 시간대별로 사진·전시실 번호와 함께 이어진다. 관람 화면은 전시실 번호 안내판, 큰 사진, 이야기 순서다. 하단의 이전·다 봤어요·다음 버튼은 늘 화면에 있으며, 완료하면 ‘다음’이 강조되고 다음 전시실 번호를 보여 준다. 작품 목록으로 돌아오면 보던 작품 위치로 이동한다.

머리글의 찾기·지도·설정은 모든 가이드 화면에서 같은 자리에 있다. 설정에서 관람 코스, 글자 크기(보통·크게·아주 크게), 화면 밝기(기기 설정·밝게·어둡게)를 바꾼다. `museum-buddy:text`, `museum-buddy:theme` 키로 이 기기에 저장한다. 색은 부를 구분할 때만 쓰며 데이터의 부 순서대로 정해진다. 층은 `routeNotes`의 ‘1층:’ 같은 표기에서만 읽고, 없으면 표시하지 않는다.

설정의 **처음부터 다시 탐험**에서 기록 삭제를 확인하면 이 가이드의 완료 기록·마지막 지점·코스 선택을 초기화하고, 추천 코스의 ‘탐험 시작!’ 화면으로 돌아간다. 취소하면 기록은 그대로 남는다. 다른 박물관의 기록과 글자 크기·밝기는 유지한다.

박물관 선택 첫 화면: <https://museum-buddy.github.io/>. 각 가이드는 독립적으로 배포되며 루트 목록에서 선택할 수 있다.

제목 글꼴 `app/fonts/museum-buddy-sign.woff2`는 나눔바른고딕 Bold를 필요한 글자만 남겨 줄인 파일이다(SIL OFL 1.1, `app/fonts/LICENSE-OFL.txt`). 줄인 글꼴에 없는 글자는 기기 글꼴로 표시된다.

성구 42개는 사용자가 지정한 [WOL 성경](https://wol.jw.org/ko/wol/binav/r8/lp-ko)의 신세계역 성경(연구용)을 2026-12-26에 확인했다. `data/guide.json`의 각 scripture에는 원래 `url`을 보존하면서 `wolUrl`, `excerpt`, `excerptReference`, `excerptUrl`, `excerptSource`, `excerptChecked`를 추가했다. 화면에는 짧은 발췌임을 표시하고 WOL의 해당 성구를 새 탭으로 연다. 전체 본문은 복제하지 않는다. 서술·해설과 실제 성경 인용문을 분리한다. 기존 자료 확인일은 변경하지 않았다. `preview/index.html`은 기존 표시를 유지하고 내장 JSON만 갱신했다. 이후 요청에 따라 말줄임 발췌를 절 전체 인용으로 바꿨다. 두 절 이하의 범위는 모두, 더 긴 범위는 대표 절 하나만 싣고 나머지는 WOL 링크로 연다.

## 부별 화면 · 지도 · 사진

홈에서 1·2·3부로 바로 들어간다(`#/guides/{slug}/parts/{id}`). 지도는 `data/map.json`(manifest의 `mapFile`)과 `assets/map/`에서 읽으며, 전시실 단위로 표시한다. 지도는 2026-12-26(한국 시간)에 Met 공식 디지털 지도에서 저장한 것으로 Met·Living Map·Mapbox·OpenStreetMap의 저작물이다. `closed`는 그 시점에 ‘닫힘’으로 표시된 방이다. 2017년 PDF 평면도는 600번대 번호가 현재와 달라 위치 표시에 쓰지 않는다.

빌드는 Pillow로 가벼운 WebP 사본(`dist/.../derived/`)을 만들고, 원본은 대체용으로 함께 제공한다. 자유 관람에는 시간을 표시하지 않는다.

## 검증 명령

```bash
python3 scripts/validate.py
python3 scripts/build.py
node tests/engine.test.js
python3 -m unittest discover -s tests -p 'test_*.py'
```

실제 Chrome 검사도 재실행할 수 있다. 로컬 서버가 실행된 상태에서 아래 명령을 별도 터미널로 실행한다. `websockets`는 이 선택 검사에만 필요하다.

```bash
google-chrome --headless --remote-debugging-port=9222 --user-data-dir=/tmp/museum-buddy-chrome about:blank
python3 tests/browser_check.py http://127.0.0.1:3002
```

검사 결과와 남은 통합 범위는 `docs/IMPLEMENTATION.md` 참고.

## 원본 콘텐츠 모듈 통합 방식

1. ZIP을 풀고 metropolitan-museum-of-art-new-york/ 폴더를 기존 서버 프로젝트의 가이드 콘텐츠 루트(예: content/guides/)에 복사한다.
2. 프로젝트 루트에서 Codex를 실행하고 docs/CODEX_PROMPT.md를 전달한다.
3. python3 content/guides/metropolitan-museum-of-art-new-york/scripts/validate.py 실행(실제 경로에 맞게 조정).
4. preview/index.html을 브라우저에서 열면 별도 서버 없이 로컬 사진으로 이전 가이드를 볼 수 있다. 최종 서비스의 단일 원본은 data/guide.json이다.

## 구성

    metropolitan-museum-of-art-new-york/
      manifest.json              모듈 식별자·버전·진입 경로
      catalog-entry.json         상위 가이드 목록 등록 예시
      data/guide.json            기존 콘텐츠 + 안정 ID + 로컬 사진 경로
      assets/images/             재사용 허용 사진 58개
      assets/attribution.json    사진별 출처, 권리, 파일 해시
      preview/index.html         독립 정적 프리뷰
      schema/guide.schema.json   구조화 데이터 스키마
      scripts/validate.py        표준 Python 데이터·사진 검증
      docs/CODEX_PROMPT.md       공용 가이드 엔진 개발 지시
      docs/DATA_MODEL.md         콘텐츠 구조와 확장 방법
      README.md

## 핵심 원칙

- 원본: 1부 성경과 역사 유물, 2부 성경 그림과 13~18세기 명화, 3부 19~20세기 명화. 실제 60점, 46개 지점, 외부 비교 작품 1점.
- 추천 5시간 30분(10:00~15:30) 코스가 기본. 전체 8시간 10분(10:00~18:10)은 선택형이다.
- guide.json이 단일 원본. 코스 배열의 순서를 따른다. 화면용 숫자를 정렬키로 재해석하지 않는다.
- 로컬 이미지 파일을 우선 사용. imageUrl은 원출처/폴백으로 유지. 제한 사진 3점은 공식 작품 페이지 링크만 표시한다.
- 사진 출처와 이용 조건을 유지. 제한 사진을 우회 다운로드하거나 생성하지 않는다. 성구 전문은 JW.org에서 열린다.
- 자료 확인 날짜 2026-12-25, 방문 계획 날짜 2026-12-26. 당일 전시실·통로 변경 가능. 갱신 확인 없는 날짜 변경 금지.
- 《진주 귀걸이를 한 소녀》는 마우리츠하위스 소장품이며 Met 관람 진행률과 경로에 포함하지 않는다.
- 외부 링크나 공식 실내 지도 열람에는 인터넷 연결이 필요하다. 이미지 라이선스 정보는 assets/attribution.json 참고.

작품마다 사진 아래에 `층 / 전시실 / 전시번호`를 표시하고, 누르면 그 전시실을 고른 상태로 지도가 열린다. 전시번호는 박물관 설명판에 적힌 소장번호(`accessionNumber`)이며 찾기에서도 검색된다. 목록의 전시실 번호판도 지도로 연결된다. 지도에서 고르는 단위는 진열장이 아니라 전시실이다.

작품마다 ‘ChatGPT에게 더 물어볼까?’ 칸이 있다. `https://chatgpt.com/?q=` 링크로 공개 작품 정보와 입력한 질문만 넘기며, 이름과 관람 기록은 넣지 않는다. 앱이 설치된 휴대폰에서는 앱이 열린다. 내용이 채워지지 않으면 ‘질문 복사’로 붙여 넣는다. `?q=`는 OpenAI가 문서로 보장한 기능이 아니므로 바뀔 수 있다.
