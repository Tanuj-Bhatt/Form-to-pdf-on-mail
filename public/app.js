// ============================================================================
// CONFIGURATION: Set the single fixed recipient email (or FormSubmit token)
// ============================================================================
const RECIPIENT_EMAIL = "tanujbhatt.work@gmail.com";

// Form definition matching https://sukhmaagroupofcompanies.netlify.app
// Field tuple: [label, type ("t" text, "d" date, "a" textarea, "e" email, or string[] options), required (1 or 0)]
const SECTIONS = [
  [
    "Personal details",
    [
      ["Employee ID (IFFCO TOKIO), if issued", "t", 0],
      ["Title", ["Mr", "Mrs", "Ms", "Dr"], 1],
      ["First name", "t", 1],
      ["Middle name", "t", 0],
      ["Last name", "t", 1],
      ["Current organization", "t", 0],
      ["Nationality", "t", 1],
      ["Gender", ["Male", "Female"], 1],
      ["Date of birth", "d", 1],
      ["Father’s name", "t", 1]
    ]
  ],
  [
    "Education details (highest qualification)",
    [
      ["Highest qualification with specialization", "t", 1],
      ["Institution name & city (school / college)", "t", 1],
      ["University name & city / board", "t", 1],
      ["Period from", "d", 1],
      ["Period to", "d", 1],
      ["Program", ["Full time", "Part time"], 1],
      ["% Marks / CGPA", "t", 0],
      ["Reasons for gap in education, if any", "a", 0]
    ]
  ],
  [
    "Employment details",
    [
      ["Company name", "t", 1],
      ["Address (main office & branch where worked) with company board line", "a", 1],
      ["Employment type", ["Permanent", "Contract"], 1],
      ["Designation / position held", "t", 1],
      ["Reported to (name, position & direct contact number)", "a", 1],
      ["Employment period from", "d", 1],
      ["Employment period to", "d", 1],
      ["Emp code / personnel no.", "t", 1],
      ["UAN", "t", 0],
      ["Reasons for leaving", "a", 1],
      ["Mode of separation", ["Resignation", "Termination", "Absconded", "Closed operations", "Others"], 1]
    ]
  ],
  [
    "HR reference – last employer (who issued your experience / relieving letter)",
    [
      ["HR name", "t", 1],
      ["HR contact details", "t", 1],
      ["HR email ID", "e", 1],
      ["Additional information", "a", 0]
    ]
  ]
];

const DOCUMENT_GROUPS = [
  "Educational documents",
  "Previous employment documents",
  "Basic identification documents"
];

const CONSENT_TEXT =
  "I hereby authorize IFFCO Tokio General Insurance Company Limited and its representative to verify information provided in my application of employment and to conduct enquiries as may be necessary at the company’s discretion. I authorize all persons who may have information relevant to this enquiry to disclose it to IFFCO Tokio General Insurance Company Limited or its representatives.";

const MAX_PAYLOAD_BYTES = 9 * 1024 * 1024; // Keep total attachments under ~9 MB for FormSubmit

