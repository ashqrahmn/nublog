import mongoose from 'mongoose';
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import ImageKit, { toFile } from '@imagekit/nodejs';
import dotenv from 'dotenv';
import bcrypt from 'bcrypt';
import Admin from '../models/AdminModel.js';

dotenv.config();

const imagekit = new ImageKit({
  privateKey: process.env.IMAGEKIT_PRIVATE_KEY,
});

async function seedAdmin() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('MongoDB connected');

    const existingAdmin = await Admin.exists({ username: 'admin' });
    if (existingAdmin) {
      console.log('Admin account already exists. Skipping seed.');
      process.exit(0);
    }

    const filePath = path.join(process.cwd(), '..', 'frontend', 'src', 'assets', 'profile_image.jpg');
    const ext = path.extname(filePath).toLowerCase();

    if (ext !== '.jpg' && ext !== '.jpeg') {
      throw new Error('Only .jpg or .jpeg files are supported.');
    }

    const originalBuffer = fs.readFileSync(filePath);
    const metadata = await sharp(originalBuffer).metadata();
    const { width, height } = metadata;

    if (width < 192 || height < 192) {
      throw new Error(`Image too small. Must be at least 192x192, received ${width}x${height}.`);
    }

    let processedBuffer = originalBuffer;
    if (width > 192 || height > 192) {
      processedBuffer = await sharp(originalBuffer)
        .resize(192, 192, {
          fit: 'cover',
        })
        .jpeg()
        .toBuffer();
    }

    const fileName = 'author_img.jpg';

    const upload = await imagekit.files.upload({
      file: await toFile(processedBuffer, fileName),
      fileName,
      folder: 'authors',
      useUniqueFileName: false,
    });
    const imageUrl = `${upload.url}?v=${Date.now()}`;

   // Placeholder password — replace before running the seed script
    const plainPassword = 'your_password';
    const hashedPassword = await bcrypt.hash(plainPassword, 10);

    await Admin.create({
      username: 'admin',
      password: hashedPassword,
      author: 'Ashique Rahman',
      authorImg: imageUrl,
    });

    console.log('Admin account created successfully!');
    process.exit(0);
  } catch (err) {
    console.error('Failed to create admin account:', err.message);
    process.exit(1);
  }
}

seedAdmin();

// To run the above code use this command :  node scripts/seedAdmin.js