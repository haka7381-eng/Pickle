# 택체크(가제) 배포 가이드 — 무료로 5분 만에 띄우기

> **안내 (2026-07-31 변경 반영)**: 네이버 개발자센터의 `검색 > 쇼핑` API가 공식 종료되어, **Google Shopping 검색 (Serper API)** 방식으로 전환했습니다.

## 폴더 구성
- `public/index.html` — 화면 전체 (모바일 한 손 UI, 별도 빌드 없음)
- `public/manifest.json` — 폰 홈 화면 추가용(PWA)
- `api/search.js` — Google 쇼핑 검색 API(Serper) 호출용 서버리스 함수 (API 키 보호)
- `api/ocr.js` — 택 사진에서 품번·가격 추출 (선택, Gemini 키 연결)

## 1단계: Serper API 키 발급 (무료 · 가입 즉시 2,500 크레딧)
1. [Serper](https://serper.dev) 접속 → Google 계정으로 가입
2. 대시보드에서 **`API Key`** 복사

## 2단계: Vercel 무료 배포
1. [Vercel](https://vercel.com/new) 로그인 → GitHub 저장소(**`Pickle`**) 선택
2. `Environment Variables`에 추가:
   - `SERPER_API_KEY` = 발급받은 Serper API Key
   - *(선택)* `GEMINI_API_KEY` = Google AI Studio에서 발급받은 키 (사진 자동 인식용)
3. `Deploy` 클릭 → 생성된 주소(`https://xxx.vercel.app`)로 바로 접속!

## 3단계: 주의 사항
- **API 키·비밀번호는 절대 GitHub에 올리지 마세요.** (`.gitignore`에 `.env*`가 포함돼 있습니다.)
- 검색 결과의 가격에는 **배송비·특정 사이즈 품절·쿠폰**이 반영되지 않을 수 있으므로 결과 카드 하단의 안내 문구를 유지하세요.