const formEl = document.getElementById("application-form");
const msgEl = document.getElementById("status-msg");
const successEl = document.getElementById("success-panel");
const successSummaryEl = document.getElementById("success-summary");
const submitAnotherBtn = document.getElementById("submit-another");
const $ = (id) => document.getElementById(id);
const pad2 = (n) => String(n).padStart(2, "0");

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderForm() {
  let fieldIndex = 0;

  const sectionsHtml = SECTIONS.map(([heading, fields], si) => {
    const fieldsHtml = fields
      .map(([label, type, required]) => {
        const id = `x${fieldIndex++}`;
        const reqAttr = required ? "required" : "";
        let controlHtml = "";

        if (Array.isArray(type)) {
          controlHtml = `<select id="${id}" ${reqAttr}><option value="">Select</option>${type
            .map((opt) => `<option value="${escapeHtml(opt)}">${escapeHtml(opt)}</option>`)
            .join("")}</select>`;
        } else if (type === "a") {
          controlHtml = `<textarea id="${id}" ${reqAttr} rows="2"></textarea>`;
        } else {
          const inputType = type === "d" ? "date" : type === "e" ? "email" : "text";
          const defaultVal =
            label === "Current organization"
              ? 'value="IFFCO Tokio General Insurance Company Ltd."'
              : "";
          controlHtml = `<input id="${id}" type="${inputType}" ${reqAttr} ${defaultVal}>`;
        }

        return `<label><span>${escapeHtml(label)}${required ? " <em>*</em>" : ""}</span>${controlHtml}</label>`;
      })
      .join("");

    return `
      <section class="card">
        <div class="sec-head">
          <span class="sec-no">${pad2(si + 1)}</span>
          <h2>${escapeHtml(heading)}</h2>
        </div>
        <div class="grid">${fieldsHtml}</div>
      </section>
    `;
  }).join("");

  const uploadsHtml = `
    <section class="card">
      <div class="sec-head">
        <span class="sec-no">${pad2(SECTIONS.length + 1)}</span>
        <h2>Supporting documents</h2>
      </div>
      <p class="sec-note">
        Upload PDF, JPG, or PNG files without password protection. Each uploaded document will be sent as a separate attachment in the email alongside your application PDF. Keep total size under 9 MB.
      </p>
      <div class="uploads">
        ${DOCUMENT_GROUPS.map(
          (groupLabel, i) => `
            <label class="up">
              <span class="up-label">${escapeHtml(groupLabel)} <em>*</em></span>
              <input type="file" id="d${i}" accept="application/pdf,image/jpeg,image/png" multiple required>
              <span class="up-hint" id="h${i}">No files selected</span>
            </label>
          `
        ).join("")}
      </div>
      <div class="size-meter" id="size-meter">Total attachment size: 0 KB / 9 MB</div>
    </section>
  `;

  const declarationHtml = `
    <section class="card">
      <div class="sec-head">
        <span class="sec-no">${pad2(SECTIONS.length + 2)}</span>
        <h2>Declaration</h2>
      </div>
      <label class="consent">
        <input type="checkbox" id="ok" required>
        <span>${escapeHtml(CONSENT_TEXT)} <em>*</em></span>
      </label>
      <div class="actions">
        <button type="submit" id="go">Submit application</button>
      </div>
    </section>
  `;

  formEl.innerHTML = sectionsHtml + uploadsHtml + declarationHtml;

  DOCUMENT_GROUPS.forEach((_, i) => {
    $(`d${i}`).addEventListener("change", (e) => {
      const files = [...e.target.files];
      const hint = $(`h${i}`);
      hint.textContent = files.length ? files.map((f) => f.name).join(", ") : "No files selected";
      hint.title = hint.textContent;
      hint.classList.toggle("has", files.length > 0);
      updateSizeMeter();
    });
  });
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function updateSizeMeter() {
  const totalBytes = DOCUMENT_GROUPS.reduce((sum, _, i) => {
    const input = $(`d${i}`);
    if (!input) return sum;
    return sum + [...input.files].reduce((s, f) => s + f.size, 0);
  }, 0);

  const meter = $("size-meter");
  if (!meter) return;
  meter.textContent = `Total raw document size: ${formatBytes(totalBytes)} (max 9 MB)`;
  meter.classList.toggle("over", totalBytes > MAX_PAYLOAD_BYTES);
}

// Generate a clean, formatted A4 PDF of the entire form
function buildApplicationPdf() {
  const doc = new window.jspdf.jsPDF({ unit: "mm", format: "a4" });
  const pageWidth = 210;
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;
  let y = 18;
  let fieldIndex = 0;

  const ensureSpace = (neededMm) => {
    if (y + neededMm > 280) {
      doc.addPage();
      y = 18;
    }
  };

  // Top header block
  doc.setFillColor(23, 63, 58);
  doc.rect(0, 0, pageWidth, 28, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text("Employment Application Form", margin, 13);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text("IFFCO Tokio General Insurance Company Ltd.  |  Submitted: " + new Date().toLocaleDateString("en-GB"), margin, 21);

  y = 38;
  doc.setTextColor(35, 54, 58);

  for (const [heading, fields] of SECTIONS) {
    ensureSpace(16);
    doc.setFillColor(232, 243, 238);
    doc.rect(margin, y - 5, contentWidth, 8, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(23, 63, 58);
    doc.text(heading, margin + 2, y + 0.5);
    y += 8;

    for (const [label, type] of fields) {
      let value = $(`x${fieldIndex++}`).value.trim();
      if (type === "d" && value) {
        value = value.split("-").reverse().join("/");
      }
      const displayVal = value || "-";
      const labelLines = doc.splitTextToSize(label, contentWidth);
      const valLines = doc.splitTextToSize(displayVal, contentWidth);
      const blockHeight = labelLines.length * 4.2 + valLines.length * 5 + 3.5;

      ensureSpace(blockHeight);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
      doc.setTextColor(93, 112, 116);
      doc.text(labelLines, margin, y);
      y += labelLines.length * 4.2;

      doc.setFont("helvetica", "normal");
      doc.setFontSize(10.5);
      doc.setTextColor(35, 54, 58);
      doc.text(valLines, margin, y);
      y += valLines.length * 5 + 3;
    }

    y += 2;
  }

  // Attached documents summary
  ensureSpace(22);
  doc.setFillColor(232, 243, 238);
  doc.rect(margin, y - 5, contentWidth, 8, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(23, 63, 58);
  doc.text("Supporting Documents Attached Separately", margin + 2, y + 0.5);
  y += 8;

  DOCUMENT_GROUPS.forEach((groupLabel, i) => {
    const files = [...$(`d${i}`).files];
    const names = files.length ? files.map((f) => f.name).join(", ") : "None";
    const lineText = `${groupLabel}: ${names}`;
    const lines = doc.splitTextToSize(lineText, contentWidth);
    ensureSpace(lines.length * 4.8 + 2);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(35, 54, 58);
    doc.text(lines, margin, y);
    y += lines.length * 4.8 + 2;
  });

  y += 3;

  // Declaration
  const consentLines = doc.splitTextToSize(CONSENT_TEXT, contentWidth);
  ensureSpace(18 + consentLines.length * 4.5);
  doc.setFillColor(232, 243, 238);
  doc.rect(margin, y - 5, contentWidth, 8, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(23, 63, 58);
  doc.text("Declaration", margin + 2, y + 0.5);
  y += 8;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(35, 54, 58);
  doc.text(consentLines, margin, y);
  y += consentLines.length * 4.5 + 4;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text("Accepted by the applicant on " + new Date().toLocaleDateString("en-GB"), margin, y);

  // Page numbers
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(138, 153, 156);
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - margin, 290, { align: "right" });
  }

  return doc.output("blob");
}

// Optimize large images (resize max 1600px, JPEG 0.78) to keep uploads fast and under 9 MB
async function optimizeImageIfNeeded(file) {
  if (!/^image\/(jpeg|png)$/i.test(file.type) || file.size < 350 * 1024) {
    return file;
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    if (typeof img.decode === "function") {
      await img.decode();
    } else {
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
      });
    }
    const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.78));
    if (!blob || blob.size >= file.size) {
      return file;
    }
    const baseName = file.name.replace(/\.[^.]+$/, "");
    return new File([blob], `${baseName}.jpg`, { type: "image/jpeg" });
  } finally {
    URL.revokeObjectURL(url);
  }
}

