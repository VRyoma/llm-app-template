const { app, BrowserWindow, ipcMain } = require('electron');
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
});