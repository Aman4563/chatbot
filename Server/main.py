# main.py

from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from typing import List
import json
import base64
from schemas import ChatRequest, ChatResponse, FileData, FileUploadResponse, ModelInfo
from google.genai import errors as genai_errors
from local import PREFIX, LocalModelError, is_local, list_local_models, stream_local_reply
from model import MISSING_KEY_MESSAGE, has_api_key, my_genai_chat_function_stream

app = FastAPI(title="AI Chat API with Document Analysis", version="2.0.0")

# Add CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

def describe_provider_error(error: Exception) -> str:
    """A message that is safe to show in the browser. Details stay in the server log."""
    if isinstance(error, LocalModelError):
        return str(error)
    code = error.code if isinstance(error, genai_errors.APIError) else None
    if code in (400, 401, 403):
        return (f"The model provider rejected the request (HTTP {code}). "
                "Check that GEMINI_API_KEY is valid. The server log has the details.")
    if code == 404:
        return "The selected model is not available for this API key. Pick another model."
    if code == 429:
        return "The model provider's rate limit or quota was reached. Try again later."
    return "The reply could not be generated. The server log has the details."

@app.post("/chat")
async def chat_endpoint(payload: ChatRequest):
    """
    Enhanced streaming chat endpoint with comprehensive multi-modal support and document analysis
    """
    local = is_local(payload.model_name)
    if not local and not has_api_key():
        raise HTTPException(status_code=503, detail=MISSING_KEY_MESSAGE)

    try:
        print(f"Received chat request:")
        print(f" - Message: {payload.message.text[:100] if payload.message.text else 'No text'}...")
        print(f" - Files: {len(payload.message.files)}")
        print(f" - History length: {len(payload.history)}")
        print(f" - Model: {payload.model_name}")
        
        # Log file types for debugging
        for file_data in payload.message.files:
            print(f" - File: {file_data.filename} ({file_data.mime_type})")
        
        def generate_response():
            stream = stream_local_reply if local else my_genai_chat_function_stream
            try:
                for chunk in stream(payload):
                    yield f"data: {json.dumps({'chunk': chunk})}\n\n"
                yield f"data: {json.dumps({'done': True})}\n\n"
            except Exception as e:
                print(f"Error in stream generation: {e}")
                yield f"data: {json.dumps({'error': describe_provider_error(e)})}\n\n"
        
        return StreamingResponse(
            generate_response(),
            media_type="text/plain",
            headers={
                "Cache-Control": "no-cache",
                "Connection": "keep-alive",
                "Access-Control-Allow-Origin": "*",
            }
        )
    
    except Exception as e:
        print(f"Error in chat endpoint: {e}")
        raise HTTPException(status_code=500, detail="The chat request failed. The server log has the details.")

@app.post("/file/upload", response_model=FileUploadResponse)
async def upload_file(file: UploadFile = File(...)):
    """
    Enhanced file upload with comprehensive validation and document support
    """
    try:
        # Validate file size (max 50MB for documents, 10MB for images)
        contents = await file.read()
        max_size = 50 * 1024 * 1024 if not file.content_type.startswith('image/') else 10 * 1024 * 1024
        
        if len(contents) > max_size:
            max_mb = 50 if not file.content_type.startswith('image/') else 10
            raise HTTPException(status_code=413, detail=f"File too large. Maximum size is {max_mb}MB.")
        
        # Comprehensive file type validation
        allowed_types = [
            # Images
            'image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp', 'image/bmp', 'image/tiff',
            # Text files
            'text/plain', 'text/csv', 'text/markdown', 'text/xml',
            # Data files
            'application/json', 'application/xml',
            # Documents
            'application/pdf',
            'application/msword',
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'application/vnd.ms-excel',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'application/vnd.ms-powerpoint',
            'application/vnd.openxmlformats-officedocument.presentationml.presentation',
            # Programming files
            'text/x-python', 'application/javascript', 'text/html', 'text/css'
        ]
        
        if file.content_type not in allowed_types:
            raise HTTPException(status_code=415, detail=f"Unsupported file type: {file.content_type}")
        
        # Validate file content for security
        filename_lower = file.filename.lower() if file.filename else ""
        if any(ext in filename_lower for ext in ['.exe', '.bat', '.cmd', '.scr', '.vbs']):
            raise HTTPException(status_code=400, detail="Executable files are not allowed")
        
        base64_encoded = base64.b64encode(contents).decode('utf-8')
        
        print(f"File uploaded successfully: {file.filename} ({file.content_type}, {len(contents)} bytes)")
        
        return FileUploadResponse(
            filename=file.filename,
            url=f"data:{file.content_type};base64,{base64_encoded}",
            mime_type=file.content_type,
            size=len(contents)
        )
    
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error uploading file: {e}")
        raise HTTPException(status_code=500, detail="The file could not be uploaded. The server log has the details.")

@app.get("/models", response_model=List[ModelInfo])
def get_available_models():
    """
    Models this server can use: hosted ones, then those installed in Ollama.
    Without a key the hosted ones are listed only when there is nothing else.
    """
    local_models = [
        ModelInfo(
            name=PREFIX + model.name,
            display_name=f"{model.name} (local)",
            description="Runs in Ollama, with no API key or request limit",
            supports_vision=model.vision,
            supports_files=True
        )
        for model in list_local_models()
    ]
    if local_models and not has_api_key():
        return local_models
    return [
        ModelInfo(
            name="gemini-3.5-flash-lite",
            display_name="Gemini 3.5 Flash-Lite",
            description="Fastest option for everyday chat and documents",
            supports_vision=True,
            supports_files=True
        ),
        ModelInfo(
            name="gemini-3.6-flash",
            display_name="Gemini 3.6 Flash",
            description="General tasks with image and document analysis",
            supports_vision=True,
            supports_files=True
        ),
        ModelInfo(
            name="gemini-3.8-flash",
            display_name="Gemini 3.8 Flash",
            description="Strongest reasoning of the three",
            supports_vision=True,
            supports_files=True
        )
    ] + local_models

@app.get("/health", response_model=dict)
def health_check():
    """
    Enhanced health check with document processing capabilities
    """
    try:
        local_models = len(list_local_models())
        return {
            "status": "healthy",
            "api_key_configured": has_api_key(),
            "local_models": local_models,
            "message": "Chat API with Document Analysis is running",
            "models_available": local_models + (3 if has_api_key() else 0),
            "features": [
                "streaming", 
                "vision", 
                "pdf_analysis", 
                "word_documents", 
                "csv_analysis", 
                "json_processing",
                "context_awareness",
                "multi_modal"
            ],
            "supported_formats": [
                "PDF", "DOCX", "CSV", "JSON", "TXT", 
                "Images (JPEG, PNG, GIF, WebP)", 
                "Markdown", "XML"
            ]
        }
    
    except Exception as e:
        print(f"Error in health check: {e}")
        return {"status": "unhealthy", "error": "The health check failed. The server log has the details."}

@app.get("/")
async def root():
    """Root endpoint with API information"""
    return {
        "message": "AI Chat API with Document Analysis",
        "version": "2.0.0",
        "documentation": "/docs",
        "features": [
            "Multi-modal chat with streaming",
            "PDF document analysis",
            "Word document processing", 
            "CSV data analysis",
            "JSON file processing",
            "Image analysis and vision",
            "Context-aware conversations"
        ]
    }
