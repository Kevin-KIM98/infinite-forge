# three.js (남이 만든 공개 라이브러리)

"3D로 보기" 화면(src/ui/view3d.js)이 쓰는 3D 그리기 라이브러리입니다. 그 화면을 열 때만 불러옵니다.

- 버전: three 0.188.0 (MIT 라이선스, LICENSE 파일 참고)
- `three-viewer.min.js`: 게임이 쓰는 기능만 한 파일로 묶은 것. 손으로 고치지 않습니다.
- `entry.js`: 묶을 때 쓴 입구 파일(어떤 기능을 담았는지 적혀 있음).

다시 만드는 방법(버전을 올릴 때만):

```bash
npm i three esbuild
npx esbuild entry.js --bundle --minify --format=esm --target=es2020 --legal-comments=none --outfile=three-viewer.min.js
```

게임 코드 자체는 빌드 도구 없이 그대로 돌아갑니다.
