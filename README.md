# Handwritten Digit Recognition System

AI-Powered Numerical Extraction web application built with React, Tailwind CSS, Express, and server-side `@google/genai` multimodal vision.

## Features
- **Live Handwriting Recognition**: Pointer/touch drawing canvas with stroke width selector, undo stack, clear canvas, optional auto-recognize, client-side 28×28 MNIST-style connected-component segmentation preview, and 0–9 class probability distribution.
- **Image & Document Recognition**: Drag-and-drop JPG/JPEG/PNG/BMP upload with rotation (-90°/+90°), interactive crop, grayscale/Otsu binarization/median noise-removal preprocessing, bounding-box overlays, inline editing, and CSV export.
- **Bank Passbook Scanner**: Layout-aware table row/column extraction (Date, Description, Debit, Credit, Balance, Other Numbers), inline editable ledger cells, CSV export, and `.xlsx` Excel export.
- **Privacy-First Processing**: Uploaded images and financial documents are processed strictly in memory and never stored on disk.

## Setup & Execution

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Configure environment variable**:
   Set `GEMINI_API_KEY` in your `.env` file or via the **Settings > Secrets** panel.

3. **Run in development**:
   ```bash
   npm run dev
   ```
   The Express + Vite server runs on `http://localhost:3000`.

4. **Build for production**:
   ```bash
   npm run build
   npm start
   ```

## API Endpoints
- `POST /api/recognize/digits` — Single-digit & multi-digit recognition with 0–9 probabilities.
- `POST /api/recognize/document` — Multi-location number extraction with normalized bounding boxes.
- `POST /api/recognize/passbook` — Layout-aware bank passbook row/column extraction.
