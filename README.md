# 개발 포트폴리오

개발자 소개와 프로젝트 목록, 프로젝트별 상세 및 PDF를 제공하는 정적 웹사이트입니다. 홈에서 소개와 개발 방식을 읽고, 프로젝트 목록에서 각 상세 페이지로 이동할 수 있습니다.

## 로컬에서 보기

이 폴더에서 `python3 -m http.server 8000 --bind 127.0.0.1`을 실행한 뒤 브라우저에서 `http://127.0.0.1:8000/`을 엽니다.

## 프로젝트 추가

1. `projects/프로젝트-이름/index.html`에 상세 페이지를 만듭니다. 하루말씀 상세 페이지의 구조를 참고할 수 있습니다.
2. `projects/index.html`의 `.projects-grid`에 프로젝트 카드와 상세 페이지 링크를 추가합니다. 카드의 제목과 링크 설명에 사용하는 `id`는 새 프로젝트에 맞게 바꿉니다.
3. 화면과 제출용 PDF는 `assets/`에 넣습니다. 사용하는 경로는 현재 파일을 기준으로 작성합니다.

하루말씀의 PDF를 수정할 때는 `print/haru-malsseum.html`을 편집한 뒤, 브라우저에서 A4, 여백 없음, 머리글·바닥글 끄기, 배경 그래픽 인쇄로 PDF를 저장합니다. 다운로드 경로는 `assets/haru-malsseum-portfolio.pdf`입니다.

## 모션 설정

기본 모션 설정은 기기의 동작 줄이기 설정을 따릅니다. 방문자가 상단의 모션 효과를 누르면 선택을 브라우저에 저장하고 사이트 전체에 적용합니다. `assets/experience.js`는 화면에 들어온 요소를 감지하고, `assets/experience.css`는 해당 요소의 등장 효과를 정의합니다.

## GitHub Pages

이 폴더의 내용이 포트폴리오 저장소의 루트에 놓입니다. GitHub Pages에서 `Deploy from a branch`, `main`, `/(root)`를 선택합니다. `.nojekyll`은 GitHub Pages가 준비된 정적 파일을 그대로 제공하도록 합니다.
