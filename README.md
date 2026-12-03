# 내 사이트 관리 가이드

## 파일 구조
- index.html : 사이트 화면 (거의 수정할 일 없음)
- data.json : 이름, 게임 목록, 수업자료 목록 (여기만 수정)
- materials/ : 수업자료 파일(PDF, PPT 등)을 넣는 폴더
- images/ : 게임 썸네일 이미지(선택)

## 수업자료 추가하기 (3단계)
1. 파일을 materials/ 폴더에 넣는다.
2. data.json의 "materials" 목록 맨 위에 아래 블록을 복사해 붙이고 내용을 고친다.
   {
     "title": "자료 제목",
     "description": "한 줄 설명",
     "subject": "수학",
     "grade": "초등 5",
     "type": "PDF",
     "file": "materials/파일이름.pdf",
     "date": "2026-12-03"
   }
3. GitHub에 올리면(커밋/푸시) 1~2분 뒤 자동 반영된다.
   (블록 사이에는 쉼표, 마지막 블록 뒤에는 쉼표 없음. 파일명은 영문/숫자 권장)

## 게임 추가하기
"games" 목록에 블록 추가. play는 게임 주소. (소스 코드 링크는 화면에 표시하지 않음)
아이콘은 "emoji": "🎮" 처럼 이모지 한 글자를 넣으면 됩니다.
게임 캡처 화면은 images/게임이름.png 로 저장해 올리면 자동으로 보입니다. (파일이 없으면 이모지 아이콘이 대신 나옴. 가로:세로 16:10 권장)
사이트 이름·제작자·메일·소개 글은 data.json 맨 위 "site"에서 고칩니다.

## 게임 아래 안내사항 추가하기
data.json의 "notes" 목록에 블록을 추가하면 게임 목록 아래에 나타납니다. 목록이 비면 안내 영역은 자동으로 숨겨져요.
   {
     "icon": "📱",
     "title": "짧은 제목",
     "text": "안내 내용"
   }

## 배포 (GitHub Pages)
1. 저장소 이름을 `아이디.github.io`로 만들고 이 폴더 내용을 올린다. → 주소: https://아이디.github.io
2. 도메인을 샀다면 Settings > Pages > Custom domain에 입력.
3. 각 게임 저장소도 Settings > Pages에서 켜면 data.json의 play 주소로 연결된다.
