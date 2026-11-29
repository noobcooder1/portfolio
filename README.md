# 개발 포트폴리오

하루말씀 프로젝트의 소개, 사례 상세, 제출용 PDF를 제공하는 정적 웹사이트입니다.

## 로컬에서 보기

이 폴더에서 `python3 -m http.server 8000 --bind 127.0.0.1`을 실행한 뒤 브라우저에서 `http://127.0.0.1:8000/`을 엽니다.

## 프로젝트 추가

1. `projects/프로젝트-이름/index.html`에 상세 페이지를 만듭니다. 하루말씀 상세 페이지의 구조를 참고할 수 있습니다.
2. `index.html`의 `.project-list`에 프로젝트 카드와 상세 페이지 링크를 추가합니다.
3. 화면과 제출용 PDF는 `assets/`에 넣습니다. 사용하는 경로는 현재 파일을 기준으로 작성합니다.

하루말씀의 PDF를 수정할 때는 `print/haru-malsseum.html`을 편집한 뒤, 브라우저에서 A4, 여백 없음, 머리글·바닥글 끄기, 배경 그래픽 인쇄로 PDF를 저장합니다. 다운로드 경로는 `assets/haru-malsseum-portfolio.pdf`입니다.

## GitHub Pages

이 폴더의 내용이 포트폴리오 저장소의 루트에 놓입니다. GitHub Pages에서 `Deploy from a branch`, `main`, `/(root)`를 선택합니다. `.nojekyll`은 GitHub Pages가 준비된 정적 파일을 그대로 제공하도록 합니다.
