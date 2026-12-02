import "dotenv/config";
import mongoose from "mongoose";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import sanitizeHtml from "sanitize-html";
import jwt from "jsonwebtoken";
import bcrypt from "bcrypt";
import sharp from "sharp";
import path from "path";

import EmailModel from "./models/EmailModel.js";
import AdminModel from "./models/AdminModel.js";
import BlogModel from "./models/BlogModel.js";
import CategoryModel from "./models/CategoryModel.js";
import verifyAccessToken from "./middleware/verifyAccessToken.js";
import upload from "./middleware/upload.js";
import ImageKit, { toFile } from "@imagekit/nodejs";
import { sendNewPostEmail } from "./utils/sendNewPostEmail.js";
import verifyRefreshToken from "./middleware/verifyRefreshToken.js";

const REQUIRED_ENV = [
  "MONGODB_URI",
  "JWT_SECRET",
  "REFRESH_SECRET",
  "IMAGEKIT_PRIVATE_KEY",
  "NEXT_PUBLIC_SITE_URL",
  "PORT",
];

for (const key of REQUIRED_ENV) {
  if (!process.env[key]) {
    console.error(`Missing required environment variable: ${key}`);
    process.exit(1);
  }
}

const imagekit = new ImageKit({
  privateKey: process.env.IMAGEKIT_PRIVATE_KEY,
});

const JWT_SECRET = process.env.JWT_SECRET;
const REFRESH_SECRET = process.env.REFRESH_SECRET;
const IS_PROD = process.env.NODE_ENV === "production";
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const getRefreshCookieOptions = () => ({
  httpOnly: true,
  secure: IS_PROD,
  sameSite: IS_PROD ? "none" : "lax",
  path: "/",
  maxAge: 7 * 24 * 60 * 60 * 1000,
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, msg: "Too many attempts. Please try again later." },
});

const emailLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, msg: "Too many requests. Please try again later." },
});

const app = express();

app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(helmet());
app.use(express.json({ limit: "100kb" }));

const allowedOrigins = [process.env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, "")];

const verifyOrigin = (req, res, next) => {
  const origin = req.headers.origin?.replace(/\/$/, "");
  if (!origin || !allowedOrigins.includes(origin)) {
    return res.status(403).json({ success: false, msg: "Forbidden origin" });
  }
  next();
};

const corsOptions = {
  origin: function (origin, callback) {
    const cleanOrigin = origin?.replace(/\/$/, "");
    if (!cleanOrigin || allowedOrigins.includes(cleanOrigin)) {
      return callback(null, true);
    }
    return callback(new Error("Not allowed by CORS"));
  },
  credentials: true,
  optionsSuccessStatus: 200,
};

app.use(cors(corsOptions));
app.use(cookieParser());

mongoose
  .connect(process.env.MONGODB_URI)
  .then(() => console.log("MongoDB connected"))
  .catch((err) => {
    console.error("MongoDB connection error:", err);
    process.exit(1);
  });

// Subscribe Email
app.post("/email", emailLimiter, async (req, res) => {
  try {
    if (typeof req.body.email !== "string") {
      return res.status(400).json({ success: false, msg: "Valid email is required" });
    }
    const email = req.body.email.trim().toLowerCase();
    if (!email || email.length > 254 || !EMAIL_REGEX.test(email)) {
      return res.status(400).json({ success: false, msg: "Valid email is required" });
    }

    const exists = await EmailModel.findOne({ email });
    if (exists) {
      return res
        .status(409)
        .json({ success: false, msg: "Already subscribed" });
    }

    await EmailModel.create({ email });
    return res.json({ success: true, msg: "Thank you for subscribing!" });
  } catch (error) {
    console.error("POST /email Error:", error);
    if (error.code === 11000) {
      return res
        .status(409)
        .json({ success: false, msg: "Already subscribed" });
    }
    return res
      .status(500)
      .json({ success: false, msg: "Something went wrong" });
  }
});

// Get all subscribed emails
app.get("/email", verifyAccessToken, async (req, res) => {
  try {
    const emails = await EmailModel.find({});
    return res.json({ success: true, emails });
  } catch (error) {
    console.error("GET /email Error:", error.message);
    return res
      .status(500)
      .json({ success: false, msg: "Failed to fetch emails" });
  }
});

