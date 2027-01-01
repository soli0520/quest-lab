"""검사용 가짜 AI 서버. Claude, OpenAI, Gemini의 응답 모양을 흉내 낸다. 소원 글에 든 낱말로 상황을 고른다."""
import json, sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
WISH = {"loophole": "\"긴\"을 1.3m로 정했다", "thoughts": [{"text": "얼마나 길게?", "drop": False}, {"text": "달까지?", "drop": True}],
  "objects": [{"name": "끈적한 낚싯대", "place": "bench_right", "parts": [
    {"shape": "cylinder", "size": [0.03, 1.3, 0.03], "pos": [0, 0.65, 0], "rot": [0, 0, 0], "color": "#7d5330"},
    {"shape": "ball", "size": [0.09, 0.09, 0.09], "pos": [0, 1.32, 0], "rot": [0, 0, 0], "color": "#58d3ae"}], "traits": ["sticky"]}],
  "changes": [], "gravity": "normal", "light": "normal", "moru": {"stands_on": "bench", "frozen": False},
  "rule": {"title": "끈끈", "text": "끈적한 것은 평생 끈적하다."}, "say": "가짜 AI가 만든 낚싯대예요!"}
LOG = []
class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def out(self, code, data):
        b = json.dumps(data).encode(); self.send_response(code); self.send_header('content-type', 'application/json'); self.send_header('content-length', str(len(b))); self.end_headers(); self.wfile.write(b)
    def key(self): return self.headers.get('x-api-key') or self.headers.get('x-goog-api-key') or (self.headers.get('authorization') or '').replace('Bearer ', '')
    def do_GET(self):
        if self.path == '/log': return self.out(200, LOG)
        self.out(200, {"id": "ok"}) if self.key().startswith('fake-good') else self.out(401, {"error": {"message": "invalid key"}})
    def do_POST(self):
        req = json.loads(self.rfile.read(int(self.headers['content-length']))); raw = json.dumps(req, ensure_ascii=False)
        LOG.append({"path": self.path, "body": req})
        if not self.key().startswith('fake-good'): return self.out(401, {"error": {"message": "invalid key"}})
        mode = next((m for m in ('거절해', '길게끊겨', '깨진답') if m in raw), '')
        text = '{"say": 12' if mode == '깨진답' else json.dumps({"say": "2m 60cm예요."} if '<question>' in raw else WISH, ensure_ascii=False)
        if self.path == '/v1/messages':
            self.out(200, {"stop_reason": {'거절해': 'refusal', '길게끊겨': 'max_tokens'}.get(mode, 'end_turn'), "content": [{"type": "thinking", "thinking": ""}, {"type": "text", "text": text}],
              "usage": {"input_tokens": 1000, "cache_creation_input_tokens": 200, "cache_read_input_tokens": 2000, "output_tokens": 700}})
        elif self.path == '/v1/responses':
            part = {"type": "refusal", "refusal": "no"} if mode == '거절해' else {"type": "output_text", "text": text}
            self.out(200, {"status": 'incomplete' if mode == '길게끊겨' else 'completed', "output": [{"type": "reasoning"}, {"type": "message", "content": [part]}],
              "usage": {"input_tokens": 3200, "input_tokens_details": {"cached_tokens": 2000, "cache_write_tokens": 200}, "output_tokens": 700}})
        elif ':generateContent' in self.path:
            if 'responseFormat' in req['generationConfig'] and 'flash-lite' in self.path: return self.out(400, {"error": {"message": "Unknown name \"responseFormat\""}})
            self.out(200, {"candidates": [{"finishReason": {'거절해': 'SAFETY', '길게끊겨': 'MAX_TOKENS'}.get(mode, 'STOP'), "content": {"parts": [{"text": text}]}}],
              "usageMetadata": {"promptTokenCount": 3200, "cachedContentTokenCount": 2000, "candidatesTokenCount": 400, "totalTokenCount": 3900}})
        else: self.out(404, {"error": {"message": "?"}})
ThreadingHTTPServer(('127.0.0.1', int(sys.argv[1])), H).serve_forever()
