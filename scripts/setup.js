const fs = require('fs').promises;
const path = require('path');
const { execSync } = require('child_process');

// === テンプレート関数群（完全版） ===

function getUIMainTemplate() {
  return `const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const axios = require('axios');

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    },
    show: true,
    center: true,
    icon: path.join(__dirname, 'assets', 'icon.png')
  });

  mainWindow.loadFile('src/index.html');
  
  // 開発中はDevToolsを開く
  if (process.env.NODE_ENV === 'development') {
    mainWindow.webContents.openDevTools();
  }
}

// UI <-> AI 通信ハンドラー
ipcMain.handle('send-to-ai', async (event, message, options = {}) => {
  try {
    const payload = {
      message: message,
      context: options.context || "",
      max_tokens: options.max_tokens || 256,
      temperature: options.temperature || 0.7,
      system_prompt: options.system_prompt || "あなたは親切で知識豊富なAIアシスタントです。"
    };
    
    const response = await axios.post('http://127.0.0.1:5000/chat', payload, {
      timeout: 60000  // 60秒タイムアウト
    });
    
    return response.data;
  } catch (error) {
    console.error('AI通信エラー:', error.message);
    return { 
      error: 'AI バックエンドとの通信に失敗しました',
      details: error.message,
      status: 'connection_error'
    };
  }
});

// システム情報取得
ipcMain.handle('get-system-info', async () => {
  try {
    const response = await axios.get('http://127.0.0.1:5000/');
    return response.data;
  } catch (error) {
    return { error: error.message };
  }
});

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});`;
}

function getRendererTemplate() {
  return `const { ipcRenderer } = require('electron');

class ChatUI {
    constructor() {
        this.messagesContainer = document.getElementById('messages');
        this.messageInput = document.getElementById('message-input');
        this.sendButton = document.getElementById('send-button');
        this.statusEl = document.getElementById('status');
        this.modelInfoEl = document.getElementById('model-info');
        
        this.chatHistory = [];
        
        this.setupEventListeners();
        this.initializeApp();
    }
    
    async initializeApp() {
        this.updateStatus('初期化中...', 'processing');
        
        // システム情報取得
        const systemInfo = await ipcRenderer.invoke('get-system-info');
        
        if (systemInfo.error) {
            this.updateStatus('AI バックエンドに接続できません', 'error');
            this.addWelcomeMessage(false);
        } else {
            this.updateStatus('準備完了', 'success');
            this.updateModelInfo(systemInfo);
            this.addWelcomeMessage(true);
        }
    }
    
    setupEventListeners() {
        this.sendButton.addEventListener('click', () => this.sendMessage());
        this.messageInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                this.sendMessage();
            }
        });
        
        // 設定パネルのイベント
        document.getElementById('clear-chat')?.addEventListener('click', () => this.clearChat());
        document.getElementById('export-chat')?.addEventListener('click', () => this.exportChat());
    }
    
    updateStatus(message, type = 'info') {
        if (this.statusEl) {
            this.statusEl.textContent = message;
            this.statusEl.className = \`status \${type}\`;
        }
    }
    
    updateModelInfo(systemInfo) {
        if (this.modelInfoEl && systemInfo.model_info) {
            const modelName = systemInfo.model_info.model_desc || 'Unknown Model';
            this.modelInfoEl.textContent = \`モデル: \${modelName}\`;
        }
    }
    
    addWelcomeMessage(aiReady = true) {
        if (aiReady) {
            this.appendMessage('assistant', '👋 こんにちは！Local LLMチャットへようこそ。\\n\\n🤖 実際のAIモデルが動作しています。何でも聞いてください！', false);
        } else {
            this.appendMessage('assistant', '⚠️ AI バックエンドに接続できません。\\n\\n🔧 トラブルシューティング:\\n1. \`cd ai && python app.py\` でバックエンドを起動\\n2. モデルファイルが \`resources/models/\` にあることを確認\\n3. llama-server バイナリが \`resources/llama-cpp/\` にあることを確認', false);
        }
    }
    
    async sendMessage() {
        const message = this.messageInput.value.trim();
        if (!message) return;
        
        this.appendMessage('user', message, false);
        this.chatHistory.push({ role: 'user', content: message });
        this.messageInput.value = '';
        this.updateStatus('AI処理中...', 'processing');
        
        const thinkingId = this.appendMessage('assistant', '🤔 考え中...', true);
        
        try {
            // コンテキストを含めて送信
            const context = this.buildContext();
            const options = {
                context: context,
                max_tokens: 256,
                temperature: 0.7
            };
            
            const response = await ipcRenderer.invoke('send-to-ai', message, options);
            this.removeMessage(thinkingId);
            
            if (response.error) {
                this.appendMessage('assistant', \`❌ エラー: \${response.error}\`, false);
                this.updateStatus(\`エラー: \${response.status || 'unknown'}\`, 'error');
            } else {
                this.appendMessage('assistant', response.response, false);
                this.chatHistory.push({ role: 'assistant', content: response.response });
                
                // ステータス更新
                const modelInfo = response.model ? \` (モデル: \${response.model})\` : '';
                const tokenInfo = response.tokens_used ? \` | \${response.tokens_used}トークン\` : '';
                const timeInfo = response.processing_time ? \` | \${response.processing_time.toFixed(2)}秒\` : '';
                
                this.updateStatus(\`準備完了\${modelInfo}\${tokenInfo}\${timeInfo}\`, 'success');
            }
        } catch (error) {
            this.removeMessage(thinkingId);
            this.appendMessage('assistant', \`❌ 通信エラー: \${error.message}\`, false);
            this.updateStatus('通信エラー', 'error');
        }
    }
    
    buildContext() {
        // 直近の会話履歴を含める（最大1000文字）
        const recentHistory = this.chatHistory.slice(-6); // 最新6メッセージ
        return recentHistory.map(msg => \`\${msg.role}: \${msg.content}\`).join('\\n');
    }
    
    appendMessage(role, content, temporary = false) {
        const messageDiv = document.createElement('div');
        const id = \`msg-\${Date.now()}-\${Math.random().toString(36).substr(2, 9)}\`;
        messageDiv.id = id;
        messageDiv.className = \`message \${role}-message\`;
        
        const avatar = document.createElement('div');
        avatar.className = 'avatar';
        avatar.textContent = role === 'user' ? '👤' : '🤖';
        
        const contentDiv = document.createElement('div');
        contentDiv.className = 'message-content';
        contentDiv.innerHTML = this.formatMessage(content);
        
        const timestamp = document.createElement('div');
        timestamp.className = 'timestamp';
        timestamp.textContent = new Date().toLocaleTimeString();
        
        messageDiv.appendChild(avatar);
        messageDiv.appendChild(contentDiv);
        messageDiv.appendChild(timestamp);
        
        this.messagesContainer.appendChild(messageDiv);
        this.messagesContainer.scrollTop = this.messagesContainer.scrollHeight;
        
        return temporary ? id : null;
    }
    
    formatMessage(content) {
        return content
            .replace(/\\n/g, '<br>')
            .replace(/\`([^\`]+)\`/g, '<code>$1</code>')
            .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    }
    
    removeMessage(id) {
        const element = document.getElementById(id);
        if (element) element.remove();
    }
    
    clearChat() {
        this.messagesContainer.innerHTML = '';
        this.chatHistory = [];
        this.addWelcomeMessage(true);
        this.updateStatus('チャットをクリアしました', 'success');
    }
    
    exportChat() {
        const chatData = {
            timestamp: new Date().toISOString(),
            messages: this.chatHistory
        };
        
        const dataStr = JSON.stringify(chatData, null, 2);
        const dataBlob = new Blob([dataStr], {type: 'application/json'});
        
        const link = document.createElement('a');
        link.href = URL.createObjectURL(dataBlob);
        link.download = \`chat-export-\${new Date().toISOString().split('T')[0]}.json\`;
        link.click();
        
        this.updateStatus('チャットをエクスポートしました', 'success');
    }
}

document.addEventListener('DOMContentLoaded', () => {
    new ChatUI();
});`;
}

