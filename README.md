# 김진규의 개발 포트폴리오

개발자 소개와 프로젝트 목록, 프로젝트별 상세 및 PDF를 제공하는 정적 웹사이트입니다. 홈의 책장을 넘기면서 소개, 개발 방식, 하루말씀, 규플을 볼 수 있습니다. 책장을 고르면 소개나 프로젝트 상세 페이지로 이동합니다.

## 로컬에서 보기

이 폴더에서 `python3 -m http.server 8000 --bind 127.0.0.1`을 실행한 뒤 브라우저에서 `http://127.0.0.1:8000/`을 엽니다.

## 프로젝트 추가

1. `projects/프로젝트-이름/index.html`에 상세 페이지를 만듭니다. 하루말씀 상세 페이지의 구조를 참고할 수 있습니다.
2. `projects/index.html`의 `.projects-grid`에 프로젝트 카드와 상세 페이지 링크를 추가합니다. 카드 제목, 미리보기, 링크에 사용하는 `id`와 이를 참조하는 속성은 새 프로젝트에 맞게 바꿉니다.
3. 화면과 제출용 PDF는 `assets/`에 넣습니다. 사용하는 경로는 현재 파일을 기준으로 작성합니다.

전체 포트폴리오 PDF를 수정할 때는 `print/haru-malsseum.html`을 편집한 뒤, 브라우저에서 A4, 여백 없음, 머리글·바닥글 끄기, 배경 그래픽 인쇄로 PDF를 저장합니다. 공개 다운로드는 `assets/haru-malsseum-portfolio.pdf` 경로에서 김진규의 개발 포트폴리오.pdf라는 이름으로 제공됩니다.

## 모션 설정

표지를 누르거나 왼쪽으로 밀면 책이 펼쳐집니다. 펼친 뒤에는 좌우 드래그·스와이프, 가로 스크롤, 방향키, 책 가장자리의 화살표로 넘길 수 있습니다. 넓은 화면은 두 페이지, 좁은 화면은 한 페이지를 보여줍니다. 모션 효과 버튼과 기기의 동작 줄이기 설정을 지원합니다.

`assets/portfolio-book.js`가 입력과 링크를 처리합니다. `src/book-motion/portfolio-scene.ts`에서 스튜디오 프리셋을 연결하고 카메라 구도를 맞춥니다. 앞표지와 표지 안쪽을 바꿀 때는 `index.html`의 `portfolio-book__closed-art`와 `portfolio-book__endpaper-art` 이미지 경로를 수정합니다. 닫힌 책과 3D 모션은 이 이미지들을 함께 사용합니다. 책장 글꼴과 배치는 `assets/portfolio-book.css`에서 편집합니다.

모션 소스를 바꾸면 `npm ci`와 `npm run build`를 실행해 `assets/book-scene.js`를 다시 만들고 함께 커밋합니다. GitHub Pages는 생성된 번들을 그대로 제공합니다. WebGL을 쓸 수 없는 브라우저에서는 CSS 모션으로 책장을 넘기고, 모션을 끄면 즉시 전환합니다.

## GitHub Pages

이 폴더의 내용이 포트폴리오 저장소의 루트에 놓입니다. GitHub Pages에서 `Deploy from a branch`, `main`, `/(root)`를 선택합니다. `.nojekyll`은 GitHub Pages가 준비된 정적 파일을 그대로 제공하도록 합니다.
