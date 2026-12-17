const fs = require("fs");
const path = require("path");
const https = require("https");
const Busboy = require("busboy");
const nodemailer = require("nodemailer");

const MAX_FILE_BYTES = 4.5 * 1024 * 1024;

function parseMultipart(req) {
  return new Promise((resolve, reject) => {
    const contentType = req.headers["content-type"] || "";
    if (!contentType.includes("multipart/form-data")) {
      reject(new Error("Expected multipart/form-data request."));
      return;
    }

    const busboy = Busboy({
      headers: req.headers,
      limits: {
        fileSize: MAX_FILE_BYTES,
        files: 25
      }
    });

    const fields = {};
    let applicationPdf = null;
    const documents = [];
    let limitExceeded = false;

    busboy.on("field", (name, value) => {
      fields[name] = value;
    });

    busboy.on("file", (fieldname, fileStream, info) => {
      const { filename, mimeType } = info;
      const chunks = [];

      fileStream.on("data", (chunk) => {
        chunks.push(chunk);
      });

      fileStream.on("limit", () => {
        limitExceeded = true;
      });

      fileStream.on("end", () => {
        const buffer = Buffer.concat(chunks);
        if (!buffer.length) return;

        const fileEntry = {
          filename: filename || "attachment",
          content: buffer,
          contentType: mimeType || "application/octet-stream"
        };

        if (fieldname === "applicationPdf") {
          applicationPdf = fileEntry;
        } else if (fieldname === "documents") {
          documents.push(fileEntry);
        }
      });
    });

    busboy.on("error", (err) => reject(err));
    busboy.on("finish", () => {
      if (limitExceeded) {
        reject(new Error("One or more files exceeded the maximum allowed size."));
        return;
      }
      resolve({ fields, applicationPdf, documents });
    });

    req.pipe(busboy);
  });
}

function sendViaResend({ apiKey, from, to, subject, text, html, attachments }) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify({
      from,
      to: [to],
      subject,
      text,
      html,
      attachments: attachments.map((att) => ({
        filename: att.filename,
        content: att.content.toString("base64")
      }))
    });

    const req = https.request(
      {
        hostname: "api.resend.com",
        path: "/emails",
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(payload)
        }
      },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          const bodyText = Buffer.concat(chunks).toString("utf8");
          if (res.statusCode >= 200 && res.statusCode < 300) {
            resolve(JSON.parse(bodyText || "{}"));
          } else {
            let msg = `Resend API error (HTTP ${res.statusCode})`;
            try {
              const parsed = JSON.parse(bodyText);
              if (parsed.message) msg = parsed.message;
            } catch (_) {}
            reject(new Error(msg));
          }
        });
      }
    );

    req.on("error", reject);
    req.write(payload);
    req.end();
  });
}

function createSmtpTransporter() {
  const host = process.env.SMTP_HOST || "smtp.gmail.com";
  const port = Number(process.env.SMTP_PORT || 465);
  const secure = process.env.SMTP_SECURE ? process.env.SMTP_SECURE === "true" : port === 465;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  return nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass }
  });
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.statusCode = 405;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: "Method not allowed" }));
    return;
  }

  const recipient = process.env.RECIPIENT_EMAIL;
  const resendApiKey = process.env.RESEND_API_KEY;
  const hasSmtp = Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
  const isDemoMode = process.env.DEMO_MODE === "true" && !resendApiKey && !hasSmtp;

  if (!recipient && !isDemoMode) {
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: "RECIPIENT_EMAIL is not configured on the server." }));
    return;
  }

  if (!resendApiKey && !hasSmtp && !isDemoMode) {
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        error: "Email provider is not configured. Set RESEND_API_KEY (recommended) or SMTP credentials."
      })
    );
    return;
  }

  try {
    const { fields, applicationPdf, documents } = await parseMultipart(req);

    if (!applicationPdf) {
      res.statusCode = 400;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ error: "Application PDF is missing." }));
      return;
    }

    const applicantName = (fields.applicantName || "Applicant").trim();
    const attachments = [applicationPdf, ...documents];
    const subject = `Employment Application - ${applicantName}`;

    const docListText = documents.map((d, idx) => `  ${idx + 1}. ${d.filename}`).join("\n");
    const docListHtml = documents.map((d) => `<li>${escapeHtml(d.filename)}</li>`).join("");

    const text = [
      `New employment application received from ${applicantName}.`,
      "",
      `Attached Application Form PDF: ${applicationPdf.filename}`,
      documents.length
        ? `Attached Supporting Documents (${documents.length}):\n${docListText}`
        : "No supporting documents attached."
    ].join("\n");

    const html = `
      <div style="font-family: Arial, sans-serif; color: #23363a; line-height: 1.5;">
        <h2 style="color: #173f3a; margin-bottom: 8px;">New Employment Application</h2>
        <p><strong>Applicant:</strong> ${escapeHtml(applicantName)}</p>
        <p><strong>Application Form PDF:</strong> ${escapeHtml(applicationPdf.filename)}</p>
        <p><strong>Supporting Documents (${documents.length} separate attachments):</strong></p>
        <ul>${docListHtml}</ul>
      </div>
    `;

    if (isDemoMode) {
      const safeFolder = `${Date.now()}_${applicantName.replace(/[^a-zA-Z0-9_-]+/g, "_") || "Applicant"}`;
      const outDir = path.join(process.cwd(), "demo_submissions", safeFolder);
      fs.mkdirSync(outDir, { recursive: true });
      for (const att of attachments) {
        fs.writeFileSync(path.join(outDir, att.filename), att.content);
      }
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          ok: true,
          demo: true,
          documentCount: documents.length,
          savedFolder: outDir,
          files: attachments.map((a) => a.filename)
        })
      );
      return;
    }

    if (resendApiKey) {
      const from = process.env.FROM_EMAIL || "Application Portal <onboarding@resend.dev>";
      await sendViaResend({
        apiKey: resendApiKey,
        from,
        to: recipient,
        subject,
        text,
        html,
        attachments
      });
    } else {
      const transporter = createSmtpTransporter();
      const fromEmail = process.env.FROM_EMAIL || process.env.SMTP_USER;
      await transporter.sendMail({
        from: `"Application Portal" <${fromEmail}>`,
        to: recipient,
        subject,
        text,
        html,
        attachments
      });
    }

    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        ok: true,
        documentCount: documents.length
      })
    );
  } catch (err) {
    console.error("Submit error:", err);
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: err.message || "Failed to send application email." }));
  }
};