function getHTMLTemplate() {
  return `<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>🤖 Local LLM Chat</title>
  <link rel="stylesheet" href="styles.css">
</head>
<body>
  <div id="app">
    <header>
      <div class="header-content">
        <h1>🤖 Local LLM Chat</h1>
        <div class="header-info">
          <div class="status" id="status">初期化中...</div>
          <div class="model-info" id="model-info">モデル: 確認中...</div>
        </div>
      </div>
    </header>
    
    <div id="chat-container">
      <div id="messages"></div>
      <div id="input-container">
        <input type="text" id="message-input" placeholder="メッセージを入力してください..." autofocus>
        <button id="send-button">送信</button>
      </div>
      
      <div id="controls">
        <button id="clear-chat" class="control-btn">🗑️ クリア</button>
        <button id="export-chat" class="control-btn">📁 エクスポート</button>
      </div>
    </div>
  </div>
  <script src="renderer.js"></script>
</body>
</html>`;
}

function getCSSTemplate() {
  return `* {
    margin: 0;
    padding: 0;
    box-sizing: border-box;
}

body {
    font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
    background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
    height: 100vh;
    overflow: hidden;
}

#app {
    height: 100vh;
    display: flex;
    flex-direction: column;
}

header {
    background: rgba(0,0,0,0.1);
    color: white;
    padding: 20px;
    border-bottom: 1px solid rgba(255,255,255,0.1);
}

.header-content {
    display: flex;
    justify-content: space-between;
    align-items: center;
    max-width: 800px;
    margin: 0 auto;
}

header h1 {
    text-shadow: 0 2px 4px rgba(0,0,0,0.3);
}

.header-info {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 5px;
}

.status {
    padding: 5px 15px;
    border-radius: 20px;
    font-size: 12px;
    display: inline-block;
}

.status.success {
    background: rgba(0,255,0,0.2);
    border: 1px solid rgba(0,255,0,0.3);
}

.status.error {
    background: rgba(255,0,0,0.2);
    border: 1px solid rgba(255,0,0,0.3);
}

.status.processing {
    background: rgba(255,255,0,0.2);
    border: 1px solid rgba(255,255,0,0.3);
    animation: pulse 1.5s infinite;
}

.model-info {
    font-size: 11px;
    opacity: 0.8;
}

#chat-container {
    flex: 1;
    display: flex;
    flex-direction: column;
    max-width: 800px;
    margin: 0 auto;
    width: 100%;
    padding: 0 20px;
}

#messages {
    flex: 1;
    overflow-y: auto;
    padding: 20px;
    display: flex;
    flex-direction: column;
    gap: 15px;
}

.message {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    animation: slideIn 0.3s ease-out;
    position: relative;
}

.user-message {
    flex-direction: row-reverse;
}

.avatar {
    width: 40px;
    height: 40px;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(255,255,255,0.2);
    font-size: 20px;
    flex-shrink: 0;
}

.message-content {
    background: rgba(255,255,255,0.9);
    padding: 12px 16px;
    border-radius: 18px;
    max-width: 70%;
    line-height: 1.4;
    box-shadow: 0 2px 8px rgba(0,0,0,0.1);
    position: relative;
}

.user-message .message-content {
    background: #007AFF;
    color: white;
}

.message-content code {
    background: rgba(0,0,0,0.1);
    padding: 2px 6px;
    border-radius: 4px;
    font-family: 'Monaco', 'Consolas', monospace;
}

.user-message .message-content code {
    background: rgba(255,255,255,0.2);
}

.timestamp {
    position: absolute;
    bottom: -18px;
    right: 0;
    font-size: 10px;
    color: rgba(255,255,255,0.6);
}

.user-message .timestamp {
    right: auto;
    left: 0;
}

#input-container {
    display: flex;
    gap: 10px;
    padding: 20px;
    background: rgba(255,255,255,0.1);
    border-radius: 25px;
    margin-bottom: 10px;
}

#message-input {
    flex: 1;
    padding: 12px 20px;
    border: none;
    border-radius: 25px;
    outline: none;
    font-size: 16px;
    background: rgba(255,255,255,0.9);
}

#send-button {
    padding: 12px 24px;
    background: #007AFF;
    color: white;
    border: none;
    border-radius: 25px;
    cursor: pointer;
    font-weight: 600;
    transition: all 0.2s;
}

#send-button:hover {
    background: #0056CC;
    transform: translateY(-1px);
}

#send-button:active {
    transform: translateY(0);
}

#controls {
    display: flex;
    gap: 10px;
    justify-content: center;
    margin-bottom: 20px;
}

.control-btn {
    padding: 8px 16px;
    background: rgba(255,255,255,0.2);
    color: white;
    border: none;
    border-radius: 20px;
    cursor: pointer;
    font-size: 12px;
    transition: all 0.2s;
}

.control-btn:hover {
    background: rgba(255,255,255,0.3);
}

@keyframes slideIn {
    from {
        opacity: 0;
        transform: translateY(20px);
    }
    to {
        opacity: 1;
        transform: translateY(0);
    }
}

@keyframes pulse {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.5; }
}

#messages::-webkit-scrollbar {
    width: 6px;
}

#messages::-webkit-scrollbar-track {
    background: rgba(255,255,255,0.1);
    border-radius: 3px;
}

#messages::-webkit-scrollbar-thumb {
    background: rgba(255,255,255,0.3);
    border-radius: 3px;
}

@media (max-width: 768px) {
    .header-content {
        flex-direction: column;
        text-align: center;
        gap: 10px;
    }
    
    .header-info {
        align-items: center;
    }
    
    .message-content {
        max-width: 85%;
    }
}`;
}

