const https = require('https');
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
      console.log(`📁 ディレクトリ作成: ${this.modelsDir}`);
    }
  }

  async downloadModel(modelKey) {
    const model = MODELS[modelKey];
    if (!model) {
      console.error(`❌ 未知のモデル: ${modelKey}`);
      this.listAvailableModels();
      return;
    }

    const filePath = path.join(this.modelsDir, model.name);
    
    // 既存ファイルチェック
    if (fs.existsSync(filePath)) {
      console.log(`✅ モデルは既に存在します: ${model.name}`);
      return filePath;
    }

    console.log(`🚀 ダウンロード開始: ${model.name} (${model.size})`);
    console.log(`📍 URL: ${model.url}`);
    console.log('⏳ ダウンロードには時間がかかる場合があります...');
    
    return new Promise((resolve, reject) => {
      const url = new URL(model.url);
      const client = url.protocol === 'https:' ? https : http;
      
      const request = client.get(model.url, (response) => {
        // リダイレクト処理
        if (response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) {
          console.log(`🔄 リダイレクト: ${response.headers.location}`);
          return this.downloadFromUrl(response.headers.location, filePath)
            .then(resolve)
            .catch(reject);
        }

        if (response.statusCode !== 200) {
          reject(new Error(`ダウンロード失敗: ${response.statusCode} ${response.statusMessage}`));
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
            console.log(`📥 ダウンロード進捗: ${progress}% (${this.formatBytes(downloadedSize)}/${this.formatBytes(totalSize)})`);
            lastProgress = progress;
          }
        });

        response.pipe(fileStream);

        fileStream.on('finish', () => {
          fileStream.close();
          console.log(`✅ ダウンロード完了: ${model.name}`);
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
      console.log(`  ${key}: ${model.description} (${model.size})`);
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
    console.error(`❌ ダウンロードエラー: ${error.message}`);
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}