function sanitizeFileSegment(text) {
  return String(text || "Applicant")
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "") || "Applicant";
}

function setSubmitting(isSubmitting, message = "") {
  const btn = $("go");
  if (btn) {
    btn.disabled = isSubmitting;
    btn.textContent = isSubmitting ? "Preparing & sending…" : "Submit application";
  }
  msgEl.textContent = message;
}

// Submit via FormSubmit (multipart/form-data POST) with form PDF + separate document attachments
function submitViaFormSubmit(applicantName, allFiles) {
  const outForm = document.createElement("form");
  outForm.method = "POST";
  outForm.enctype = "multipart/form-data";
  outForm.hidden = true;
  outForm.action = `https://formsubmit.co/${encodeURIComponent(RECIPIENT_EMAIL)}`;

  const fields = {
    _subject: `Employment Application - ${applicantName}`,
    _captcha: "false",
    _next: `${window.location.origin}${window.location.pathname}?sent=1`,
    name: applicantName,
    message: `New employment application from ${applicantName}. Attached: 1 Application Form PDF and ${allFiles.length - 1} separate supporting document(s).`
  };

  for (const [key, val] of Object.entries(fields)) {
    const input = document.createElement("input");
    input.type = "hidden";
    input.name = key;
    input.value = val;
    outForm.appendChild(input);
  }

  // Attach Application PDF + each document as separate files in the email
  allFiles.forEach((file, idx) => {
    const fileInput = document.createElement("input");
    fileInput.type = "file";
    fileInput.name = idx === 0 ? "attachment" : `attachment_${idx + 1}`;
    const dt = new DataTransfer();
    dt.items.add(file);
    fileInput.files = dt.files;
    outForm.appendChild(fileInput);
  });

  document.body.appendChild(outForm);
  outForm.submit();
}