function getDevScriptTemplate() {
  return `const { spawn } = require('child_process');
const axios = require('axios');
const path = require('path');

console.log('🚀 完全版LLMアプリを起動中...');
console.log('');

if (process.platform === 'win32') {
  process.env.PYTHONIOENCODING = 'utf-8';
}

let aiProcess, uiProcess;

async function waitForAI() {
  console.log('⏳ AI バックエンドの起動を待機中...');
  const maxRetries = 60; // 60秒待機
  
  for (let i = 0; i < maxRetries; i++) {
    try {
      const response = await axios.get('http://127.0.0.1:5000/health');
      if (response.status === 200) {
        console.log('✅ AI バックエンド起動完了');
        
        // システム情報取得
        try {
          const infoResponse = await axios.get('http://127.0.0.1:5000/');
          console.log(\`📊 システム情報: \${JSON.stringify(infoResponse.data, null, 2)}\`);
        } catch (e) {
          console.log('ℹ️  システム情報取得をスキップ');
        }
        
        return true;
      }
    } catch (error) {
      if (i % 10 === 0) {
        console.log(\`⏳ 待機中... (\${i}/\${maxRetries})\`);
      }
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }
  
  console.error('❌ AI バックエンドの起動がタイムアウトしました');
  console.error('💡 トラブルシューティング:');
  console.error('   1. cd ai && pip install -r requirements.txt');
  console.error('   2. python ai/app.py を手動実行して確認');
  console.error('   3. モデルファイルが resources/models/ に存在することを確認');
  return false;
}

async function startAI() {
  console.log('🤖 AI バックエンド起動中...');
  console.log('📍 ポート: 5000 (FastAPI + llama.cpp)');
  
  aiProcess = spawn('python', ['-u', 'ai/app.py'], {
    stdio: ['ignore', 'pipe', 'pipe'],
    cwd: process.cwd()
  });

  aiProcess.stdout.on('data', (data) => {
    const message = data.toString().trim();
    if (message && !message.includes('INFO:     Uvicorn running')) {
      console.log(\`[AI] \${message}\`);
    }
  });

  aiProcess.stderr.on('data', (data) => {
    const message = data.toString().trim();
    if (message && !message.includes('INFO:')) {
      console.error(\`[AI ERROR] \${message}\`);
    }
  });

  aiProcess.on('error', (error) => {
    console.error('❌ AI プロセス起動エラー:', error.message);
  });

  return waitForAI();
}

async function startUI() {
  console.log('🎨 Electron UI 起動中...');
  
  const isWindows = process.platform === 'win32';
  const npmCmd = isWindows ? 'npm.cmd' : 'npm';
  
  uiProcess = spawn(npmCmd, ['run', 'dev'], {
    cwd: path.resolve('ui'),
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: isWindows
  });
  
  uiProcess.stdout.on('data', (data) => {
    console.log(\`[UI] \${data.toString().trim()}\`);
  });
  
  uiProcess.stderr.on('data', (data) => {
    const message = data.toString().trim();
    if (!message.includes('ExtensionLoadWarning')) {
      console.error(\`[UI ERROR] \${message}\`);
    }
  });
  
  uiProcess.on('error', (error) => {
    console.error(\`❌ UI起動エラー: \${error.message}\`);
  });
}

async function main() {
  try {
    const aiStarted = await startAI();
    
    if (aiStarted) {
      await startUI();
      console.log('');
      console.log('🎉 全サービス起動完了！');
      console.log('');
      console.log('📖 利用可能なエンドポイント:');
      console.log('   • API Docs: http://127.0.0.1:5000/docs');
      console.log('   • Health Check: http://127.0.0.1:5000/health');
      console.log('   • Model Info: http://127.0.0.1:5000/models');
      console.log('');
      console.log('🪟 Electronウィンドウでチャットをお楽しみください！');
      console.log('');
      console.log('💡 チャット機能:');
      console.log('   • リアルタイムLLM推論');
      console.log('   • 会話履歴保持');
      console.log('   • チャットエクスポート');
      console.log('   • モデル情報表示');
    } else {
      console.error('❌ AI バックエンドの起動に失敗しました');
      console.error('');
      console.error('🔧 解決方法:');
      console.error('   1. cd ai && pip install -r requirements.txt');
      console.error('   2. モデルファイルをダウンロード:');
      console.error('      node scripts/download-models.js tinyllama');
      console.error('   3. llama-server バイナリを配置:');
      console.error('      https://github.com/ggerganov/llama.cpp/releases');
      process.exit(1);
    }
  } catch (error) {
    console.error('❌ 起動エラー:', error.message);
    process.exit(1);
  }
}

function cleanup() {
  console.log('🛑 プロセス終了処理中...');
  if (uiProcess && !uiProcess.killed) {
    uiProcess.kill();
  }
  if (aiProcess && !aiProcess.killed) {
    aiProcess.kill();
  }
  setTimeout(() => process.exit(0), 1000);
}

process.on('SIGINT', cleanup);
process.on('SIGTERM', cleanup);

main();`;
}

