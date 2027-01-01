# BSEB Student Photo & Signature Studio

**Brand:** Computer Science Teacher (Digital Teacher Bihar)  
**Website:** [https://computerscienceteacher.in/](https://computerscienceteacher.in/)

A 100% browser-based, desktop-style multi-module web application for preparing student photographs and signatures individually or in bulk (40 / 80 / 120 student batches) with **One-Click Bulk Resize**, **Smart Background Detection**, local on-device AI background correction, document/ink signature cleaning, automatic Preview & Validation with Approval, and structured ZIP export.

> **Privacy Guarantee:**  
> आपके सभी फोटो, हस्ताक्षर और विद्यार्थी संबंधी फाइलें आपके अपने ब्राउज़र में प्रोसेस होती हैं। कोई भी विद्यार्थी फाइल हमारे सर्वर पर अपलोड नहीं की जाती।

---

## One-Click Bulk Workflow
1. Select mandatory batch size (**40**, **80**, or **120 STUDENTS**) in **Bulk Processing**.
2. Upload your Excel/CSV roster, ZIP archive, or multiple photos & signatures and confirm any unmatched files.
3. Use **Select All / Deselect All** or individual checkboxes, then click **Resize All Students** or **Resize Selected Students**.
4. Review the **Processing Summary Confirmation** (auto-filled from your saved Advanced Settings) and click **Start Automatic Processing**.
5. Track real-time progress in the **Live Processing Dashboard** (Overall %, Students/Photos/Signs Done, Pending, Failed/Review, Pause/Resume/Cancel/Retry Failed/Process Pending Only).
6. Upon completion, **Preview & Validation** opens automatically—click any image for full-size lightbox inspection, reprocess or edit individual items if needed, click **Approve All Valid Results**, and download directly or via **Download Center** without reprocessing.

---

## Smart Background Detection & Local AI
- **Photos:** Automatically analyses the existing background perimeter against your configured target colour (`White` or `Light Green`). Suitable matching backgrounds are retained cleanly; unsuitable/busy backgrounds trigger local on-device AI (`Xenova/modnet` or `briaai/RMBG-1.4` via ONNX Runtime Web). If AI fails or segmentation looks abnormal, the photo is marked **Needs Review** (never falsely approved).
- **Signatures:** Uses a dedicated local Web Worker (`js/workers/signature-worker.js`) for adaptive shadow removal and black/blue ink preservation—never applies portrait AI to signatures and never fabricates strokes.

---

## GitHub Pages Deployment Instructions
1. Extract `BSEB-Student-Photo-Signature-Studio.zip`.
2. Upload the complete `BSEB-Student-Photo-Signature-Studio/` folder contents to your GitHub repository.
3. Go to **Repository Settings → Pages → Deploy from a branch** (`main`, `/ (root)`).
4. Open your HTTPS GitHub Pages URL.

*Disclaimer: Initial presets (35×30 mm photo, 35×10 mm signature @ 300 DPI) are editable starting values and do not guarantee official BSEB portal approval.*
