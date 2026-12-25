# Computer Science Teacher IDCard Pro

**Official School ID Card Generator & Bulk Printing Portal** — Powered by **Computer Science Teacher** ([https://computerscienceteacher.in](https://computerscienceteacher.in))

A complete, 100% browser-based, GitHub Pages-ready **School ID Card Generator & Bulk Printing Portal** built with pure HTML5, CSS3, and Vanilla JavaScript. No backend, database, server, login system, or paid API is required.

All student data, Excel sheets, photographs, AI background removal, and vector CR80/A4 PDF exports execute **locally inside the user's browser**.

---

## Project Structure

```text
school-id-card-portal/
├── index.html
├── .nojekyll
├── README.md
├── css/
│   ├── style.css
│   └── responsive.css
├── js/
│   ├── storage.js              # IndexedDB (students, photos, assets) + localStorage settings + Backup/Restore
│   ├── excel.js                # Styled .xlsx templates, column mapping, validation, JSZip embedded photo extractor
│   ├── photo-manager.js        # Bulk photo upload, normalization & automatic filename-to-student matching
│   ├── background-removal.js   # Local Cropper.js editor + @imgly/background-removal AI cutout + offline fallback
│   ├── qr-code.js              # Offline embedded student & school details QR engine (SVG, Vector PDF, PNG, ZIP)
│   ├── id-card-designer.js     # 6 distinct CR80 ID card themes (Front & Back, Landscape & Portrait)
│   ├── pdf-generator.js        # Vector-based jsPDF CR80 renderer & A4 Duplex Print Sheet generator
│   └── app.js                  # Main dashboard & workflow controller
└── assets/
    ├── icons/favicon.svg
    ├── logos/cst-logo.jpg          # Official Computer Science Teacher logo
    ├── logos/default-school-crest.svg
    ├── templates/README.txt
    ├── models/README.txt
    └── fonts/README.txt
```

---

## How to Deploy on GitHub Pages

1. **Create a GitHub repository** (e.g., `school-id-card-portal`).
2. **Upload all files and folders** from `school-id-card-portal/` to the root of your repository (making sure `index.html` and `.nojekyll` are at the repository root).
3. Go to **Repository Settings → Pages**.
4. Under **Build and deployment → Source**, select **Deploy from a branch**.
5. Choose branch `main` (or `master`) and folder `/ (root)`, then click **Save**.
6. Wait 1–2 minutes and open `https://<your-username>.github.io/<repo-name>/`.

> All paths in the project use strict relative URLs (`./css/...`, `./js/...`, `./assets/...`), so the portal works cleanly inside any GitHub Pages repository subdirectory.

---

## How to Use the Portal

### 1. Configure School Profile
Open **School Profile** in the sidebar to enter your school name, address, phone, email, website, academic session, principal name, validity, emergency contact, motto, footer text, and rules. Upload your **School Logo**, **Principal Signature (PNG)**, and **School Stamp (PNG)**.

### 2. Download & Fill the Sample Excel Template
Go to **Excel Upload** and click either:
- **Download Sample Excel Template** (blank formatted `.xlsx` with 14 columns A–N + an `Instructions` worksheet), or
- **Download Sample Excel with Demo Student Data** (pre-filled with 8 sample students).

Keep Row 1 headers intact and enter one student per row with a unique **Admission Number** in Column A.

### 3. Insert Student Photographs Directly into Excel (Optional)
- In Microsoft Excel (`.xlsx`), click the student's cell in **Column N (`Student Photo`)**.
- Use **Insert → Pictures → Place in Cell** (Excel 365) or **Place over Cells** (classic Excel).
- Save as `.xlsx` and upload to the portal. The portal inspects the `.xlsx` ZIP structure via **JSZip + XML parsing** (`xl/drawings/drawing*.xml`, `xl/richData/*`, `xl/cellimages.xml`) and matches each embedded image to its student row automatically.
- Any image that cannot be reliably anchored to a single row is placed in the **Unmatched Photos** tray for safe manual assignment (never silently assigned to the wrong student).

### 4. Bulk Upload Photographs Separately (Alternative Method)
Open **Student Photos** and drag-and-drop multiple JPG/PNG/WEBP photographs:
- Name files by Admission Number (e.g., `ADM2026001.jpg` or `1001.png`) or exact Student Name for instant automatic matching.
- Assign any unmatched photos manually using the dropdown selector.

### 5. Local Photo Editing & AI Background Removal
Click **Edit / BG** on any student photograph to open the **Local Photo Editor**:
- **AI Remove Background (Local ONNX)**: Powered by `@imgly/background-removal`. On the first run, the browser downloads ~40 MB of ONNX/WASM model assets into the browser cache and executes locally with zero server uploads.
- **Self-Hosting AI Models**: If you want to host model files on GitHub Releases or `./assets/models/`, set the base URL under **Settings → Custom AI Background Removal Model Base URL**.
- **Passport Cropping & Backgrounds**: Crop to Passport (35:45), Square (1:1), or Free ratio; zoom, rotate, straighten, flip; and apply White, Passport Light Blue, Official Red, Transparent, or Custom background colors.

### 6. Design & Customize (6 Professional Themes)
Open **ID Card Designer** to switch between **Classic Blue**, **Modern Navy**, **Royal Red**, **Green Education**, **Minimal White**, and **Premium Gradient**, toggle Landscape (`85.60 × 53.98 mm`) or Portrait (`53.98 × 85.60 mm`), customize colors, font size, logo size, photo frame shape, and hide/show optional fields with live side-by-side Front & Back previews.

### 7. Bulk Generation, CR80 PDF & A4 Duplex Printing
- **CR80 Direct PDF**: Export exact `85.60 × 53.98 mm` vector PDFs for PVC card printers (Individual, Selected, All, Class-wise, Section-wise; Front, Back, or Combined).
- **A4 Print Sheet Generator (`210 × 297 mm`)**: Configure cards per page, margins, spacing, **Crop Marks**, **Cutting Guides**, and **Duplex Flip Alignment** (**Long-Edge Flip** mirrors columns on back pages; **Short-Edge Flip** mirrors rows on back pages) with a live A4 alignment preview before downloading.

---

### 8. Offline Embedded Student & School QR Codes
Every student ID card automatically includes a unique, **100% offline plain-text QR Code** (no URLs, no backend, no external webpage):
- **Encoded Details**: Student Full Name, Father's Name, Mother's Name, Admission Number, Class, Section, Roll Number, DOB, Gender, Blood Group, Address, Contact Number, Academic Session, plus School Name, School Address, **School UDISE Code**, School Contact Number, Principal Name, and School Email (blank fields are skipped automatically).
- **Customization**: In **ID Card Designer**, toggle QR visibility, choose **Front Side**, **Back Side**, or **Both**, adjust **QR Size (11–20 mm)** and **Position (Bottom Right / Bottom Left / Top Right)**, and inspect the exact encoded text live.
- **High-Resolution Vector Printing**: QR codes are drawn as pure vector modules directly inside CR80 and A4 PDFs with the `"SCAN FOR DETAILS"` caption.
- **Standalone Exports**: Download individual QR codes as high-resolution `.png` files from **Student Management** or **ID Card Designer**, or bulk-export all student QR codes in a single `.zip` archive from **Bulk Generation** or **PDF Download & Printing**.

---

## Browser Storage & Privacy Notice

- **Zero Server Transmission**: No student names, phone numbers, addresses, or photographs are ever sent to any backend or third-party server.
- **IndexedDB Persistence**: Student records and photos are stored locally in your browser's IndexedDB. Clearing browser site data, switching devices, or using Private/Incognito browsing will erase local data.
- **Regular Backups**: Always use **Backup & Restore → Download Complete Backup (.json)** after major imports or edits so you can restore your entire school project on any computer.
