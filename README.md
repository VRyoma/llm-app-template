# 🤖 Desktop LLM Chat App Template

**ワンコマンドで完全なデスクトップAIチャットアプリを構築**

Electron + Node.js + Python + FastAPI の4層アーキテクチャによる、モダンでスケーラブルなLLMアプリテンプレートです。

## ✨ 特徴

- 🎨 **美しいElectron UI** - モダンなチャットインターフェース・履歴管理・エクスポート機能
- 🤖 **本格LLM統合** - llama.cpp + 実際のAIモデル対応
- 🔄 **自動フォールバック** - モデルなしでも動作（モック→本格LLMへ段階的移行）
- ⚡ **リアルタイム通信** - IPC + REST API
- 🔧 **拡張可能** - 複数モデル対応・カスタマイズ容易
- 📦 **ワンコマンドセットアップ** - 依存関係自動インストール

## 🚀 クイックスタート

### 📋 必要な環境
- Node.js 16+ 
- Python 3.8+

### 🏃‍♂️ 3分で起動

```bash
# 1. テンプレートをクローン
git clone https://github.com/vryoma/llm-app-template.git
cd llm-app-template

# 2. 自動セットアップ実行
npm run setup

# 3. Python依存関係をインストール
cd ai && pip install -r requirements.txt && cd ..

# 4. LLMモデルをダウンロード（推奨）
node scripts/download-models.js tinyllama  # 軽量版(669MB)

# 5. アプリ起動
npm run dev
```

> **💡 初回tip**: モデルなしでも動作確認可能です（モックモード）。後からモデルを追加すれば本格LLMに自動切り替わります。

## 📁 プロジェクト構造

```
your-llm-app/
├── ui/                         # Electron フロントエンド
│   ├── main.js                # メインプロセス（IPC通信）
│   ├── src/
│   │   ├── index.html         # チャット UI（履歴・エクスポート対応）
│   │   ├── renderer.js        # レンダラープロセス
│   │   └── styles.css         # レスポンシブデザイン
│   └── package.json           # Electron設定・ビルド設定
├── ai/                         # Python AI バックエンド
│   ├── app.py                 # FastAPI + LLMManager完全統合
│   └── requirements.txt       # 最適化された依存関係
├── scripts/
│   ├── setup.js              # 完全版自動セットアップ
│   ├── dev.js                # 改良された開発サーバー
│   └── download-models.js    # 自動モデルダウンローダー
├── resources/
│   ├── models/               # .gguf LLMモデルファイル
│   ├── llama-cpp/           # llama-server バイナリ
│   └── ai-dist/             # Python配布用
└── dist/                      # ビルド出力
```

## 🎮 使用方法

1. **アプリ起動**: `npm run dev`
2. **Electronウィンドウが開く**
3. **メッセージを入力してチャット開始**
4. **リアルタイムAI応答**
5. **📁 エクスポート機能で会話保存**

## 🦙 本格LLM追加

### 🚀 自動モデルダウンロード

```bash
# 軽量モデル（初心者向け・669MB）
node scripts/download-models.js tinyllama

# 高性能モデル（推奨・4.08GB）
node scripts/download-models.js llama2
```

### ⚙️ llama.cpp バイナリ設置

