const { spawn } = require('child_process');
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
          console.log(`📊 システム情報: ${JSON.stringify(infoResponse.data, null, 2)}`);
        } catch (e) {
          console.log('ℹ️  システム情報取得をスキップ');
        }
        
        return true;
      }
    } catch (error) {
      if (i % 10 === 0) {
        console.log(`⏳ 待機中... (${i}/${maxRetries})`);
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
      console.log(`[AI] ${message}`);
    }
  });

  aiProcess.stderr.on('data', (data) => {
    const message = data.toString().trim();
    if (message && !message.includes('INFO:')) {
      console.error(`[AI ERROR] ${message}`);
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
    console.log(`[UI] ${data.toString().trim()}`);
  });
  
  uiProcess.stderr.on('data', (data) => {
    const message = data.toString().trim();
    if (!message.includes('ExtensionLoadWarning')) {
      console.error(`[UI ERROR] ${message}`);
    }
  });
  
  uiProcess.on('error', (error) => {
    console.error(`❌ UI起動エラー: ${error.message}`);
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

main();