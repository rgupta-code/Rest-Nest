import React, { useState, useRef, useEffect } from 'react';
import { Send, User, Bot, Sparkles } from 'lucide-react';
import { createChatSession } from '../services/geminiService';
import { Message } from '../types';

const ChatBot: React.FC = () => {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: '1',
      role: 'model',
      text: 'Welcome to RestNest. I am your mindfulness companion. How can I help you find calm today?',
      timestamp: Date.now(),
    },
  ]);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const chatSession = useRef(createChatSession());
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const handleSend = async () => {
    if (!input.trim()) return;

    const userMsg: Message = {
      id: Date.now().toString(),
      role: 'user',
      text: input,
      timestamp: Date.now(),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setIsTyping(true);

    try {
      const result = await chatSession.current.sendMessageStream({ message: input });

      let fullResponse = '';
      const modelMsgId = (Date.now() + 1).toString();

      setMessages((prev) => [
        ...prev,
        {
          id: modelMsgId,
          role: 'model',
          text: '',
          timestamp: Date.now(),
        },
      ]);

      for await (const chunk of result) {
        const text = chunk.text || '';
        fullResponse += text;

        setMessages((prev) =>
          prev.map((msg) => (msg.id === modelMsgId ? { ...msg, text: fullResponse } : msg))
        );
      }
    } catch (error) {
      console.error('Chat error', error);
      const errorText =
        error instanceof Error && error.message
          ? error.message
          : "I'm having trouble connecting right now. Please try again.";
      setMessages((prev) => [
        ...prev,
        {
          id: Date.now().toString(),
          role: 'model',
          text: errorText,
          timestamp: Date.now(),
        },
      ]);
    } finally {
      setIsTyping(false);
    }
  };

  return (
    <div className="flex flex-col h-[540px] bg-white rounded-2xl shadow-xl border border-serene-border overflow-hidden">
      <div className="bg-brand-700 px-4 py-3.5 flex items-center gap-2 text-white">
        <Sparkles size={18} className="text-sky-200" />
        <h2 className="font-semibold text-sm">RestNest Guide</h2>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-serene-canvas">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex w-full ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div className={`flex max-w-[82%] gap-2 ${msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'}`}>
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                  msg.role === 'user'
                    ? 'bg-serene-mist text-serene-ink'
                    : 'bg-brand-100 text-brand-700'
                }`}
              >
                {msg.role === 'user' ? <User size={15} /> : <Bot size={15} />}
              </div>
              <div
                className={`p-3 rounded-2xl text-sm leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-brand-600 text-white rounded-tr-sm'
                    : 'bg-white text-serene-ink border border-serene-border rounded-tl-sm'
                }`}
              >
                {msg.text}
              </div>
            </div>
          </div>
        ))}
        {isTyping && (
          <div className="flex justify-start w-full">
            <div className="flex items-center gap-2 max-w-[80%]">
              <div className="w-8 h-8 rounded-full bg-brand-100 text-brand-700 flex items-center justify-center">
                <Bot size={15} />
              </div>
              <div className="bg-white p-3 rounded-2xl rounded-tl-sm border border-serene-border flex gap-1">
                <span className="w-2 h-2 bg-brand-400 rounded-full animate-bounce" />
                <span className="w-2 h-2 bg-brand-400 rounded-full animate-bounce delay-75" />
                <span className="w-2 h-2 bg-brand-400 rounded-full animate-bounce delay-150" />
              </div>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      <div className="p-3.5 bg-white border-t border-serene-border">
        <div className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSend()}
            placeholder="Ask about mindfulness, stress..."
            className="flex-1 px-3.5 py-2.5 bg-serene-canvas border border-serene-border rounded-xl text-sm text-serene-ink placeholder:text-serene-muted/70 focus:outline-none focus:ring-2 focus:ring-brand-500 focus:bg-white"
          />
          <button
            onClick={handleSend}
            disabled={!input.trim() || isTyping}
            aria-label="Send message"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center bg-brand-600 text-white rounded-xl hover:bg-brand-700 disabled:opacity-50 transition-colors"
          >
            <Send size={18} />
          </button>
        </div>
      </div>
    </div>
  );
};

export default ChatBot;