// Delete email
app.delete("/email", verifyAccessToken, async (req, res) => {
  try {
    const id = req.query.id;
    if (typeof id !== "string" || !mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, msg: "Valid ID is required" });
    }
    await EmailModel.findByIdAndDelete(id);
    return res.json({ success: true, msg: "Email deleted successfully" });
  } catch (error) {
    console.error("DELETE /email Error:", error.message);
    return res
      .status(500)
      .json({ success: false, msg: "Failed to delete email" });
  }
});

// Unsubscribe
app.post("/unsubscribe", emailLimiter, async (req, res) => {
  const { token } = req.body;

  if (typeof token !== "string" || !token.trim()) {
    return res.status(400).json({ success: false, message: "Missing token" });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    if (decoded.purpose !== "unsubscribe" || typeof decoded.email !== "string") {
      return res
        .status(401)
        .json({ success: false, message: "Invalid or expired token" });
    }

    await EmailModel.deleteOne({ email: decoded.email });
    return res.json({ success: true, message: "You have been unsubscribed" });
  } catch (error) {
    return res
      .status(401)
      .json({ success: false, message: "Invalid or expired token" });
  }
});

// Get categories
app.get("/category", async (req, res) => {
  try {
    const categories = await CategoryModel.find({}, "name");
    return res.json({ success: true, categories });
  } catch (error) {
    console.error("GET /get-categories Error:", error);
    return res
      .status(500)
      .json({ success: false, msg: "Failed to fetch categories" });
  }
});

// Add category
app.post("/category", verifyAccessToken, async (req, res) => {
  try {
    if (typeof req.body.name !== "string") {
      return res.status(400).json({ success: false, msg: "Name is required" });
    }
    const name = req.body.name.trim();
    if (!name || name.length > 100) {
      return res.status(400).json({ success: false, msg: "Valid category name is required" });
    }
    const exists = await CategoryModel.findOne({ name });
    if (exists) {
      return res
        .status(400)
        .json({ success: false, msg: "Category already exists" });
    }
    await CategoryModel.create({ name });
    return res.json({ success: true, msg: "Category added successfully" });
  } catch (error) {
    console.error("POST /category Error:", error);
    return res
      .status(500)
      .json({ success: false, msg: "Failed to add category" });
  }
});

// Delete category
app.delete("/category", verifyAccessToken, async (req, res) => {
  try {
    const id = req.query.id;
    if (typeof id !== "string" || !mongoose.Types.ObjectId.isValid(id)) {
      return res
        .status(400)
        .json({ success: false, msg: "Valid Category ID is required" });
    }
    const category = await CategoryModel.findById(id);
    if (!category) {
      return res
        .status(404)
        .json({ success: false, msg: "Category not found" });
    }
    await CategoryModel.findByIdAndDelete(id);
    return res.json({ success: true, msg: "Category deleted successfully" });
  } catch (error) {
    console.error("DELETE /category Error:", error);
    return res.status(500).json({ success: false, msg: "Delete failed" });
  }
});

