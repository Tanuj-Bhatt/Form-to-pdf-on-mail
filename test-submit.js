const assert = require("assert");
const http = require("http");
const https = require("https");
const { EventEmitter } = require("events");
const fs = require("fs");
const path = require("path");

// Mock https.request for Resend API calls
let capturedResendPayload = null;
https.request = (options, callback) => {
  const reqEmitter = new EventEmitter();
  const chunks = [];
  reqEmitter.write = (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  reqEmitter.end = () => {
    capturedResendPayload = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    const resEmitter = new EventEmitter();
    resEmitter.statusCode = 200;
    callback(resEmitter);
    resEmitter.emit("data", Buffer.from(JSON.stringify({ id: "mock-resend-id" })));
    resEmitter.emit("end");
  };
  return reqEmitter;
};

process.env.RECIPIENT_EMAIL = "fixed-recipient@example.com";
process.env.RESEND_API_KEY = "re_test_123456";

const submitHandler = require("./api/submit");
const PUBLIC_DIR = path.join(__dirname, "public");

function buildMultipartBody(boundary, parts) {
  const chunks = [];
  for (const part of parts) {
    chunks.push(Buffer.from(`--${boundary}\r\n`));
    if (part.filename) {
      chunks.push(
        Buffer.from(
          `Content-Disposition: form-data; name="${part.name}"; filename="${part.filename}"\r\n` +
          `Content-Type: ${part.contentType || "application/octet-stream"}\r\n\r\n`
        )
      );
      chunks.push(Buffer.isBuffer(part.data) ? part.data : Buffer.from(part.data));
      chunks.push(Buffer.from("\r\n"));
    } else {
      chunks.push(Buffer.from(`Content-Disposition: form-data; name="${part.name}"\r\n\r\n`));
      chunks.push(Buffer.from(`${part.data}\r\n`));
    }
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`));
  return Buffer.concat(chunks);
}

async function runTests() {
  assert(fs.existsSync(path.join(PUBLIC_DIR, "index.html")), "public/index.html missing");
  assert(fs.existsSync(path.join(PUBLIC_DIR, "styles.css")), "public/styles.css missing");
  assert(fs.existsSync(path.join(PUBLIC_DIR, "app.js")), "public/app.js missing");

  const server = http.createServer((req, res) => {
    if (req.url === "/api/submit") {
      submitHandler(req, res);
    } else {
      res.statusCode = 404;
      res.end("Not found");
    }
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();

  try {
    const boundary = "----TestBoundary123456";
    const body = buildMultipartBody(boundary, [
      { name: "applicantName", data: "John Doe" },
      {
        name: "applicationPdf",
        filename: "Application_John_Doe.pdf",
        contentType: "application/pdf",
        data: Buffer.from("%PDF-1.4 mock-form-pdf")
      },
      {
        name: "documents",
        filename: "Educational_documents__degree.pdf",
        contentType: "application/pdf",
        data: Buffer.from("%PDF-1.4 mock-degree")
      },
      {
        name: "documents",
        filename: "Previous_employment_documents__relieving.pdf",
        contentType: "application/pdf",
        data: Buffer.from("%PDF-1.4 mock-relieving")
      },
      {
        name: "documents",
        filename: "Basic_identification_documents__id_card.jpg",
        contentType: "image/jpeg",
        data: Buffer.from("mock-jpg-bytes")
      }
    ]);

    const response = await new Promise((resolve, reject) => {
      const req = http.request(
        {
          hostname: "127.0.0.1",
          port,
          path: "/api/submit",
          method: "POST",
          headers: {
            "Content-Type": `multipart/form-data; boundary=${boundary}`,
            "Content-Length": body.length
          }
        },
        (res) => {
          const resChunks = [];
          res.on("data", (c) => resChunks.push(c));
          res.on("end", () => {
            resolve({
              status: res.statusCode,
              body: JSON.parse(Buffer.concat(resChunks).toString("utf8"))
            });
          });
        }
      );
      req.on("error", reject);
      req.write(body);
      req.end();
    });

    assert.strictEqual(response.status, 200, `Expected 200, got ${response.status}`);
    assert.strictEqual(response.body.ok, true);
    assert.strictEqual(response.body.documentCount, 3);

    assert(capturedResendPayload, "Resend API was not called");
    assert.deepStrictEqual(capturedResendPayload.to, ["fixed-recipient@example.com"]);
    assert.strictEqual(capturedResendPayload.subject, "Employment Application - John Doe");
    assert.strictEqual(capturedResendPayload.attachments.length, 4, "Expected 1 form PDF + 3 separate documents");
    assert.strictEqual(capturedResendPayload.attachments[0].filename, "Application_John_Doe.pdf");
    assert.strictEqual(capturedResendPayload.attachments[1].filename, "Educational_documents__degree.pdf");
    assert.strictEqual(capturedResendPayload.attachments[2].filename, "Previous_employment_documents__relieving.pdf");
    assert.strictEqual(capturedResendPayload.attachments[3].filename, "Basic_identification_documents__id_card.jpg");

    console.log("ALL TESTS PASSED: Resend API + Form PDF + 3 separate document attachments verified.");
  } finally {
    server.close();
  }
}

runTests().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});