function getAIAppTemplate() {
  return `from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
import uvicorn
import requests
import subprocess
import os
import threading
import time
import logging
import json
import signal
import sys
from pathlib import Path
from typing import Optional, Dict, Any

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = FastAPI(title="LLM App AI Backend", version="2.0.0")

class ChatMessage(BaseModel):
    message: str
    context: str = ""
    max_tokens: int = 256
    temperature: float = 0.7
    system_prompt: str = "あなたは親切で知識豊富なAIアシスタントです。"

class ChatResponse(BaseModel):
    response: str
    model: str = "llama-cpp"
    tokens_used: int = 0
    processing_time: float = 0.0
    status: str = "success"

class LLMManager:
    def __init__(self):
        self.llama_url = "http://127.0.0.1:8080"
        self.model_info = {}
        self.llama_process = None
        self.is_ready = False
        
        # パスの設定
        self.base_dir = Path(__file__).parent.parent
        self.models_dir = self.base_dir / "resources" / "models"
        self.llama_dir = self.base_dir / "resources" / "llama-cpp"
        
        # 初期化
        self.initialize()
        
    def initialize(self):
        """LLMシステム初期化"""
        logger.info("🤖 LLMシステムを初期化中...")
        
        # ディレクトリ作成
        self.models_dir.mkdir(parents=True, exist_ok=True)
        self.llama_dir.mkdir(parents=True, exist_ok=True)
        
        # モデル検出
        self.model_path = self._detect_model()
        
        if self.model_path:
            # llama.cpp サーバー起動
            self._start_llama_server()
            # 起動待機
            self._wait_for_server()
        else:
            logger.warning("⚠️ モデルファイルが見つかりません。モックモードで動作します。")
            
    def _detect_model(self) -> Optional[Path]:
        """利用可能なモデルを自動検出"""
        # 推奨順でモデルを検索
        model_candidates = [
            "llama-2-7b-chat.q4_k_m.gguf",        # 高性能
            "tinyllama-1.1b-chat-v1.0.q4_k_m.gguf", # 軽量
            "mistral-7b-instruct-v0.1.q4_k_m.gguf", # バランス
            "model.gguf"                           # 汎用名
        ]
        
        for model_name in model_candidates:
            model_path = self.models_dir / model_name
            if model_path.exists():
                size_mb = model_path.stat().st_size / (1024 * 1024)
                logger.info(f"📄 モデル発見: {model_name} ({size_mb:.1f}MB)")
                return model_path
                
        logger.warning("⚠️ .ggufモデルファイルが見つかりません")
        self._show_model_download_info()
        return None
        
    def _show_model_download_info(self):
        """モデルダウンロードの案内"""
        logger.info("💡 モデルダウンロード方法:")
        logger.info("   node scripts/download-models.js tinyllama")
        logger.info("   または手動: https://huggingface.co/TinyLlama/TinyLlama-1.1B-Chat-v1.0-GGUF")
        
    def _find_llama_server(self) -> Optional[Path]:
        """llama-serverバイナリを検索"""
        server_names = [
            "llama-server.exe",  # Windows
            "llama-server",      # Linux/Mac
            "server.exe",        # 別名Windows
            "server"             # 別名Linux/Mac
        ]
        
        for server_name in server_names:
            server_path = self.llama_dir / server_name
            if server_path.exists():
                logger.info(f"🔧 llama-server発見: {server_name}")
                return server_path
                
        logger.warning("⚠️ llama-serverバイナリが見つかりません")
        logger.info("💡 ダウンロード: https://github.com/ggerganov/llama.cpp/releases")
        return None
        
    def _start_llama_server(self):
        """llama.cppサーバーを起動"""
        server_binary = self._find_llama_server()
        
        if not server_binary:
            return
            
        # サーバー起動コマンド
        cmd = [
            str(server_binary),
            "-m", str(self.model_path),
            "--port", "8080",
            "--host", "127.0.0.1",
            "-c", "2048",           # コンテキストサイズ
            "-n", "256",            # デフォルト生成トークン数
            "--threads", "4",       # スレッド数
            "--mlock",              # メモリロック（推奨）
        ]
        
        logger.info(f"🚀 llama.cpp起動: {' '.join(cmd)}")
        
        # 別プロセスで起動
        self.llama_process = subprocess.Popen(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True
        )
        
        # 終了時のクリーンアップ登録
        signal.signal(signal.SIGINT, self._signal_handler)
        signal.signal(signal.SIGTERM, self._signal_handler)
        
    def _wait_for_server(self, max_attempts: int = 30):
        """サーバー起動を待機"""
        logger.info("⏳ llama.cppサーバー起動を待機中...")
        
        for attempt in range(max_attempts):
            try:
                response = requests.get(f"{self.llama_url}/health", timeout=2)
                if response.status_code == 200:
                    self.is_ready = True
                    logger.info("✅ llama.cppサーバー起動完了！")
                    self._load_model_info()
                    return
            except requests.exceptions.RequestException:
                pass
                
            time.sleep(1)
            
        logger.error("❌ llama.cppサーバーの起動に失敗しました")
        
    def _load_model_info(self):
        """モデル情報を取得"""
        try:
            response = requests.get(f"{self.llama_url}/props")
            if response.status_code == 200:
                self.model_info = response.json()
                logger.info(f"📊 モデル情報: {self.model_info.get('model_desc', 'N/A')}")
        except Exception as e:
            logger.warning(f"モデル情報取得失敗: {e}")
            
    def _signal_handler(self, signum, frame):
        """終了処理"""
        logger.info("🔄 プロセス終了処理中...")
        if self.llama_process:
            self.llama_process.terminate()
        sys.exit(0)
        
    async def generate_response(self, chat_msg: ChatMessage) -> ChatResponse:
        """LLM推論実行"""
        start_time = time.time()
        
        if not self.is_ready:
            # モックレスポンス
            mock_responses = [
                f"こんにちは！「{chat_msg.message}」について考えてみますね。\\n\\n現在はモックモードで動作しています。実際のLLMを使用するには、モデルファイルとllama-serverバイナリが必要です。",
                f"ご質問「{chat_msg.message}」にお答えします。\\n\\nモックAIとしてお答えしますが、実際のLLMモデルではより詳細で正確な回答が可能です。",
                f"「{chat_msg.message}」について説明しますね。\\n\\n⚠️ 注意: これはテスト応答です。本格的なAI機能を使用するには、LLMモデルのセットアップが必要です。"
            ]
            
            import random
            response = random.choice(mock_responses)
            
            return ChatResponse(
                response=response,
                model="mock-llm-v2",
                status="mock_mode",
                processing_time=time.time() - start_time
            )
            
        try:
            # プロンプト構築
            prompt = self._build_prompt(chat_msg)
            
            # API呼び出し
            payload = {
                "prompt": prompt,
                "n_predict": chat_msg.max_tokens,
                "temperature": chat_msg.temperature,
                "top_k": 40,
                "top_p": 0.9,
                "repeat_penalty": 1.1,
                "stop": ["User:", "Human:", "\\n\\n"],
                "stream": False
            }
            
            logger.info(f"🔄 推論実行中... (max_tokens: {chat_msg.max_tokens})")
            
            response = requests.post(
                f"{self.llama_url}/completion",
                json=payload,
                timeout=60  # 60秒タイムアウト
            )
            
            if response.status_code == 200:
                result = response.json()
                
                # レスポンス処理
                generated_text = result["content"].strip()
                tokens_used = result.get("tokens_evaluated", 0)
                
                processing_time = time.time() - start_time
                
                logger.info(f"✅ 推論完了 ({processing_time:.2f}秒, {tokens_used}トークン)")
                
                return ChatResponse(
                    response=generated_text,
                    model=self.model_info.get("model_desc", "llama-cpp"),
                    tokens_used=tokens_used,
                    processing_time=processing_time,
                    status="success"
                )
            else:
                logger.error(f"推論エラー: {response.status_code} - {response.text}")
                return ChatResponse(
                    response="申し訳ございません。一時的な処理エラーが発生しました。",
                    status="error",
                    processing_time=time.time() - start_time
                )
                
        except requests.exceptions.Timeout:
            logger.error("推論タイムアウト")
            return ChatResponse(
                response="処理に時間がかかりすぎました。もう一度お試しください。",
                status="timeout",
                processing_time=time.time() - start_time
            )
        except Exception as e:
            logger.error(f"推論例外: {e}")
            return ChatResponse(
                response="システムエラーが発生しました。",
                status="error",
                processing_time=time.time() - start_time
            )
            
    def _build_prompt(self, chat_msg: ChatMessage) -> str:
        """チャット形式のプロンプト構築"""
        # システムプロンプト + 会話履歴
        prompt_parts = []
        
        # システムプロンプト
        if chat_msg.system_prompt:
            prompt_parts.append(f"System: {chat_msg.system_prompt}")
            
        # 会話コンテキスト
        if chat_msg.context:
            prompt_parts.append(chat_msg.context)
            
        # 現在のメッセージ
        prompt_parts.extend([
            f"User: {chat_msg.message}",
            "Assistant:"
        ])
        
        return "\\n".join(prompt_parts)

# グローバルLLM管理インスタンス
llm_manager = LLMManager()

@app.get("/")
async def root():
    return {
        "message": "LLM App AI Backend - Complete Edition",
        "version": "2.0.0",
        "status": "ready" if llm_manager.is_ready else "mock_mode",
        "model_info": llm_manager.model_info,
        "features": [
            "Real-time LLM inference",
            "Context-aware conversations", 
            "Multiple model support",
            "Automatic fallback to mock mode"
        ]
    }

@app.get("/health")
async def health():
    return {
        "status": "healthy",
        "llm_ready": llm_manager.is_ready,
        "llm_mode": "active" if llm_manager.is_ready else "mock",
        "timestamp": time.time()
    }

@app.post("/chat", response_model=ChatResponse)
async def chat(message: ChatMessage):
    """チャット推論エンドポイント"""
    logger.info(f"📥 チャット受信: {message.message[:50]}...")
    
    response = await llm_manager.generate_response(message)
    
    logger.info(f"📤 レスポンス送信: {response.response[:50]}... (status: {response.status})")
    return response

@app.get("/models")
async def get_models():
    """利用可能なモデル情報"""
    return {
        "current_model": llm_manager.model_path.name if llm_manager.model_path else "mock-llm",
        "model_info": llm_manager.model_info,
        "models_directory": str(llm_manager.models_dir),
        "llm_ready": llm_manager.is_ready,
        "available_models": [
            "tinyllama-1.1b-chat-v1.0.q4_k_m.gguf",
            "llama-2-7b-chat.q4_k_m.gguf", 
            "mistral-7b-instruct-v0.1.q4_k_m.gguf"
        ]
    }

if __name__ == "__main__":
    uvicorn.run(
        app,
        host="127.0.0.1",
        port=5000,
        log_level="info"
    )`;
}