// Add blog
app.post("/blog", verifyAccessToken, upload.single("image"), async (req, res) => {
  try {
    const { title, description, category } = req.body;
    const image = req.file;

    if (typeof title !== "string" || !title.trim() || title.trim().length > 200) {
      return res.status(400).json({ success: false, msg: "Valid title is required (max 200 chars)" });
    }
    if (typeof description !== "string" || !description.trim() || description.length > 100000) {
      return res
        .status(400)
        .json({ success: false, msg: "Valid description is required" });
    }
    if (typeof category !== "string" || !category.trim() || category.trim().length > 100) {
      return res
        .status(400)
        .json({ success: false, msg: "Valid category is required" });
    }

    const cleanTitle = title.trim();
    const cleanCategory = category.trim();
    const cleanDescription = sanitizeHtml(description, {
      allowedTags: sanitizeHtml.defaults.allowedTags.concat(["img", "h1", "h2", "u", "s"]),
      allowedAttributes: {
        ...sanitizeHtml.defaults.allowedAttributes,
        img: ["src", "alt", "width", "height"],
        a: ["href", "target", "rel"],
      },
      allowedSchemes: ["http", "https", "mailto"],
    });

    if (!image || !image.buffer) {
      return res
        .status(400)
        .json({ success: false, msg: "Invalid image file" });
    }

    const metadata = await sharp(image.buffer).metadata();
    const { width, height, format } = metadata;

    if (format !== "jpeg") {
      return res
        .status(400)
        .json({ success: false, msg: "Only JPEG images are allowed" });
    }

    if (!width || !height) {
      return res
        .status(400)
        .json({ success: false, msg: "Unable to read image dimensions" });
    }

    if (width < 1280 || height < 720) {
      return res.status(400).json({
        success: false,
        msg: "Image must be at least 1280x720 in dimensions",
      });
    }

    let finalBuffer;
    if (width > 1280 || height > 720) {
      finalBuffer = await sharp(image.buffer)
        .resize(1280, 720, { fit: "cover" })
        .jpeg({ quality: 90 })
        .toBuffer();
    } else {
      finalBuffer = image.buffer;
    }

    const originalName = path.parse(image.originalname).name;
    const filename = `${Date.now()}_${originalName}.jpg`;

    const uploadRes = await imagekit.files.upload({
      file: await toFile(finalBuffer, filename),
      fileName: filename,
      folder: "/blogs",
    });

    const admin = await AdminModel.findOne().lean();
    if (!admin || !admin.author || !admin.authorImg) {
      return res
        .status(500)
        .json({ success: false, msg: "Admin details missing" });
    }

    const blogData = {
      title: cleanTitle,
      description: cleanDescription,
      category: cleanCategory,
      image: uploadRes.url,
      imagekitFileId: uploadRes.fileId,
      author: admin.author,
      authorImg: admin.authorImg,
    };

    const newBlog = await BlogModel.create(blogData);

    sendNewPostEmail({
      id: newBlog._id,
      title: cleanTitle,
      category: cleanCategory,
      image: uploadRes.url,
    }).catch((error) => console.error("Error sending new post email:", error));

    return res.json({ success: true, msg: "Blog Added Successfully" });
  } catch (error) {
    console.error("POST /blog Error:", error);
    return res
      .status(500)
      .json({ success: false, msg: "Something went wrong" });
  }
});

// Get blogs
app.get("/blog", async (req, res) => {
  const id = req.query.id;
  try {
    const admin = await AdminModel.findOne().lean();
    if (!admin) {
      return res.status(500).json({ success: false, msg: "Admin not found" });
    }

    if (id) {
      if (typeof id !== "string" || !mongoose.Types.ObjectId.isValid(id)) {
        return res.status(400).json({ success: false, msg: "Invalid blog ID" });
      }
      const blog = await BlogModel.findById(id).lean();
      if (!blog) {
        return res.status(404).json({ success: false, msg: "Blog not found" });
      }
      return res.json({
        ...blog,
        author: admin.author,
        authorImg: admin.authorImg,
      });
    } else {
      const blogs = await BlogModel.find({}).lean();
      const updatedBlogs = blogs.map((blog) => ({
        ...blog,
        author: admin.author,
        authorImg: admin.authorImg,
      }));
      return res.json({ blogs: updatedBlogs });
    }
  } catch (error) {
    console.error("GET /get-blogs Error:", error);
    return res
      .status(500)
      .json({ success: false, msg: "Internal server error" });
  }
});

// Delete blog
app.delete("/blog", verifyAccessToken, async (req, res) => {
  try {
    const id = req.query.id;
    if (typeof id !== "string" || !mongoose.Types.ObjectId.isValid(id)) {
      return res
        .status(400)
        .json({ success: false, msg: "Valid Blog ID is required" });
    }

    const blog = await BlogModel.findById(id);
    if (!blog) {
      return res.status(404).json({ success: false, msg: "Blog not found" });
    }

    if (blog.imagekitFileId) {
      try {
        await imagekit.files.delete(blog.imagekitFileId);
      } catch (err) {
        console.error("ImageKit delete failed:", err.message);
      }
    }

    await BlogModel.findByIdAndDelete(id);
    return res.json({ success: true, msg: "Blog deleted successfully" });
  } catch (error) {
    console.error("DELETE /blog Error:", error);
    return res.status(500).json({ success: false, msg: "Delete failed" });
  }
});

