# 후쿠오카 여행

친구들과 함께 쓰는 여행 정리 웹 앱입니다. 주소: https://dobbi52.github.io/fukuoka/

- 로그인이 없습니다. 단톡방 주소(`#t=` 뒤 64자)를 누르면 바로 열리고, 네 사람이 같은 화면을 함께 고칩니다.
- 그 64자가 Firestore 문서 주소입니다. 모르면 열 수 없으므로 이 저장소에 적지 않습니다.
- 이 저장소는 공개입니다. 이름, 숙소, 날짜 같은 여행 내용은 여기에 적지 않습니다. `seed.txt`는 암호화한 첫 내용입니다.
- 소스는 `src/`, 배포 파일은 `app.js`입니다. 고친 뒤 `npm install && npm run build`를 실행하고 함께 올립니다.
- 보안 규칙은 `firestore.rules`이며 Firebase 콘솔(프로젝트 `fukuoka-trip-cf378`)에 직접 붙여 넣습니다.
- 주소를 잃어버리면 Firebase 콘솔의 `trips` 문서 ID를 보고 다시 만들 수 있습니다.
