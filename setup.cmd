@echo off
chcp 65001 > nul
title LLM App - ワンクリックセットアップ
color 0A

echo.
echo ======================================================
echo Desktop LLM Chat App - ワンクリックセットアップ
echo ======================================================
echo.

echo システム要件をチェック中...
echo.

:: Node.js インストール確認
echo Node.js をチェック中...
where node >nul 2>&1
if %errorLevel% neq 0 (
    echo [エラー] Node.js が見つかりません
    echo.
    echo Node.js をインストールしてください:
    echo https://nodejs.org/ja/download/
    echo.
    echo LTS版をダウンロード・インストールしてから再実行してください
    pause
    exit /b 1
) else (
    node --version > temp_version.txt 2>&1
    set /p NODE_VERSION=<temp_version.txt
    del temp_version.txt
    echo [OK] Node.js %NODE_VERSION% が見つかりました
)

:: Python インストール確認
echo Python をチェック中...
where python >nul 2>&1
if %errorLevel% neq 0 (
    echo [エラー] Python が見つかりません
    echo.
    echo Python をインストールしてください:
    echo https://www.python.org/downloads/
    echo.
    echo インストール時の注意:
    echo - "Add Python to PATH" にチェック
    echo - "pip" も一緒にインストール
    echo.
    pause
    exit /b 1
) else (
    python --version > temp_version.txt 2>&1
    set /p PYTHON_VERSION=<temp_version.txt
    del temp_version.txt
    echo [OK] %PYTHON_VERSION% が見つかりました
)

:: pip 確認
echo pip をチェック中...
pip --version >nul 2>&1
if %errorLevel% neq 0 (
    echo [エラー] pip が見つかりません
    echo Python の再インストールが必要かもしれません
    pause
    exit /b 1
) else (
    echo [OK] pip が利用可能です
)

echo.
echo [OK] システム要件: 全て満たしています
echo.

:: Git 確認（オプション）
where git >nul 2>&1
if %errorLevel% neq 0 (
    echo [情報] Git がインストールされていません（オプション）
) else (
    echo [OK] Git が利用可能です
)

echo.
echo ======================================================
echo プロジェクトセットアップを開始します
echo ======================================================
echo.

:: プロジェクトセットアップ
echo プロジェクト構造を作成中...
if not exist "scripts\setup.js" (
    echo [エラー] scripts\setup.js が見つかりません
    echo このファイルをllm-app-templateフォルダに配置してください
    pause
    exit /b 1
)

call npm run setup
if %errorLevel% neq 0 (
    echo [エラー] プロジェクトセットアップに失敗しました
    echo.
    echo トラブルシューティング:
    echo 1. インターネット接続を確認
    echo 2. npm install を手動実行
    echo 3. scripts\setup.js の存在確認
    pause
    exit /b 1
)

echo.
echo [OK] プロジェクトセットアップ完了
echo.

:: Python 依存関係インストール
echo Python パッケージをインストール中...
if not exist "ai\requirements.txt" (
    echo [エラー] ai\requirements.txt が見つかりません
    pause
    exit /b 1
)

cd ai
pip install -r requirements.txt
if %errorLevel% neq 0 (
    echo [エラー] Python パッケージのインストールに失敗しました
    echo.
    echo 手動で試してください:
    echo cd ai
    echo py -m pip install -r requirements.txt
    cd ..
    pause
    exit /b 1
)
cd ..

echo.
echo [OK] Python パッケージインストール完了
echo.

:: セットアップ完了メッセージ
echo ======================================================
echo セットアップ完了！
echo ======================================================
echo.
echo 作成されたもの:
echo - ui/       : Electron フロントエンド
echo - ai/       : Python AIバックエンド  
echo - resources/: モデル・リソース
echo - scripts/  : 開発用スクリプト
echo.
echo アプリケーションを起動しますか？
echo.
choice /c YN /m "起動する(Y) / 後で起動(N)"

if %errorLevel% equ 1 (
    echo.
    echo アプリケーション起動中...
    echo.
    echo 起動シーケンス:
    echo 1. Python AI バックエンド起動中...
    echo 2. Electron UI 起動中...
    echo 3. ウィンドウが開くまでお待ちください
    echo.
    echo 使用方法:
    echo - メッセージを入力してEnterキー
    echo - AIが自動で応答します
    echo - ウィンドウを閉じるとアプリ終了
    echo.
    echo もしウィンドウが開かない場合:
    echo Ctrl+C で一度終了後、npm run dev で再起動
    echo.
    
    call npm run dev
) else (
    echo.
    echo 手動起動方法:
    echo npm run dev
    echo.
    echo プロジェクトフォルダ: %CD%
)

echo.
echo ======================================================
echo セットアップ完了！お疲れさまでした！
echo ======================================================
echo.
echo 参考情報:
echo README.md   - 詳細な使用方法
echo ui/         - UIカスタマイズ 
echo ai/app.py   - AI機能拡張
echo.
echo 次のステップ:
echo - 本格LLMモデルの追加
echo - カスタマイズとテーマ変更
echo - 新機能の追加
echo.

pause