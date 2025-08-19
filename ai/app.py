from fastapi import FastAPI, HTTPException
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
                f"こんにちは！「{chat_msg.message}」について考えてみますね。\n\n現在はモックモードで動作しています。実際のLLMを使用するには、モデルファイルとllama-serverバイナリが必要です。",
                f"ご質問「{chat_msg.message}」にお答えします。\n\nモックAIとしてお答えしますが、実際のLLMモデルではより詳細で正確な回答が可能です。",
                f"「{chat_msg.message}」について説明しますね。\n\n⚠️ 注意: これはテスト応答です。本格的なAI機能を使用するには、LLMモデルのセットアップが必要です。"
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
                "stop": ["User:", "Human:", "\n\n"],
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
        
        return "\n".join(prompt_parts)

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
    )