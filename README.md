# 후쿠오카 여행

친구들과 함께 쓰는 여행 정리 웹 앱입니다. 주소: https://dobbi52.github.io/fukuoka/

- 여행 암호와 이름으로 들어갑니다. 암호는 저장하지 않고, 암호로 계산한 값을 Firestore 문서 주소로 씁니다.
- 이 저장소는 공개입니다. 이름, 숙소, 날짜 같은 여행 내용은 여기에 적지 않습니다. `seed.txt`는 암호화한 첫 내용입니다.
- 소스는 `src/`, 배포 파일은 `app.js`입니다. 고친 뒤 `npm install && npm run build`를 실행하고 함께 올립니다.
- 보안 규칙은 `firestore.rules`이며 Firebase 콘솔(프로젝트 `fukuoka-trip-cf378`)에 직접 붙여 넣습니다.
- 여행 암호를 잊으면 Firebase 콘솔에서 `config/claimed` 문서를 지운 뒤 처음 만들기 주소로 다시 만듭니다. 이전 내용은 이어지지 않습니다.
