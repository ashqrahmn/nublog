import jwt from "jsonwebtoken";
import AdminModel from "../models/AdminModel.js";

export default async function verifyRefreshToken(req, res, next) {
  const refreshToken = req.cookies?.refreshToken;

  if (!refreshToken) {
    return res
      .status(401)
      .json({ success: false, msg: "Missing Refresh Token" });
  }

  try {
    const decoded = jwt.verify(refreshToken, process.env.REFRESH_SECRET);
    if (decoded.purpose !== "refresh" || !decoded.adminId) {
      return res
        .status(403)
        .json({ success: false, msg: "Invalid Refresh Token" });
    }

    const admin = await AdminModel.findById(decoded.adminId).lean();
    if (!admin || (admin.tokenVersion ?? 0) !== (decoded.tokenVersion ?? 0)) {
      return res
        .status(401)
        .json({ success: false, msg: "Refresh Token has been revoked" });
    }

    req.adminId = decoded.adminId;
    next();
  } catch (error) {
    if (error.name === "TokenExpiredError") {
      return res
        .status(401)
        .json({ success: false, msg: "Refresh Token has expired" });
    }
    return res
      .status(403)
      .json({ success: false, msg: "Invalid Refresh Token" });
  }
}