// モデルダウンロードスクリプト
function getDownloadModelsTemplate() {
  return `const https = require('https');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const MODELS = {
  'tinyllama': {
    name: 'tinyllama-1.1b-chat-v1.0.q4_k_m.gguf',
    url: 'https://huggingface.co/TinyLlama/TinyLlama-1.1B-Chat-v1.0-GGUF/resolve/main/tinyllama-1.1b-chat-v1.0.q4_k_m.gguf',
    size: '669MB',
    description: '軽量高速モデル（初心者向け）'
  },
  'llama2': {
    name: 'llama-2-7b-chat.q4_k_m.gguf',
    url: 'https://huggingface.co/TheBloke/Llama-2-7B-Chat-GGUF/resolve/main/llama-2-7b-chat.q4_k_m.gguf',
    size: '4.08GB',
    description: '高性能チャットモデル（推奨）'
  }
};

class ModelDownloader {
  constructor() {
    this.modelsDir = path.join(__dirname, '..', 'resources', 'models');
    this.ensureDirectory();
  }

  ensureDirectory() {
    if (!fs.existsSync(this.modelsDir)) {
      fs.mkdirSync(this.modelsDir, { recursive: true });
      console.log(\`📁 ディレクトリ作成: \${this.modelsDir}\`);
    }
  }

  async downloadModel(modelKey) {
    const model = MODELS[modelKey];
    if (!model) {
      console.error(\`❌ 未知のモデル: \${modelKey}\`);
      this.listAvailableModels();
      return;
    }

    const filePath = path.join(this.modelsDir, model.name);
    
    // 既存ファイルチェック
    if (fs.existsSync(filePath)) {
      console.log(\`✅ モデルは既に存在します: \${model.name}\`);
      return filePath;
    }

    console.log(\`🚀 ダウンロード開始: \${model.name} (\${model.size})\`);
    console.log(\`📍 URL: \${model.url}\`);
    console.log('⏳ ダウンロードには時間がかかる場合があります...');
    
    return new Promise((resolve, reject) => {
      const url = new URL(model.url);
      const client = url.protocol === 'https:' ? https : http;
      
      const request = client.get(model.url, (response) => {
        // リダイレクト処理
        if (response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) {
          console.log(\`🔄 リダイレクト: \${response.headers.location}\`);
          return this.downloadFromUrl(response.headers.location, filePath)
            .then(resolve)
            .catch(reject);
        }

        if (response.statusCode !== 200) {
          reject(new Error(\`ダウンロード失敗: \${response.statusCode} \${response.statusMessage}\`));
          return;
        }

        const totalSize = parseInt(response.headers['content-length'], 10);
        let downloadedSize = 0;
        let lastProgress = 0;

        const fileStream = fs.createWriteStream(filePath);
        
        response.on('data', (chunk) => {
          downloadedSize += chunk.length;
          const progress = Math.floor((downloadedSize / totalSize) * 100);
          
          // 5%ごとに進捗表示
          if (progress >= lastProgress + 5) {
            console.log(\`📥 ダウンロード進捗: \${progress}% (\${this.formatBytes(downloadedSize)}/\${this.formatBytes(totalSize)})\`);
            lastProgress = progress;
          }
        });

        response.pipe(fileStream);

        fileStream.on('finish', () => {
          fileStream.close();
          console.log(\`✅ ダウンロード完了: \${model.name}\`);
          console.log('🎉 次のステップ: npm run dev でアプリを起動してください');
          resolve(filePath);
        });

        fileStream.on('error', (err) => {
          fs.unlink(filePath, () => {}); // 不完全なファイルを削除
          reject(err);
        });
      });

      request.on('error', reject);
      request.setTimeout(300000); // 5分タイムアウト
    });
  }

  formatBytes(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }

  listAvailableModels() {
    console.log('');
    console.log('📋 利用可能なモデル:');
    Object.entries(MODELS).forEach(([key, model]) => {
      console.log(\`  \${key}: \${model.description} (\${model.size})\`);
    });
    console.log('');
    console.log('使用例: node scripts/download-models.js tinyllama');
  }
}

// CLI実行
async function main() {
  const args = process.argv.slice(2);
  const downloader = new ModelDownloader();

  if (args.length === 0) {
    console.log('🤖 LLMモデルダウンローダー');
    downloader.listAvailableModels();
    return;
  }

  const modelKey = args[0];
  
  try {
    await downloader.downloadModel(modelKey);
  } catch (error) {
    console.error(\`❌ ダウンロードエラー: \${error.message}\`);
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}`;
}

