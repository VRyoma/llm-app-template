const { ipcRenderer } = require('electron');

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
            this.statusEl.className = `status ${type}`;
        }
    }
    
    updateModelInfo(systemInfo) {
        if (this.modelInfoEl && systemInfo.model_info) {
            const modelName = systemInfo.model_info.model_desc || 'Unknown Model';
            this.modelInfoEl.textContent = `モデル: ${modelName}`;
        }
    }
    
    addWelcomeMessage(aiReady = true) {
        if (aiReady) {
            this.appendMessage('assistant', '👋 こんにちは！Local LLMチャットへようこそ。\n\n🤖 実際のAIモデルが動作しています。何でも聞いてください！', false);
        } else {
            this.appendMessage('assistant', '⚠️ AI バックエンドに接続できません。\n\n🔧 トラブルシューティング:\n1. `cd ai && python app.py` でバックエンドを起動\n2. モデルファイルが `resources/models/` にあることを確認\n3. llama-server バイナリが `resources/llama-cpp/` にあることを確認', false);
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
                this.appendMessage('assistant', `❌ エラー: ${response.error}`, false);
                this.updateStatus(`エラー: ${response.status || 'unknown'}`, 'error');
            } else {
                this.appendMessage('assistant', response.response, false);
                this.chatHistory.push({ role: 'assistant', content: response.response });
                
                // ステータス更新
                const modelInfo = response.model ? ` (モデル: ${response.model})` : '';
                const tokenInfo = response.tokens_used ? ` | ${response.tokens_used}トークン` : '';
                const timeInfo = response.processing_time ? ` | ${response.processing_time.toFixed(2)}秒` : '';
                
                this.updateStatus(`準備完了${modelInfo}${tokenInfo}${timeInfo}`, 'success');
            }
        } catch (error) {
            this.removeMessage(thinkingId);
            this.appendMessage('assistant', `❌ 通信エラー: ${error.message}`, false);
            this.updateStatus('通信エラー', 'error');
        }
    }
    
    buildContext() {
        // 直近の会話履歴を含める（最大1000文字）
        const recentHistory = this.chatHistory.slice(-6); // 最新6メッセージ
        return recentHistory.map(msg => `${msg.role}: ${msg.content}`).join('\n');
    }
    
    appendMessage(role, content, temporary = false) {
        const messageDiv = document.createElement('div');
        const id = `msg-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
        messageDiv.id = id;
        messageDiv.className = `message ${role}-message`;
        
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
            .replace(/\n/g, '<br>')
            .replace(/`([^`]+)`/g, '<code>$1</code>')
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
        link.download = `chat-export-${new Date().toISOString().split('T')[0]}.json`;
        link.click();
        
        this.updateStatus('チャットをエクスポートしました', 'success');
    }
}

document.addEventListener('DOMContentLoaded', () => {
    new ChatUI();
});