# 콘텐츠 모델 및 확장 규약

## 폴더 구조

    content/guides/
      metropolitan-museum-of-art-new-york/
        manifest.json
        data/guide.json
        assets/images/
        assets/attribution.json
      another-museum-city/
        manifest.json
        data/guide.json
        assets/images/
        assets/attribution.json

공용 앱이 manifest를 읽어 목록을 작성하고 slug로 개별 가이드를 로드한다. catalog-entry.json은 기존 목록에 병합하는 예시다. 상대 경로는 모듈 루트 기준이다.

## guide.json
| 필드 | 의미 |
| --- | --- |
| schemaVersion | 기존 원본 콘텐츠 스키마 1.4 |
| packageVersion / guideId | 패키지 레이어 버전 / 가이드 고유 slug |
| title, subtitle, museum, language, audience | 제목·대상·언어·장소 |
| visitDate, dataChecked | 방문 계획일과 자료 확인 날짜 |
| parts | 3개 부분 제목·설명 |
| schedule / compactSchedule | 전체 / 5시간 추천 코스, 배열 순서 엄수 |
| stopOrders | 화면상의 기존 번호, 호환용 |
| stopIds | stableId를 참조하는 실제 경로 키, stopOrders와 순서 일치 |
| visitMinutes, walkAndBufferMinutes | 추천 지점별 관람 시간과 구역별 이동·휴식 여유 |
| routeNotes, routeMapSource, museumMap | 동선 안내·지도 출처 |
| recommendedSchedule | 기본 일정 이름 |
| stops, notes | 실제 지점 배열과 관람 주의사항 |

### Stop

- id, order: 화면상의 기존 식별자·번호.
- stableId: 첫 Met 소장품 고유 ID 기반 영구 지점 키. 순서 변경 시 절대로 재발급하지 않는다.
- part, section, galleries, minutes, priority: 구역, 전시실, 소요 시간, 우선순위.
- title, hook, historicalBackground, story, mission, missionAnswer, meaning, evidenceNote: 본문과 관찰 미션.
- scriptures, resources: 성구·참고 링크. 빈 배열의 UI는 숨긴다.
- artistNameKo, artMovement: 화가·미술 사조.
- objects: 실제 관람 작품 배열. 한 지점에 여러 작품이 있을 수 있다.
- referenceObjects: 외부 비교작; 실제 지점 및 작품 수와 진행률에서 제외.

### Object

- objectId, accessionNumber, title, date, gallery, artist, medium, pageUrl, apiUrl: Met 메타데이터. 비교작은 museum, isMetOnView 등 별도 정보.
- assetId: 사진 매니페스트 키.
- imageLocalPath: 모듈 기준 로컬 파일 상대 경로. 없으면 null.
- imageUrl, fullImageUrl: 원격 원본 주소. 로컬 캐시를 우선한다.
- imageRights, imageSourceUrl, imageCredit, credit, imageAlt: 출처·권리·대체 텍스트.
- artInterpretation: 제작 배경, 소재/의미/basis, 해석, 토론 질문, 성경 해석 구분, 출처. 작품 단위로 표시.
- 비교 작품의 creationStory, motifs, discussionQuestion도 표시한다.

## 새 장소 추가

소문자 영문/숫자/하이픈 slug를 사용한다. manifest, guide, assets를 추가하여 공용 앱에서 로드한다. 장소별로 앱을 복제하지 않는다. 새 장소는 해당 장소의 안정적 원본 ID 또는 발급한 별도 고유 ID를 사용한다. 공통 구조 변경은 버전으로 관리한다. 데이터에 없는 문구·정보는 생성하지 않는다. 작품 수는 배열에서 계산한다. 권리와 출처를 반드시 유지한다.