// === メイン処理 ===

async function createProjectStructure() {
  console.log('🏗️  完全版プロジェクト構造を作成中...');
  
  const folders = [
    'scripts', 'ui/src', 'ui/assets', 'ai', 
    'resources/models', 'resources/llama-cpp', 'resources/ai-dist', 'dist'
  ];
  
  for (const folder of folders) {
    await fs.mkdir(folder, { recursive: true });
  }

  // UI package.json（完全版）
  await fs.writeFile('ui/package.json', JSON.stringify({
    "name": "llm-app-ui",
    "version": "2.0.0",
    "description": "Local LLM Chat Application - Desktop UI",
    "main": "main.js",
    "scripts": {
      "dev": "electron .",
      "build": "electron-builder",
      "pack": "electron-builder --dir",
      "dist": "electron-builder"
    },
    "devDependencies": {
      "electron": "^27.0.0",
      "electron-builder": "^24.6.4"
    },
    "dependencies": {
      "axios": "^1.5.0"
    },
    "build": {
      "appId": "com.example.llm-chat-app",
      "productName": "LLM Chat App",
      "directories": {
        "output": "../dist"
      },
      "files": [
        "**/*",
        "!node_modules",
        "node_modules/axios/**/*"
      ],
      "extraResources": [
        "../resources/**/*"
      ]
    }
  }, null, 2));

  // AI requirements.txt（完全版）
  await fs.writeFile('ai/requirements.txt', [
    '# FastAPI関連',
    'fastapi==0.104.1',
    'uvicorn[standard]==0.24.0',
    'pydantic==2.5.0',
    '',
    '# HTTP通信',
    'requests==2.31.0',
    'httpx==0.25.2',
    '',
    '# ファイル処理',
    'pathlib2==2.3.7',
    '',
    '# ログ処理',
    'python-multipart==0.0.6',
    '',
    '# 開発・デバッグ用（オプション）',
    'rich==13.7.0        # 美しいログ出力',
    'psutil==5.9.6       # システム監視',
    '',
    '# その他',
    'python-dotenv==1.0.0  # 環境変数管理'
  ].join('\n'));

  // 全ファイル作成（完全版テンプレート）
  await fs.writeFile('ui/main.js', getUIMainTemplate());
  await fs.writeFile('ui/src/index.html', getHTMLTemplate());
  await fs.writeFile('ui/src/renderer.js', getRendererTemplate());
  await fs.writeFile('ui/src/styles.css', getCSSTemplate());
  await fs.writeFile('ai/app.py', getAIAppTemplate());
  await fs.writeFile('scripts/dev.js', getDevScriptTemplate());
  await fs.writeFile('scripts/download-models.js', getDownloadModelsTemplate());
  
  // リソースディレクトリ用 .gitkeep と説明
  await fs.writeFile('resources/models/.gitkeep', '# LLMモデルファイル（.gguf）を配置してください\n# 推奨: node scripts/download-models.js tinyllama');
  await fs.writeFile('resources/llama-cpp/.gitkeep', '# llama.cpp バイナリ（llama-server）を配置してください\n# ダウンロード: https://github.com/ggerganov/llama.cpp/releases');
  
  console.log('✅ ファイル構造作成完了');
}

