const express = require("express");
const multer = require("multer");
const dotenv = require("dotenv");
const { Pool } = require("pg");
const { S3Client, PutObjectCommand } = require("@aws-sdk/client-s3");
const { randomUUID } = require("crypto");

dotenv.config();

const app = express();
const port = process.env.PORT || 3000;

app.use(express.static("public"));
app.use(express.json());

const requiredEnv = ["DATABASE_URL", "AWS_REGION", "AWS_BUCKET_NAME"];
const missingEnv = requiredEnv.filter((key) => !process.env[key]);

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DB_SSL === "false" ? false : { rejectUnauthorized: false }
});

const s3 = new S3Client({
  region: process.env.AWS_REGION
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }
});

app.get("/health", (_req, res) => {
  res.json({
    ok: true,
    message: "Server is running",
    missingEnv,
    timestamp: new Date().toISOString()
  });
});

app.get("/db-test", async (_req, res) => {
  try {
    const result = await pool.query("SELECT NOW() AS now");
    res.json({ ok: true, dbTime: result.rows[0].now });
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

app.post("/upload", upload.single("file"), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ ok: false, error: "No file provided" });
  }

  try {
    const ext = req.file.originalname.includes(".")
      ? req.file.originalname.slice(req.file.originalname.lastIndexOf("."))
      : "";

    const key = `uploads/${Date.now()}-${randomUUID()}${ext}`;

    await s3.send(
      new PutObjectCommand({
        Bucket: process.env.AWS_BUCKET_NAME,
        Key: key,
        Body: req.file.buffer,
        ContentType: req.file.mimetype
      })
    );

    const fileUrl = `https://${process.env.AWS_BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/${key}`;

    res.json({
      ok: true,
      key,
      fileUrl
    });
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

app.use((error, _req, res, _next) => {
  res.status(500).json({ ok: false, error: error.message || "Internal error" });
});

app.listen(port, () => {
  console.log(`Server started on port ${port}`);
});