1. **[llama.cpp Releases](https://github.com/ggerganov/llama.cpp/releases)** にアクセス
2. **お使いのOS用バイナリをダウンロード**
3. **`llama-server`（または`llama-server.exe`）を抽出**
4. **`resources/llama-cpp/`に配置**

### 🔧 動作確認

```bash
# システム状況確認
curl http://localhost:5000/health

# 実際のチャットテスト
curl -X POST http://localhost:5000/chat \
  -H "Content-Type: application/json" \
  -d '{"message": "こんにちは！", "max_tokens": 100}'
```

## 🔧 カスタマイズ

### UI変更
- `ui/src/styles.css` - デザイン・テーマ変更
- `ui/src/index.html` - レイアウト・機能追加

### AI機能拡張
- `ai/app.py` - 新しいAPIエンドポイント追加
- モデル切り替え、会話履歴、ファイル添付など

### 機能追加例
- 🗂️ ファイル添付機能
- 💾 会話履歴保存
- ⚙️ 設定画面
- 🎨 テーマ切り替え
- 🔌 プラグインシステム

## 🏗️ アーキテクチャ

```mermaid
graph TD
    A[Electron UI<br/>フロントエンド] <-->|IPC通信| B[Node.js<br/>メインプロセス]
    B -->|HTTP POST<br/>/chat| C[Python FastAPI<br/>AIバックエンド]
    C -->|spawn/HTTP| D[llama.cpp<br/>推論エンジン]
    
    A -.->|表示| E[チャットUI<br/>renderer.js]
    B -.->|管理| F[プロセス管理<br/>起動・終了]
    C -.->|処理| G[AI応答生成<br/>データ変換]
    D -.->|実行| H[LLM推論<br/>テキスト生成]

    classDef ui fill:#e1f5fe
    classDef node fill:#f3e5f5
    classDef python fill:#e8f5e8
    classDef llm fill:#fff3e0
    
    class A,E ui
    class B,F node
    class C,G python
    class D,H llm
```

### データフロー

```mermaid
sequenceDiagram
    participant U as ユーザー
    participant E as Electron UI
    participant N as Node.js
    participant P as Python FastAPI
    participant L as llama.cpp

    U->>E: メッセージ入力
    E->>N: IPC送信
    N->>P: HTTP POST /chat
    P->>L: 推論リクエスト
    L-->>P: 生成テキスト
    P-->>N: JSON応答
    N-->>E: IPC応答
    E-->>U: チャット表示
```

## 🛠️ 開発コマンド

```bash
npm run setup        # プロジェクト初期化
npm run dev          # 開発サーバー起動
npm run download     # モデルダウンローダー起動
npm run ui:dev       # UI のみ起動
npm run ai:dev       # AI バックエンドのみ起動
npm run build        # プロダクションビルド
```

## 🚨 トラブルシューティング

### ❌ よくある問題と解決法

#### **"モデルファイルが見つかりません"**
```bash
# 解決法: 自動ダウンロード
node scripts/download-models.js tinyllama

# または手動ダウンロード
wget -P resources/models/ https://huggingface.co/TinyLlama/TinyLlama-1.1B-Chat-v1.0-GGUF/resolve/main/tinyllama-1.1b-chat-v1.0.q4_k_m.gguf
```

#### **"llama-serverが見つかりません"**
```bash
# 解決法: 公式リリースからダウンロード
# https://github.com/ggerganov/llama.cpp/releases
# -> llama-server を resources/llama-cpp/ に配置

# 実行権限付与（Linux/Mac）
chmod +x resources/llama-cpp/llama-server
```

#### **"推論が遅い・メモリ不足"**
```python
# 軽量モデルに変更
node scripts/download-models.js tinyllama  # 669MBの軽量版

# またはai/app.pyで設定調整
"-c", "1024",        # コンテキスト長削減（2048→1024）
"--threads", "2",    # スレッド数削減（4→2）
```

## 📦 配布

```bash
# Electron アプリビルド
cd ui && npm run build

# Python バックエンドをバイナリ化
cd ai
pip install pyinstaller
pyinstaller --onefile app.py

# オールインワンパッケージ
npm run build:all
```

## 🤝 コントリビューション

1. Fork this repository
2. Create your feature branch
3. Commit your changes
4. Push to the branch
5. Create a Pull Request

## 📄 ライセンス

MIT License - 自由に使用・改変・配布できます

## 🙏 謝辞

- [Electron](https://www.electronjs.org/)
- [FastAPI](https://fastapi.tiangolo.com/)
- [llama.cpp](https://github.com/ggerganov/llama.cpp)

---

**Happy Coding! 🎉**