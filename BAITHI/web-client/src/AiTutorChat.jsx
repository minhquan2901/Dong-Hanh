import { useEffect, useRef, useState } from "react";
import { api } from "./api.js";

const STORAGE_PREFIX = "study_sync_tutor_history_v1:";

const INITIAL_MESSAGE = {
  role: "assistant",
  content:
    "Chào bạn! Mình là gia sư Socratic của StudySync. Bạn đang vướng bài tập hay kiến thức môn nào? Mình sẽ gợi ý từng bước để bạn tự giải nhé (không giải hộ đáp án hay viết code).",
};

function historyKey(username) {
  const safeUser = String(username || "anonymous").trim().toLowerCase() || "anonymous";
  return `${STORAGE_PREFIX}${encodeURIComponent(safeUser)}`;
}

function loadHistory(username) {
  try {
    const raw = localStorage.getItem(historyKey(username));
    const parsed = raw ? JSON.parse(raw) : null;
    if (Array.isArray(parsed) && parsed.length > 0) return parsed.slice(-30);
  } catch {
    // ignore storage read error
  }
  return [INITIAL_MESSAGE];
}

export default function AiTutorChat({ token, username }) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [messages, setMessages] = useState(() => loadHistory(username));
  const listRef = useRef(null);

  useEffect(() => {
    setMessages(loadHistory(username));
  }, [username]);

  useEffect(() => {
    try {
      localStorage.setItem(historyKey(username), JSON.stringify(messages.slice(-30)));
    } catch {
      // ignore storage write error
    }
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages, username]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const sendMessage = async (textToSend) => {
    const trimmed = String(textToSend ?? input).trim();
    if (!trimmed || loading) return;
    setError("");
    const nextMessages = [...messages, { role: "user", content: trimmed }];
    setMessages(nextMessages);
    setInput("");
    setLoading(true);
    try {
      const data = await api("/api/tutor/chat", {
        method: "POST",
        token,
        timeoutMs: 30000,
        body: JSON.stringify({
          messages: nextMessages.slice(-10).map((m) => ({ role: m.role, content: m.content })),
        }),
      });
      const reply = data?.reply || data?.message || "Bạn thử nói rõ hơn bước mình đang làm nhé!";
      setMessages((prev) => [...prev, { role: "assistant", content: reply }]);
    } catch (err) {
      setError(err?.message || "Không thể kết nối gia sư AI lúc này. Vui lòng thử lại.");
    } finally {
      setLoading(false);
    }
  };

  const handleClear = () => {
    setError("");
    setMessages([INITIAL_MESSAGE]);
  };

  return (
    <div className="ai-tutor-root">
      {open && (
        <section className="ai-tutor-panel" aria-label="Gia sư AI Socratic">
          <header className="ai-tutor-header">
            <div>
              <strong>Gia sư Socratic</strong>
              <small>Chỉ gợi mở bài học · Không giải hộ / viết code</small>
            </div>
            <div className="ai-tutor-header-actions">
              <button type="button" onClick={handleClear} title="Xóa lịch sử trò chuyện" aria-label="Xóa lịch sử">
                ↺
              </button>
              <button type="button" onClick={() => setOpen(false)} title="Thu gọn (Esc)" aria-label="Đóng khung chat">
                ×
              </button>
            </div>
          </header>

          <div className="ai-tutor-messages" ref={listRef}>
            {messages.map((msg, idx) => (
              <div key={`${msg.role}-${idx}`} className={`ai-tutor-bubble is-${msg.role}`}>
                {msg.content}
              </div>
            ))}
            {loading && <div className="ai-tutor-bubble is-assistant is-loading">Đang suy nghĩ gợi ý…</div>}
          </div>

          {error && <div className="ai-tutor-error">{error}</div>}

          <form
            className="ai-tutor-form"
            onSubmit={(event) => {
              event.preventDefault();
              sendMessage();
            }}
          >
            <textarea
              rows={2}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  sendMessage();
                }
              }}
              placeholder="Nhập câu hỏi hoặc bước bạn đang vướng…"
              disabled={loading}
            />
            <button type="submit" className="button button-primary" disabled={loading || !input.trim()}>
              Gửi
            </button>
          </form>
        </section>
      )}

      <button
        type="button"
        className="ai-tutor-fab"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label="Mở gia sư AI Socratic"
      >
        {open ? "×" : "AI"}
      </button>
    </div>
  );
}
