import mongoose from 'mongoose';

const AdminSchema = new mongoose.Schema({
  username: { 
    type: String, 
    required: true, 
    unique: true 
  },
  password: { 
    type: String, 
    required: true 
  },
  author: { 
    type: String, 
    required: true 
  },
  authorImg: { 
    type: String, 
    required: true 
  },
  tokenVersion: {
    type: Number,
    default: 0,
  },
});

export default mongoose.models.Admin || mongoose.model('Admin', AdminSchema);