renderForm();

// Handle return from FormSubmit (?sent=1)
if (new URLSearchParams(window.location.search).has("sent")) {
  formEl.hidden = true;
  successSummaryEl.textContent = "Thank you. Your application PDF and separate supporting documents have been sent.";
  successEl.hidden = false;
}

window.addEventListener("pageshow", () => {
  setSubmitting(false, "");
});

submitAnotherBtn.addEventListener("click", () => {
  window.history.replaceState({}, "", window.location.pathname);
  formEl.reset();
  formEl.classList.remove("tried");
  DOCUMENT_GROUPS.forEach((_, i) => {
    const hint = $(`h${i}`);
    hint.textContent = "No files selected";
    hint.classList.remove("has");
  });
  updateSizeMeter();
  successEl.hidden = true;
  formEl.hidden = false;
  setSubmitting(false, "");
});

formEl.addEventListener("submit", async (e) => {
  e.preventDefault();
  formEl.classList.add("tried");
  msgEl.textContent = "";

  if (!RECIPIENT_EMAIL || RECIPIENT_EMAIL === "YOUR_RECIPIENT_EMAIL@example.com") {
    setSubmitting(false, "Please set RECIPIENT_EMAIL at the top of public/app.js before submitting.");
    return;
  }

  const invalid = formEl.querySelector("input:invalid, select:invalid, textarea:invalid");
  if (invalid) {
    setSubmitting(false, "Please complete the fields outlined in red.");
    invalid.focus();
    invalid.scrollIntoView({ block: "center" });
    return;
  }

  if (!window.jspdf) {
    setSubmitting(false, "PDF generator did not load. Please check your internet connection and reload.");
    return;
  }

  const firstName = $("x2").value.trim();
  const lastName = $("x4").value.trim();
  const applicantName = `${firstName} ${lastName}`.trim() || "Applicant";
  const safeName = sanitizeFileSegment(applicantName);

  setSubmitting(true, "");

  try {
    const pdfBlob = buildApplicationPdf();
    const pdfFile = new File([pdfBlob], `Application_${safeName}.pdf`, { type: "application/pdf" });
    const allFiles = [pdfFile];
    let totalSize = pdfFile.size;

    for (let i = 0; i < DOCUMENT_GROUPS.length; i++) {
      const groupPrefix = sanitizeFileSegment(DOCUMENT_GROUPS[i]);
      const files = [...$(`d${i}`).files];
      for (const rawFile of files) {
        const processed = await optimizeImageIfNeeded(rawFile);
        totalSize += processed.size;
        const prefixedName = `${groupPrefix}__${processed.name}`;
        allFiles.push(new File([processed], prefixedName, { type: processed.type || "application/octet-stream" }));
      }
    }

    if (totalSize > MAX_PAYLOAD_BYTES) {
      setSubmitting(
        false,
        `Total attachment size (${formatBytes(totalSize)}) exceeds the 9 MB limit. Please choose smaller files.`
      );
      return;
    }

    submitViaFormSubmit(applicantName, allFiles);
  } catch (err) {
    setSubmitting(false, err.message || "Failed to prepare application. Please try again.");
  }
});
