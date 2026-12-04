<div align="center">

# SubTandem

**IINA를 위한 실시간 이중 언어 자막 번역**

[![Release](https://img.shields.io/github/v/release/janwee-sha/SubTandem?label=release&style=for-the-badge&logo=github)](https://github.com/janwee-sha/SubTandem/releases)
[![Downloads](https://img.shields.io/github/downloads/janwee-sha/SubTandem/total?style=for-the-badge&logo=github)](https://github.com/janwee-sha/SubTandem/releases)
[![IINA](https://img.shields.io/badge/IINA-1.4%2B-8c5cff?style=for-the-badge&logo=apple&logoColor=white)](https://iina.io/)
[![macOS](https://img.shields.io/badge/macOS-12%2B-000000?style=for-the-badge&logo=apple&logoColor=white)](https://www.apple.com/macos/)
[![License: GPL v3](https://img.shields.io/badge/License-GPLv3-blue?style=for-the-badge&logo=gnu&logoColor=white)](https://github.com/janwee-sha/SubTandem/blob/main/LICENSE)

[English](../../README.md) · [简体中文](README.zh-Hans.md) · [繁體中文](README.zh-Hant.md) · **한국어** · [日本語](README.ja.md) · [Русский](README.ru.md) · [العربية](README.ar.md) · [Français](README.fr.md)

</div>

---

SubTandem는 [IINA](https://iina.io/)에서 현재 선택한 로컬 영상의 내장 텍스트 자막 또는 외부 SRT/ASS 자막을 번역해 독립 오버레이에 직접 표시합니다. 재생 위치 가까이만 제한된 묶음으로 번역하며, 지연되거나 실패해도 원본 자막 선택과 영상 재생은 계속됩니다.

## 🎬 사용 모습

SubTandem는 원본 자막을 그대로 유지하면서 선택한 위치에 번역 자막을 별도로 표시합니다.

<div align="center">

![IINA에서 일본어와 영어 이중 언어 자막을 표시하는 SubTandem](assets/real-time-bilingual-subtitle-ko.webp)

</div>

## ✨ 주요 기능

- **실시간 이중 언어 자막:** 원본 자막은 IINA에서 그대로 유지하고 SubTandem이 다른 자막 트랙을 차지하지 않은 채 선택한 세로 위치에 번역문을 가로 중앙 정렬로 표시합니다.
- **내장 및 외부 텍스트 자막:** 로컬 Matroska SubRip/ASS/SSA, MOV/MP4 `mov_text`, 외부 SRT/ASS를 지원합니다. 추출 기능이 포함되어 외부 `ffmpeg`나 `ffprobe`가 필요하지 않습니다.
- **번역 서비스 선택:** OpenAI, Claude, DeepSeek 또는 Ollama를 사용할 수 있습니다. OpenAI나 Claude와 호환되는 서비스에도 연결할 수 있습니다.
- **재생 우선 동작:** 번역 작업 때문에 영상이 일시 정지되거나 원본 자막이 숨겨지지 않습니다.
- **제한된 요청:** 재생 위치 주변의 자막만 번역하고 플레이어 창마다 동시 작업을 제한하며, 성공한 결과는 현재 영상 세션에만 캐시합니다.
- **번역 스타일 저장:** **자막**에서 서체, 크기, 굵게와 이탤릭체, 글자색, 외곽선, 배경을 설정할 수 있습니다. 색상 프리셋과 macOS 색상 선택기는 투명도를 지원하며, 스타일 설정은 다음에도 사용할 수 있도록 저장됩니다.
- **여러 프로필:** 서비스와 모델별 설정을 저장하고, 목록에서 바로 편집하고 테스트하며, 활성 프로필을 전환할 수 있습니다. 활성화한 선택은 모든 플레이어 창에 적용되며 IINA를 재시작해도 유지됩니다.
- **네트워크 경로:** 프로필마다 직접 연결 또는 시스템 프록시 설정 사용을 선택하여 모델 목록 새로 고침, 연결 테스트, 번역 요청 시 서비스에 연결하는 방식을 정할 수 있습니다. 직접 연결은 시스템 프록시를 우회하며, 새 프로필은 기본적으로 시스템 프록시 설정을 사용합니다.
- **IINA와 같은 인터페이스 언어:** IINA 1.5.0 이상에서는 SubTandem이 IINA의 인터페이스 언어를 자동으로 따르며, IINA 1.5.0에 포함된 31개 언어 및 지역별 변형을 모두 지원합니다. 컨트롤, 상태와 오류 메시지, 접근성 문구, 플러그인 설명, 서체 및 색상 선택기에 적용됩니다. 시스템에서 제공하는 선택기 문구는 macOS에서 사용 가능한 언어로 표시될 수 있습니다.

## ✅ 요구 사항

- macOS 12 이상
- 비어 있지 않은 API 키를 저장하거나 사용하려면 Secure Enclave가 있는 Mac이 필요합니다. API 키가 필요 없는 서비스는 계속 사용할 수 있습니다.
- IINA 1.4.0 이상. 인터페이스 언어를 자동으로 따르려면 IINA 1.5.0 이상이 필요합니다.
- 지원되는 로컬 내장 텍스트 자막 또는 읽을 수 있는 외부 SRT/ASS/SSA 자막
- 사용할 수 있는 모델이 있는 OpenAI, Claude, DeepSeek 또는 Ollama 서비스. 서비스별 설정 방법은 아래를 참조하세요.

SubTandem는 번역 모델을 다운로드하거나 실행하지 않습니다.

## 🚀 설치

아래 단계와 스크린샷은 IINA 1.5.0 이상의 영어 인터페이스를 기준으로 합니다. **Settings → Plugins**를 열고 **Get Plugins…** 또는 **Install Local Package…**를 선택합니다.

<div align="center">

![Get Plugins와 Install Local Package 버튼이 표시된 IINA 플러그인 관리 화면](assets/plugin-manager.webp)

</div>

### Get Plugins

**Get Plugins…**를 클릭한 뒤 다음 중 한 가지 방법으로 설치합니다.

- **저장소 이름 입력:** 상단의 `owner/repo` 입력란에 `janwee-sha/SubTandem`을 입력하고 옆의 **Install**을 클릭합니다.
- **커뮤니티 플러그인 목록에서 선택:** 목록에서 **SubTandem**을 선택하고 오른쪽 세부 정보 영역의 **Install**을 클릭합니다.

<div align="center">

![owner/repo 입력란과 SubTandem이 선택된 커뮤니티 플러그인 목록이 있는 IINA Get Plugins 대화상자](assets/get-plugins.webp)

</div>

설치가 완료되면 **Done**을 클릭하여 플러그인 관리 화면으로 돌아갑니다.

### Install Local Package

1. [Releases](https://github.com/janwee-sha/SubTandem/releases) 페이지에서 최신 `SubTandem-X.Y.Z.iinaplgz` 패키지를 다운로드합니다.
2. **Settings → Plugins**로 돌아가 **Install Local Package…**를 클릭합니다.
3. 다운로드한 `.iinaplgz` 파일을 선택하고 설치를 확인합니다.

어느 방법을 사용하든 플러그인 권한 요청이 표시되면 승인합니다. 설치 후 SubTandem 옆의 스위치가 켜져 있는지 확인하고 IINA를 다시 시작합니다. 이후 영상을 재생하고 IINA 사이드바를 연 뒤 **SubTandem** 탭을 선택합니다.

## 🌍 빠른 시작

SubTandem은 IINA의 앱 언어를 따릅니다. 언어를 바꾼 뒤에는 IINA를 다시 시작하세요. 이전 버전의 IINA, 지원하지 않는 언어, 언어 정보를 읽을 수 없는 경우나 번역이 누락된 문구에는 영어를 사용합니다. 별도의 플러그인 언어 설정은 없습니다. 아래는 한국어 컨트롤 이름을 사용하며, 실제 이름은 IINA 언어에 따라 달라집니다.

1. 로컬 영상을 열고 지원되는 내장 텍스트 자막 또는 외부 SRT/ASS를 IINA 주 자막으로 선택합니다.
2. **자막**에서 정확한 대상 언어를 선택합니다. 선택한 번역 Provider가 번역 요청 안에서 cue별 원본 언어를 이해하므로 원본 언어를 직접 확인할 필요가 없습니다.
3. **번역 서비스**에서 **새 프로필**을 선택해 OpenAI, Claude, DeepSeek 또는 Ollama profile을 만듭니다. 새 초안은 **시스템 프록시 설정 사용**이 기본값입니다. 인증이 필요하면 API 키를 입력한 뒤 모델 목록을 수동으로 새로 고칩니다.
4. 왼쪽 아래의 **테스트**로 현재 초안을 저장하지 않고 검사한 뒤 오른쪽 아래의 **저장**으로 저장하고 독립 스위치를 켭니다. 테스트의 고정 probe는 과금될 수 있지만 재생 중 자막을 보내거나 입력한 key를 저장하거나 profile을 활성화하지 않습니다.
5. **번역**을 켭니다. 원본 자막은 IINA에서 계속 표시되고 번역된 cue는 SubTandem 오버레이에 나타납니다. **자막**의 **위치**로 오버레이를 위쪽(`0`)에서 아래쪽(`100`)까지 옮길 수 있습니다.
6. **서체**, **외곽선**, **배경색** 그룹에서 8개 텍스트 스타일 값을 선택합니다. 색상 프리셋은 즉시 저장되며, **색상 보기…**는 macOS 색상 패널을 엽니다. 변경하지 않고 닫으면 이전 값을 유지합니다.

Profile 요약을 펼치면 바로 편집할 수 있습니다. 작업 행은 왼쪽에 **테스트**, 오른쪽에 **취소**, **삭제**, **저장** 순서로 표시되며 새 초안에는 삭제가 없습니다. 현재 값을 테스트하고 저장한 뒤 새 revision을 활성화하세요.

## ⚙️ 번역 서비스

### OpenAI

- 기본 API 기본 주소는 `https://api.openai.com`입니다. OpenAI 공식 서비스를 사용할 때는 **API 키**를 입력하고 계정에서 사용할 수 있는 모델을 선택하세요.
- 모델 목록을 새로 고쳐 모델을 선택하거나 정확한 **모델 ID**를 입력하세요.
- OpenAI 호환 서비스를 사용할 때는 **API 기본 주소**를 해당 서비스의 API 기본 주소로 변경하세요. 사이드바에 번역 요청 URL을 표시합니다. 서비스에 API 키가 필요하지 않다면 **API 키**를 비워 두세요.

### Claude

- 기본 API 기본 주소는 `https://api.anthropic.com`입니다. Claude 공식 서비스를 사용할 때는 Anthropic **API 키**를 입력하고 계정에서 사용할 수 있는 모델을 선택하세요.
- 모델 목록을 새로 고쳐 모델을 선택하거나 정확한 **모델 ID**를 입력하세요.
- Claude 호환 서비스를 사용할 때는 **API 기본 주소**를 해당 서비스의 API 기본 주소로 변경하세요. 서비스에 API 키가 필요하지 않다면 **API 키**를 비워 두세요. 키 없이도 모델 목록을 새로 고치고 profile을 테스트, 저장, 활성화할 수 있습니다.

### DeepSeek

- 기본 API 기본 주소는 `https://api.deepseek.com`입니다. DeepSeek 공식 서비스를 사용할 때는 **API 키**를 입력하고 계정에서 사용할 수 있는 모델을 선택하세요.
- 모델 목록을 새로 고쳐 모델을 선택하거나 정확한 **모델 ID**를 입력하세요. SubTandem는 DeepSeek 모델을 자동으로 선택하지 않습니다.
- 다른 호환 API 기본 주소를 사용하는 서비스라면 **API 기본 주소**를 변경하세요.

### Ollama

- 기본 서버 주소는 `http://127.0.0.1:11434`이며 사용 중인 컴퓨터에서 실행 중인 Ollama에 연결합니다. 먼저 Ollama를 실행하고 호환 모델을 설치하세요.
- 모델 목록을 새로 고쳐 설치된 모델을 선택하거나 정확한 **모델 ID**를 입력하세요.
- 원격 Ollama 서버를 사용하려면 **API 기본 주소**를 해당 서버 주소로 변경하세요. 서버에서 요구할 때만 **API 키**를 입력합니다. **테스트**는 연결, 모델, 구조화 출력 지원을 확인합니다.

새 profile은 기본적으로 **시스템 프록시 설정 사용**을 사용합니다. **네트워크 경로**는 모델 새로 고침, 연결 테스트, 번역에 적용됩니다. 시스템 프록시를 거치지 않으려면 **직접 연결**을 선택하세요. 기존 profile은 저장된 경로를 유지하며, 현재 초안에서 선택한 경로도 서비스를 바꿨다가 돌아오면 유지됩니다.

## 🔒 개인정보, 자격 증명 및 비용

- SubTandem는 명시적으로 선택한 profile에만 재생 위치 주변의 자막 텍스트, 정확한 대상 언어, 불투명한 cue ID, 소량의 인접 문맥을 보내며, 동영상 제목이 있으면 함께 보냅니다. Provider는 같은 번역 요청 안에서 원본 언어를 이해합니다. 영상이나 오디오 내용은 보내지 않습니다.
- 자막 번역을 요청할 때마다 IINA에 표시되는 제목을 사용합니다. 제목을 가져올 수 없으면 로컬 파일 이름에서 마지막 확장자를 뺀 값을 사용합니다. IINA 디버그 로그를 켜면 OpenAI와 Ollama의 자막 원문과 번역문을 비교하는 로그에 해당 번역에 사용한 제목이 표시됩니다.
- `video-overlay` 권한은 현재 번역을 로컬 비대화형 Overlay에 표시하는 데만 사용됩니다. Overlay는 입력이나 영상 위 드래그를 받지 않고 네트워크 또는 WebView 저장소를 사용하지 않으며 재생 세션과 함께 지워집니다.
- API 키는 profile 설정 및 하드웨어에 연결된 복구 자료와 함께 플러그인 전용 `credentials.json`에 인증된 암호문으로 저장됩니다. Secure Enclave가 암호화 키를 보호합니다. 필요한 하드웨어 보호를 사용할 수 없으면 비어 있지 않은 API 키 저장과 저장된 API 키 사용이 실패합니다. 빈 API 키와 명시적 삭제는 가능합니다. API 키는 IINA preferences, 로그, 진단 또는 설치 패키지에 기록되지 않습니다. 같은 Mac과 사용자 계정에서 시스템 키가 유효하면 새로 저장한 API 키는 IINA 재시작, Mac 재시작 후 로그인, 이후 플러그인 업그레이드 뒤에도 사용할 수 있습니다. 추가 승인, 마스터 암호 또는 생체 인증이 필요하지 않습니다.
- Profile을 열면 저장된 API 키를 편집할 수 있습니다. 처음에는 가려지며 **API 키 표시**는 현재 서랍에서만 값을 표시합니다. **저장**은 현재 입력으로 교체하고 빈 입력을 저장하면 삭제합니다. 읽기에 실패하면 편집 가능한 빈 필드가 표시되며 저장된 데이터는 바뀌지 않습니다. **취소**는 편집을 버립니다.
- 이전 평문 형식에서 업그레이드하면 profile 설정과 유효한 활성 선택은 유지되지만 저장된 API 키는 지워집니다. 필요할 때 다시 입력하세요. SubTandem은 관리하는 복사본을 정리하지만 APFS/Time Machine 스냅샷, 오프라인 복사본 및 다른 백업에는 이전 API 키가 남을 수 있습니다. 서비스에서 이전 API 키를 교체하세요.
- 복구 자료가 포함된 전체 `credentials.json`을 백업하세요. 복구하려면 원래 장치와 사용자, 유효한 시스템 키 환경이 필요하며 이 조건에서도 성공을 보장하지 않습니다. 다른 장치나 사용자는 저장된 API 키를 복구할 수 없습니다. 각 profile에 다시 입력하세요.
- 번역 결과는 현재 영상 세션에만 캐시되며 영상 변경, 재생 종료 또는 창 닫기 시 삭제됩니다.
- 짧은 트랙, 원본 언어를 알 수 없는 텍스트, 정확한 대상 언어와 이미 같은 텍스트도 선택한 Provider로 전송되어 비용이 발생할 수 있습니다. Provider 자체 정책이 적용되며 묶음 처리와 세션 캐시는 호출 횟수를 줄이지만 최대 비용을 보장하지 않습니다.

## 📌 현재 지원 범위

SubTandem는 오디오 전사, 이미지 기반 자막 OCR/추출, 원격 미디어 내장 자막 추출, 전체 영상 사전 번역, 내보내기, 클라우드 동기화, 영구 캐시를 제공하지 않습니다. 임시 추출 데이터는 분석, 취소, 시간 초과 또는 종료 후 삭제됩니다.

## 🛠️ 문제 해결

- **지원되는 텍스트 자막 선택:** 로컬 내장 SubRip/ASS/SSA/`mov_text` 또는 외부 SRT/ASS를 주 자막으로 선택하세요. 이미지 기반 및 원격 내장 자막은 지원하지 않으며, 상태 안내에 따라 다시 선택하거나 준비 실패 후 재시도하세요.
- **번역 실패:** 세션에 표시되는 구체적인 조치를 따르세요. 원인에 따라 profile을 테스트하고 API 기본 주소, 정확한 모델 ID, API 키, 네트워크 경로, 계정 한도 또는 Ollama 프로세스를 확인하세요. 재생과 원본 자막은 정상적으로 계속됩니다.
- **시작 후 빈 profile 목록:** 저장된 설정을 불러오지 못해도 **새 프로필**은 사용할 수 있습니다. 손상된 설정은 초기화될 수 있으므로 새 profile을 만들고 저장하여 계속 사용하세요. 일시적인 접근 문제는 유효한 저장된 profile을 덮어쓰지 않으며, 접근이 복구되면 다시 나타날 수 있습니다. 저장에 실패해도 초안은 재시도를 위해 유지됩니다. 하나의 API 키 읽기 실패는 목록을 초기화하지 않습니다.
- **자격 증명을 저장할 수 없음:** 불완전한 개발 사본 대신 Release 패키지를 설치하고 플러그인 데이터 디렉터리가 쓰기 가능한지 확인한 뒤 IINA를 완전히 종료하고 다시 시작하세요.
- **번역문이 표시되지 않음:** 대상 profile 스위치와 **번역**이 모두 켜져 있고 재생 위치가 번역된 cue의 시간 범위 안에 있는지 확인하세요.
- **네트워크 또는 프록시 문제:** 새 profile은 시스템 프록시 설정을 사용합니다. 시스템 프록시 설정을 확인하거나 해당 profile에서 **직접 연결**을 선택하고 저장, 테스트한 뒤 새 revision을 활성화하세요.

## ☕ SubTandem 후원하기

SubTandem가 도움이 되었다면 [Afdian](https://www.ifdian.net/item/ea1ff37a97ed11f19a9f52540025c377?utm_source=copylink&utm_medium=link) 또는 [Ko-fi](https://ko-fi.com/ianhsia)에서 자발적으로 제작자에게 커피 한 잔을 사 주세요.