async function installDependencies() {
  console.log('📦 依存関係をインストール中...');
  
  try {
    execSync('npm install axios concurrently', { stdio: 'inherit' });
    
    process.chdir('ui');
    execSync('npm install', { stdio: 'inherit' });
    process.chdir('..');
    
    console.log('✅ 依存関係インストール完了');
  } catch (error) {
    console.error('❌ インストールエラー:', error.message);
    console.error('💡 手動でインストールしてください:');
    console.error('   npm install axios concurrently');
    console.error('   cd ui && npm install');
  }
}

async function main() {
  try {
    // ルートpackage.json（完全版）
    const rootPackageJson = {
      "name": "my-llm-app-complete",
      "version": "2.0.0",
      "description": "Complete Desktop LLM Application with Real AI Integration",
      "main": "ui/main.js",
      "scripts": {
        "setup": "node scripts/setup.js",
        "dev": "node scripts/dev.js",
        "download": "node scripts/download-models.js",
        "ui:dev": "cd ui && npm run dev",
        "ai:dev": "cd ai && python app.py",
        "build": "cd ui && npm run build",
        "test": "echo 'Tests will be added in future versions'"
      },
      "keywords": [
        "llm",
        "ai",
        "electron",
        "fastapi",
        "chat",
        "local-ai",
        "desktop-app"
      ],
      "dependencies": {
        "axios": "^1.5.0",
        "concurrently": "^8.2.0"
      },
      "engines": {
        "node": ">=16.0.0",
        "python": ">=3.8.0"
      }
    };
    
    await fs.writeFile('package.json', JSON.stringify(rootPackageJson, null, 2));
    await createProjectStructure();
    await installDependencies();
    
    console.log('');
    console.log('🎉 完全版セットアップ完了！');
    console.log('');
    console.log('🚀 次のステップ:');
    console.log('');
    console.log('1️⃣ Python依存関係のインストール:');
    console.log('   cd ai && pip install -r requirements.txt && cd ..');
    console.log('');
    console.log('2️⃣ LLMモデルのダウンロード（推奨）:');
    console.log('   node scripts/download-models.js tinyllama  # 軽量版(669MB)');
    console.log('   node scripts/download-models.js llama2    # 高性能版(4GB)');
    console.log('');
    console.log('3️⃣ llama.cpp バイナリの配置（推奨）:');
    console.log('   https://github.com/ggerganov/llama.cpp/releases');
    console.log('   -> llama-server を resources/llama-cpp/ に配置');
    console.log('');
    console.log('4️⃣ アプリケーション起動:');
    console.log('   npm run dev');
    console.log('');
    console.log('🎯 機能概要:');
    console.log('   ✨ リアルタイムAIチャット（本格LLM対応）');
    console.log('   🎨 モダンElectron UI（チャット履歴・エクスポート機能）');
    console.log('   🤖 自動フォールバック（モデルなしでもモック動作）');
    console.log('   🔧 拡張可能アーキテクチャ');
    console.log('   📊 詳細なシステム情報表示');
    console.log('');
    console.log('🦙 対応モデル:');
    console.log('   • TinyLlama（軽量・高速）');  
    console.log('   • Llama 2（高性能・推奨）');
    console.log('   • Mistral（多言語対応）');
    console.log('   • その他 .gguf 形式モデル');
    console.log('');
    console.log('💡 モデルなしでも動作確認可能です（モックモード）');
    
  } catch (error) {
    console.error('❌ セットアップエラー:', error);
  }
}

main();