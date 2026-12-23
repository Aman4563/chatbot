// Chat.tsx
import React, { useRef, useEffect, useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import Markdown from './Markdown';

import { 
  Send, 
  Paperclip, 
  X, 
  Image as ImageIcon, 
  FileText, 
  File, 
  MessageCircle,
  Bot,
  User,
  AlertCircle,
  Upload,
  Plus,
  Check,
  MessageSquare
} from 'lucide-react';
import { AppDispatch, RootState } from '../store';
import { 
  setInput, 
  sendChatMessageStream, 
  addMessage, 
  clearError,
  createNewConversation,
  setAvailableModels,
  FileData,
  Message 
} from '../chatSlice';
import { BackendStatus, fetchBackendStatus, fetchModels, modelLabel, STATUS_MESSAGES } from '../api';

const STATUS_BADGES: Record<BackendStatus, { label: string; badge: string; dot: string }> = {
  checking: { label: 'Checking', badge: 'bg-gray-100 text-gray-700 border-gray-200', dot: 'bg-gray-400' },
  online: { label: 'Online', badge: 'bg-green-100 text-green-800 border-green-200', dot: 'bg-green-500 animate-pulse' },
  'no-key': { label: 'No API key', badge: 'bg-amber-100 text-amber-800 border-amber-200', dot: 'bg-amber-500' },
  offline: { label: 'Offline', badge: 'bg-red-100 text-red-800 border-red-200', dot: 'bg-red-500' },
};

const Chat = () => {
  const dispatch = useDispatch<AppDispatch>();
  const { conversations, activeConversationId, input, isLoading, error, selectedModel } = useSelector(
    (state: RootState) => state.chat
  );
  
  const [selectedFiles, setSelectedFiles] = useState<FileData[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [backendStatus, setBackendStatus] = useState<BackendStatus>('checking');
  const [copiedChat, setCopiedChat] = useState(false);
  const lastStatusRef = useRef<BackendStatus>('checking');
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const activeConversation = conversations.find(conv => conv.id === activeConversationId);

  useEffect(() => {
    if (conversations.length === 0) {
      dispatch(createNewConversation());
    }
  }, [conversations.length, dispatch]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeConversation?.messages]);

  // Check the backend on load, every 15 seconds, and after a failed message.
  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      const status = await fetchBackendStatus();
      if (cancelled) return;
      // Once the backend recovers, an old failure message no longer applies.
      const previous = lastStatusRef.current;
      if (status === 'online' && (previous === 'offline' || previous === 'no-key')) dispatch(clearError());
      lastStatusRef.current = status;
      setBackendStatus(status);
      if (status !== 'online') return;
      const models = await fetchModels();
      if (!cancelled) dispatch(setAvailableModels(models));
    };
    check();
    const timer = setInterval(check, 15000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [error, dispatch]);

  // Auto-resize textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = textareaRef.current.scrollHeight + 'px';
    }
  }, [input]);

  // Copy entire chat as markdown
  const copyChatAsMarkdown = async () => {
    if (!activeConversation) return;
    
    const chatMarkdown = activeConversation.messages.map(msg => {
      const sender = msg.sender === 'User' ? '**You**' : '**Xbot**';
      const timestamp = new Date(msg.timestamp).toLocaleString();
      let content = `${sender} (${timestamp}):\n\n${msg.text || ''}`;
      
      if (msg.files && msg.files.length > 0) {
        content += '\n\n*Attachments:*\n';
        msg.files.forEach(file => {
          content += `- ${file.filename} (${file.mime_type})\n`;
        });
      }
      
      return content;
    }).join('\n\n---\n\n');

    try {
      await navigator.clipboard.writeText(chatMarkdown);
      setCopiedChat(true);
      setTimeout(() => setCopiedChat(false), 2000);
    } catch (err) {
      console.error('Failed to copy chat: ', err);
    }
  };

  const handleFileSelect = async (files: FileList) => {
    const fileDataArray: FileData[] = [];
    const maxSize = 10 * 1024 * 1024; // 10MB
    
    const allowedTypes = [
      'image/jpeg', 'image/png', 'image/gif', 'image/webp',
      'text/plain', 'text/csv', 'application/json',
      'application/pdf', 'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ];

    for (const file of Array.from(files)) {
      if (file.size > maxSize) {
        alert(`File ${file.name} is too large. Maximum size is 10MB.`);
        continue;
      }

      if (!allowedTypes.includes(file.type)) {
        alert(`File type ${file.type} is not supported.`);
        continue;
      }

      const base64 = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.readAsDataURL(file);
      });

      fileDataArray.push({
        data: base64.split(',')[1],
        mime_type: file.type,
        filename: file.name,
        url: base64
      });
    }

    setSelectedFiles(prev => [...prev, ...fileDataArray]);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    handleFileSelect(e.target.files!);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    handleFileSelect(e.dataTransfer.files);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
  };

  const removeFile = (index: number) => {
    setSelectedFiles(prev => prev.filter((_, i) => i !== index));
  };

  const handleSend = async () => {
    if (!activeConversationId) {
      dispatch(createNewConversation());
      return;
    }

    if (input.trim() || selectedFiles.length > 0) {
      const userMessage: Message = {
        id: Date.now().toString(),
        sender: 'User',
        text: input,
        files: selectedFiles.length > 0 ? selectedFiles : undefined,
        timestamp: new Date().toISOString(),
      };

      dispatch(addMessage({ conversationId: activeConversationId, message: userMessage }));
      
      const messageToSend = input;
      const filesToSend = [...selectedFiles];
      dispatch(setInput(''));
      setSelectedFiles([]);

      try {
        await dispatch(sendChatMessageStream({ 
          message: messageToSend, 
          files: filesToSend 
        })).unwrap();
      } catch (error) {
        console.error('Failed to send message:', error);
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const getFileIcon = (mimeType: string) => {
    if (mimeType.startsWith('image/')) return <ImageIcon className="w-4 h-4" />;
    if (mimeType.includes('pdf')) return <FileText className="w-4 h-4" />;
    if (mimeType.includes('word')) return <FileText className="w-4 h-4" />;
    if (mimeType.includes('text')) return <File className="w-4 h-4" />;
    return <File className="w-4 h-4" />;
  };

  const status = STATUS_BADGES[backendStatus];
  const notice = error || STATUS_MESSAGES[backendStatus];

  const renderFilePreview = (file: FileData, index: number, isInMessage = false) => {
    const isImage = file.mime_type.startsWith('image/');
    
    if (isImage) {
      return (
        <div key={index} className="relative inline-block m-1 group">
          {/* Attachments are local data URLs, which next/image cannot optimise. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img 
            src={file.url || `data:${file.mime_type};base64,${file.data}`}
            alt={file.filename}
            className={`
              ${isInMessage ? 'max-w-xs max-h-64' : 'w-16 h-16'} 
              rounded-xl object-cover border border-gray-200 shadow-sm
              ${isInMessage ? 'cursor-pointer hover:shadow-lg transition-all duration-200' : ''}
            `}
            onClick={isInMessage ? () => window.open(file.url || `data:${file.mime_type};base64,${file.data}`, '_blank') : undefined}
          />
          {!isInMessage && (
            <button
              onClick={() => removeFile(index)}
              className="absolute -top-2 -right-2 bg-red-500 hover:bg-red-600 text-white rounded-full w-6 h-6 flex items-center justify-center text-xs transition-all duration-200 md:opacity-0 group-hover:opacity-100 shadow-lg"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      );
    } else {
      return (
        <div key={index} className="inline-flex items-center gap-2 m-1 px-3 py-2 bg-gray-50 hover:bg-gray-100 border border-gray-200 rounded-xl text-sm relative group transition-all duration-200">
          <div className="flex items-center gap-2 text-gray-700">
            {getFileIcon(file.mime_type)}
            <span className="truncate max-w-32 font-medium">{file.filename}</span>
          </div>
          {!isInMessage && (
            <button
              onClick={() => removeFile(index)}
              className="ml-2 text-red-500 hover:text-red-700 transition-colors duration-200 md:opacity-0 group-hover:opacity-100"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      );
    }
  };

  // Single Consistent Typing Indicator Component
  const TypingIndicator = () => (
    <div className="flex items-center gap-3 px-5 py-4">
      <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 shadow-lg bg-gradient-to-br from-blue-500 via-purple-500 to-indigo-600">
        <Bot className="w-5 h-5 text-white" />
      </div>
      <div className="bg-white/90 text-gray-800 border border-gray-200/50 rounded-2xl rounded-tl-lg px-5 py-3 shadow-lg backdrop-blur-sm">
        <div className="flex items-center gap-3">
          <span className="text-sm text-gray-600 font-medium">Xbot is thinking</span>
          <div className="flex gap-1">
            <div className="w-2 h-2 bg-blue-500 rounded-full animate-bounce" style={{ animationDelay: '0ms', animationDuration: '1.4s' }}></div>
            <div className="w-2 h-2 bg-blue-500 rounded-full animate-bounce" style={{ animationDelay: '150ms', animationDuration: '1.4s' }}></div>
            <div className="w-2 h-2 bg-blue-500 rounded-full animate-bounce" style={{ animationDelay: '300ms', animationDuration: '1.4s' }}></div>
          </div>
        </div>
      </div>
    </div>
  );

  if (!activeConversation) {
    return (
      <div className="flex-1 flex items-center justify-center bg-gradient-to-br from-slate-50 via-blue-50 to-indigo-50">
        <div className="text-center max-w-md mx-auto px-6">
          <div className="w-20 h-20 bg-gradient-to-br from-blue-500 to-indigo-600 rounded-2xl flex items-center justify-center mx-auto mb-6 shadow-lg">
            <MessageCircle className="w-10 h-10 text-white" />
          </div>
          <h3 className="text-2xl font-bold text-gray-800 mb-3">Welcome to Xbot</h3>
          <p className="text-gray-600 leading-relaxed">Create a new conversation to get started with our intelligent assistant</p>
        </div>
      </div>
    );
  }

  return (
    <div 
      className={`flex flex-col h-full min-w-0 bg-white relative transition-all duration-300 ${
        dragOver ? 'bg-blue-50' : ''
      }`}
      onDrop={handleDrop}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
    >
      {/* Drag Overlay */}
      {dragOver && (
        <div className="absolute inset-0 bg-blue-100/90 backdrop-blur-sm flex items-center justify-center z-50 border-2 border-dashed border-blue-400 m-4 rounded-2xl">
          <div className="text-center">
            <div className="w-16 h-16 bg-blue-500 rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-lg">
              <Upload className="w-8 h-8 text-white" />
            </div>
            <p className="text-xl font-bold text-blue-800 mb-1">Drop files here to upload</p>
            <p className="text-blue-600">Images, documents, and more</p>
          </div>
        </div>
      )}

      {/* Enhanced Header with Xbot branding */}
      <div className="px-3 py-3 md:px-6 md:py-4 border-b border-gray-200 bg-white/80 backdrop-blur-sm sticky top-0 z-10">
        <div className="flex items-center justify-between gap-2 w-full">
          <div className="flex items-center gap-4 min-w-0">
            <div className="hidden md:flex w-12 h-12 bg-gradient-to-br from-blue-500 via-purple-500 to-indigo-600 rounded-xl items-center justify-center shadow-lg">
              <Bot className="w-6 h-6 text-white" />
            </div>
            <div className="min-w-0">
              <h3 className="text-xl md:text-2xl font-bold text-gray-800">Xbot</h3>
              <p className="text-xs md:text-sm text-gray-500 font-medium truncate">Powered by {modelLabel(selectedModel)}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            {/* Copy Chat Button */}
            {activeConversation.messages.length > 0 && (
              <button
                onClick={copyChatAsMarkdown}
                className="flex items-center gap-2 px-3 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 text-sm rounded-lg transition-all duration-200 border border-gray-300 hover:border-gray-400"
                title="Copy chat as markdown"
              >
                {copiedChat ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span className="hidden sm:inline">Copied!</span>
                  </>
                ) : (
                  <>
                    <MessageSquare className="w-4 h-4" />
                    <span className="hidden sm:inline">Copy Chat</span>
                  </>
                )}
              </button>
            )}
            <div role="status" className={`px-3 py-1.5 text-xs font-semibold rounded-full border whitespace-nowrap ${status.badge}`}>
              <span className={`w-2 h-2 rounded-full inline-block mr-2 ${status.dot}`}></span>
              {status.label}
            </div>
          </div>
        </div>
      </div>

      {/* Messages with custom scrollbar */}
      <div className="flex-1 min-h-0 overflow-y-auto bg-gradient-to-b from-gray-50 to-gray-100 custom-scrollbar">
        <div className="w-full mx-auto px-2 py-4 md:px-4 md:py-6">
          {activeConversation.messages.length === 0 && !isLoading && (
            <div className="text-center py-16">
              <div className="w-24 h-24 bg-gradient-to-br from-blue-100 via-purple-100 to-indigo-100 rounded-2xl flex items-center justify-center mx-auto mb-8 shadow-lg">
                <MessageCircle className="w-12 h-12 text-blue-600" />
              </div>
              <h4 className="text-xl md:text-2xl font-bold text-gray-800 mb-4">Start a conversation with Xbot!</h4>
              <p className="text-gray-600 mb-6 text-base md:text-lg leading-relaxed max-w-md mx-auto">Ask questions, share images, upload documents, or discuss any topic.</p>
              <div className="flex flex-wrap gap-3 justify-center max-w-lg mx-auto">
                <span className="px-4 py-2 bg-blue-100 text-blue-800 text-sm font-semibold rounded-full border border-blue-200">Images</span>
                <span className="px-4 py-2 bg-green-100 text-green-800 text-sm font-semibold rounded-full border border-green-200">Documents</span>
                <span className="px-4 py-2 bg-purple-100 text-purple-800 text-sm font-semibold rounded-full border border-purple-200">Code</span>
                <span className="px-4 py-2 bg-orange-100 text-orange-800 text-sm font-semibold rounded-full border border-orange-200">Analysis</span>
              </div>
            </div>
          )}
          
          {activeConversation.messages.map((msg, idx) => (
            <div key={msg.id || idx} className={`mb-6 md:mb-8 flex ${msg.sender === 'User' ? 'justify-end' : 'justify-start'}`}>
              <div className={`flex gap-4 min-w-0 max-w-full md:max-w-4xl ${msg.sender === 'User' ? 'flex-row-reverse' : 'flex-row'}`}>
                {/* Avatar */}
                <div className={`
                  hidden md:flex w-10 h-10 rounded-xl items-center justify-center flex-shrink-0 mt-1 shadow-lg
                  ${msg.sender === 'User' 
                    ? 'bg-gradient-to-br from-green-500 to-emerald-600' 
                    : 'bg-gradient-to-br from-blue-500 via-purple-500 to-indigo-600'
                  }
                `}>
                  {msg.sender === 'User' ? (
                    <User className="w-5 h-5 text-white" />
                  ) : (
                    <Bot className="w-5 h-5 text-white" />
                  )}
                </div>

                {/* Message Content */}
                <div className={`
                  px-3 py-3 md:px-5 md:py-4 rounded-2xl shadow-lg border backdrop-blur-sm flex-1 min-w-0 break-words
                  ${msg.sender === 'User' 
                    ? 'bg-gradient-to-br from-blue-500 to-blue-600 text-white border-blue-600/20' 
                    : 'bg-white/90 text-gray-800 border-gray-200/50'
                  }
                  ${msg.sender === 'User' ? 'rounded-tr-lg' : 'rounded-tl-lg'}
                `}>
                  
                  {msg.text && (
                    <div className="mb-3 last:mb-0">
                      {msg.sender === 'User' ? (
                        <div className="whitespace-pre-wrap leading-relaxed text-[15px]">{msg.text}</div>
                      ) : (
                        <div className="prose prose-sm max-w-none [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
                          <Markdown text={msg.text} />
                        </div>
                      )}
                    </div>
                  )}
                  
                  {msg.files && msg.files.length > 0 && (
                    <div className="mt-4">
                      {msg.files.map((file, fileIndex) => renderFilePreview(file, fileIndex, true))}
                    </div>
                  )}
                  
                  {msg.isStreaming && (
                    <span className="inline-block w-0.5 h-5 bg-current ml-1 animate-pulse rounded-full"></span>
                  )}
                </div>
              </div>
            </div>
          ))}
          
          {/* Typing indicator when loading */}
          {isLoading && (
            <div className="mb-8">
              <TypingIndicator />
            </div>
          )}
          
          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* File Preview Area with custom scrollbar */}
      {selectedFiles.length > 0 && (
        <div className="bg-white/95 backdrop-blur-sm border-t border-gray-200 shadow-lg">
          <div className="max-w-4xl mx-auto px-3 py-3 md:px-6 md:py-4">
            <div className="flex items-center gap-3 text-sm text-gray-600 mb-4">
              <div className="w-8 h-8 bg-blue-100 rounded-lg flex items-center justify-center">
                <Paperclip className="w-4 h-4 text-blue-600" />
              </div>
              <span className="font-semibold">Selected files ({selectedFiles.length}):</span>
            </div>
            <div className="flex flex-wrap gap-2 max-h-36 overflow-y-auto custom-scrollbar">
              {selectedFiles.map((file, index) => renderFilePreview(file, index, false))}
            </div>
          </div>
        </div>
      )}

      {/* Error Display */}
      {notice && (
        <div role="alert" className="bg-red-50/95 backdrop-blur-sm border-t border-red-200">
          <div className="max-w-4xl mx-auto px-3 py-3 md:px-6 md:py-4 flex items-center gap-3 text-red-800">
            <div className="w-8 h-8 bg-red-100 rounded-lg flex items-center justify-center flex-shrink-0">
              <AlertCircle className="w-4 h-4 text-red-600" />
            </div>
            <span className="min-w-0 break-words text-sm font-medium"><strong>Error:</strong> {notice}</span>
          </div>
        </div>
      )}

      {/* Enhanced Input Area */}
      <div className="bg-white/95 backdrop-blur-sm border-t border-gray-200 shadow-lg">
        <div className="max-w-4xl mx-auto px-3 py-3 md:px-6 md:py-5">
          {/* Input Container with Perfect Alignment */}
          <div className="flex items-end gap-2 md:gap-4">
            {/* File Upload Button */}
            <div className="flex-shrink-0">
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={isLoading}
                className="w-11 h-11 bg-gray-100 hover:bg-gray-200 disabled:bg-gray-50 text-gray-600 hover:text-gray-700 disabled:text-gray-400 rounded-xl transition-all duration-200 disabled:cursor-not-allowed flex items-center justify-center shadow-sm hover:shadow-md border border-gray-200 hover:border-gray-300"
                title="Upload files (images, documents, etc.)"
              >
                <Plus className="w-5 h-5" />
              </button>
            </div>
            
            {/* Message Input Container */}
            <div className="flex-1 min-w-0 relative">
              <div className="relative flex">
                <textarea
                  ref={textareaRef}
                  value={input}
                  onChange={(e) => dispatch(setInput(e.target.value))}
                  onKeyDown={handleKeyDown}
                  placeholder="Message..."
                  disabled={isLoading}
                  className="w-full px-3 md:px-5 py-3.5 pr-3 md:pr-14 border border-gray-300 rounded-2xl resize-none outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all duration-200 min-h-[52px] max-h-36 disabled:opacity-50 disabled:cursor-not-allowed text-gray-800 placeholder-gray-500 text-[15px] leading-relaxed shadow-sm hover:shadow-md focus:shadow-lg bg-white custom-scrollbar"
                  rows={1}
                />
                
                {/* Character/File Indicator */}
                {(input.length > 0 || selectedFiles.length > 0) && (
                  <div className="hidden md:flex absolute bottom-2 right-16 items-center gap-2">
                    {selectedFiles.length > 0 && (
                      <span className="text-xs text-blue-600 bg-blue-50 px-2 py-1 rounded-full font-medium">
                        {selectedFiles.length} file{selectedFiles.length !== 1 ? 's' : ''}
                      </span>
                    )}
                    {input.length > 100 && (
                      <span className="text-xs text-gray-500 bg-gray-50 px-2 py-1 rounded-full">
                        {input.length}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
            
            {/* Send Button */}
            <div className="flex-shrink-0">
              <button
                onClick={handleSend}
                disabled={isLoading || (!input.trim() && selectedFiles.length === 0)}
                className="w-11 h-11 bg-gradient-to-br from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700 disabled:from-gray-300 disabled:to-gray-400 disabled:cursor-not-allowed text-white rounded-xl transition-all duration-200 shadow-md hover:shadow-lg disabled:shadow-sm flex items-center justify-center border-0 transform hover:scale-105 disabled:transform-none"
              >
                {isLoading ? (
                  <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <Send className="w-5 h-5" />
                )}
              </button>
            </div>
          </div>
          
          {/* Helper Text */}
          <div className="hidden md:flex items-center justify-between mt-3 px-1">
            <div className="flex items-center gap-4 text-xs text-gray-500">
              <span className="flex items-center gap-1">
                <Paperclip className="w-3 h-3" />
                Drag & drop files
              </span>
              <span>Press Shift+Enter for new line</span>
            </div>
            <div className="text-xs text-gray-400">
              {input.length > 0 && `${input.length} characters`}
            </div>
          </div>
          
          <input
            ref={fileInputRef}
            type="file"
            multiple
            onChange={handleInputChange}
            className="hidden"
            accept="image/*,.pdf,.doc,.docx,.txt,.json,.csv"
          />
        </div>
      </div>
    </div>
  );
};

export default Chat;