// Admin Login
app.post("/admin/login", authLimiter, async (req, res) => {
  try {
    const { username, password } = req.body;
    if (
      typeof username !== "string" ||
      typeof password !== "string" ||
      !username.trim() ||
      !password
    ) {
      return res
        .status(400)
        .json({ success: false, msg: "Username and password are required" });
    }

    const admin = await AdminModel.findOne({ username: username.trim() });
    const isPasswordValid = admin
      ? await bcrypt.compare(password, admin.password)
      : false;

    if (!admin || !isPasswordValid) {
      console.warn(`Failed admin login attempt from IP: ${req.ip}`);
      return res
        .status(401)
        .json({ success: false, msg: "Invalid username or password" });
    }

    const tokenVersion = admin.tokenVersion ?? 0;
    const accessToken = jwt.sign(
      { adminId: admin._id, purpose: "access" },
      JWT_SECRET,
      { expiresIn: "15m" }
    );
    const refreshToken = jwt.sign(
      { adminId: admin._id, purpose: "refresh", tokenVersion },
      REFRESH_SECRET,
      { expiresIn: "7d" }
    );

    res.cookie("refreshToken", refreshToken, getRefreshCookieOptions());

    return res.json({
      success: true,
      msg: "Logged in successfully",
      accessToken,
    });
  } catch (error) {
    console.error("POST /admin/login Error:", error);
    return res
      .status(500)
      .json({ success: false, msg: "Internal server error" });
  }
});

// Admin Refresh Token
app.post("/admin/refresh", verifyOrigin, authLimiter, verifyRefreshToken, async (req, res) => {
  try {
    const admin = await AdminModel.findById(req.adminId);
    if (!admin) {
      return res
        .status(403)
        .json({ success: false, msg: "Admin no longer exists" });
    }

    const tokenVersion = admin.tokenVersion ?? 0;
    const newAccessToken = jwt.sign(
      { adminId: admin._id, purpose: "access" },
      JWT_SECRET,
      { expiresIn: "15m" }
    );
    const newRefreshToken = jwt.sign(
      { adminId: admin._id, purpose: "refresh", tokenVersion },
      REFRESH_SECRET,
      { expiresIn: "7d" }
    );

    res.cookie("refreshToken", newRefreshToken, getRefreshCookieOptions());

    return res.json({ success: true, accessToken: newAccessToken });
  } catch (error) {
    console.error("POST /admin/refresh Error:", error);
    return res
      .status(500)
      .json({ success: false, msg: "Internal server error" });
  }
});

// Get Admin Info
app.get("/admin", verifyAccessToken, async (req, res) => {
  try {
    const admin = await AdminModel.findById(req.adminId).lean();
    if (!admin) {
      return res.status(404).json({ success: false, msg: "Admin not found" });
    }

    return res.json({
      success: true,
      admin: {
        authorImg: admin.authorImg,
        username: admin.username,
      },
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, msg: "Internal server error" });
  }
});

app.post("/admin/logout", verifyOrigin, async (req, res) => {
  const refreshToken = req.cookies?.refreshToken;
  if (refreshToken) {
    try {
      const decoded = jwt.verify(refreshToken, REFRESH_SECRET);
      if (decoded.adminId) {
        await AdminModel.findByIdAndUpdate(decoded.adminId, {
          $inc: { tokenVersion: 1 },
        });
      }
    } catch {
      // Token already invalid or expired; proceed to clear cookie
    }
  }

  const { maxAge, ...clearOptions } = getRefreshCookieOptions();
  res.clearCookie("refreshToken", clearOptions);
  return res.json({ success: true, msg: "Logged out successfully" });
});

