# CoT: 에이전트가 지금 무슨 생각을 하는지 보기

[English](README.md)

<p align="center"><a href="https://github.com/impinethanku/cot-for-orca/releases"><img src="media/badges/release.svg" alt="release" height="28"></a> <a href="LICENSE"><img src="media/badges/license.svg" alt="license" height="28"></a> <a href="https://orca.dev/download"><img src="media/badges/orca.svg" alt="Orca version" height="28"></a> <a href="#%EC%84%A4%EC%B9%98"><img src="media/badges/platforms.svg" alt="platforms" height="28"></a></p>

**TL;DR:** CoT는 에이전트가 공개한 생각을 채팅 옆에 계속 펼쳐 둡니다. 답이 나오면 Orca가 접어 버리는 생각을 그대로 볼 수 있어, 일이 잘못된 방향으로 갈 때 바로 끼어들 수 있습니다. Windows, Mac, Linux에서 됩니다.

**생각을 공개하지 않는 모델도 있습니다.** GPT 모델과 OpenCode로 돌린 Claude가 그렇습니다. 이때 패널에는 파일이나 명령처럼 한 일만 보입니다. [에이전트별 생각 표시](#에이전트별-생각-표시)를 참고하세요.

<img src="media/cover.png" alt="CoT: 에이전트가 페이지 전체를 새로 디자인하려고 생각하는 걸 보고 '잠깐, 버튼만!' 하고 말하는 모습">

https://github.com/user-attachments/assets/46c4a86b-df6f-4ce4-8e40-97336bc08051

에이전트가 일하는 걸 지켜보다가, 중요한 말을 빼먹었다는 걸 그제야 깨달을 때가 많습니다. 엉뚱한 쪽으로 가는 게 보일 때도 있고요.

Orca는 답이 나오면 생각을 접어 버립니다. 그래서 CoT를 만들었습니다. 채팅 옆에 생각을 계속 펼쳐 두니, 그런 순간에 바로 끼어들 수 있습니다. Windows, Mac, Linux에서 쓸 수 있습니다.

패널에는 모델이 공개한 생각만 나옵니다. 생각을 그대로 보여 주는 모델도 있고, 요약만 주거나 아예 주지 않는 모델도 있습니다.

> **생각 내용은 모델이 작성한 언어 그대로 표시되므로 영어일 수 있습니다.** 메뉴와 설정은 Orca 언어가 한국어일 때 한국어로 표시됩니다.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="media/demo-dark.gif">
  <img src="media/demo-light.gif" alt="생각이 한 문장씩 나타나고 그 사이에 읽은 파일과 실행한 명령이 나오는 모습">
</picture>

그림은 영어 화면입니다.

## 에이전트별 생각 표시

Orca 채팅 기록으로 확인한 결과입니다.

### 생각이 보임

| 에이전트 | 모델 |
|---|---|
| claude | Claude Opus 5.5, Claude Sonnet 5.5, Claude Fable 5.2, Claude Haiku 5.5 |
| opencode | DeepSeek V4.1 Flash, DeepSeek V4 Pro, Local Qwen (LM Studio) |
| pi | Local Qwen4 |
| gemini | Gemini 3.5 Flash Lite |

### 생각이 안 보임

| 에이전트 | 모델 |
|---|---|
| codex | GPT-6.2 Sol, GPT-6.2 Astra, GPT-6 Luna |
| opencode | Claude (Sonnet 5.5, Opus 5.5), GPT-6 Luna |

아직 확인하지 않은 에이전트: grok, opencode2, omp, copilot, cursor, kimi, kiro, antigravity, hermes, goose, aug, kilo, mimo-code, droid, qwen-code, cline, devin, codebuddy, dsh, qoder-cn.
이 중 하나를 쓰신다면 생각이 보이는지 [이슈](https://github.com/impinethanku/cot-for-orca/issues)로 알려 주세요.

## 생각 따라가기

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="media/guide-dark.png">
  <img src="media/guide-light.png" alt="번호 아홉 개로 설명한 CoT 패널">
</picture>

1. **보고 있는 채팅:** 앞에 열린 채팅 탭을 따라갑니다.
2. **찾기와 설정:** 찾기는 `Ctrl+F`로도 열립니다.
3. **한 일:** 읽거나 고친 파일과 실행한 명령입니다. 성공은 초록, 실패는 빨강입니다.
4. **생각:** 한 문장씩 나옵니다.
5. **시간:** 얼마나 걸렸는지 나옵니다. 마우스를 올리면 언제였는지 보입니다.
6. **복사:** 생각에 마우스를 올리고 아이콘을 누릅니다.
7. **대기 선:** 채팅이 내 답을 기다린 시간입니다.
8. **내가 쓴 글:** 세 줄까지 보여 줍니다. 더 긴 글은 누르면 전부 보입니다.
9. **지금 생각:** 가장 최근 생각은 진하게, 지난 생각은 흐리게 나옵니다. 옆에서 시간이 계속 올라갑니다.

- 점 세 개가 보이면 아직 일하는 중이고, `_`가 깜빡이면 답이 끝난 것입니다.
- 시간은 5초가 넘으면 나옵니다. 내 답을 기다린 시간은 생각한 시간에 넣지 않습니다.
- `(외 3개)`는 한 줄에 다 들어가지 않은 일이 세 개 더 있다는 뜻입니다.
- 내가 첨부한 사진도 미리 볼 수 있습니다.
- 다른 에이전트나 자동화가 시킨 일은 긴 선으로 나눕니다.
- 마우스가 아이콘 위에 있는 동안은 글이 움직이지 않아 엉뚱한 걸 누르지 않습니다.

## 글이 한꺼번에 쏟아질 때

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="media/new-text-dark.png">
  <img src="media/new-text-light.png" alt="번호 네 개로 새 글 표시를 설명한 그림">
</picture>

1. **새 글이 시작되는 곳:** 글이 많이 들어오면 첫 줄에 점이 찍힙니다.
2. **옆 선:** 선 옆의 글이 모두 새 글입니다. 읽을 시간을 준 뒤 사라집니다.
3. **접힌 문장:** 문단마다 첫 문장만 보입니다. 누르면 나머지가 펼쳐지고, 그 채팅에서는 새로 들어온 글도 접지 않습니다.
4. **지금 생각으로:** 위로 올리면 따라가기가 멈춥니다. 이 버튼을 누르면 돌아옵니다.

- 선 색은 Orca 테마의 강조색을 씁니다.
- 새 글이 들어와도 읽던 자리는 밀리지 않습니다.
- 복사하려고 글을 고르는 동안에는 새 글이 기다려서 화면이 움직이지 않습니다. 아무 곳이나 누르면 다시 이어집니다.

## 파일 확인하기

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="media/files-dark.png">
  <img src="media/files-light.png" alt="파일 미리보기와 자세히 보는 화살표를 설명한 그림">
</picture>

- 파일 이름을 누르면 안전하게 열 수 있는 형식은 기본 앱으로 열리고, 스크립트와 실행될 수 있는 형식은 폴더에서 위치를 보여 줍니다. 폴더 아이콘을 누르면 파일 위치를 보여 줍니다.
- 화살표를 누르면 한 일이 모두 나옵니다. 실패한 명령은 빨강입니다. 화살표 대신 짧은 선이 있으면 더 볼 내용이 없는 줄입니다.

| | 마우스를 올리면 | 누르면 |
| --- | --- | --- |
| 이미지 | 미리보기(16MB, 4천만 화소까지) | 열림 |
| 글과 소스 코드 | 앞 열 줄 | 글은 열리고, 코드는 실수로 실행되지 않게 폴더에서 보여 줌 |
| 웹 페이지(`.html`) | 소스의 앞 열 줄 | 폴더에서 보여 줌 |
| `.ps1`, `.bat`, `.sh` 같은 스크립트 | 앞 열 줄 | 폴더에서 보여 줌 |
| 프로그램 | | 폴더에서 보여 줌 |
| `.json`, `.yaml` | 미리보기 없음(키가 들어 있을 수 있어서) | 열림 |
| `.env` 같은 설정 파일 | 미리보기 없음 | 폴더에서 보여 줌 |

- 키나 비밀번호가 든 것 같은 파일은 미리 보여 주지 않습니다.
- 지워졌거나 옮겨진 파일은 알려 줍니다.
- Windows에서는 UNC 형식의 네트워크 경로와 CrossDevice로 연결된 휴대폰 폴더를 건너뜁니다.

## 찾기

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="media/search-dark.png">
  <img src="media/search-light.png" alt="번호 세 개로 찾기를 설명한 그림">
</picture>

1. **찾기:** 돋보기나 `Ctrl+F`를 누릅니다. 화면에 없는 오래된 글까지 채팅 전체에서 찾습니다.
2. **찾은 개수:** 화살표나 `F3`, `Shift+F3`으로 하나씩 넘깁니다.
3. **결과:** 생각, 한 일, 메시지 중 최근 200개까지 나옵니다. 누르면 그 자리로 갑니다.

찾기를 닫으면 읽던 자리로 돌아옵니다.

## 내게 맞추기

| 설정 | 설명 |
| --- | --- |
| **글씨 크기, 줄 간격** | 1부터 10까지. 글씨는 `Ctrl`+스크롤로도 바뀝니다. 읽던 줄은 그 자리에 있습니다. |
| **정렬, 여백** | 왼쪽, 가운데, 오른쪽으로 맞춥니다. 여백은 양쪽을 같이 또는 따로 바꿉니다. |
| **마지막 글 위치** | 가장 최근 글이 패널의 어느 높이에 올지 정합니다. |
| **시간 표시, 시각 형식** | 걸린 시간이나 시각으로, 12시간이나 24시간으로 보여 줍니다. |
| **대기 선 나오는 시점** | 1분에서 60분, 또는 끔 |
| **긴 글 접기** | 한꺼번에 들어온 글을 앞 문장만 남기고 접습니다. |
| **도구 활동 표시** | 초록색과 빨간색 줄입니다. 끄면 찾기에서도 빠지고, 내보내기에는 남습니다. |
| **복사 아이콘** | 생각에 마우스를 올리면 나옵니다. |
| **/clear 뒤에도 유지** | 채팅을 비우면 패널도 비워집니다. 켜 두면 지난 생각이 남습니다. |
| **새 버전 알림** | 새 버전이 나오면 설정 버튼에 파란 점을 찍고, 설정 맨 위에서 바뀐 점과 업데이트를 엽니다. 하루에 한 번 GitHub에 묻고, 끄면 묻지 않습니다. |
| **내보내기** | 채팅 전체의 생각, 내 메시지, 한 일을 Markdown 파일 하나로 저장합니다. |
| **설정 초기화** | 설정을 닫기 전까지는 되돌릴 수 있습니다. |
| **오류 정보 복사** | 버그를 알릴 때 붙입니다. 채팅 내용, 파일 이름, 오류 메시지는 들어가지 않습니다. |

기본 설정과 네 가지를 바꾼 화면입니다.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="media/before-after-dark.png">
  <img src="media/before-after-light.png" alt="기본 설정과, 글씨를 키우고 줄 간격을 넓히고 시각을 표시하고 도구 활동을 끈 화면">
</picture>

좁은 사이드바에서도 쓸 수 있고, 키보드만으로도 됩니다. 움직임 줄이기 설정도 따릅니다. 밝은 테마와 어두운 테마는 Orca를 따라갑니다.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="media/themes-dark.png">
  <img src="media/themes-light.png" alt="밝은 테마와 어두운 테마를 나란히 놓은 그림">
</picture>

## 상태 표시줄에서 열기

Orca 화면 아래쪽 상태 표시줄 왼쪽의 **CoT**를 누르면 어느 작업 공간에서든 패널이 열립니다.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="media/status-bar-dark.png">
  <img src="media/status-bar-light.png" alt="패널을 여는 CoT 항목이 있는 Orca 상태 표시줄">
</picture>

## 단축키

| 누를 것 | 하는 일 |
| --- | --- |
| `Ctrl+F` | 찾기를 엽니다 |
| `F3` 또는 `Ctrl+G` | 아래 결과로 갑니다 |
| `Shift+F3` 또는 `Ctrl+Shift+G` | 위 결과로 갑니다 |
| `↑` `↓` `Enter` | 결과를 고르고 엽니다 |
| `Esc` | 찾기를 닫습니다 |
| `Ctrl`+스크롤 | 글씨 크기를 바꿉니다 |

Mac에서는 `Ctrl` 대신 `Cmd`를 누릅니다.

## 설치하기 전에

- **전체 권한이 필요합니다.** Orca에는 에이전트의 생각을 읽는 공개된 방법이 없어서, 내 컴퓨터에 있는 Orca 채팅 기록을 직접 읽습니다. 누른 파일을 열고, 보고 있는 채팅을 따라가는 데도 이 권한을 씁니다.
- **채팅은 밖으로 보내지 않습니다.** 기록은 읽기만 합니다. AI 호출과 추적이 없습니다. 인터넷 연결은 하루에 한 번 GitHub에 새 버전이 있는지 묻는 것 하나이며, 나나 채팅에 관한 내용은 보내지 않고(패널 설정에서 끌 수 있습니다) 답은 Orca 데이터 폴더 안 `cot-panel` 폴더에 적어 둡니다. 새 생각도 패널이 보일 때만 확인합니다.
- **Orca 업데이트로 채팅 기록 형식이 바뀔 수 있습니다.** 읽을 수 없는 형식이면 CoT가 안내하며, 플러그인 업데이트가 필요할 수 있습니다.
- **이 컴퓨터의 채팅만 됩니다.** SSH나 연결된 다른 Orca 서버의 채팅은 보이지 않습니다.

## 설치

Orca 1.4.300 이상이 필요합니다. Windows 11, macOS 15, Ubuntu 26.04에서 확인했습니다.

1. Orca 설정 → Plugins에서 플러그인을 켭니다.
2. Windows는 PowerShell, macOS와 Linux는 터미널을 엽니다. `orca` 명령을 찾을 수 없다면 Orca 설정 → General → Orca CLI에서 명령줄 도구를 등록합니다. 아래 명령을 실행한 뒤 화면의 권한 승인 안내를 따릅니다.

   ```sh
   orca plugin install impinethanku/cot-for-orca
   ```

   Linux에서는 `orca` 대신 `orca-ide`를 씁니다. Linux의 `orca`는 GNOME 화면 낭독기입니다.

3. 아래 표시줄의 **CoT**나 오른쪽 사이드바의 전구를 누릅니다. 패널 이름은 **CoT**입니다.

**아무것도 안 나오나요?** 생각이 필요한 질문을 하나 보내 보세요. 그래도 비어 있으면 생각을 공개하지 않는 모델일 수 있습니다.

## 알아 두면 좋은 점

- 같은 작업 공간에서 채팅을 바꾸면 패널이 따라오는 데 1~5초 걸릴 수 있습니다.
- 채팅 두 개를 나란히 열면 Orca에 마지막으로 활성화된 것으로 기록된 채팅을 보여 줍니다. 어느 채팅인지 알 수 없으면 이전 내용을 흐리게 하고 복사, 파일 열기, 내보내기를 멈춥니다.
- 아주 긴 채팅은 최근 부분만 보입니다. 찾기와 내보내기에는 나머지도 들어갑니다. 내보내기는 파일 하나에 60MB까지입니다.
- 10만 자가 넘는 생각은 화면에서 잘립니다. 내보내기에는 전부 들어갑니다.

## 업데이트와 제거

```sh
orca plugin list
orca plugin update <key>
orca plugin uninstall <key>
```

`<key>`에는 먼저 `orca plugin list`로 확인한 플러그인 키를 넣습니다. CoT의 키는 `impinethanku.cot-panel`입니다.

Orca 데이터 폴더 안의 `cot-panel` 폴더는 제거해도 남으니 직접 지우세요.

버그를 찾으셨나요? 설정의 **오류 정보 복사**를 눌러 이슈에 붙여 주세요.

## 다른 Orca 플러그인

- [Ask Me](https://github.com/impinethanku/ask-me-for-orca): 에이전트의 질문을 작은 창으로 알려 줍니다
- [Speak to Me](https://github.com/impinethanku/speak-to-me-for-orca): 새 답을 소리 내어 읽어 줍니다

## 의견

버그를 찾았거나 제안 사항이 있으면 [이슈](https://github.com/impinethanku/cot-for-orca/issues)를 남겨 주세요.

## 라이선스

MIT. © 2026 impinethanku.
