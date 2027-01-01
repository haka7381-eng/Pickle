# 택체크(가제) 배포 가이드 — 무료로 10분 만에 띄우기

## 폴더 구성
- `public/index.html` — 화면 전체 (별도 빌드 없음!)
- `public/manifest.json` — 폰 홈 화면 추가용(PWA)
- `api/search.js` — 네이버 쇼핑 검색 API 호출용 서버리스 함수 (API 키 보호)
- `api/ocr.js` — 택 사진에서 품번·가격 추출 (선택, Gemini 무료/저가 키 연결)

## 1단계: 네이버 쇼핑 검색 API 키 발급 (무료 · 일 25,000건)
1. [네이버 개발자센터](https://developers.naver.com/apps/#/register) 접속 → 로그인
2. **애플리케이션 등록**:
   - 애플리케이션 이름: `택체크`
   - 사용 API: **검색** 선택
   - 비로그인 오픈 API 서비스 환경: **WEB 설정** → 임시로 `https://example.vercel.app` (배포 후 실제 주소로 수정)
3. 발급된 **`Client ID`** 와 **`Client Secret`** 복사해 두기

## 2단계: Vercel 무료 배포
1. 이 폴더(`tagcheck-app`)를 본인 GitHub 저장소에 올리기
2. [Vercel](https://vercel.com) 로그인 → `Add New Project` → 방금 올린 저장소 선택
3. `Settings` → `Environment Variables`에 추가:
   - `NAVER_CLIENT_ID` = 발급받은 Client ID
   - `NAVER_CLIENT_SECRET` = 발급받은 Client Secret
   - *(선택)* `GEMINI_API_KEY` = Google AI Studio에서 발급받은 키 (사진 자동 인식용)
4. `Deploy` 클릭 → 생성된 주소(`https://xxx.vercel.app`)를 네이버 개발자센터 `WEB 설정` URL에도 등록

## 3단계: 수익화 붙일 때 주의
- **쿠팡 파트너스** 가입 후 링크를 바꿀 경우, 결과 카드 하단에 대가성 문구("이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.")를 반드시 표시하세요.
- 네이버 쇼핑 API 가격에는 **배송비·특정 사이즈 품절**이 반영되지 않을 수 있으므로 현재 적힌 안내 문구를 유지하는 게 안전합니다.