// Upload profile image
app.post("/upload-image", verifyAccessToken, upload.single("image"), async (req, res) => {
    try {
      const image = req.file;
      const fileName = "author_img.jpg";

      if (!image || !image.buffer) {
        return res
          .status(400)
          .json({ success: false, msg: "Image is required" });
      }

      const metadata = await sharp(image.buffer).metadata();
      const { width, height, format } = metadata;

      if (format !== "jpeg") {
        return res
          .status(400)
          .json({ success: false, msg: "Only JPEG images are supported" });
      }

      if (width < 192 || height < 192) {
        return res.status(400).json({
          success: false,
          msg: `Image too small. Must be at least 192x192, received ${width}x${height}.`,
        });
      }

      let finalBuffer = image.buffer;
      if (width > 192 || height > 192) {
        finalBuffer = await sharp(image.buffer)
          .resize(192, 192, { fit: "cover" })
          .jpeg({ quality: 90 })
          .toBuffer();
      }

      const listResponse = await imagekit.assets.list({
        path: "/authors",
        limit: 100,
      });
      const existingFile = listResponse.find(
        (file) =>
          file.name === fileName && file.filePath === `/authors/${fileName}`
      );
      if (existingFile) {
        await imagekit.files.delete(existingFile.fileId);
      }

      const uploadResponse = await imagekit.files.upload({
        file: await toFile(finalBuffer, fileName),
        fileName,
        folder: "/authors",
        useUniqueFileName: false,
      });

      const imageUrl = `${uploadResponse.url}?v=${Date.now()}`;

      await AdminModel.findByIdAndUpdate(
        req.adminId,
        { authorImg: imageUrl },
        { new: true }
      );

      return res.json({ success: true, url: imageUrl });
    } catch (error) {
      console.error("POST /upload-image Error:", error);
      return res
        .status(500)
        .json({ success: false, msg: "Server error" });
    }
  }
);

// Update admin password
app.post("/update-password", authLimiter, verifyAccessToken, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (typeof currentPassword !== "string" || typeof newPassword !== "string") {
      return res
        .status(400)
        .json({ success: false, msg: "Current and new passwords are required" });
    }

    if (newPassword.length < 8 || newPassword.length > 128) {
      return res
        .status(400)
        .json({
          success: false,
          msg: "New password must be between 8 and 128 characters",
        });
    }

    if (currentPassword === newPassword) {
      return res.status(400).json({
        success: false,
        msg: "New password must be different from the current password",
      });
    }

    const admin = await AdminModel.findById(req.adminId);
    if (!admin) {
      return res.status(404).json({ success: false, msg: "Admin not found" });
    }

    const isCurrentValid = await bcrypt.compare(
      currentPassword,
      admin.password
    );
    if (!isCurrentValid) {
      return res
        .status(400)
        .json({ success: false, msg: "Current password is incorrect" });
    }

    admin.password = await bcrypt.hash(newPassword, 10);
    admin.tokenVersion = (admin.tokenVersion ?? 0) + 1;
    await admin.save();

    const newRefreshToken = jwt.sign(
      { adminId: admin._id, purpose: "refresh", tokenVersion: admin.tokenVersion },
      REFRESH_SECRET,
      { expiresIn: "7d" }
    );
    res.cookie("refreshToken", newRefreshToken, getRefreshCookieOptions());

    return res.json({ success: true, msg: "Password updated successfully" });
  } catch (error) {
    console.error("POST /update-password Error:", error);
    return res.status(500).json({ success: false, msg: "Server error" });
  }
});

// Health Check Endpoint
app.get("/ping", (req, res) => {
  res.status(200).send("Pong");
});

// Global Error Handler Middleware
app.use((err, req, res, next) => {
  console.error("Global Error:", err.message);
  if (err.message === "Not allowed by CORS") {
    return res
      .status(403)
      .json({ error: "CORS error: Request not allowed from this origin." });
  }
  if (err.code === "LIMIT_FILE_SIZE") {
    return res
      .status(400)
      .json({ success: false, msg: "File size exceeds the 5MB limit." });
  }
  if (err.message === "Only JPEG images are allowed") {
    return res.status(400).json({ success: false, msg: err.message });
  }
  res.status(500).json({ error: "Internal Server Error" });
});

const PORT = process.env.PORT;
const server = app.listen(PORT, "0.0.0.0", () => {
  console.log(`Server running on port ${PORT}`);
});

const shutdown = async () => {
  server.close(async () => {
    await mongoose.connection.close();
    process.exit(0);
  });
};

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);